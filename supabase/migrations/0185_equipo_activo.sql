-- 0185 (Diego 2026-12-15): el Directorio muestra a cada quien en la lista de lo que hace AHORA, en obras vigentes.
--   * Elenco: reparto o ensamble en una obra vigente, o integrante activo de una obra vigente.
--   * Producción, staff y maestros: creativo, producción, crew o técnico en una obra vigente, o con un puesto de equipo.
--   * Quien hace las dos cosas sale en las dos. Casa DARF y empleados de la empresa siguen igual.
--   * Inactivos: quienes estuvieron en alguna obra pero ahora no están en nada. Si entran a una obra nueva (aunque sea
--     un proyecto en borrador), salen solos en la lista de lo que hacen.
-- Los créditos no se tocan: Adri sigue con su crédito de elenco en Mamma Mia aunque hoy solo salga como equipo de Showman.
-- Obra vigente = no concluida y no archivada; un crédito marcado como inactivo (dejó la obra) no cuenta. No se borra ni se cambia nada: se calcula.
-- Precede: 0184.

drop function if exists directorio_equipo_activo();

create or replace function directorio_activos()
returns table(person_id uuid, user_id uuid, tipo text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_casa('casa.personas') then raise exception 'Solo el Director.'; end if;
  return query
    with vig as (select id from productions where not concluded and estado <> 'archivada')
    select c.person_id, pe.profile_id,
           case when c.tipo in ('reparto', 'ensamble') then 'elenco' else 'equipo' end
      from production_credits c join vig on vig.id = c.production_id join people pe on pe.id = c.person_id
     where c.activo and c.tipo in ('creativo', 'produccion', 'crew', 'tecnico', 'reparto', 'ensamble')
    union
    select pe.id, m.user_id, case when m.role_id = 'integrante' then 'elenco' else 'equipo' end
      from production_members m join vig on vig.id = m.production_id left join people pe on pe.profile_id = m.user_id
     where m.role_id <> 'integrante' or is_active_member(m.production_id, m.user_id);
end $$;
revoke all on function directorio_activos() from public, anon;
grant execute on function directorio_activos() to authenticated;
