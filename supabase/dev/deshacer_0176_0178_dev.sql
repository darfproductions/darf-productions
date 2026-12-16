-- DARF 2.0 — SOLO PARA "DARF 2.0 DEV". Deshace 0178, 0177 y 0176.
-- OJO: borra los empleados y sus movimientos de nómina, y la empresa de cada obra (todas vuelven a ser solo DARF
-- Productions). Úsalo solo si estas migraciones dieron problemas.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
begin;
-- 0178
drop function if exists public.panel_calendario(timestamptz, timestamptz);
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
drop function if exists public.agenda_todo(timestamptz, timestamptz);
-- 0177
drop function if exists public.mis_cumples();
drop function if exists public.cuentas_empleados();
drop table if exists empleado_movimientos;
drop table if exists empleados;
delete from role_permissions where permission_id = 'casa.nomina';
delete from permissions where id = 'casa.nomina';
alter table productions drop column if exists empresa;
drop table if exists empresas;
-- 0176
drop function if exists public.cuentas_en_equipos();
drop function if exists public.people_directory(text);
CREATE OR REPLACE FUNCTION public.people_directory(q text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, profile_id uuid, nombre text, email text, obras text[], creditos integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not has_casa('casa.personas') then raise exception 'Solo el Director.'; end if;
  return query
    select pe.id, pe.profile_id, pe.nombre, u.email::text,
           coalesce((select array_agg(distinct p.nombre) from production_credits c join productions p on p.id = c.production_id where c.person_id = pe.id), '{}'),
           (select count(*)::int from production_credits c where c.person_id = pe.id)
      from people pe left join auth.users u on u.id = pe.profile_id
     where q is null or btrim(q) = '' or unaccent_lower(pe.nombre) like '%' || unaccent_lower(btrim(q)) || '%'
     order by unaccent_lower(pe.nombre)
     limit 300;
end $function$;
revoke execute on function public.people_directory(text) from public, anon;
grant execute on function public.people_directory(text) to authenticated;
commit;
