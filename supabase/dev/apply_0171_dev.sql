-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0171: Tareas con fotos (tablas, carpeta privada "tareas" y funciones). No cambia nada de lo que ya existe.
-- Correr DESPUÉS de apply_0170_dev.sql. Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
  if to_regclass('lotes_fisicos') is null then raise exception 'ABORTADO: falta correr apply_0169_dev.sql.'; end if;
end $$;
-- 0171 · Tareas con fotos (Diego 2026-12-12).
--   Quien maneja el equipo de una obra (equipo.gestionar) le asigna tareas a una o varias personas de la obra: a veces
--   al equipo y a veces al elenco. A cada persona le llega aviso y la ve en Mi cuenta → Mis tareas. La tarea queda
--   lista con que una de esas personas la marque; las fotos son opcionales (hasta 10 por tarea, en la carpeta privada
--   "tareas", ruta <obra>/<tarea>/<archivo>). Al marcarla lista, le llega aviso a quien la creó.
begin;

create table if not exists tareas (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) between 1 and 120),
  descripcion text check (length(descripcion) <= 1000),
  vence date,
  personas uuid[] not null check (cardinality(personas) between 1 and 50),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'lista')),
  hecha_por uuid references auth.users(id) on delete set null,
  hecha_at timestamptz,
  nota text check (length(nota) <= 500),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists tareas_obra_idx on tareas(production_id, estado);
create index if not exists tareas_personas_idx on tareas using gin (personas);

create table if not exists tarea_fotos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references tareas(id) on delete cascade,
  path text not null unique,
  subida_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists tarea_fotos_tarea_idx on tarea_fotos(tarea_id);

-- ════════ Quién ve y quién maneja ════════
create or replace function tarea_gestiona(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm(pid, 'equipo.gestionar')
$$;

-- La ve quien maneja el equipo de la obra o alguien a quien se le asignó.
create or replace function tarea_ve(p_tarea uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tareas t where t.id = p_tarea and (auth.uid() = any(t.personas) or tarea_gestiona(t.production_id)))
$$;

-- Tarea de una ruta de la carpeta "tareas" (<obra>/<tarea>/<archivo>), si la ruta es válida.
create or replace function tarea_de_ruta(path text) returns uuid
language sql immutable as $$
  select case when split_part(path, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(path, '/', 2)::uuid end
$$;

alter table tareas enable row level security;
drop policy if exists tareas_read on tareas;
create policy tareas_read on tareas for select to authenticated
  using (auth.uid() = any(personas) or tarea_gestiona(production_id));
alter table tarea_fotos enable row level security;
drop policy if exists tarea_fotos_read on tarea_fotos;
create policy tarea_fotos_read on tarea_fotos for select to authenticated using (tarea_ve(tarea_id));
-- Todo cambio pasa por las funciones de abajo.
revoke insert, update, delete on tareas, tarea_fotos from anon, authenticated;
revoke all on tareas, tarea_fotos from anon;

-- ════════ Carpeta privada de fotos ════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tareas', 'tareas', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists tareas_fotos_read on storage.objects;
create policy tareas_fotos_read on storage.objects for select to authenticated
  using (bucket_id = 'tareas' and (tarea_ve(tarea_de_ruta(name)) or tarea_gestiona(split_part(name, '/', 1))));
drop policy if exists tareas_fotos_upload on storage.objects;
create policy tareas_fotos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'tareas' and tarea_ve(tarea_de_ruta(name))
              and exists (select 1 from tareas t where t.id = tarea_de_ruta(name) and split_part(name, '/', 1) = t.production_id));
drop policy if exists tareas_fotos_remove on storage.objects;
create policy tareas_fotos_remove on storage.objects for delete to authenticated
  using (bucket_id = 'tareas' and (
    -- Por la obra de la ruta (así sirve también después de borrar la tarea).
    tarea_gestiona(split_part(name, '/', 1))
    or exists (select 1 from tarea_fotos f where f.path = name and f.subida_por = auth.uid())
    or (owner = auth.uid() and not exists (select 1 from tarea_fotos f where f.path = name))));

-- Nombre para mostrar de una cuenta.
create or replace function _tarea_nombre(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(p.nombre), '') from profiles p where p.id = uid),
                  (select split_part(u.email::text, '@', 1) from auth.users u where u.id = uid), 'Alguien')
