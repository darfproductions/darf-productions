-- 0198: "Para quién" en Mi equipo (juntas, llamados, avisos y archivos) incluye al elenco.
-- Diego 2026-12-17: Todos (equipo + elenco) | Por equipos | Por rol | Por persona.
--
-- audiencia 'equipos': las etiquetas van en la columna roles (así todas las funciones que ya
-- reciben (audiencia, roles, personas) siguen funcionando sin cambiar firmas):
--   'produccion'            → equipo de producción (dirección general, producción, staff, crew)
--   'creativo'              → equipo creativo (dirección, maestros, asistentes)
--   'elenco'                → todo el elenco
--   'elenco:protagonistas' / 'elenco:reparto' / 'elenco:ensamble' → un grupo del elenco
-- 'todos' ahora es equipo + elenco (no había filas 'todos' de obra al aplicar esto).
begin;

alter table team_meetings      drop constraint if exists team_meetings_audiencia_check;
alter table team_announcements drop constraint if exists team_announcements_audiencia_check;
alter table team_materials     drop constraint if exists team_materials_audiencia_check;
alter table team_meetings      add constraint team_meetings_audiencia_check      check (audiencia in ('todos', 'roles', 'personas', 'equipos'));
alter table team_announcements add constraint team_announcements_audiencia_check check (audiencia in ('todos', 'roles', 'personas', 'equipos'));
alter table team_materials     add constraint team_materials_audiencia_check     check (audiencia in ('todos', 'roles', 'personas', 'equipos'));
alter table team_meetings      drop constraint if exists team_meetings_equipos_check;
alter table team_meetings      add constraint team_meetings_equipos_check      check (audiencia <> 'equipos' or cardinality(roles) > 0);
alter table team_announcements drop constraint if exists team_announcements_equipos_check;
alter table team_announcements add constraint team_announcements_equipos_check check (audiencia <> 'equipos' or cardinality(roles) > 0);
alter table team_materials     drop constraint if exists team_materials_equipos_check;
alter table team_materials     add constraint team_materials_equipos_check     check (audiencia <> 'equipos' or cardinality(roles) > 0);

-- ¿Es del elenco de la obra? (integrante con cuenta)
create or replace function public.es_elenco(pid text, uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select pid is not null and exists (select 1 from production_members m
                                      where m.production_id = pid and m.user_id = uid and m.role_id = 'integrante')
$$;

-- Grupo del elenco de una persona: protagonistas, reparto o ensamble (null si no tiene crédito).
create or replace function public.elenco_grupo(pid text, uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when bool_or(c.tipo = 'reparto' and exists (select 1 from credit_characters cc join production_characters ch on ch.id = cc.character_id
                                                  where cc.credit_id = c.id and ch.categoria = 'protagonista')) then 'protagonistas'
    when bool_or(c.tipo = 'reparto') then 'reparto'
    when bool_or(c.tipo = 'ensamble') then 'ensamble'
  end
  from production_credits c join people pe on pe.id = c.person_id
  where c.production_id = pid and pe.profile_id = uid and c.tipo in ('reparto', 'ensamble')
$$;

-- Etiquetas de equipo de una persona en la obra.
create or replace function public.team_equipos(pid text, uid uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (select 1 from production_members m join panel_roles r on r.id = m.role_id
                       where m.production_id = pid and m.user_id = uid
                         and m.role_id not in ('integrante', 'direccion_general_darf')
                         and r.categoria in ('direccion_general', 'produccion', 'staff', 'crew')) then 'produccion' end,
    case when exists (select 1 from production_members m join panel_roles r on r.id = m.role_id
                       where m.production_id = pid and m.user_id = uid and r.categoria = 'direccion') then 'creativo' end,
    case when es_elenco(pid, uid) then 'elenco' end,
    case when es_elenco(pid, uid) then 'elenco:' || elenco_grupo(pid, uid) end
  ], null)
$$;

create or replace function public.team_audience_includes(pid text, uid uuid, aud text, roles text[], personas uuid[])
returns boolean language sql stable security definer set search_path = public as $$
  select (is_team(pid, uid) or es_elenco(pid, uid)) and (
    aud = 'todos'
    or (aud = 'roles' and roles && team_member_roles(pid, uid))
    or (aud = 'personas' and uid = any(personas))
    or (aud = 'equipos' and roles && team_equipos(pid, uid)))
$$;

-- Destinatarios de notificaciones: además del equipo, el elenco al que le toca.
create or replace function public.team_recipients(pid text, aud text, roles text[], personas uuid[])
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select m.user_id as x from production_members m join productions p on p.id = m.production_id
     where m.role_id not in ('direccion_general_darf') and (m.production_id = pid or (pid is null and p.estado <> 'archivada'))
       and team_audience_includes(pid, m.user_id, aud, roles, personas)
    union
    select pr.id from profiles pr where pid is null and ((pr.rol in ('staff', 'admin') and not es_cuenta_empresa(pr.id)) or exists (select 1 from casa_members cm where cm.user_id = pr.id))
       and team_audience_includes(pid, pr.id, aud, roles, personas)
    union
    select unnest(case when pid is null then admin_ids() else users_with_perm(pid, 'equipo.gestionar') end)
  ) s
