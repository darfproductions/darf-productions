-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0172: barras de progreso de venta por función y por zona. Solo agrega una función de lectura.
-- Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
-- 0172 · Progreso de venta por función y por zona (Diego 2026-12-13).
--   Para ver cómo va la venta: una barra por función (de 0 a la capacidad) con dos colores, los pagados y luego los
--   apartados; al tocarla, una barra igual por zona (VIP, Preferente…). Solo lectura.
--   * Capacidad: la misma de performance_capacity (asientos activos de la obra + cupo de las zonas de entrada general).
--   * Pagados: boletos activos de órdenes aprobadas (incluye cortesías). Apartados: boletos activos de órdenes
--     pendientes. Bloqueados: asientos bloqueados en esa función sin boleto (venta física apartada, cortesías
--     guardadas…), para que "quedan" no cuente lugares que no se pueden vender.
--   La zona de un boleto con asiento es la del asiento; la de entrada general, la de su boleto.
begin;

create or replace function ventas_progreso(pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (has_perm(pid, 'ventas.ver') or has_perm(pid, 'ventas.operar') or has_perm(pid, 'reportes.ver')) then
    raise exception 'No autorizado';
  end if;
  return (
    with funciones as (
      select pf.id, pf.starts_at, pf.cancelada_at is not null as cancelada, pf.on_sale
        from performances pf where pf.production_id = pid
    ),
    -- Zonas con asientos: los asientos activos de la obra (iguales en todas sus funciones).
    cap_asientos as (
      select f.id as performance_id, s.price_category_id as zona, count(*)::int as capacidad
        from funciones f cross join seats s
       where s.production_id = pid and s.is_active
       group by f.id, s.price_category_id
    ),
    -- Zonas de entrada general: su cupo en esa función.
    cap_general as (
      select ppc.performance_id, pc.id as zona, coalesce(ppc.cupo, pc.cupo)::int as capacidad
        from performance_price_categories ppc
        join price_categories pc on pc.id = ppc.price_category_id
        join funciones f on f.id = ppc.performance_id
       where pc.cupo is not null and pc.is_active
    ),
    capacidad as (
      select performance_id, zona, sum(capacidad)::int as capacidad
        from (select * from cap_asientos union all select * from cap_general) x
       group by performance_id, zona
    ),
    boletos as (
      select t.performance_id, case when t.seat_id is not null then s.price_category_id else t.price_category_id end as zona,
             count(*) filter (where o.status = 'aprobado')::int as pagados,
             count(*) filter (where o.status = 'pendiente')::int as apartados
        from tickets t
        join orders o on o.id = t.order_id
        join funciones f on f.id = t.performance_id
        left join seats s on s.id = t.seat_id
       where t.is_active and o.status in ('aprobado', 'pendiente')
       group by 1, 2
    ),
    bloqueados as (
      select b.performance_id, s.price_category_id as zona, count(*)::int as bloqueados
        from blocked_seats b
        join funciones f on f.id = b.performance_id
        join seats s on s.id = b.seat_id and s.is_active
       where not exists (select 1 from tickets t where t.performance_id = b.performance_id and t.seat_id = b.seat_id and t.is_active)
       group by 1, 2
    ),
    zonas as (
      select k.performance_id, k.zona,
             coalesce(c.capacidad, 0) as capacidad, coalesce(b.pagados, 0) as pagados,
             coalesce(b.apartados, 0) as apartados, coalesce(bl.bloqueados, 0) as bloqueados
        from (select performance_id, zona from capacidad union select performance_id, zona from boletos
              union select performance_id, zona from bloqueados) k
        left join capacidad c on c.performance_id = k.performance_id and c.zona is not distinct from k.zona
        left join boletos b on b.performance_id = k.performance_id and b.zona is not distinct from k.zona
        left join bloqueados bl on bl.performance_id = k.performance_id and bl.zona is not distinct from k.zona
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', f.id, 'starts_at', f.starts_at, 'cancelada', f.cancelada, 'on_sale', f.on_sale,
             'zonas', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'id', z.zona, 'nombre', coalesce(pc.nombre, 'Sin zona'), 'color', pc.color,
                        'capacidad', z.capacidad, 'pagados', z.pagados, 'apartados', z.apartados, 'bloqueados', z.bloqueados)
                      order by pc.orden nulls last, pc.nombre)
                 from zonas z left join price_categories pc on pc.id = z.zona
                where z.performance_id = f.id), '[]'::jsonb))
           order by f.starts_at nulls last), '[]'::jsonb)
      from funciones f
  );
end $$;

revoke all on function ventas_progreso(text) from public, anon;
grant execute on function ventas_progreso(text) to authenticated;

commit;
