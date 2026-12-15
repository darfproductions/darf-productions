-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0174: "Antes de empezar" (requisitos), identificación oficial y contratos con vigencia.
-- Solo agrega; no borra datos. Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
-- 0174 · Requisitos al entrar, identificación oficial y contratos (Diego 2026-12-14).
--   * Al entrar a un taller u obra, lo primero que se pide es: correo y WhatsApp en la cuenta, el expediente completo
--     (0160; si es menor, los datos de su madre, padre o tutor). Se llena en la página y en la app.
--   * Si además es parte del equipo (cualquier rol que no sea integrante, o crédito de creativo, producción, crew o
--     técnico), también: identificación oficial y sus datos de pago (0161, solo si le toca Mis honorarios).
--   * Contratos: el equipo sube desde el panel la copia del contrato de una persona. Empieza en una fecha; se asocia a
--     una o varias producciones, a Casa DARF o a la empresa DARF Productions; y termina en una fecha, cuando cierran
--     sus producciones, o no tiene fecha de término. La persona lo ve en Mi cuenta (página y app).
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
-- Un contrato tiene una fecha de inicio y se asocia a:
--   * una o varias producciones (un contrato puede englobar 3 o 4 obras),
--   * Casa DARF, o
--   * la empresa DARF Productions.
-- Y termina:
--   * en una fecha ("fecha"),
--   * cuando cierran todas sus producciones ("cierre": la obra se archiva o se cancela; solo con producciones), o
--   * sin fecha de término ("indefinido").
create table if not exists contratos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null default 'Contrato' check (length(btrim(titulo)) between 2 and 120),
  archivo_path text not null,
  ambito text not null check (ambito in ('producciones', 'casa', 'empresa')),
  vigente_desde date not null,
  termino text not null check (termino in ('fecha', 'cierre', 'indefinido')),
  vigente_hasta date,
  subido_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((termino = 'fecha') = (vigente_hasta is not null)),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  check (termino <> 'cierre' or ambito = 'producciones'),
  check (archivo_path like user_id::text || '/contratos/%')
);
create index if not exists contratos_user on contratos (user_id, vigente_desde desc);

create table if not exists contrato_producciones (
  contrato_id uuid not null references contratos(id) on delete cascade,
  production_id text not null references productions(id) on delete cascade,
  primary key (contrato_id, production_id)
);
create index if not exists contrato_producciones_obra on contrato_producciones (production_id);

-- ¿Puedo ver este contrato? La persona, Personas en Casa DARF, o expedientes.ver en alguna de sus producciones.
create or replace function puedo_ver_contrato(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from contratos c where c.id = cid and c.user_id = auth.uid())
      or has_casa('casa.personas')
      or exists (select 1 from contrato_producciones x where x.contrato_id = cid and has_perm(x.production_id, 'expedientes.ver'))
$$;
revoke all on function puedo_ver_contrato(uuid) from public, anon;
grant execute on function puedo_ver_contrato(uuid) to authenticated;

