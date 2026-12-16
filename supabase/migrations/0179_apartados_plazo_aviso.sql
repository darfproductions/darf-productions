-- 0179 (Diego 2026-12-15): plazo para pagar apartados por obra, para todas las órdenes, y aviso al vencer.
--   * Antes había dos cosas separadas: el plazo de 0128 (solo apartados de la página, en horas, para cancelarlos
--     solos) y una fecha límite fija para toda la temporada (0173, venta_config.fecha_limite_pago). Con la fecha fija,
--     un apartado hecho después de esa fecha salía vencido desde el primer minuto y el WhatsApp le daba una fecha que
--     ya pasó.
--   * Ahora cada orden pendiente nueva (de la página o del panel) toma su propia fecha límite: el día en que se hizo
--     más el plazo de su obra (productions.apartados_horas), y nunca después del día de la función.
--   * Al vencer, la obra elige (productions.apartados_vencen, el mismo interruptor de 0128):
--       encendido: se cancelan solos (como ya funcionaba con expires_at);
--       apagado: no se cancelan; una vez al día le llega un aviso al equipo de ventas con los apartados que ya
--       pasaron su fecha (uno por obra, no uno por orden). orders.aviso_limite_at evita avisar dos veces.
--     Los apartados que no se cancelan solos (los de obras en "avisar" y los que se capturan en el panel, que nunca
--     se cancelaron solos) avisan al vencer.
--   * El ajuste se mueve a Ventas > Configuración > Plan y metas: también lo guarda quien tiene "Configurar la venta".
--   * Datos de Showman (pedido de Diego): plazo de 7 días, sin cancelar solos; los apartados pendientes hechos antes
--     de hoy vencen el 18 de diciembre; los de hoy en adelante, a la semana.
-- Precede: 0178.

begin;

alter table orders add column if not exists aviso_limite_at timestamptz;

-- Fecha límite de una orden nueva según su obra: el día en que se hizo + el plazo, nunca después del día de la función.
create or replace function limite_apartado(pfid uuid, desde timestamptz default now()) returns date
language sql stable security definer set search_path = public as $$
  select least(((desde + make_interval(hours => p.apartados_horas)) at time zone 'America/Mexico_City')::date,
               coalesce((pf.starts_at at time zone 'America/Mexico_City')::date, 'infinity'::date))
    from performances pf join productions p on p.id = pf.production_id
   where pf.id = pfid
$$;
revoke all on function limite_apartado(uuid, timestamptz) from public, anon, authenticated;

create or replace function orders_set_limite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pendiente' and new.limite_pago is null and new.performance_id is not null then
    new.limite_pago := limite_apartado(new.performance_id, coalesce(new.created_at, now()));
  end if;
  return new;
end $$;
revoke all on function orders_set_limite() from public, anon, authenticated;
drop trigger if exists orders_set_limite on orders;
create trigger orders_set_limite before insert on orders for each row execute function orders_set_limite();

-- Si le cambian la fecha a una orden (en Cobranza), se puede volver a avisar cuando venza la nueva.
create or replace function orders_limite_cambio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.limite_pago is distinct from old.limite_pago then new.aviso_limite_at := null; end if;
  return new;
end $$;
revoke all on function orders_limite_cambio() from public, anon, authenticated;
drop trigger if exists orders_limite_cambio on orders;
create trigger orders_limite_cambio before update of limite_pago on orders for each row execute function orders_limite_cambio();

-- Aviso diario: apartados que ya pasaron su fecha en obras que no los cancelan solos. Un aviso por obra.
create or replace function avisar_apartados_vencidos() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; hoy date := (now() at time zone 'America/Mexico_City')::date;
begin
  for r in
    select pf.production_id as pid, array_agg(o.id) as ids, count(*)::int as cuantas, sum(o.total) as monto
      from orders o join performances pf on pf.id = o.performance_id
     where o.status = 'pendiente' and o.expires_at is null and o.aviso_limite_at is null
       and o.limite_pago is not null and o.limite_pago < hoy
     group by pf.production_id
  loop
    begin
      perform notify(users_with_perm(r.pid, 'ventas.operar') || users_with_perm(r.pid, 'ventas.ver') || admin_ids(), 'orden',
        'Apartados vencidos: ' || production_name(r.pid),
        r.cuantas || case when r.cuantas = 1 then ' apartado ya pasó' else ' apartados ya pasaron' end
          || ' su fecha límite sin pagar (' || to_char(coalesce(r.monto, 0), 'FM$999,999,990') || '). Contáctalos o cancélalos en Cobranza.',
        '/panel/producciones/' || r.pid || '/boletos/cobranza', r.pid);
    exception when others then null;
    end;
    update orders set aviso_limite_at = now() where id = any(r.ids);
    n := n + r.cuantas;
  end loop;
  return n;
end $$;
revoke all on function avisar_apartados_vencidos() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'darf_apartados_vencidos';
    -- 8:13 de la mañana en México.
    perform cron.schedule('darf_apartados_vencidos', '13 14 * * *', 'select public.avisar_apartados_vencidos()');
  end if;
end $$;

-- Mismo cuerpo que 0128; ahora también lo guarda quien tiene "Configurar la venta" (el ajuste vive en Plan y metas).
create or replace function obra_apartados(pid text, p_vence boolean, p_horas int) returns int
language plpgsql security definer set search_path = public as $$
declare antes productions; n int;
begin
  if not (has_perm(pid, 'ventas.operar') or has_perm(pid, 'funciones.gestionar') or has_perm(pid, 'ventas.configurar')) then raise exception 'No autorizado'; end if;
  if p_vence is null then raise exception 'Elige si los apartados se cancelan solos.'; end if;
  if p_horas is null or p_horas not between 1 and 720 then raise exception 'El plazo va de 1 hora a 30 días.'; end if;
  select * into antes from productions where id = pid for update;
  if not found then raise exception 'No se encontró la obra.'; end if;
  update productions set apartados_vencen = p_vence, apartados_horas = p_horas, updated_at = now() where id = pid;
  if p_vence then
    update orders o set expires_at = plazo_apartado(o.performance_id), aviso_vence_at = null
      from performances pf
     where pf.id = o.performance_id and pf.production_id = pid and pf.starts_at > now()
       and o.status = 'pendiente' and o.expires_at is null and o.created_by_staff_id is null;
  else
    update orders o set expires_at = null, aviso_vence_at = null
      from performances pf
     where pf.id = o.performance_id and pf.production_id = pid
       and o.status = 'pendiente' and o.expires_at is not null;
  end if;
  get diagnostics n = row_count;
  insert into audit_log (tabla, accion, production_id, antes, despues)
    values ('productions', 'apartados', pid,
            jsonb_build_object('vencen', antes.apartados_vencen, 'horas', antes.apartados_horas),
            jsonb_build_object('vencen', p_vence, 'horas', p_horas, 'ordenes', n));
  return n;
end $$;

-- Showman: 7 días, sin cancelar solos. Pendientes de antes de hoy: 18 de diciembre; de hoy en adelante: a la semana.
update productions set apartados_horas = 168, apartados_vencen = false where id = 'showman';
update orders o set limite_pago = case
         when (o.created_at at time zone 'America/Mexico_City')::date < date '2026-12-15' then date '2026-12-18'
         else limite_apartado(o.performance_id, o.created_at) end
  from performances pf
 where pf.id = o.performance_id and pf.production_id = 'showman' and o.status = 'pendiente';

commit;
