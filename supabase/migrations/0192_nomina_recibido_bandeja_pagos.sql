-- 0192 (Diego 2026-12-16): nómina «Recibido / No me llegó» y bandeja única de pagos.
--   * Nómina (0177): cuando el panel marca un pago como pagado, al empleado le llega un aviso. En Mi trabajo en DARF
--     puede confirmar «Recibido» o decir «No me llegó» (con nota). «No me llegó» avisa a quien lleva la nómina
--     (casa.nomina). Al volver a marcarlo pagado, el aviso se quita (igual que honorarios, 0175).
--   * bandeja_pagos(): todo lo de dinero que espera a alguien, en un solo lugar del panel, según lo que puede ver quien entra:
--       - «Ya pagué» de mensualidades e inscripciones por aprobar (mensualidades.gestionar de la obra, 0191).
--       - Depósitos de boletos sin verificar, por obra (dinero.verificar, 0173).
--       - Honorarios que la persona dice que no le llegaron (cabezas de DARF, 0175).
--       - Nómina que el empleado dice que no le llegó y nómina por pagar (casa.nomina).
-- Precede: 0191. No borra datos.

begin;

alter table empleado_movimientos
  add column if not exists recibido_at timestamptz,
  add column if not exists no_llego_at timestamptz,
  add column if not exists no_llego_nota text check (no_llego_nota is null or length(no_llego_nota) <= 300);

-- Quién lleva la nómina (Casa DARF con casa.nomina y el Director).
create or replace function casa_con_permiso(perm text) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct u), '{}') from (
    select user_id as u from casa_members union select id from profiles where rol = 'admin'
  ) x where casa_tiene(u, perm)
$$;
revoke all on function casa_con_permiso(text) from public, anon, authenticated;

-- Al marcarlo pagado (o quitarlo), se limpian «Recibido» y «No me llegó»; al pagarlo, el empleado recibe un aviso.
create or replace function nomina_mov_pagado() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid; t text;
begin
  if new.pagado is distinct from old.pagado then
    new.recibido_at := null; new.no_llego_at := null; new.no_llego_nota := null;
    if new.pagado and new.tipo <> 'descuento' then
      begin
        select user_id into uid from empleados where id = new.empleado_id;
        t := case new.tipo when 'sueldo' then 'Sueldo' when 'comision' then 'Comisión' when 'bono' then 'Bono'
                           when 'adelanto' then 'Adelanto' when 'reembolso' then 'Reembolso' else 'Pago' end;
        perform notify(array[uid], 'nomina', 'Te pagaron: ' || t || ' de ' || pesos_mx(new.monto),
          'Confirma en Mi trabajo en DARF si ya te llegó.', '/cuenta/nomina', null);
      exception when others then null;
      end;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists nomina_mov_pagado on empleado_movimientos;
create trigger nomina_mov_pagado before update of pagado on empleado_movimientos
  for each row execute function nomina_mov_pagado();

-- Aviso al empleado cuando el pago se da de alta ya pagado.
create or replace function nomina_mov_alta() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if new.pagado and new.tipo <> 'descuento' then
    begin
      select user_id into uid from empleados where id = new.empleado_id;
      perform notify(array[uid], 'nomina', 'Te registraron un pago de ' || pesos_mx(new.monto),
        'Confirma en Mi trabajo en DARF si ya te llegó.', '/cuenta/nomina', null);
    exception when others then null;
    end;
  end if;
  return new;
end $$;
drop trigger if exists nomina_mov_alta on empleado_movimientos;
create trigger nomina_mov_alta after insert on empleado_movimientos
  for each row execute function nomina_mov_alta();

