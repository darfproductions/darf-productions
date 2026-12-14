-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada). Precede: 0001–0169 aplicadas.
-- a1 vende (ventas.operar por ser Dirección general de la obra); b1 no tiene nada que ver.
insert into auth.users (id, instance_id, aud, role, email)
select ('00000000-0000-0000-0000-000000169' || s)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't169_' || s || '@test.local'
  from unnest(array['0a1','0b1']) s;
insert into productions (id, nombre, estado, venue) values ('t169_obra', 'Obra 169', 'borrador', 'Teatro 169');
insert into production_members (production_id, user_id, role_id) values ('t169_obra', '00000000-0000-0000-0000-0000001690a1', 'direccion_general') on conflict do nothing;
create or replace function pg_temp.as_user(s text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', ('00000000-0000-0000-0000-000000169' || s)::uuid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.as_root() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
create temp table ctx (k text primary key, v uuid);
grant all on ctx to public;
create or replace function pg_temp.c(k text) returns uuid language sql as $$ select v from ctx where ctx.k = $1 $$;

-- Sección Platea: filas A (4 asientos) y B (4). A3 ya vendido en línea; B1 bloqueado a mano.
do $$ declare pf uuid; pc uuid; o uuid; begin
  insert into performances (production_id, starts_at, on_sale) values ('t169_obra', now() + interval '10 days', true) returning id into pf;
  insert into price_categories (production_id, nombre) values ('t169_obra', 'Preferente') returning id into pc;
  insert into performance_price_categories (performance_id, price_category_id, price) values (pf, pc, 350);
  insert into seats (production_id, section, seat_row, seat_number, seat_label, price_category_id)
  select 't169_obra', 'Platea', f, n, 'Platea-' || f || '-' || n, pc from unnest(array['A','B']) f, generate_series(1, 4) n;
  insert into ctx values ('pf', pf);
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total, created_by_staff_id) values (pf, 'aprobado', 'Ana', '1', 350, '00000000-0000-0000-0000-0000001690a1') returning id into o;
  insert into tickets (order_id, performance_id, seat_id, unit_price, is_active) select o, pf, id, 350, true from seats where seat_label = 'Platea-A-3';
  insert into blocked_seats (performance_id, seat_id) select pf, id from seats where seat_label = 'Platea-B-1';
end $$;

-- T1: un externo no aparta; las filas libres se cuentan bien; se aparta la fila A (3 libres) y se bloquean.
do $$ declare j json; l uuid; begin
  perform pg_temp.as_user('0b1');
  begin perform lote_fisico_crear(pg_temp.c('pf'), 'Feria', 'Platea', array['A']); raise exception 'FALLO T1: externo apartó';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform pg_temp.as_user('0a1');
  j := lote_fisico_secciones(pg_temp.c('pf'));
  if (j->0->>'libres')::int <> 6 then raise exception 'FALLO T1: libres %', j; end if;
  l := lote_fisico_crear(pg_temp.c('pf'), 'Feria del circo', 'Platea', array['A']);
  insert into ctx values ('l', l);
  j := lote_fisico_detalle(l);
  if json_array_length(j->'boletos') <> 3 then raise exception 'FALLO T1: boletos %', json_array_length(j->'boletos'); end if;
  if j->>'lugar' <> 'Teatro 169' or (j->'boletos'->0->>'precio')::numeric <> 350 or (j->'boletos'->0->>'zona') <> 'Preferente' then raise exception 'FALLO T1: datos %', j; end if;
  if (lote_fisico_secciones(pg_temp.c('pf'))->0->>'libres')::int <> 3 then raise exception 'FALLO T1: no se bloquearon'; end if;
  -- Volver a apartar la fila A: ya no hay libres.
  begin perform lote_fisico_crear(pg_temp.c('pf'), 'Otra', 'Platea', array['A']); raise exception 'FALLO T1: apartó dos veces';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform pg_temp.as_root();
  if exists (select 1 from orders o where o.performance_id = pg_temp.c('pf') and o.status = 'pendiente') then raise exception 'FALLO T1: creó pedidos pendientes'; end if;
end $$;

-- T2: se venden 2 (pedido pagado con el mismo QR, el asiento deja de estar bloqueado); se libera el que sobró.
do $$ declare vendidos uuid[]; n int; begin
  perform pg_temp.as_root();
  select array_agg(id order by folio) into vendidos from (select id, folio from lote_boletos where lote_id = pg_temp.c('l') order by folio limit 2) x;
  insert into ctx values ('v1', vendidos[1]);
  perform pg_temp.as_user('0a1');
  n := lote_fisico_vender(pg_temp.c('l'), vendidos, 'efectivo');
  if n <> 2 then raise exception 'FALLO T2: vendió %', n; end if;
  if lote_fisico_vender(pg_temp.c('l'), vendidos, 'efectivo') <> 0 then raise exception 'FALLO T2: vendió dos veces'; end if;
  n := lote_fisico_liberar(pg_temp.c('l'));
  if n <> 1 then raise exception 'FALLO T2: liberó %', n; end if;
  if (lote_fisico_lista('t169_obra')->0->>'vendidos')::int <> 2 or (lote_fisico_lista('t169_obra')->0->>'vendido_total')::numeric <> 700
     or (lote_fisico_lista('t169_obra')->0->>'cerrado') is null then raise exception 'FALLO T2: lista %', lote_fisico_lista('t169_obra'); end if;
  perform pg_temp.as_root();
  if not exists (select 1 from tickets t join lote_boletos b on b.qr_token = t.qr_token join orders o on o.id = t.order_id
                  where b.id = pg_temp.c('v1') and t.is_active and o.status = 'aprobado' and o.metodo_pago = 'efectivo' and o.total = 350)
    then raise exception 'FALLO T2: el boleto vendido no quedó con su QR'; end if;
  if exists (select 1 from blocked_seats bs join lote_boletos b on b.seat_id = bs.seat_id where b.lote_id = pg_temp.c('l') and bs.performance_id = pg_temp.c('pf'))
    then raise exception 'FALLO T2: quedaron asientos bloqueados'; end if;
  -- El liberado vuelve a estar libre (A: 4 - vendido A3 - 2 vendidos = 1 libre; B: 3 libres).
  perform pg_temp.as_user('0a1');
  if (lote_fisico_secciones(pg_temp.c('pf'))->0->>'libres')::int <> 4 then raise exception 'FALLO T2: libres %', lote_fisico_secciones(pg_temp.c('pf')); end if;
  perform pg_temp.as_root();
end $$;

-- T3: en la puerta, el boleto vendido pasa; uno impreso que se liberó no existe.
do $$ declare r json; tok uuid; libre uuid; begin
  select qr_token into tok from lote_boletos where id = pg_temp.c('v1');
  select qr_token into libre from lote_boletos where lote_id = pg_temp.c('l') and estado = 'liberado';
  perform pg_temp.as_user('0a1');
  r := check_in_ticket(tok::text, pg_temp.c('pf'));
  if r->>'result' <> 'ok' then raise exception 'FALLO T3: vendido %', r; end if;
  r := check_in_ticket(libre::text, pg_temp.c('pf'));
  if r->>'result' = 'ok' then raise exception 'FALLO T3: el liberado pasó'; end if;
  perform pg_temp.as_root();
end $$;

do $$ begin raise notice '0169 OK'; end $$;
