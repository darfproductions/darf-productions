-- DARF 2.0 — 0196: widget "Asistencia del grupo" de la app (Diego 2026-12-17).
--   asistencia_semana(): para maestros y coordinadores, por obra (grupo) la asistencia de los ensayos/clases de los
--   últimos 7 días y hoy (hora de México), y cuántos integrantes llevan 2 o más faltas en las últimas 4 semanas.
--   Solo lee. Entra una obra si la persona puede pasar lista ahí (ensayos.gestionar) o es encargada de alguna sesión.
begin;

create or replace function asistencia_semana() returns jsonb
language sql stable security definer set search_path = public as $$
  with hoy as (select (now() at time zone 'America/Mexico_City')::date d),
  ses as (
    select r.*, (r.inicia at time zone 'America/Mexico_City')::date as dia
      from rehearsals r, hoy
     where r.estado = 'programado' and not r.sin_asistencia and r.inicia <= now()
       and (r.inicia at time zone 'America/Mexico_City')::date between hoy.d - 7 and hoy.d
       and (has_perm(r.production_id, 'ensayos.gestionar') or auth.uid() = any(r.encargados))
  ),
  cuenta as (
    select s.production_id, s.id, s.titulo, s.inicia,
           (select count(*) from unnest(_citados(rr)) u(uid)
             where exists (select 1 from production_members m where m.production_id = s.production_id and m.user_id = u.uid and m.role_id = 'integrante')) as total,
           (select count(*) from rehearsal_attendance a where a.rehearsal_id = s.id and a.estado in ('presente', 'retardo')) as presentes,
           (select count(*) from rehearsal_attendance a where a.rehearsal_id = s.id and a.estado = 'falta') as ausentes,
           (select count(*) from rehearsal_attendance a where a.rehearsal_id = s.id and a.estado = 'justificada') as justificados
      from ses s join rehearsals rr on rr.id = s.id
  ),
  riesgo as (
    select r.production_id, count(*) as n from (
      select r.production_id, a.user_id
        from rehearsals r join rehearsal_attendance a on a.rehearsal_id = r.id
       where a.estado = 'falta' and r.estado = 'programado' and r.inicia >= now() - interval '28 days'
         and r.production_id in (select production_id from ses)
       group by r.production_id, a.user_id having count(*) >= 2) r
     group by r.production_id
  )
  select coalesce(jsonb_agg(g order by g->>'obra'), '[]'::jsonb) from (
    select jsonb_build_object(
      'production_id', p.id,
      'obra', p.nombre,
      'grupo', p.nombre,
      'sesiones', (select jsonb_agg(jsonb_build_object(
                      'rehearsal_id', c.id, 'titulo', c.titulo, 'fecha', c.inicia,
                      'presentes', c.presentes, 'ausentes', c.ausentes, 'justificados', c.justificados,
                      'sin_marcar', greatest(c.total - c.presentes - c.ausentes - c.justificados, 0), 'total', c.total)
                    order by c.inicia)
                     from cuenta c where c.production_id = p.id),
      'por_alumno_en_riesgo', coalesce((select n from riesgo where riesgo.production_id = p.id), 0)) g
      from productions p where p.id in (select production_id from ses)
  ) x
$$;
revoke all on function asistencia_semana() from public, anon;
grant execute on function asistencia_semana() to authenticated;

commit;
