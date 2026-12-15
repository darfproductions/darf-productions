-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0176, 0177 y 0178: Personas en listas; DARF Productions y DARF Academy con empleados y nómina; cumpleaños de tu gente;
-- calendario maestro y calendario del panel. Solo agrega; no borra datos. Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;

-- 0176: Personas en listas (Casa DARF, equipos de producción, elenco, todas las cuentas).
-- people_directory ahora dice si la persona es de algún equipo (créditos creativo, producción,
-- crew o técnico, o acceso a una obra con un puesto que no sea "Integrante") y si es elenco
-- (créditos de reparto o ensamble). cuentas_en_equipos da las cuentas sin ficha que tienen
-- acceso a alguna obra con un puesto de equipo.
begin;

drop function if exists public.people_directory(text);
create function public.people_directory(q text default null)
 returns table(id uuid, profile_id uuid, nombre text, email text, obras text[], creditos integer, equipo boolean, elenco boolean)
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not has_casa('casa.personas') then raise exception 'Solo el Director.'; end if;
  return query
    select pe.id, pe.profile_id, pe.nombre, u.email::text,
           coalesce((select array_agg(distinct p.nombre) from production_credits c join productions p on p.id = c.production_id where c.person_id = pe.id), '{}'),
           (select count(*)::int from production_credits c where c.person_id = pe.id),
           exists (select 1 from production_credits c where c.person_id = pe.id and c.tipo in ('creativo', 'produccion', 'crew', 'tecnico'))
             or (pe.profile_id is not null and exists (select 1 from production_members m where m.user_id = pe.profile_id and m.role_id <> 'integrante')),
           exists (select 1 from production_credits c where c.person_id = pe.id and c.tipo in ('reparto', 'ensamble'))
      from people pe left join auth.users u on u.id = pe.profile_id
     where q is null or btrim(q) = '' or unaccent_lower(pe.nombre) like '%' || unaccent_lower(btrim(q)) || '%'
     order by unaccent_lower(pe.nombre)
     limit 300;
end $function$;
revoke all on function public.people_directory(text) from public, anon;
grant execute on function public.people_directory(text) to authenticated;

create or replace function public.cuentas_en_equipos()
 returns setof uuid
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not has_casa('casa.personas') then raise exception 'Solo el Director.'; end if;
  return query select distinct m.user_id from production_members m where m.role_id <> 'integrante';
end $function$;
revoke all on function public.cuentas_en_equipos() from public, anon;
grant execute on function public.cuentas_en_equipos() to authenticated;

commit;

-- 0177: DARF Productions y DARF Academy; empleados de la empresa con su nómina; cumpleaños de "tu gente".
--
-- 1. empresas: DARF Productions y DARF Academy. Cada obra o taller es de una (las que ya existen, de Productions).
--    El dinero de cada empresa va aparte; la gente (cuentas, fichas, Casa DARF) es la misma.
-- 2. empleados: personal de la empresa (no de una obra): puesto, área, contrato, sueldo, periodicidad y comisión.
--    empleado_movimientos: sueldos, comisiones, bonos, adelantos, descuentos y reembolsos, pagados o por pagar.
--    Los maneja quien tenga el permiso casa.nomina (y el admin). Cada empleado ve solo lo suyo.
-- 3. mis_cumples(): los cumpleaños de quien comparte algún crédito contigo: Casa DARF (todos la ven),
--    empleados de tu misma empresa, y el equipo y elenco de tus obras. El admin ve a todos los que tienen crédito.
begin;

-- ──────── 1. Empresas ────────
create table if not exists empresas (
  id text primary key check (id ~ '^[a-z][a-z0-9_-]*$'),
  nombre text not null check (btrim(nombre) <> ''),
  orden int not null default 0
);
insert into empresas (id, nombre, orden) values ('productions', 'DARF Productions', 1), ('academy', 'DARF Academy', 2)
  on conflict (id) do nothing;
alter table empresas enable row level security;
drop policy if exists empresas_leer on empresas;
create policy empresas_leer on empresas for select using (true);
grant select on empresas to anon, authenticated;