$$;
revoke all on function _tarea_nombre(uuid) from public, anon, authenticated;

-- ════════ A quién se le puede asignar ════════
-- Personas de la obra: "elenco" si solo es integrante; "equipo" si tiene cualquier otro puesto.
create or replace function tarea_personas(pid text)
returns table (user_id uuid, nombre text, grupo text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not tarea_gestiona(pid) then raise exception 'No autorizado'; end if;
  return query
    select m.user_id, _tarea_nombre(m.user_id),
           case when bool_or(m.role_id <> 'integrante') then 'equipo' else 'elenco' end
      from production_members m
     where m.production_id = pid
     group by m.user_id
     order by 3 desc, 2;
end $$;

-- ════════ Crear ════════
create or replace function tarea_crear(p_pid text, p_titulo text, p_descripcion text, p_vence date, p_personas uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_personas uuid[]; v_titulo text := btrim(coalesce(p_titulo, ''));
begin
  if not tarea_gestiona(p_pid) then raise exception 'No autorizado'; end if;
  if v_titulo = '' then raise exception 'Ponle título a la tarea.'; end if;
  if length(v_titulo) > 120 then raise exception 'El título es muy largo (máximo 120 letras).'; end if;
  if length(coalesce(p_descripcion, '')) > 1000 then raise exception 'La descripción es muy larga (máximo 1000 letras).'; end if;
  if p_vence is not null and p_vence < hoy_mx() then raise exception 'La fecha límite ya pasó.'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_personas from unnest(coalesce(p_personas, '{}')) x;
  if cardinality(v_personas) = 0 then raise exception 'Elige al menos a una persona.'; end if;
  if cardinality(v_personas) > 50 then raise exception 'Son demasiadas personas para una tarea (máximo 50).'; end if;
  if exists (select 1 from unnest(v_personas) x
              where not exists (select 1 from production_members m where m.production_id = p_pid and m.user_id = x)) then
    raise exception 'Solo puedes asignar tareas a personas de esta obra.';
  end if;
  insert into tareas (production_id, titulo, descripcion, vence, personas)
  values (p_pid, v_titulo, nullif(btrim(coalesce(p_descripcion, '')), ''), p_vence, v_personas)
  returning id into v_id;
  perform notify(v_personas, 'tarea', 'Nueva tarea: ' || v_titulo,
                 production_name(p_pid) || case when p_vence is null then '' else ' · para el ' || to_char(p_vence, 'DD/MM/YYYY') end,
                 '/cuenta/tareas', p_pid);
  return v_id;
end $$;

-- ════════ Marcar lista (o volver a pendiente) ════════
create or replace function tarea_marcar(p_id uuid, p_lista boolean, p_nota text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t tareas;
begin
  select * into t from tareas where id = p_id;
  if t.id is null then raise exception 'La tarea no existe.'; end if;
  if not (auth.uid() = any(t.personas) or tarea_gestiona(t.production_id)) then raise exception 'No autorizado'; end if;
  if length(coalesce(p_nota, '')) > 500 then raise exception 'La nota es muy larga (máximo 500 letras).'; end if;
  if p_lista then
    update tareas set estado = 'lista', hecha_por = auth.uid(), hecha_at = now(),
                      nota = coalesce(nullif(btrim(coalesce(p_nota, '')), ''), nota)
     where id = p_id;
    if t.estado <> 'lista' and t.created_by is not null then
      perform notify(array[t.created_by], 'tarea', 'Tarea lista: ' || t.titulo,
                     _tarea_nombre(auth.uid()) || ' la marcó como lista.',
                     '/panel/producciones/' || t.production_id || '/tareas', t.production_id);
    end if;
  else
    update tareas set estado = 'pendiente', hecha_por = null, hecha_at = null where id = p_id;
  end if;
end $$;

-- ════════ Fotos ════════
create or replace function tarea_agregar_foto(p_id uuid, p_path text)
returns uuid language plpgsql security definer set search_path = public as $$
declare t tareas; v_id uuid;
begin
  select * into t from tareas where id = p_id;
  if t.id is null then raise exception 'La tarea no existe.'; end if;
  if not (auth.uid() = any(t.personas) or tarea_gestiona(t.production_id)) then raise exception 'No autorizado'; end if;
  if p_path is null or p_path not like t.production_id || '/' || t.id || '/%' or p_path like '%..%' then
    raise exception 'Ruta de foto no válida.';
  end if;
  if (select count(*) from tarea_fotos where tarea_id = p_id) >= 10 then raise exception 'Esta tarea ya tiene 10 fotos (el máximo).'; end if;
  insert into tarea_fotos (tarea_id, path) values (p_id, p_path) returning id into v_id;
  return v_id;
end $$;

-- Quita una foto (quien la subió o quien maneja el equipo). Devuelve la ruta para borrar el archivo.
create or replace function tarea_quitar_foto(p_foto uuid)
returns text language plpgsql security definer set search_path = public as $$
declare f tarea_fotos; pid text;
begin
  select * into f from tarea_fotos where id = p_foto;
  if f.id is null then raise exception 'La foto no existe.'; end if;
  select production_id into pid from tareas where id = f.tarea_id;
  if not (f.subida_por = auth.uid() or tarea_gestiona(pid)) then raise exception 'No autorizado'; end if;
  delete from tarea_fotos where id = p_foto;
  return f.path;
end $$;

-- ════════ Borrar ════════
-- Devuelve las rutas de sus fotos para borrar los archivos.
create or replace function tarea_borrar(p_id uuid)
returns text[] language plpgsql security definer set search_path = public as $$
declare pid text; v_paths text[];
begin
  select production_id into pid from tareas where id = p_id;
  if pid is null then raise exception 'La tarea no existe.'; end if;
  if not tarea_gestiona(pid) then raise exception 'No autorizado'; end if;
  select coalesce(array_agg(path), '{}') into v_paths from tarea_fotos where tarea_id = p_id;
  delete from tareas where id = p_id;
  return v_paths;
end $$;

-- ════════ Listas ════════
create or replace function _tarea_json(t tareas) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id, 'production_id', t.production_id, 'obra', production_name(t.production_id),
    'titulo', t.titulo, 'descripcion', t.descripcion, 'vence', t.vence, 'estado', t.estado,
    'personas', (select coalesce(jsonb_agg(jsonb_build_object('id', x, 'nombre', _tarea_nombre(x)) order by _tarea_nombre(x)), '[]') from unnest(t.personas) x),
    'hecha_por', case when t.hecha_por is null then null else _tarea_nombre(t.hecha_por) end,
    'hecha_at', t.hecha_at, 'nota', t.nota,
    'creada_por', case when t.created_by is null then null else _tarea_nombre(t.created_by) end,
    'created_at', t.created_at,
    'fotos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'path', f.path, 'mia', f.subida_por = auth.uid(),
                                                          'subida_por', _tarea_nombre(f.subida_por)) order by f.created_at), '[]')
                from tarea_fotos f where f.tarea_id = t.id))
