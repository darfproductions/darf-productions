-- 0200: ingresos_darf() para la app (mismo permiso que Honorarios y nómina: hon_cabeza()).
-- Por obra y tipo: boletos (órdenes aprobadas, ya netas de descuento y de cancelaciones), mensualidades
-- e inscripciones (pagos registrados, sin anulados). Aparte, lo que espera aprobación.
-- Devuelve { "ingresos": [{production_id, obra, tipo, monto, n}], "por_aprobar": [{...mismo}] }.
begin;

create or replace function public.ingresos_darf()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not hon_cabeza() then raise exception 'No autorizado'; end if;
  with ing as (
    select f.production_id as pid, 'boletos' as tipo, sum(o.total) as monto, count(*) as n
      from orders o join performances f on f.id = o.performance_id
     where o.status = 'aprobado' group by 1
    union all
    select production_id, concepto || 's', sum(monto), count(*)
      from (select production_id, concepto, monto from member_payments where anulado_at is null
            union all
            select production_id, concepto, monto from member_payments_ficha where pagado_at is not null) x
     group by production_id, concepto
  ), pend as (
    select f.production_id as pid, 'boletos' as tipo, sum(o.total) as monto, count(*) as n
      from orders o join performances f on f.id = o.performance_id
     where o.status = 'pendiente' group by 1
    union all
    select production_id, concepto || 's', sum(monto), count(*)
      from member_requests where tipo = 'pago' and estado = 'pendiente' group by production_id, concepto
  )
  select jsonb_build_object(
    'ingresos', coalesce((select jsonb_agg(jsonb_build_object('production_id', i.pid, 'obra', production_name(i.pid),
                  'tipo', replace(i.tipo, 'inscripcions', 'inscripciones'), 'monto', coalesce(i.monto, 0), 'n', i.n)
                  order by production_name(i.pid), i.tipo) from ing i), '[]'::jsonb),
    'por_aprobar', coalesce((select jsonb_agg(jsonb_build_object('production_id', p.pid, 'obra', production_name(p.pid),
                  'tipo', replace(p.tipo, 'inscripcions', 'inscripciones'), 'monto', coalesce(p.monto, 0), 'n', p.n)
                  order by production_name(p.pid), p.tipo) from pend p), '[]'::jsonb))
  into r;
  return r;
end $$;
revoke all on function public.ingresos_darf() from public, anon;
grant execute on function public.ingresos_darf() to authenticated;

commit;
