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
