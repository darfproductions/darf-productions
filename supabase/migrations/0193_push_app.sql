-- 0193 · Avisos push en la app (iPhone y Android) (Diego 2026-12-16).
--
-- La app (rama app-movil, app/src/lib/push.ts) registra el teléfono con push_registrar(token, plataforma):
-- en iPhone es el token de APNs y en Android el de Firebase (FCM). Al cerrar sesión llama push_quitar.
-- Cada notificación nueva (tabla notifications, 0066) se manda a los teléfonos de esa persona por la Edge
-- Function push-app (aparte de push-send, que sigue igual para los avisos del navegador, 0067).
--   * push_dispositivos: un renglón por teléfono. Un token pertenece a una sola cuenta (la última que entró).
--   * push_config.app_hook_url: dirección de push-app (null = no se manda nada; todo sigue funcionando).
--   * Respeta los tipos de aviso que la persona apagó (push_prefs, 0067).
--   * El trigger nuevo solo ESCUCHA notifications y nunca detiene la notificación.

begin;

create table if not exists push_dispositivos (
  token text primary key check (length(token) between 16 and 4096 and token !~ '\s'),
  user_id uuid not null references auth.users(id) on delete cascade,
  plataforma text not null check (plataforma in ('ios', 'android')),
  creado_at timestamptz not null default now(),
  usado_at timestamptz not null default now(),
  ultimo_ok_at timestamptz
);
create index if not exists push_dispositivos_user on push_dispositivos (user_id);
alter table push_dispositivos enable row level security;
revoke all on push_dispositivos from anon, authenticated;

alter table push_config add column if not exists app_hook_url text
  check (app_hook_url is null or app_hook_url like 'https://%');
-- Credenciales de corta vida que push-app reutiliza (Apple rechaza renovar su firma más de una vez cada
-- 20 minutos; la de Google dura una hora). No son las llaves: esas viven en los secretos de la función.
alter table push_config add column if not exists apns_jwt text;
alter table push_config add column if not exists apns_jwt_at timestamptz;
alter table push_config add column if not exists fcm_token text;
alter table push_config add column if not exists fcm_token_vence timestamptz;

-- La app registra (o renueva) su teléfono. Si el token era de otra cuenta, pasa a la actual.
create or replace function push_registrar(p_token text, p_plataforma text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión'; end if;
  if p_plataforma not in ('ios', 'android') then raise exception 'Plataforma no válida'; end if;
  if p_token is null or length(p_token) not between 16 and 4096 or p_token ~ '\s' then raise exception 'Token no válido'; end if;
  insert into push_dispositivos (token, user_id, plataforma)
  values (p_token, auth.uid(), p_plataforma)
  on conflict (token) do update set user_id = excluded.user_id, plataforma = excluded.plataforma, usado_at = now();
  -- Tope sano: 10 teléfonos por cuenta (se quitan los que llevan más tiempo sin usarse).
  delete from push_dispositivos where token in (
    select token from push_dispositivos where user_id = auth.uid() order by usado_at desc offset 10);
end $$;
revoke execute on function push_registrar(text, text) from public, anon;
grant execute on function push_registrar(text, text) to authenticated;

-- Al cerrar sesión: este teléfono deja de recibir avisos de esta cuenta.
create or replace function push_quitar(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from push_dispositivos where token = p_token and user_id = auth.uid()
$$;
revoke execute on function push_quitar(text) from public, anon;
grant execute on function push_quitar(text) to authenticated;

-- Al crear una notificación: si la persona tiene la app con avisos y no apagó ese tipo, se le pide a
-- push-app que la mande (mismo secreto que push-send). Nunca detiene la notificación.
create or replace function notifications_push_app() returns trigger
language plpgsql security definer set search_path = public as $$
declare cfg push_config%rowtype;
begin
  begin
    if not exists (select 1 from push_dispositivos where user_id = new.user_id) then return new; end if;
    if exists (select 1 from push_prefs where user_id = new.user_id and new.tipo = any(apagados)) then return new; end if;
    select * into cfg from push_config where id = 1;
    if cfg.app_hook_url is null or to_regnamespace('net') is null then return new; end if;
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
      using cfg.app_hook_url, jsonb_build_object('id', new.id),
            jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.hook_secret);
  exception when others then null;
  end;
  return new;
end $$;
revoke execute on function notifications_push_app() from public, anon, authenticated;
drop trigger if exists notifications_push_app on notifications;
create trigger notifications_push_app after insert on notifications for each row execute function notifications_push_app();

commit;