$$;

-- Mi equipo: el elenco también ve su obra (rol "Elenco") para leer llamados, avisos y archivos.
create or replace function public.my_team_productions()
returns table(production_id text, nombre text, roles text[]) language sql stable security definer set search_path = public as $$
  select p.id, p.nombre,
         case when cardinality(team_member_roles(p.id, auth.uid())) > 0
              then array(select r.nombre from panel_roles r where r.id = any(team_member_roles(p.id, auth.uid())) order by r.orden)
              else array['Elenco'] end
    from productions p
   where p.estado <> 'archivada' and (cardinality(team_member_roles(p.id, auth.uid())) > 0 or es_elenco(p.id, auth.uid()))
  union all
  select null, 'DARF (general)', '{}'::text[] where is_team(null, auth.uid())
  order by 1 nulls first, 2
$$;

-- Para elegir "Por persona": equipo y elenco, con su equipo y grupo.
create or replace function public.team_destinatarios(pid text)
returns table(user_id uuid, nombre text, equipo text, grupo text, role_ids text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_team(pid, auth.uid()) or team_can_manage(pid)) then raise exception 'No autorizado'; end if;
  return query
    with gente as (
      select distinct m.user_id as uid from production_members m join productions p on p.id = m.production_id
       where m.role_id <> 'direccion_general_darf' and (m.production_id = pid or (pid is null and p.estado <> 'archivada'))
      union
      select pr.id from profiles pr where pid is null and pr.rol in ('staff', 'admin')
    ), eq as (
      select g.uid, team_equipos(pid, g.uid) as e from gente g
    )
    select eq.uid, coalesce(nullif(btrim(pr.nombre), ''), 'Equipo'),
           case when 'produccion' = any(eq.e) then 'produccion' when 'creativo' = any(eq.e) then 'creativo'
                when 'elenco' = any(eq.e) then 'elenco' else 'produccion' end,
           case when 'creativo' = any(eq.e) or 'produccion' = any(eq.e) then null else elenco_grupo(pid, eq.uid) end,
           team_member_roles(pid, eq.uid)
      from eq left join profiles pr on pr.id = eq.uid
     where (pid is null and is_team(null, eq.uid))
        or (pid is not null and (cardinality(team_member_roles(pid, eq.uid)) > 0 or 'elenco' = any(eq.e)))
     order by 3, 4 nulls first, 2;
end $$;

revoke all on function public.es_elenco(text, uuid), public.elenco_grupo(text, uuid), public.team_equipos(text, uuid), public.team_destinatarios(text) from public, anon;
grant execute on function public.es_elenco(text, uuid), public.elenco_grupo(text, uuid), public.team_equipos(text, uuid), public.team_destinatarios(text) to authenticated;

commit;
