-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0169: venta física (apartar asientos, imprimir boletos, marcar vendidos y liberar). Solo agrega tablas y funciones.
-- Se puede correr más de una vez. Si la base no es DEV, aborta sin cambiar nada.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
-- DARF 2.0 — 0169: venta física con boletos impresos (Diego 2026-11-29).
-- Para ferias, escuelas y volanteo: se aparta un bloque de asientos de una función (una o varias filas de una
-- sección, o toda la sección), se imprimen los boletos con su QR y, después, se marca cuáles se vendieron y se
-- liberan los que sobraron.
--   * Apartar = bloquear los asientos (blocked_seats: ya no se venden en la página ni en taquilla) y darle a cada uno
--     un QR y un folio impresos (lote_boletos). NO se crea ningún pedido: no aparecen como solicitudes, no vencen y no
--     cuentan como venta. En la puerta, un boleto impreso que no se marcó vendido sale «No encontrado».
--   * Vender = se crea el pedido ya pagado (por boleto, con el método de pago) y el boleto con el MISMO QR impreso; el
--     asiento deja de estar bloqueado y queda vendido. Pasa en la puerta como cualquier boleto.
--   * Liberar = se quita el bloqueo: el asiento vuelve a estar a la venta.
-- Todo con el permiso ventas.operar de la obra. Las tablas solo se tocan con estas funciones.

create table if not exists lotes_fisicos (
  id uuid primary key default gen_random_uuid(),
  performance_id uuid not null references performances(id) on delete cascade,
  nombre text not null check (btrim(nombre) <> '' and length(nombre) <= 80),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  cerrado_at timestamptz
);
create index if not exists idx_lotes_fisicos_funcion on lotes_fisicos(performance_id);

create table if not exists lote_boletos (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references lotes_fisicos(id) on delete cascade,
  seat_id uuid not null references seats(id),
  qr_token uuid not null unique default gen_random_uuid(),
  folio text not null unique,
  precio numeric(10,2) not null,
  price_category_id uuid references price_categories(id),
  estado text not null default 'apartado' check (estado in ('apartado', 'vendido', 'liberado')),
  order_id uuid references orders(id) on delete set null,
  vendido_at timestamptz,
  vendido_by uuid references auth.users(id) on delete set null
);
create index if not exists idx_lote_boletos_lote on lote_boletos(lote_id);

alter table lotes_fisicos enable row level security;
alter table lote_boletos enable row level security;
revoke all on lotes_fisicos, lote_boletos from anon, authenticated;

create or replace function _lote_obra(p_lote uuid) returns text
language sql stable security definer set search_path = public as $$
  select pf.production_id from lotes_fisicos l join performances pf on pf.id = l.performance_id where l.id = p_lote
$$;
revoke execute on function _lote_obra(uuid) from public, anon, authenticated;

-- Asientos de la función que se pueden apartar (activos, con precio, sin bloquear ni vender), por sección y fila.
create or replace function _lote_libres(p_performance uuid) returns table (seat_id uuid, seccion text, fila text, numero int, precio numeric, price_category_id uuid)
language sql stable security definer set search_path = public as $$
  select s.id, coalesce(s.section, ''), coalesce(s.seat_row, ''), s.seat_number, ppc.price, s.price_category_id
    from performances pf
    join seats s on s.production_id = pf.production_id and s.is_active
    join performance_price_categories ppc on ppc.performance_id = pf.id and ppc.price_category_id = s.price_category_id
    join price_categories pc on pc.id = s.price_category_id and pc.is_active
   where pf.id = p_performance
     and not exists (select 1 from blocked_seats b where b.performance_id = pf.id and b.seat_id = s.id)
     and not exists (select 1 from tickets t where t.performance_id = pf.id and t.seat_id = s.id and t.is_active)
$$;
revoke execute on function _lote_libres(uuid) from public, anon, authenticated;

