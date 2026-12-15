-- 0184 (Diego 2026-12-15): en el Directorio, la lista "Casa DARF" salía en 0 para quien entra con el permiso de
-- Directorio (casa.personas) sin ser el admin general: casa_lista solo respondía al admin y el panel ni la pedía.
-- Ahora también responde a quien tiene casa.personas (ya ve a todas las personas y sus correos en el Directorio).
-- Mismo cuerpo que antes; solo cambia el permiso.
-- Precede: 0183.

create or replace function casa_lista()
returns table(user_id uuid, nombre text, email text, roles text[], desde date, cargo text, orden integer, directivo boolean, descripcion text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_admin() or has_casa('casa.personas')) then raise exception 'No autorizado'; end if;
  return query
    select m.user_id, coalesce(nullif(btrim(p.nombre), ''), split_part(u.email::text, '@', 1)), u.email::text,
           array_agg(m.role_id order by r.orden), min(m.desde), c.cargo, coalesce(c.orden, 1000), coalesce(c.directivo, false), c.descripcion
      from casa_members m join profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
      join panel_roles r on r.id = m.role_id
      left join casa_cargos c on c.user_id = m.user_id
     group by m.user_id, p.nombre, u.email, c.cargo, c.orden, c.directivo, c.descripcion
     order by coalesce(c.directivo, false) desc, coalesce(c.orden, 1000), min(r.orden), 2;
end $$;