alter table productions add column if not exists empresa text not null default 'productions' references empresas(id);
create index if not exists idx_productions_empresa on productions(empresa);

-- ──────── 2. Empleados y nómina ────────
insert into permissions (id, grupo, descripcion, orden) values
  ('casa.nomina', 'Casa DARF', 'Empleados de la empresa: puestos, contratos, sueldos, comisiones, bonos, adelantos y descuentos', 112)
  on conflict (id) do nothing;

create table if not exists empleados (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references empresas(id),
  user_id uuid not null references profiles(id) on delete restrict,
  puesto text not null check (btrim(puesto) <> '' and char_length(puesto) <= 120),
  area text check (area is null or char_length(area) <= 120),
  contrato text not null default 'nomina' check (contrato in ('nomina', 'honorarios', 'asimilados', 'proyecto', 'practicas', 'otro')),
  inicio date,
  fin date check (fin is null or inicio is null or fin >= inicio),
  sueldo numeric(12, 2) not null default 0 check (sueldo >= 0),
  periodicidad text not null default 'quincenal' check (periodicidad in ('semanal', 'quincenal', 'mensual')),
  comision_pct numeric(5, 2) check (comision_pct is null or comision_pct between 0 and 100),
  notas text check (notas is null or char_length(notas) <= 2000),
  activo boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (empresa, user_id)
);
create index if not exists idx_empleados_user on empleados(user_id);

