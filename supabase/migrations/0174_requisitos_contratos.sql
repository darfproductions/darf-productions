-- 0174 · Requisitos al entrar, identificación oficial y contratos (Diego 2026-12-14).
--   * Al entrar a un taller u obra, lo primero que se pide es: correo y WhatsApp en la cuenta, el expediente completo
--     (0160; si es menor, los datos de su madre, padre o tutor). Se llena en la página y en la app.
--   * Si además es parte del equipo (cualquier rol que no sea integrante, o crédito de creativo, producción, crew o
--     técnico), también: identificación oficial y sus datos de pago (0161, solo si le toca Mis honorarios).
--   * Contratos: el equipo sube desde el panel la copia del contrato de una persona con su vigencia (de cuándo a
--     cuándo). La persona lo ve en Mi cuenta (página y app). Lo ven y suben quienes tienen expedientes.ver en la obra.
--   * Archivos personales (identificación y contratos) en un bucket privado: personales/<usuario>/…
-- Precede: 0173. No borra datos.

begin;

-- ──────── Identificación oficial (una por persona, no por obra) ────────
alter table person_files add column if not exists identificacion_tipo text;
alter table person_files add column if not exists identificacion_path text;
alter table person_files add column if not exists identificacion_at timestamptz;
alter table person_files drop constraint if exists person_files_identificacion_tipo;
alter table person_files add constraint person_files_identificacion_tipo
  check (identificacion_tipo is null or identificacion_tipo in ('ine', 'pasaporte', 'licencia', 'otra'));
alter table person_files drop constraint if exists person_files_identificacion_path;
alter table person_files add constraint person_files_identificacion_path
  check (identificacion_path is null or identificacion_path like user_id::text || '/identificacion/%');

-- ──────── Contratos ────────
create table if not exists contratos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  production_id text not null references productions(id) on delete cascade,
  titulo text not null default 'Contrato' check (length(btrim(titulo)) between 2 and 120),
  archivo_path text not null,
  vigente_desde date not null,
  vigente_hasta date not null,
  subido_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (vigente_hasta >= vigente_desde),
  check (archivo_path like user_id::text || '/contratos/%')
);
create index if not exists contratos_user on contratos (user_id, vigente_hasta desc);
create index if not exists contratos_obra on contratos (production_id);
alter table contratos enable row level security;
revoke all on contratos from anon;
drop policy if exists contratos_propio on contratos;
create policy contratos_propio on contratos for select to authenticated using (user_id = auth.uid());
drop policy if exists contratos_equipo on contratos;
create policy contratos_equipo on contratos for all to authenticated
  using (has_perm(production_id, 'expedientes.ver') or has_casa('casa.personas'))
  with check (has_perm(production_id, 'expedientes.ver') or has_casa('casa.personas'));

create or replace function contratos_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.subido_por := auth.uid(); new.created_at := now();
  else new.subido_por := old.subido_por; new.created_at := old.created_at; end if;
  return new;
end $$;
drop trigger if exists contratos_guard on contratos;
create trigger contratos_guard before insert or update on contratos for each row execute function contratos_guard();
drop trigger if exists audit_contratos on contratos;
create trigger audit_contratos after insert or update or delete on contratos for each row execute function audit_row();

