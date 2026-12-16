-- 0190 (Diego 2026-12-15): credencial de DARF Academy, separada de la de DARF Productions.
--   * Quien es alumno de una obra de Academy (integrante, o crédito de reparto o ensamble) tiene su credencial de
--     alumno de DARF Academy: diseño del kit, su grupo (Young/Adult) y su obra.
--   * Es el mismo QR personal de su credencial de DARF (badges), para que la puerta y los ensayos lo lean igual.
--   * Ser alumno de Academy ya no da el gafete de equipo de DARF Productions: con solo obras de Academy, su credencial
--     de Productions queda como cuenta o Club Fan. El equipo de las obras de Academy (maestros, producción, crew,
--     staff) sigue con su gafete de equipo. Quien está en las dos tiene las dos credenciales.
-- Precede: 0189. No borra datos.

begin;

-- Gafete de DARF Productions: igual que antes, sin contar a los alumnos de las obras de Academy.
create or replace function badge_papel(uid uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare rol_app text; v_cargo text; v_nivel int; v_papel text; v_casa text; v_desde int;
begin
  select rol into rol_app from profiles where id = uid;
  -- Casa DARF: su cargo (0144) o su puesto (CEO, CFO…); si no tiene, su cargo en Nosotros (el admin: Dirección DARF).
  if rol_app = 'admin' or exists (select 1 from casa_members where user_id = uid) then
    select tm.cargo into v_cargo
      from team_members tm join people pe on pe.id = tm.person_id
     where pe.profile_id = uid order by tm.orden, tm.created_at limit 1;
    select coalesce((select c.cargo from casa_cargos c where c.user_id = uid),
                    (select r.nombre from casa_members m join panel_roles r on r.id = m.role_id where m.user_id = uid order by r.orden limit 1))
      into v_casa;
    select extract(year from coalesce(min(m.desde), (select created_at from profiles where id = uid)::date))::int into v_desde
      from casa_members m where m.user_id = uid;
    return json_build_object('franja', 'casa', 'papel', coalesce(v_casa, v_cargo, 'Dirección DARF'), 'casa_desde', v_desde);
  end if;

  -- Niveles: 1 dirección general · 2 producción · 3 dirección · 4 elenco · 5 crew · 6 staff.
  select x.nivel, x.papel into v_nivel, v_papel from (
    select case when m.role_id = 'integrante' then 4
                else case r.categoria when 'direccion_general' then 1 when 'produccion' then 2 when 'direccion' then 3 when 'crew' then 5 else 6 end end as nivel,
           case when m.role_id = 'integrante' then 'Elenco' else r.nombre end as papel,
           r.orden as sub, p.concluded, p.created_at
      from production_members m
      join panel_roles r on r.id = m.role_id
      join productions p on p.id = m.production_id
     where m.user_id = uid
       and not (m.role_id = 'integrante' and p.empresa = 'academy')   -- 0190: los alumnos de Academy van aparte
    union all
    select case c.tipo when 'produccion' then 2 when 'creativo' then 3 when 'reparto' then 4 when 'ensamble' then 4 when 'staff' then 6 else 5 end,
           case when c.tipo in ('reparto', 'ensamble') then 'Elenco' when c.tipo = 'staff' then 'Staff' else coalesce(nullif(btrim(c.papel), ''), 'Equipo') end,
           c.orden, p.concluded, p.created_at
      from production_credits c
      join people pe on pe.id = c.person_id
      join productions p on p.id = c.production_id
     where pe.profile_id = uid and c.activo
       and not (c.tipo in ('reparto', 'ensamble') and p.empresa = 'academy')   -- 0190
  ) x
  order by x.nivel, x.concluded, x.created_at desc, x.sub
  limit 1;

  -- Staff general de DARF: al menos Staff.
  if rol_app = 'staff' and (v_nivel is null or v_nivel > 6) then
    return json_build_object('franja', 'staff', 'papel', 'Staff DARF');
  end if;
  if v_nivel is null then return null; end if;
  return json_build_object('franja', case v_nivel when 1 then 'direccion_general' when 2 then 'produccion' when 3 then 'direccion' when 6 then 'staff' else 'crew' end, 'papel', v_papel);
end $$;

-- Credencial de alumno de DARF Academy de una persona (null si no es alumno de ninguna obra vigente de Academy).
-- Su obra: la más reciente que no ha concluido (o la última, si ya concluyeron todas).
create or replace function credencial_academy_de(uid uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare b badges; o record;
begin
  select * into b from badges where user_id = uid;
  if not found then return null; end if;
  select p.id, p.nombre, p.academy_grupo, p.concluded, min(x.desde) as desde into o
    from (
      select m.production_id as pid, m.created_at::date as desde from production_members m
       where m.user_id = uid and m.role_id = 'integrante'
      union all
      select c.production_id, null::date from production_credits c join people pe on pe.id = c.person_id
       where pe.profile_id = uid and c.activo and c.tipo in ('reparto', 'ensamble')
    ) x
    join productions p on p.id = x.pid
   where p.empresa = 'academy' and p.estado <> 'cancelada'
   group by p.id, p.nombre, p.academy_grupo, p.concluded, p.created_at
   order by p.concluded, p.created_at desc
   limit 1;
  if o.id is null then return null; end if;
  return json_build_object(
    'token', b.token, 'codigo', b.codigo, 'obra_id', o.id, 'obra', o.nombre, 'grupo', o.academy_grupo,
    'anio', extract(year from coalesce(o.desde, current_date))::int);
end $$;
revoke all on function credencial_academy_de(uuid) from public, anon, authenticated;

-- La mía (crea el QR personal la primera vez, como credencial_mia).
create or replace function credencial_academy_mia() returns json
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or es_cuenta_empresa(auth.uid()) then return null; end if;
  if not exists (select 1 from badges where user_id = auth.uid()) then
    insert into badges (user_id, token, codigo) values (auth.uid(), badge_nuevo_token(), badge_nuevo_codigo());
  end if;
  return credencial_academy_de(auth.uid());
end $$;
revoke all on function credencial_academy_mia() from public, anon;
grant execute on function credencial_academy_mia() to authenticated;

commit;
