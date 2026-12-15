-- 0185 (Diego 2026-12-15): ex trabajadores en el Directorio. Quien fue del equipo (creativo, producción, crew, técnico o
-- con un puesto de equipo en una obra) y ya no está en ninguna obra vigente pasa a "Ex trabajadores (inactivos)":
-- deja de salir en "Producción, staff y maestros" y tampoco cae en "Demás cuentas". Si entra a una obra nueva
-- (aunque sea un proyecto en borrador) vuelve a estar activo solo. No se borra ni se cambia nada: se calcula.
-- Obra vigente = no concluida y no archivada.
-- Precede: 0184.

create or replace function directorio_equipo_activo()
returns table(person_id uuid, user_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_casa('casa.personas') then raise exception 'Solo el Director.'; end if;
  return query
    select c.person_id, pe.profile_id
      from production_credits c join productions p on p.id = c.production_id join people pe on pe.id = c.person_id
     where c.tipo in ('creativo', 'produccion', 'crew', 'tecnico') and not p.concluded and p.estado <> 'archivada'
    union
    select pe.id, m.user_id
      from production_members m join productions p on p.id = m.production_id left join people pe on pe.profile_id = m.user_id
     where m.role_id <> 'integrante' and not p.concluded and p.estado <> 'archivada';
end $$;
revoke all on function directorio_equipo_activo() from public, anon;
grant execute on function directorio_equipo_activo() to authenticated;