-- Para elegir: por sección, sus filas con cuántos asientos libres hay.
create or replace function lote_fisico_secciones(p_performance uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm((select production_id from performances where id = p_performance), 'ventas.operar') then raise exception 'No autorizado'; end if;
  return coalesce((
    select json_agg(json_build_object('seccion', q.seccion, 'libres', q.libres, 'filas', q.filas) order by q.seccion)
      from (select l.seccion, count(*) libres,
                   (select json_agg(json_build_object('fila', f.fila, 'libres', f.n) order by length(f.fila), f.fila)
                      from (select l2.fila, count(*) n from _lote_libres(p_performance) l2 where l2.seccion = l.seccion group by l2.fila) f) filas
              from _lote_libres(p_performance) l group by l.seccion) q), '[]'::json);
end $$;

-- Apartar: todos los asientos libres de una sección (o solo de las filas que se digan). Devuelve el id del lote.
create or replace function lote_fisico_crear(p_performance uuid, p_nombre text, p_seccion text, p_filas text[] default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare pid text; v_lote uuid; r record; n int := 0; v_folio text;
begin
  select production_id into pid from performances where id = p_performance;
  if pid is null then raise exception 'La función no existe.'; end if;
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  if exists (select 1 from performances where id = p_performance and cancelada_at is not null) then raise exception 'Esta función se canceló.'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'Ponle nombre al lote (por ejemplo «Feria del circo»).'; end if;
  if p_filas is not null and cardinality(p_filas) = 0 then p_filas := null; end if;
  if (select count(*) from _lote_libres(p_performance) l where l.seccion = coalesce(p_seccion, '') and (p_filas is null or l.fila = any(p_filas))) = 0 then
    raise exception 'No hay asientos libres en esa selección.';
  end if;
  if (select count(*) from _lote_libres(p_performance) l where l.seccion = coalesce(p_seccion, '') and (p_filas is null or l.fila = any(p_filas))) > 600 then
    raise exception 'Son demasiados asientos para un solo lote (máximo 600). Elige menos filas.';
  end if;
  insert into lotes_fisicos (performance_id, nombre) values (p_performance, left(btrim(p_nombre), 80)) returning id into v_lote;
  for r in select * from _lote_libres(p_performance) l
            where l.seccion = coalesce(p_seccion, '') and (p_filas is null or l.fila = any(p_filas))
            order by length(l.fila), l.fila, l.numero nulls last
            loop
    -- El bloqueo (blocked_seats tiene llave por función y asiento) es lo que evita apartar el mismo asiento dos veces.
    insert into blocked_seats (performance_id, seat_id, blocked_by) values (p_performance, r.seat_id, auth.uid())
    on conflict do nothing;
    if not found then continue; end if;
    loop
      v_folio := 'VF-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
      exit when not exists (select 1 from lote_boletos where folio = v_folio);
    end loop;
    insert into lote_boletos (lote_id, seat_id, folio, precio, price_category_id) values (v_lote, r.seat_id, v_folio, r.precio, r.price_category_id);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Alguien apartó o vendió esos asientos al mismo tiempo. Vuelve a intentarlo.'; end if;
  return v_lote;
end $$;

-- Un lote con sus boletos (para imprimir y para marcar). Incluye lo que lleva el boleto impreso.
create or replace function lote_fisico_detalle(p_lote uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare l lotes_fisicos;
begin
  select * into l from lotes_fisicos where id = p_lote;
  if l.id is null then raise exception 'El lote no existe.'; end if;
  if not has_perm(_lote_obra(p_lote), 'ventas.operar') then raise exception 'No autorizado'; end if;
  return (
    select json_build_object(
      'id', l.id, 'nombre', l.nombre, 'creado', l.created_at, 'cerrado', l.cerrado_at,
      'production_id', p.id, 'obra', p.nombre, 'funcion_id', pf.id, 'inicia', pf.starts_at,
      'lugar', coalesce(pf.venue, p.venue),
      'boletos', coalesce((
        select json_agg(json_build_object('id', b.id, 'folio', b.folio, 'qr', b.qr_token, 'estado', b.estado, 'precio', b.precio,
                 'zona', pc.nombre, 'seccion', s.section, 'fila', s.seat_row, 'numero', s.seat_number, 'asiento', s.seat_label,
                 'orden', o.order_code)
               order by s.section, length(coalesce(s.seat_row, '')), s.seat_row, s.seat_number)
          from lote_boletos b join seats s on s.id = b.seat_id
          left join price_categories pc on pc.id = b.price_category_id
          left join orders o on o.id = b.order_id
         where b.lote_id = l.id), '[]'::json))
      from performances pf join productions p on p.id = pf.production_id where pf.id = l.performance_id);
end $$;

-- Lotes de la obra, del más nuevo al más viejo, con cuántos van apartados, vendidos y liberados.
create or replace function lote_fisico_lista(p_pid text) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm(p_pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  return coalesce((
    select json_agg(json_build_object('id', l.id, 'nombre', l.nombre, 'creado', l.created_at, 'cerrado', l.cerrado_at, 'inicia', pf.starts_at,
             'apartados', (select count(*) from lote_boletos b where b.lote_id = l.id and b.estado = 'apartado'),
             'vendidos', (select count(*) from lote_boletos b where b.lote_id = l.id and b.estado = 'vendido'),
             'liberados', (select count(*) from lote_boletos b where b.lote_id = l.id and b.estado = 'liberado'),
             'vendido_total', (select coalesce(sum(b.precio), 0) from lote_boletos b where b.lote_id = l.id and b.estado = 'vendido'))
           order by l.created_at desc)
      from lotes_fisicos l join performances pf on pf.id = l.performance_id
     where pf.production_id = p_pid), '[]'::json);
end $$;

-- Marcar vendidos: por cada boleto apartado, un pedido ya pagado con su boleto (el mismo QR impreso).
create or replace function lote_fisico_vender(p_lote uuid, p_boletos uuid[], p_metodo text default 'efectivo') returns int
language plpgsql security definer set search_path = public as $$
declare l lotes_fisicos; b record; v_order uuid; n int := 0;
begin
  select * into l from lotes_fisicos where id = p_lote for update;
  if l.id is null then raise exception 'El lote no existe.'; end if;
  if not has_perm(_lote_obra(p_lote), 'ventas.operar') then raise exception 'No autorizado'; end if;
  if coalesce(p_metodo, '') not in ('efectivo', 'transferencia', 'tarjeta', 'deposito', 'otro') then raise exception 'Método de pago no válido.'; end if;
  if coalesce(cardinality(p_boletos), 0) = 0 then raise exception 'Marca al menos un boleto.'; end if;
  for b in select * from lote_boletos where lote_id = p_lote and id = any(p_boletos) and estado = 'apartado' for update loop
    delete from blocked_seats where performance_id = l.performance_id and seat_id = b.seat_id;
    insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total, created_by_staff_id, approved_by, approved_at, metodo_pago)
    values (l.performance_id, 'aprobado', left('Venta física · ' || b.folio || ' · ' || l.nombre, 120), 'Venta física', b.precio,
            auth.uid(), auth.uid(), now(), p_metodo)
    returning id into v_order;
    insert into tickets (order_id, performance_id, seat_id, unit_price, price_category_id, qr_token, is_active)
    values (v_order, l.performance_id, b.seat_id, b.precio, b.price_category_id, b.qr_token, true);
    update lote_boletos set estado = 'vendido', order_id = v_order, vendido_at = now(), vendido_by = auth.uid() where id = b.id;
    perform _audit_venta('venta_fisica', v_order, jsonb_build_object('folio', b.folio, 'lote', l.nombre, 'metodo_pago', p_metodo));
    n := n + 1;
  end loop;
  return n;
end $$;

-- Liberar los que no se vendieron (los que se digan, o todos los apartados). Sin apartados, el lote queda cerrado.
create or replace function lote_fisico_liberar(p_lote uuid, p_boletos uuid[] default null) returns int
language plpgsql security definer set search_path = public as $$
declare l lotes_fisicos; n int;
begin
  select * into l from lotes_fisicos where id = p_lote for update;
  if l.id is null then raise exception 'El lote no existe.'; end if;
  if not has_perm(_lote_obra(p_lote), 'ventas.operar') then raise exception 'No autorizado'; end if;
  delete from blocked_seats bs using lote_boletos b
   where b.lote_id = p_lote and b.estado = 'apartado' and (p_boletos is null or b.id = any(p_boletos))
     and bs.performance_id = l.performance_id and bs.seat_id = b.seat_id;
  update lote_boletos set estado = 'liberado'
   where lote_id = p_lote and estado = 'apartado' and (p_boletos is null or id = any(p_boletos));
  get diagnostics n = row_count;
  if not exists (select 1 from lote_boletos where lote_id = p_lote and estado = 'apartado') then
    update lotes_fisicos set cerrado_at = coalesce(cerrado_at, now()) where id = p_lote;
  end if;
  return n;
end $$;

revoke all on function lote_fisico_secciones(uuid), lote_fisico_crear(uuid, text, text, text[]), lote_fisico_detalle(uuid),
  lote_fisico_lista(text), lote_fisico_vender(uuid, uuid[], text), lote_fisico_liberar(uuid, uuid[]) from public, anon;
grant execute on function lote_fisico_secciones(uuid), lote_fisico_crear(uuid, text, text, text[]), lote_fisico_detalle(uuid),
  lote_fisico_lista(text), lote_fisico_vender(uuid, uuid[], text), lote_fisico_liberar(uuid, uuid[]) to authenticated;


select 'Listo: 0169 aplicada (venta física).' as resultado;