-- ¿Puedo subir o borrar este contrato? Personas en Casa DARF, o expedientes.ver en TODAS sus producciones.
create or replace function puedo_editar_contrato(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_casa('casa.personas') or (
    exists (select 1 from contratos c where c.id = cid and c.ambito = 'producciones')
    and not exists (select 1 from contrato_producciones x where x.contrato_id = cid and not has_perm(x.production_id, 'expedientes.ver')))
$$;
revoke all on function puedo_editar_contrato(uuid) from public, anon;
grant execute on function puedo_editar_contrato(uuid) to authenticated;

-- Solo lectura directa; se crean y borran con contrato_guardar / contrato_borrar.
alter table contratos enable row level security;
alter table contrato_producciones enable row level security;
revoke all on contratos, contrato_producciones from anon;
revoke insert, update, delete on contratos, contrato_producciones from authenticated;
drop policy if exists contratos_ver on contratos;
create policy contratos_ver on contratos for select to authenticated using (puedo_ver_contrato(id));
drop policy if exists contrato_producciones_ver on contrato_producciones;
create policy contrato_producciones_ver on contrato_producciones for select to authenticated using (puedo_ver_contrato(contrato_id));

drop trigger if exists audit_contratos on contratos;
create trigger audit_contratos after insert or update or delete on contratos for each row execute function audit_row();

create or replace function contrato_guardar(p_uid uuid, p_titulo text, p_path text, p_ambito text, p_desde date,
  p_termino text, p_hasta date, p_obras text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; obras text[] := array(select distinct x from unnest(coalesce(p_obras, '{}')) x where x <> '');
begin
  if auth.uid() is null then raise exception 'Inicia sesión.'; end if;
  if p_ambito not in ('producciones', 'casa', 'empresa') then raise exception 'Elige a qué se asocia el contrato.'; end if;
  if p_termino not in ('fecha', 'cierre', 'indefinido') then raise exception 'Elige hasta cuándo es vigente.'; end if;
  if p_desde is null then raise exception 'Pon desde cuándo es vigente.'; end if;
  if p_termino = 'fecha' and p_hasta is null then raise exception 'Pon hasta qué fecha es vigente.'; end if;
  if p_termino = 'fecha' and p_hasta < p_desde then raise exception 'La fecha final no puede ser antes de la inicial.'; end if;
  if p_termino = 'cierre' and p_ambito <> 'producciones' then raise exception '"Hasta que cierre" solo aplica a producciones.'; end if;
  if p_path is null or p_path not like p_uid::text || '/contratos/%' then raise exception 'Archivo no válido.'; end if;
  if p_ambito = 'producciones' then
    if cardinality(obras) = 0 then raise exception 'Elige al menos una producción.'; end if;
    if not has_casa('casa.personas') and exists (select 1 from unnest(obras) o where not has_perm(o, 'expedientes.ver')) then
      raise exception 'No autorizado: necesitas expedientes en todas las producciones del contrato.';
    end if;
  elsif not has_casa('casa.personas') then
    raise exception 'No autorizado: los contratos con Casa DARF o con la empresa los sube quien tiene Personas.';
  end if;
  insert into contratos (user_id, titulo, archivo_path, ambito, vigente_desde, termino, vigente_hasta, subido_por)
  values (p_uid, coalesce(nullif(btrim(p_titulo), ''), 'Contrato'), p_path, p_ambito, p_desde, p_termino,
          case when p_termino = 'fecha' then p_hasta end, auth.uid())
  returning id into cid;
  if p_ambito = 'producciones' then
    insert into contrato_producciones (contrato_id, production_id) select cid, o from unnest(obras) o;
  end if;
  return cid;
end $$;
revoke all on function contrato_guardar(uuid, text, text, text, date, text, date, text[]) from public, anon;
grant execute on function contrato_guardar(uuid, text, text, text, date, text, date, text[]) to authenticated;

-- Borra el contrato y regresa la ruta del archivo (para quitarlo del almacenamiento).
create or replace function contrato_borrar(cid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare ruta text;
begin
  if not puedo_editar_contrato(cid) then raise exception 'No autorizado'; end if;
  delete from contratos where id = cid returning archivo_path into ruta;
  return ruta;
end $$;
revoke all on function contrato_borrar(uuid) from public, anon;
grant execute on function contrato_borrar(uuid) to authenticated;

-- Contratos de una persona que yo puedo ver (para el panel y para Mi cuenta), con sus producciones y si ya cerraron.
create or replace function contratos_de(p_uid uuid) returns table (
  id uuid, titulo text, archivo_path text, ambito text, vigente_desde date, termino text, vigente_hasta date,
  created_at timestamptz, obras jsonb, puedo_editar boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.titulo, c.archivo_path, c.ambito, c.vigente_desde, c.termino, c.vigente_hasta, c.created_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre,
                     'cerrada', p.estado in ('archivada', 'cancelada'),
                     'cerrada_at', (select max(s.cerrado_at) from season_closures s where s.production_id = p.id and s.reabierto_at is null))
                     order by p.nombre)
                     from contrato_producciones x join productions p on p.id = x.production_id where x.contrato_id = c.id), '[]'),
         puedo_editar_contrato(c.id)
    from contratos c
   where c.user_id = p_uid and puedo_ver_contrato(c.id)
   order by c.vigente_desde desc, c.created_at desc
$$;
revoke all on function contratos_de(uuid) from public, anon;
grant execute on function contratos_de(uuid) to authenticated;

-- ──────── Archivos personales: personales/<usuario>/identificacion/… y personales/<usuario>/contratos/… ────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('personales', 'personales', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

-- ¿Trabajo con esta persona? (expedientes.ver en una obra donde está, o Personas en Casa DARF)
create or replace function puedo_ver_persona(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_casa('casa.personas')
      or exists (select 1 from production_members m where m.user_id = uid and has_perm(m.production_id, 'expedientes.ver'))
      or exists (select 1 from production_credits c join people pe on pe.id = c.person_id
                  where pe.profile_id = uid and has_perm(c.production_id, 'expedientes.ver'))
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
  -- Los contratos los sube el equipo (quien trabaja con la persona); para verlos, hay que poder ver ese contrato.
  if escribir then return puedo_ver_persona(uid::uuid); end if;
  return exists (select 1 from contratos c where c.archivo_path = path and puedo_ver_contrato(c.id));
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

  if coalesce(btrim(correo), '') = '' then cuenta_falta := cuenta_falta || 'Correo'::text; end if;
  if coalesce(length(regexp_replace(coalesce(tel, ''), '\D', '', 'g')), 0) < 10 then cuenta_falta := cuenta_falta || 'WhatsApp'::text; end if;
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
create or replace function mis_contratos() returns setof json
language sql stable security definer set search_path = public as $$
  select row_to_json(x) from contratos_de(auth.uid()) x
$$;
revoke all on function mis_contratos() from public, anon;
grant execute on function mis_contratos() to authenticated;

commit;