create table if not exists empleado_movimientos (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references empleados(id) on delete cascade,
  tipo text not null check (tipo in ('sueldo', 'comision', 'bono', 'adelanto', 'descuento', 'reembolso')),
  monto numeric(12, 2) not null check (monto > 0),
  fecha date not null default ((now() at time zone 'America/Mexico_City')::date),
  concepto text check (concepto is null or char_length(concepto) <= 300),
  pagado boolean not null default false,
  pagado_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_empleado_mov on empleado_movimientos(empleado_id, fecha desc);

alter table empleados enable row level security;
alter table empleado_movimientos enable row level security;
drop policy if exists empleados_leer on empleados;
drop policy if exists empleados_nomina on empleados;
drop policy if exists empleado_mov_leer on empleado_movimientos;
drop policy if exists empleado_mov_nomina on empleado_movimientos;
create policy empleados_leer on empleados for select to authenticated using (user_id = auth.uid() or has_casa('casa.nomina'));
create policy empleados_nomina on empleados for all to authenticated using (has_casa('casa.nomina')) with check (has_casa('casa.nomina'));
create policy empleado_mov_leer on empleado_movimientos for select to authenticated
  using (has_casa('casa.nomina') or exists (select 1 from empleados e where e.id = empleado_id and e.user_id = auth.uid()));
create policy empleado_mov_nomina on empleado_movimientos for all to authenticated using (has_casa('casa.nomina')) with check (has_casa('casa.nomina'));
revoke all on empleados, empleado_movimientos from anon;
grant select, insert, update, delete on empleados, empleado_movimientos to authenticated;

do $$ declare t text; begin
  foreach t in array array['empleados', 'empleado_movimientos', 'empresas'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
end $$;

-- Cuentas dadas de alta como empleado (para el directorio de Personas).
create or replace function public.cuentas_empleados()
 returns table(user_id uuid, empresa text, puesto text)
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not (has_casa('casa.personas') or has_casa('casa.nomina')) then raise exception 'No autorizado.'; end if;
  return query select e.user_id, e.empresa, e.puesto from empleados e where e.activo;
end $function$;
revoke all on function public.cuentas_empleados() from public, anon;
grant execute on function public.cuentas_empleados() to authenticated;

-- ──────── 3. Cumpleaños de tu gente ────────
create or replace function public.mis_cumples()
 returns table(user_id uuid, nombre text, dia integer, mes integer, foto_path text, motivo text)
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare yo uuid := auth.uid(); admin boolean;
begin
  if yo is null then raise exception 'No autorizado.'; end if;
  admin := exists (select 1 from profiles where id = yo and rol = 'admin');
  return query
    with mis_obras as (
      select p.id as pid from productions p where admin and p.estado <> 'archivada'
      union
      select m.production_id from production_members m
       where m.user_id = yo and (m.role_id <> 'integrante' or is_active_member(m.production_id, yo))
      union
      select c.production_id from production_credits c join people pe on pe.id = c.person_id
       where pe.profile_id = yo and c.activo
    ),
    mis_empresas as (
      select e.empresa from empleados e where e.user_id = yo and e.activo
      union
      select x.id from empresas x where admin
    ),
    gente as (
      select cm.user_id as uid, 'Casa DARF'::text as motivo from casa_members cm
      union
      select e.user_id, x.nombre from empleados e join mis_empresas me on me.empresa = e.empresa join empresas x on x.id = e.empresa
       where e.activo
      union
      select m.user_id, p.nombre from production_members m join mis_obras o on o.pid = m.production_id join productions p on p.id = m.production_id
       where m.role_id <> 'integrante' or is_active_member(m.production_id, m.user_id)
      union
      select pe.profile_id, p.nombre from production_credits c join people pe on pe.id = c.person_id
        join mis_obras o on o.pid = c.production_id join productions p on p.id = c.production_id
       where c.activo and pe.profile_id is not null
    )
    select pr.id, pr.nombre, extract(day from pr.fecha_nacimiento)::int, extract(month from pr.fecha_nacimiento)::int,
           case when can_see_avatar(pr.id) then pr.foto_path end,
           string_agg(distinct g.motivo, ', ' order by g.motivo)
      from gente g join profiles pr on pr.id = g.uid
     where pr.fecha_nacimiento is not null and coalesce(btrim(pr.nombre), '') <> ''
     group by pr.id, pr.nombre, pr.fecha_nacimiento, pr.foto_path
     order by 4, 3, 2;
end $function$;
revoke all on function public.mis_cumples() from public, anon;
grant execute on function public.mis_cumples() to authenticated;

commit;

-- 0178: Calendario maestro y calendario del panel.
-- agenda_todo(): todo lo que pasa en DARF en un rango (ensayos, llamados, funciones, juntas, montajes, eventos,
-- audiciones, callbacks y showcases confirmados). Es interna: no se le da a nadie directo.
-- calendario_eventos(): la liga privada de "Mi calendario DARF"; a la cuenta maestra (admin) le da TODO.
-- panel_calendario(): el calendario del panel; cada quien ve lo de sus obras y lo de la empresa que maneja.
begin;

create or replace function public.agenda_todo(p_desde timestamptz, p_hasta timestamptz)
 returns table(uid text, tipo text, titulo text, inicia timestamptz, termina timestamptz, lugar text, detalle text, ruta text, production_id text)
 language sql stable security definer set search_path to 'public'
as $function$
  -- Ensayos y llamados.
  select 'ensayo-' || r.id, case when r.performance_id is not null or r.llamado_id is not null then 'llamado' else 'ensayo' end,
         r.titulo || ' · ' || p.nombre, r.inicia, r.termina, r.lugar, r.notas, '/panel/producciones/' || r.production_id || '/ensayos', r.production_id
    from rehearsals r join productions p on p.id = r.production_id
   where r.inicia between p_desde and p_hasta and r.estado <> 'cancelado'
  union all
  -- Funciones.
  select 'funcion-' || pf.id, 'funcion', 'Función: ' || p.nombre, pf.starts_at, pf.termina_at, coalesce(pf.venue, p.venue), null,
         '/panel/producciones/' || p.id, p.id
    from performances pf join productions p on p.id = pf.production_id
   where pf.starts_at between p_desde and p_hasta and pf.cancelada_at is null and p.estado <> 'archivada'
  union all
  -- Juntas, llamados, montajes (de una obra o generales).
  select 'junta-' || j.id, j.tipo, case j.tipo when 'junta' then 'Junta' when 'llamado' then 'Llamado' when 'montaje' then 'Montaje' else 'Reunión' end
         || ': ' || j.titulo || coalesce(' · ' || p.nombre, ''), j.inicia, j.termina, j.lugar, j.agenda,
         '/cuenta/equipo/' || coalesce(j.production_id, 'general'), j.production_id
    from team_meetings j left join productions p on p.id = j.production_id
   where j.inicia between p_desde and p_hasta
  union all
  -- Eventos (Club Fan y DARF).
  select 'evento-' || e.id, 'evento', 'Evento: ' || evento_nombre(e) || coalesce(' · ' || p.nombre, ''), evento_cuando(e), e.termina,
         case when e.tipo = 'en_linea' then 'En línea' else e.lugar end, null, '/panel/eventos#e-' || e.id, e.production_id
    from fan_encuentros e left join productions p on p.id = e.production_id
   where e.cancelado_at is null and evento_cuando(e) between p_desde and p_hasta
  union all
  -- Audiciones: el horario del equipo, o cada día de la primera a la última hora de los turnos.
  select 'audicion-equipo-' || j.id, 'audicion', 'Audición: ' || au.titulo || coalesce(' · ' || p.nombre, ''), j.inicia, j.termina,
         coalesce(j.lugar, au.sede), j.nota, '/panel/audiciones/' || au.id, au.production_id
    from audition_jornadas j join auditions au on au.id = j.audition_id left join productions p on p.id = au.production_id
   where j.inicia between p_desde and p_hasta and au.estado <> 'borrador' and not au.permanente
  union all
  select 'audicion-dia-' || au.id || '-' || d.dia, 'audicion', 'Audición: ' || au.titulo || coalesce(' · ' || p.nombre, ''), d.ini, d.fin,
         au.sede, 'Horario según los turnos de inscripción.', '/panel/audiciones/' || au.id, au.production_id
    from auditions au left join productions p on p.id = au.production_id
    cross join lateral (
      select (s.inicia at time zone 'America/Mexico_City')::date as dia, min(s.inicia) as ini,
             max(coalesce(s.termina, s.inicia + interval '30 minutes')) as fin
        from audition_slots s where s.audition_id = au.id group by 1) d
   where d.ini between p_desde and p_hasta and au.estado <> 'borrador' and not au.permanente
     and not exists (select 1 from audition_jornadas j where j.audition_id = au.id)
  union all
  select 'callback-' || au.id, 'audicion', 'Callback: ' || au.titulo || coalesce(' · ' || p.nombre, ''), au.callback_fecha, null,
         coalesce(au.callback_lugar, au.sede), null, '/panel/audiciones/' || au.id, au.production_id
    from auditions au left join productions p on p.id = au.production_id
   where au.callback_cuando = 'otra_fecha' and au.callback_fecha between p_desde and p_hasta and au.estado <> 'borrador' and not au.permanente
  union all
  -- Showcases confirmados (la solicitud trae fecha y el horario como texto).
  select 'showcase-' || s.id, 'showcase', 'Showcase: ' || coalesce(s.tipo_evento, s.plan_nombre, 'evento') || ' · ' || s.nombre,
         (s.fecha::timestamp + interval '12 hours') at time zone 'America/Mexico_City', null, s.lugar,
         nullif(concat_ws(' · ', 'Horario: ' || s.horario, s.personas || ' personas', s.plan_nombre), ''), '/panel/showcases', null::text
    from showcase_solicitudes s
   where s.estado = 'confirmada' and s.fecha is not null
     and (s.fecha::timestamp + interval '12 hours') at time zone 'America/Mexico_City' between p_desde and p_hasta
$function$;
revoke all on function public.agenda_todo(timestamptz, timestamptz) from public, anon, authenticated;

-- El calendario del panel: el admin ve todo; los demás, lo de las obras que ven y lo de la empresa que manejan.
create or replace function public.panel_calendario(p_desde timestamptz, p_hasta timestamptz)
 returns table(uid text, tipo text, titulo text, inicia timestamptz, termina timestamptz, lugar text, detalle text, ruta text, production_id text)
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null then raise exception 'No autorizado.'; end if;
  if p_hasta - p_desde > interval '120 days' then raise exception 'Rango demasiado grande.'; end if;
  return query
    select a.* from agenda_todo(p_desde, p_hasta) a
     where is_admin()
        or (a.production_id is not null and (has_perm(a.production_id, 'obra.ver') or has_casa('casa.producciones')))
        or (a.production_id is null and a.tipo = 'evento' and has_casa('casa.eventos'))
        or (a.production_id is null and a.tipo = 'audicion' and has_casa('casa.audiciones'))
        or (a.tipo = 'showcase' and has_casa('casa.showcases'))
        or (a.production_id is null and a.tipo in ('junta', 'llamado', 'montaje', 'otro') and es_casa(auth.uid()))
     order by a.inicia;
end $function$;
revoke all on function public.panel_calendario(timestamptz, timestamptz) from public, anon;
grant execute on function public.panel_calendario(timestamptz, timestamptz) to authenticated;

CREATE OR REPLACE FUNCTION public.calendario_eventos(p_token text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid; desde timestamptz := now() - interval '60 days'; hasta timestamptz := now() + interval '400 days';
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select user_id into uid from calendario_ligas where token = p_token;
  if uid is null then return null; end if;
  -- 0178: la cuenta maestra (admin) ve TODO lo de DARF: ensayos, llamados, funciones, juntas, eventos, audiciones,
  -- callbacks y showcases confirmados.
  if exists (select 1 from profiles where id = uid and rol = 'admin') then
    return json_build_object(
      'nombre', (select coalesce(nullif(btrim(nombre), ''), 'DARF') from profiles where id = uid),
      'eventos', coalesce((select json_agg(json_build_object('uid', a.uid, 'titulo', a.titulo, 'inicia', a.inicia, 'termina', a.termina,
                                                            'lugar', a.lugar, 'detalle', a.detalle, 'ruta', a.ruta) order by a.inicia)
                             from agenda_todo(desde, hasta) a), '[]'::json));
  end if;
  return json_build_object(
    'nombre', (select coalesce(nullif(btrim(nombre), ''), 'DARF') from profiles where id = uid),
    'eventos', coalesce((select json_agg(x order by x.inicia) from (
      -- Ensayos y llamados a los que está citada.
      select 'ensayo-' || r.id as uid, 'Ensayo: ' || r.titulo || ' · ' || p.nombre as titulo, r.inicia, r.termina, r.lugar,
             r.notas as detalle, '/cuenta/produccion/' || r.production_id as ruta
        from rehearsals r join productions p on p.id = r.production_id
       where r.inicia between desde and hasta and coalesce(r.estado, '') <> 'cancelado' and rehearsal_cites(r.id, uid)
      union all
      -- Funciones de las obras donde está (elenco o equipo).
      select 'funcion-' || pf.id, 'Función: ' || p.nombre, pf.starts_at, pf.termina_at, coalesce(pf.venue, p.venue),
             null, '/cuenta/produccion/' || p.id
        from performances pf join productions p on p.id = pf.production_id
       where pf.starts_at between desde and hasta and pf.cancelada_at is null and p.estado <> 'archivada'
         and (exists (select 1 from production_members m where m.production_id = p.id and m.user_id = uid and m.role_id = 'integrante')
              or es_equipo(p.id, uid))
      union all
      -- Funciones con boleto suyo (si no está ya como elenco o equipo de esa obra).
      select distinct on (o.performance_id) 'orden-' || o.order_code, p.nombre || ' · DARF Productions', pf.starts_at, pf.termina_at,
             coalesce(pf.venue, p.venue), 'Orden ' || o.order_code || '. Tus boletos con QR están en Mi cuenta.', '/cuenta'
        from orders o join performances pf on pf.id = o.performance_id join productions p on p.id = pf.production_id
       where o.buyer_user_id = uid and o.status = 'aprobado' and pf.starts_at between desde and hasta and pf.cancelada_at is null
         and not exists (select 1 from production_members m where m.production_id = p.id and m.user_id = uid and m.role_id = 'integrante')
         and not es_equipo(p.id, uid)
      union all
      -- Eventos del Club Fan con su lugar u orden aprobada.
      select 'evento-' || e.id, evento_nombre(e), evento_cuando(e), e.termina, case when e.tipo = 'en_linea' then 'En línea' else e.lugar end,
             null, '/cuenta/eventos'
        from fan_encuentros e
       where e.cancelado_at is null and evento_cuando(e) between desde and hasta
         and (exists (select 1 from fan_encuentro_lugares l where l.encuentro_id = e.id and l.user_id = uid)
              or exists (select 1 from evento_ordenes x where x.encuentro_id = e.id and x.user_id = uid and x.status = 'aprobado'))
      union all
      -- Su turno de audición (con hora de fin si el horario la tiene, 0140).
      select 'audicion-' || a.id, 'Audición: ' || au.titulo, s.inicia, s.termina, coalesce(s.sala, au.sede),
             null, '/cuenta'
        from audition_applications a join auditions au on au.id = a.audition_id join audition_slots s on s.id = a.slot_id
       where a.user_id = uid and a.estado not in ('cancelado', 'no_cumple') and s.inicia between desde and hasta
      union all
      -- 0158: su callback, si lo llamaron y es en otra fecha.
      select 'callback-' || a.id, 'Callback: ' || au.titulo, au.callback_fecha, null, coalesce(au.callback_lugar, au.sede),
             null, '/cuenta'
        from audition_applications a join auditions au on au.id = a.audition_id
       where a.user_id = uid and a.ronda >= 2 and a.estado not in ('cancelado', 'no_cumple')
         and au.callback_cuando = 'otra_fecha' and au.callback_fecha between desde and hasta
      union all
      -- 0158: audiciones donde está en el equipo (juez, host, recepción o quien las gestiona): su horario del equipo; si no
      -- se configuró, cada día de la primera a la última hora de los horarios.
      select 'audicion-equipo-' || j.id, 'Audición (equipo): ' || au.titulo || ' · ' || p.nombre, j.inicia, j.termina,
             coalesce(j.lugar, au.sede), j.nota, '/panel/audiciones/' || au.id
        from audition_jornadas j join auditions au on au.id = j.audition_id join productions p on p.id = au.production_id
       where j.inicia between desde and hasta and au.estado <> 'borrador' and not au.permanente and audition_es_del_equipo(au.id, uid)
      union all
      select 'audicion-dia-' || au.id || '-' || d.dia, 'Audición (equipo): ' || au.titulo || ' · ' || p.nombre, d.ini, d.fin,
             au.sede, 'Horario según los turnos de inscripción.', '/panel/audiciones/' || au.id
        from auditions au join productions p on p.id = au.production_id
        cross join lateral (
          select (s.inicia at time zone 'America/Mexico_City')::date as dia, min(s.inicia) as ini,
                 max(coalesce(s.termina, s.inicia + interval '30 minutes')) as fin
            from audition_slots s where s.audition_id = au.id group by 1) d
       where d.ini between desde and hasta and au.estado <> 'borrador' and not au.permanente
         and not exists (select 1 from audition_jornadas j where j.audition_id = au.id)
         and audition_es_del_equipo(au.id, uid)
      union all
      select 'callback-equipo-' || au.id, 'Callback (equipo): ' || au.titulo || ' · ' || p.nombre, au.callback_fecha, null,
             coalesce(au.callback_lugar, au.sede), null, '/panel/audiciones/' || au.id
        from auditions au join productions p on p.id = au.production_id
       where au.callback_cuando = 'otra_fecha' and au.callback_fecha between desde and hasta and au.estado <> 'borrador'
         and not au.permanente and audition_es_del_equipo(au.id, uid)
    ) x), '[]'::json));
end $function$;

commit;
