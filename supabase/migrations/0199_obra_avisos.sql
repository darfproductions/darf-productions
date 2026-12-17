-- 0199: "Avísame cuando haya fechas" (Diego 2026-12-17).
-- Quien tiene cuenta lo activa en la página de la obra; cuando la obra abre su primera función a la
-- venta (o su preventa), le llega "Ya hay fechas para X" y se borra su registro.
begin;

create table if not exists public.obra_avisos (
  user_id uuid not null references auth.users(id) on delete cascade,
  production_id text not null references public.productions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, production_id)
);
alter table public.obra_avisos enable row level security;
drop policy if exists obra_avisos_mios on public.obra_avisos;
create policy obra_avisos_mios on public.obra_avisos for select to authenticated using (user_id = auth.uid());
revoke all on public.obra_avisos from anon;
grant select on public.obra_avisos to authenticated;

-- Prende/apaga el aviso. Devuelve true si quedó prendido.
create or replace function public.obra_aviso_alternar(pid text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  if not production_is_visible(pid) then raise exception 'Obra no disponible'; end if;
  delete from obra_avisos where user_id = auth.uid() and production_id = pid;
  if found then return false; end if;
  insert into obra_avisos (user_id, production_id) values (auth.uid(), pid);
  return true;
end $$;
revoke all on function public.obra_aviso_alternar(text) from public, anon;
grant execute on function public.obra_aviso_alternar(text) to authenticated;

-- Avisa y limpia. Se llama al abrir una función a la venta o al publicar las funciones.
create or replace function public._obra_avisos_enviar(pid text)
returns void language plpgsql security definer set search_path = public as $$
declare uids uuid[];
begin
  if not exists (select 1 from productions where id = pid and estado = 'publicada' and coalesce(funciones_publicadas, true)) then return; end if;
  if not exists (select 1 from performances where production_id = pid and on_sale and cancelada_at is null and starts_at > now()) then return; end if;
  select coalesce(array_agg(user_id), '{}') into uids from obra_avisos where production_id = pid;
  if cardinality(uids) = 0 then return; end if;
  begin
    perform notify(uids, 'boletos', left('Ya hay fechas para ' || production_name(pid), 200),
                   'Ya puedes apartar tu lugar.', '/producciones/' || pid || '#funciones', pid);
  exception when others then null;
  end;
  delete from obra_avisos where production_id = pid;
end $$;
revoke all on function public._obra_avisos_enviar(text) from public, anon, authenticated;

create or replace function public.performances_obra_avisos()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.on_sale and new.cancelada_at is null and (tg_op = 'INSERT' or not old.on_sale) then
    perform _obra_avisos_enviar(new.production_id);
  end if;
  return new;
end $$;
drop trigger if exists performances_obra_avisos on public.performances;
create trigger performances_obra_avisos after insert or update of on_sale on public.performances
  for each row execute function public.performances_obra_avisos();

create or replace function public.productions_obra_avisos()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.estado = 'publicada' and old.estado is distinct from 'publicada')
     or (new.funciones_publicadas and not coalesce(old.funciones_publicadas, false)) then
    perform _obra_avisos_enviar(new.id);
  end if;
  return new;
end $$;
drop trigger if exists productions_obra_avisos on public.productions;
create trigger productions_obra_avisos after update of estado, funciones_publicadas on public.productions
  for each row execute function public.productions_obra_avisos();

commit;
