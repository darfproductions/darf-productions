-- 0186 (Diego 2026-12-15): honorarios y nómina.
--   * Mis honorarios mostraba lo que la base deja ver: a las cabezas, la base les deja ver los pagos de TODOS, así que
--     su "Mis honorarios" iba a mezclar pagos ajenos en cuanto hubiera. mis_personas() da las fichas de quien entra para
--     filtrar solo lo suyo.
--   * Mis honorarios también aparece para quien está en Casa DARF o es empleado de la empresa (su parte de Casa DARF
--     llega en los cierres y su sueldo en Mi trabajo en DARF).
--   * darf_pagos_resumen(año): para las cabezas (directivos de Casa DARF y el admin), lo que pagó DARF a cada persona en
--     el año: honorarios de cada mes, cierres de temporada y nómina, y lo que falta por pagar. Por persona y por mes.
-- Precede: 0185.

create or replace function mis_personas() returns setof uuid
language sql stable security definer set search_path = public as $$
  select pe.id from people pe where auth.uid() is not null and hon_es_mi_persona(pe.id)
$$;
revoke all on function mis_personas() from public, anon;
grant execute on function mis_personas() to authenticated;

create or replace function mis_honorarios_aplica() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    exists (select 1 from production_credits c join people pe on pe.id = c.person_id join productions p on p.id = c.production_id
             where pe.profile_id = auth.uid()
               and (c.tipo = 'creativo' or (c.tipo in ('reparto', 'ensamble') and coalesce(p.tipo, 'profesional') = 'profesional')))
    or exists (select 1 from hon_mes_personas x where hon_es_mi_persona(x.person_id))
    or exists (select 1 from hon_cierre_personas x where hon_es_mi_persona(x.person_id))
    or exists (select 1 from hon_asignaciones a where hon_es_mi_persona(a.person_id))
    or exists (select 1 from casa_members m where m.user_id = auth.uid())
    or exists (select 1 from empleados e where e.user_id = auth.uid() and e.activo))
$$;

create or replace function darf_pagos_resumen(p_anio int) returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not hon_cabeza() then raise exception 'Solo las cabezas de DARF.'; end if;
  if p_anio is null or p_anio not between 2020 and 2100 then raise exception 'Año no válido.'; end if;
  with mov as (
    -- Honorarios de cada mes (por el mes que se pagó como honorario).
    select coalesce(pe.profile_id::text, 'p:' || x.person_id) as quien, coalesce(nullif(btrim(pe.nombre), ''), x.nombre) as nombre,
           to_char(x.periodo, 'YYYY-MM') as mes, 'honorarios' as tipo, x.pago as monto, x.pagado_at is not null as pagado
      from hon_mes_personas x left join people pe on pe.id = x.person_id
     where extract(year from x.periodo) = p_anio
    union all
    -- Cierres de temporada (por el mes en que se cerraron; aquí entra la parte de Casa DARF).
    select coalesce(pe.profile_id::text, 'p:' || x.person_id), coalesce(nullif(btrim(pe.nombre), ''), x.nombre),
           to_char(coalesce(c.cerrado_at, c.created_at) at time zone 'America/Mexico_City', 'YYYY-MM'), 'cierres', x.pago, x.pagado_at is not null
      from hon_cierre_personas x join hon_cierres c on c.id = x.cierre_id left join people pe on pe.id = x.person_id
     where extract(year from coalesce(c.cerrado_at, c.created_at) at time zone 'America/Mexico_City') = p_anio
    union all
    -- Nómina de la empresa (los descuentos restan).
    select e.user_id::text, coalesce(nullif(btrim(pr.nombre), ''), 'Empleado'), to_char(m.fecha, 'YYYY-MM'), 'nomina',
           case when m.tipo = 'descuento' then -m.monto else m.monto end, m.pagado
      from empleado_movimientos m join empleados e on e.id = m.empleado_id left join profiles pr on pr.id = e.user_id
     where extract(year from m.fecha) = p_anio
  ), sum_p as (
    select quien, min(nombre) as nombre,
           coalesce(sum(monto) filter (where pagado and tipo = 'honorarios'), 0) as honorarios,
           coalesce(sum(monto) filter (where pagado and tipo = 'cierres'), 0) as cierres,
           coalesce(sum(monto) filter (where pagado and tipo = 'nomina'), 0) as nomina,
           coalesce(sum(monto) filter (where not pagado), 0) as por_pagar
      from mov group by quien
  ), sum_m as (
    select mes,
           coalesce(sum(monto) filter (where pagado and tipo = 'honorarios'), 0) as honorarios,
           coalesce(sum(monto) filter (where pagado and tipo = 'cierres'), 0) as cierres,
           coalesce(sum(monto) filter (where pagado and tipo = 'nomina'), 0) as nomina,
           coalesce(sum(monto) filter (where not pagado), 0) as por_pagar
      from mov group by mes
  )
  select json_build_object(
    'anio', p_anio,
    'personas', coalesce((select json_agg(json_build_object('nombre', nombre, 'honorarios', honorarios, 'cierres', cierres, 'nomina', nomina,
                    'pagado', honorarios + cierres + nomina, 'por_pagar', por_pagar) order by honorarios + cierres + nomina desc, nombre) from sum_p), '[]'),
    'meses', coalesce((select json_agg(json_build_object('mes', mes, 'honorarios', honorarios, 'cierres', cierres, 'nomina', nomina,
                    'pagado', honorarios + cierres + nomina, 'por_pagar', por_pagar) order by mes) from sum_m), '[]')
  ) into r;
  return r;
end $$;
revoke all on function darf_pagos_resumen(int) from public, anon;
grant execute on function darf_pagos_resumen(int) to authenticated;