-- ──────── Archivos personales: personales/<usuario>/identificacion/… y personales/<usuario>/contratos/… ────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('personales', 'personales', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

-- ¿Trabajo con esta persona? (expedientes.ver en una obra donde está, o Personas en Casa DARF)
create or replace function puedo_ver_persona(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_casa('casa.personas') or exists (
    select 1 from production_members m where m.user_id = uid and has_perm(m.production_id, 'expedientes.ver'))
$$;
revoke all on function puedo_ver_persona(uuid) from public, anon;
grant execute on function puedo_ver_persona(uuid) to authenticated;

create or replace function puede_usar_personal(path text, escribir boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare uid text := split_part(path, '/', 1); tipo text := split_part(path, '/', 2);
begin
  if uid = '' or tipo not in ('identificacion', 'contratos') then return false; end if;
  -- La identificación la sube y la cambia la persona; el equipo solo la ve.
  if tipo = 'identificacion' then
    return uid = auth.uid()::text or (not escribir and puedo_ver_persona(uid::uuid));
  end if;
  -- Los contratos los sube el equipo; la persona solo los ve.
  return (not escribir and uid = auth.uid()::text) or puedo_ver_persona(uid::uuid);
end $$;
revoke all on function puede_usar_personal(text, boolean) from public, anon;
grant execute on function puede_usar_personal(text, boolean) to authenticated;

drop policy if exists personales_read on storage.objects;
create policy personales_read on storage.objects for select to authenticated
  using (bucket_id = 'personales' and puede_usar_personal(name, false));
drop policy if exists personales_insert on storage.objects;
create policy personales_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'personales' and puede_usar_personal(name, true));
drop policy if exists personales_remove on storage.objects;
create policy personales_remove on storage.objects for delete to authenticated
  using (bucket_id = 'personales' and puede_usar_personal(name, true));

-- Guardar mi identificación (después de subir el archivo).
create or replace function mi_identificacion_guardar(p_tipo text, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión.'; end if;
  if p_tipo not in ('ine', 'pasaporte', 'licencia', 'otra') then raise exception 'Elige el tipo de identificación.'; end if;
  if p_path is null or p_path not like auth.uid()::text || '/identificacion/%' then raise exception 'Archivo no válido.'; end if;
  insert into person_files (user_id, identificacion_tipo, identificacion_path, identificacion_at)
  values (auth.uid(), p_tipo, p_path, now())
  on conflict (user_id) do update set identificacion_tipo = excluded.identificacion_tipo,
    identificacion_path = excluded.identificacion_path, identificacion_at = now();
end $$;
revoke all on function mi_identificacion_guardar(text, text) from public, anon;
grant execute on function mi_identificacion_guardar(text, text) to authenticated;

-- ──────── Requisitos ────────
-- ¿Es parte del equipo de alguna obra activa? (rol distinto de integrante, o crédito que no es de elenco)
create or replace function es_equipo(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from production_members m join productions p on p.id = m.production_id
                  where m.user_id = uid and m.role_id <> 'integrante' and p.estado <> 'archivada')
      or exists (select 1 from production_credits c join people pe on pe.id = c.person_id join productions p on p.id = c.production_id
                  where pe.profile_id = uid and c.tipo in ('creativo', 'produccion', 'crew', 'tecnico') and p.estado <> 'archivada')
$$;
revoke all on function es_equipo(uuid) from public, anon, authenticated;

-- ¿Está en algún taller u obra activa (como integrante, equipo o con crédito)?
create or replace function en_alguna_obra(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from production_members m join productions p on p.id = m.production_id
                   left join member_enrollment e on e.production_id = m.production_id and e.user_id = m.user_id
                  where m.user_id = uid and p.estado <> 'archivada' and e.baja_at is null)
      or exists (select 1 from production_credits c join people pe on pe.id = c.person_id join productions p on p.id = c.production_id
                  where pe.profile_id = uid and p.estado <> 'archivada')
$$;
revoke all on function en_alguna_obra(uuid) from public, anon, authenticated;

-- Lo que me falta para empezar. null = no estoy en ninguna obra; pasos con lo que falta de cada uno.
--   { equipo: bool, completo: bool, pasos: [{ clave, titulo, completo, falta: text[] }] }
create or replace function mis_requisitos() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  equipo boolean;
  correo text; tel text;
  f person_files;
  cuenta_falta text[] := '{}';
  exp_falta text[];
  pago_falta boolean;
  pasos jsonb := '[]';
begin
  if uid is null or not en_alguna_obra(uid) then return null; end if;
  equipo := es_equipo(uid);
  select email into correo from auth.users where id = uid;
  select telefono into tel from profiles where id = uid;
  select * into f from person_files where user_id = uid;

  if coalesce(btrim(correo), '') = '' then cuenta_falta := cuenta_falta || 'Correo'; end if;
  if coalesce(length(regexp_replace(coalesce(tel, ''), '\D', '', 'g')), 0) < 10 then cuenta_falta := cuenta_falta || 'WhatsApp'; end if;
  pasos := pasos || jsonb_build_object('clave', 'cuenta', 'titulo', 'Tu cuenta', 'completo', cardinality(cuenta_falta) = 0, 'falta', cuenta_falta);

  exp_falta := expediente_falta(uid);
  pasos := pasos || jsonb_build_object('clave', 'expediente', 'titulo', 'Expediente', 'completo', cardinality(exp_falta) = 0, 'falta', exp_falta);

  if equipo then
    pasos := pasos || jsonb_build_object('clave', 'identificacion', 'titulo', 'Identificación oficial',
      'completo', f.identificacion_path is not null,
      'falta', case when f.identificacion_path is null then array['Identificación oficial'] else '{}'::text[] end);
    if mis_honorarios_aplica() then
      pago_falta := not exists (select 1 from hon_datos_pago d join people pe on pe.id = d.person_id where pe.profile_id = uid);
      pasos := pasos || jsonb_build_object('clave', 'pago', 'titulo', 'Datos de pago', 'completo', not pago_falta,
        'falta', case when pago_falta then array['CLABE y titular'] else '{}'::text[] end);
    end if;
  end if;

  return json_build_object('equipo', equipo,
    'completo', not exists (select 1 from jsonb_array_elements(pasos) p where not (p->>'completo')::boolean),
    'pasos', pasos);
end $$;
revoke all on function mis_requisitos() from public, anon;
grant execute on function mis_requisitos() to authenticated;

-- Mis contratos (para Mi cuenta en la página y la app).
create or replace function mis_contratos() returns table (
  id uuid, production_id text, obra text, titulo text, archivo_path text, vigente_desde date, vigente_hasta date, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.production_id, p.nombre, c.titulo, c.archivo_path, c.vigente_desde, c.vigente_hasta, c.created_at
    from contratos c join productions p on p.id = c.production_id
   where c.user_id = auth.uid()
   order by c.vigente_hasta desc, c.created_at desc
$$;
revoke all on function mis_contratos() from public, anon;
grant execute on function mis_contratos() to authenticated;

commit;
