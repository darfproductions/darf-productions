-- 0181 (Diego 2026-12-15): la puerta sin internet también entrega beneficios (pedido de la app sobre 0180).
-- puerta_respaldo agrega, igual de compacto:
--   e: [[beneficio_id, nombre, tipo], ...]   -- los que se entregan en la puerta (sin "acceso")
--   en cada boleto de b, un 7.º elemento: [[posición en e, entregado (segundos unix) o 0], ...] solo con los que le
--   tocan a ese boleto (sin los que van con otro boleto de la compra ni los que no alcanzaron cupo); [] si ninguno.
-- puerta_sincronizar no cambia (la entrega ya acepta ref + beneficio_id).
-- Precede: 0180.

begin;

create or replace function puerta_respaldo(p_performance uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not _puede_puerta(p_performance) then raise exception 'No autorizado'; end if;
  with zon as (
    select pc.id, pc.nombre, promo_precio(ppc.performance_id, ppc.price_category_id, ppc.price) as precio,
           greatest(coalesce(ppc.cupo, pc.cupo) - (select count(*) from tickets t where t.performance_id = p_performance
                     and t.price_category_id = pc.id and t.seat_id is null and t.is_active), 0)::int as disp,
           (row_number() over (order by pc.nombre) - 1)::int as i
      from performance_price_categories ppc join price_categories pc on pc.id = ppc.price_category_id
     where ppc.performance_id = p_performance and pc.cupo is not null and pc.is_active
  ), bol as (
    select t.id, t.qr_token, t.is_active, t.checked_in_at, t.seat_id, t.price_category_id, t.order_id,
           o.status, o.order_code, o.buyer_nombre, s.seat_label, pc.nombre as zona
      from tickets t join orders o on o.id = t.order_id
      left join seats s on s.id = t.seat_id
      left join price_categories pc on pc.id = t.price_category_id
     where t.performance_id = p_performance
  ), ben as (
    -- Beneficios que se entregan en la puerta: sin "acceso", sin los que van con otro boleto de la compra,
    -- sin los que no alcanzaron cupo y sin los de órdenes sin pagar.
    select b.id as tid, x.beneficio_id, x.nombre, x.tipo, x.entregado_at
      from bol b cross join lateral beneficios_de_ticket(b.id) x
     where b.is_active and x.tipo <> 'acceso' and x.estado in ('entregado', 'hoy', 'pendiente', 'vencido')
  ), bens as (
    select beneficio_id, nombre, tipo, (row_number() over (order by nombre, beneficio_id) - 1)::int as i
      from (select distinct beneficio_id, nombre, tipo from ben) y
  ), ords as (
    select order_id, order_code, buyer_nombre, (row_number() over (order by order_code) - 1)::int as i
      from (select distinct order_id, order_code, buyer_nombre from bol) x
  )
  select json_build_object(
    'v', 1,
    'g', extract(epoch from now())::bigint,
    'f', (select json_build_array(pf.id, extract(epoch from pf.starts_at)::bigint, p.nombre)
            from performances pf join productions p on p.id = pf.production_id where pf.id = p_performance),
    'o', coalesce((select json_agg(json_build_array(order_code, buyer_nombre) order by i) from ords), '[]'),
    'e', coalesce((select json_agg(json_build_array(beneficio_id, nombre, tipo) order by i) from bens), '[]'),
    'z', coalesce((select json_agg(json_build_array(id, nombre, precio, disp) order by i) from zon), '[]'),
    'b', coalesce((select json_agg(json_build_array(
            _qr_huella(b.qr_token), _ticket_ref(b.id), od.i,
            case when b.seat_id is not null then to_json(b.seat_label)
                 when z.i is not null then to_json(z.i)
                 else to_json('General' || coalesce(' · ' || b.zona, '')) end,
            case when not b.is_active then 1 when b.status <> 'aprobado' then 2 else 0 end,
            coalesce(extract(epoch from b.checked_in_at)::bigint, 0),
            coalesce((select json_agg(json_build_array(bs.i, coalesce(extract(epoch from bn.entregado_at)::bigint, 0)) order by bs.i)
                        from ben bn join bens bs on bs.beneficio_id = bn.beneficio_id where bn.tid = b.id), '[]')) order by od.i)
          from bol b join ords od on od.order_id = b.order_id left join zon z on z.id = b.price_category_id and b.seat_id is null), '[]')
  ) into r;
  return r;
end $$;
revoke all on function puerta_respaldo(uuid) from public, anon;
grant execute on function puerta_respaldo(uuid) to authenticated;

commit;