$$;
revoke all on function _tarea_json(tareas) from public, anon, authenticated;

-- Tareas de una obra (quien maneja el equipo): pendientes primero, por fecha límite.
create or replace function tareas_obra(pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not tarea_gestiona(pid) then raise exception 'No autorizado'; end if;
  return (select coalesce(jsonb_agg(_tarea_json(t) order by t.estado = 'lista', t.vence nulls last, t.created_at desc), '[]')
            from tareas t where t.production_id = pid);
end $$;

-- Mis tareas (las que me asignaron), de todas mis obras.
create or replace function mis_tareas() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(_tarea_json(t) order by t.estado = 'lista', t.vence nulls last, t.created_at desc), '[]')
    from tareas t where auth.uid() is not null and auth.uid() = any(t.personas)
$$;

revoke all on function tarea_crear(text, text, text, date, uuid[]), tarea_marcar(uuid, boolean, text),
  tarea_agregar_foto(uuid, text), tarea_quitar_foto(uuid), tarea_borrar(uuid), tareas_obra(text), mis_tareas(),
  tarea_personas(text) from public, anon;
grant execute on function tarea_crear(text, text, text, date, uuid[]), tarea_marcar(uuid, boolean, text),
  tarea_agregar_foto(uuid, text), tarea_quitar_foto(uuid), tarea_borrar(uuid), tareas_obra(text), mis_tareas(),
  tarea_personas(text), tarea_ve(uuid), tarea_gestiona(text), tarea_de_ruta(text) to authenticated;

commit;
