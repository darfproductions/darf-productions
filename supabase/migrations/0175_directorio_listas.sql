-- 0175: Personas en listas (Casa DARF, equipos de producción, elenco, todas las cuentas).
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