-- El empleado confirma o dice que no le llegó (solo lo suyo, ya marcado pagado y que no sea descuento).
create or replace function nomina_recibido(p_mov uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update empleado_movimientos m set recibido_at = now(), no_llego_at = null, no_llego_nota = null
   where m.id = p_mov and m.pagado and m.tipo <> 'descuento'
     and exists (select 1 from empleados e where e.id = m.empleado_id and e.user_id = auth.uid());
  if not found then raise exception 'Este pago no se puede confirmar.'; end if;
end $$;

create or replace function nomina_no_llego(p_mov uuid, p_nota text) returns void
language plpgsql security definer set search_path = public as $$
declare m empleado_movimientos%rowtype;
begin
  update empleado_movimientos x set no_llego_at = now(), no_llego_nota = nullif(left(btrim(coalesce(p_nota, '')), 300), ''), recibido_at = null
   where x.id = p_mov and x.pagado and x.tipo <> 'descuento'
     and exists (select 1 from empleados e where e.id = x.empleado_id and e.user_id = auth.uid())
  returning * into m;
  if not found then raise exception 'Este pago no se puede marcar.'; end if;
  begin
    perform notify(casa_con_permiso('casa.nomina'), 'nomina', display_name(auth.uid()) || ' dice que no le llegó un pago',
      concat_ws(' · ', pesos_mx(m.monto), to_char(m.fecha, 'DD/MM/YYYY'), m.no_llego_nota), '/panel/pagos', null);
  exception when others then null;
  end;
end $$;
revoke all on function nomina_recibido(uuid), nomina_no_llego(uuid, text) from public, anon;
grant execute on function nomina_recibido(uuid), nomina_no_llego(uuid, text) to authenticated;

-- ════════ Bandeja única de pagos ════════
create or replace function bandeja_pagos() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_mens json; v_boletos json; v_hon json; v_nom json; v_nom_pend json;
begin
  if uid is null then raise exception 'Necesitas iniciar sesión.'; end if;

  -- «Ya pagué» por aprobar.
  select coalesce(json_agg(x order by x.created_at), '[]') into v_mens from (
    select q.id, q.production_id, production_name(q.production_id) as obra, display_name(q.user_id) as nombre,
           q.concepto, q.periodo, q.monto, q.metodo, q.fecha_pago, q.archivo_path, q.motivo, q.created_at
      from member_requests q
     where q.tipo = 'pago' and q.estado = 'pendiente' and q.user_id <> uid and can_review_request(q.production_id, 'pago')
     limit 200) x;

  -- Depósitos de boletos sin verificar (por obra).
  select coalesce(json_agg(x order by x.n desc), '[]') into v_boletos from (
    select pf.production_id, production_name(pf.production_id) as obra, count(*) as n, sum(o.total) as total
      from orders o join performances pf on pf.id = o.performance_id
     where o.status = 'aprobado' and coalesce(o.metodo_pago, '') not in ('cortesia', 'efectivo') and o.total > 0
       and o.pago_verificado_at is null and has_perm(pf.production_id, 'dinero.verificar')
     group by pf.production_id) x;

  -- Honorarios: «No me llegó».
  if hon_cabeza() then
    select coalesce(json_agg(x order by x.no_llego_at), '[]') into v_hon from (
      select 'mes' as tipo, to_char(h.periodo, 'YYYY-MM') as ref, h.nombre, h.pago as monto, h.no_llego_at, h.no_llego_nota,
             'Honorarios de ' || mes_es(h.periodo) as titulo
        from hon_mes_personas h where h.no_llego_at is not null and h.recibido_at is null
      union all
      select 'cierre', h.cierre_id::text, h.nombre, h.pago, h.no_llego_at, h.no_llego_nota, coalesce(h.titulo, 'Cierre de temporada')
        from hon_cierre_personas h where h.no_llego_at is not null and h.recibido_at is null) x;
  else v_hon := '[]';
  end if;

  -- Nómina: «No me llegó» y por pagar (lo que ya pasó de fecha).
  if has_casa('casa.nomina') then
    select coalesce(json_agg(x order by x.no_llego_at), '[]') into v_nom from (
      select m.id, display_name(e.user_id) as nombre, e.empresa, m.tipo, m.monto, m.fecha, m.concepto, m.no_llego_at, m.no_llego_nota
        from empleado_movimientos m join empleados e on e.id = m.empleado_id
       where m.no_llego_at is not null and m.recibido_at is null and m.pagado) x;
    select coalesce(json_agg(x order by x.fecha), '[]') into v_nom_pend from (
      select m.id, display_name(e.user_id) as nombre, e.empresa, m.tipo, m.monto, m.fecha, m.concepto
        from empleado_movimientos m join empleados e on e.id = m.empleado_id
       where not m.pagado and m.tipo <> 'descuento' and m.fecha <= hoy_mx()
       limit 200) x;
  else v_nom := '[]'; v_nom_pend := '[]';
  end if;

  return json_build_object('mensualidades', v_mens, 'boletos', v_boletos, 'honorarios', v_hon,
                           'nomina_no_llego', v_nom, 'nomina_por_pagar', v_nom_pend,
                           've', json_build_object('honorarios', hon_cabeza(), 'nomina', has_casa('casa.nomina')));
end $$;
revoke all on function bandeja_pagos() from public, anon;
grant execute on function bandeja_pagos() to authenticated;

commit;
