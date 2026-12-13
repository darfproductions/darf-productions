-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada). Precede: 0001–0172 aplicadas.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000001720a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't172_a1@test.local'),
  ('00000000-0000-0000-0000-0000001720a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't172_a2@test.local');
insert into productions (id, nombre, estado) values ('t172_obra', 'Obra 172', 'borrador');
insert into production_members (production_id, user_id, role_id) values
  ('t172_obra', '00000000-0000-0000-0000-0000001720a1', 'direccion_general'),
  ('t172_obra', '00000000-0000-0000-0000-0000001720a2', 'integrante') on conflict do nothing;

do $$ declare pf uuid; pf2 uuid; vip uuid; pre uuid; gen uuid; o_ok uuid; o_pen uuid; o_rech uuid; j jsonb; z jsonb;
  a1 text := '00000000-0000-0000-0000-0000001720a1'; a2 text := '00000000-0000-0000-0000-0000001720a2';
begin
  insert into performances (production_id, starts_at, on_sale) values ('t172_obra', now() + interval '5 days', true) returning id into pf;
  insert into performances (production_id, starts_at, on_sale) values ('t172_obra', now() + interval '6 days', true) returning id into pf2;
  insert into price_categories (production_id, nombre, orden) values ('t172_obra', 'VIP', 1) returning id into vip;
  insert into price_categories (production_id, nombre, orden) values ('t172_obra', 'Preferente', 2) returning id into pre;
  insert into price_categories (production_id, nombre, orden, cupo) values ('t172_obra', 'General', 3, 10) returning id into gen;
  insert into performance_price_categories (performance_id, price_category_id, price) values (pf, vip, 500), (pf, pre, 300), (pf, gen, 100), (pf2, vip, 500), (pf2, pre, 300);
  -- VIP: 2 asientos; Preferente: 3 (y uno inactivo que no cuenta).
  insert into seats (production_id, section, seat_row, seat_number, seat_label, price_category_id) values
    ('t172_obra', 'C', 'A', 1, 'A1', vip), ('t172_obra', 'C', 'A', 2, 'A2', vip),
    ('t172_obra', 'C', 'B', 1, 'B1', pre), ('t172_obra', 'C', 'B', 2, 'B2', pre), ('t172_obra', 'C', 'B', 3, 'B3', pre);
  insert into seats (production_id, section, seat_row, seat_number, seat_label, price_category_id, is_active) values ('t172_obra', 'C', 'B', 4, 'B4', pre, false);
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total) values (pf, 'aprobado', 'Ana', '1', 700) returning id into o_ok;
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total) values (pf, 'pendiente', 'Luis', '1', 400) returning id into o_pen;
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total) values (pf, 'rechazado', 'Eva', '1', 300) returning id into o_rech;
  -- Pagados: A1 (VIP) y 2 de General. Apartados: B1 (Preferente) y 1 de General. Rechazado e inactivo no cuentan.
  insert into tickets (order_id, performance_id, seat_id, unit_price) select o_ok, pf, id, 500 from seats where production_id = 't172_obra' and seat_label = 'A1';
  insert into tickets (order_id, performance_id, price_category_id, unit_price) values (o_ok, pf, gen, 100), (o_ok, pf, gen, 100);
  insert into tickets (order_id, performance_id, seat_id, unit_price) select o_pen, pf, id, 300 from seats where production_id = 't172_obra' and seat_label = 'B1';
  insert into tickets (order_id, performance_id, price_category_id, unit_price) values (o_pen, pf, gen, 100);
  insert into tickets (order_id, performance_id, seat_id, unit_price) select o_rech, pf, id, 300 from seats where production_id = 't172_obra' and seat_label = 'B2';
  insert into tickets (order_id, performance_id, price_category_id, unit_price, is_active) values (o_ok, pf, gen, 100, false);
  -- Bloqueados: B3 sin boleto cuenta; A1 (ya vendido) no se cuenta dos veces.
  insert into blocked_seats (performance_id, seat_id) select pf, id from seats where production_id = 't172_obra' and seat_label in ('B3', 'A1');

  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  j := ventas_progreso('t172_obra');
  -- T1: dos funciones, en orden, con sus zonas en orden.
  if jsonb_array_length(j) <> 2 or (j->0->>'id')::uuid <> pf then raise exception 'FALLO T1: %', j; end if;
  if (select string_agg(x->>'nombre', ',') from jsonb_array_elements(j->0->'zonas') x) <> 'VIP,Preferente,General' then raise exception 'FALLO T1: zonas %', j->0->'zonas'; end if;
  -- T2: números por zona.
  z := j->0->'zonas'->0;
  if (z->>'capacidad')::int <> 2 or (z->>'pagados')::int <> 1 or (z->>'apartados')::int <> 0 or (z->>'bloqueados')::int <> 0 then raise exception 'FALLO T2 VIP: %', z; end if;
  z := j->0->'zonas'->1;
  if (z->>'capacidad')::int <> 3 or (z->>'pagados')::int <> 0 or (z->>'apartados')::int <> 1 or (z->>'bloqueados')::int <> 1 then raise exception 'FALLO T2 Pre: %', z; end if;
  z := j->0->'zonas'->2;
  if (z->>'capacidad')::int <> 10 or (z->>'pagados')::int <> 2 or (z->>'apartados')::int <> 1 then raise exception 'FALLO T2 Gen: %', z; end if;
  -- T3: la segunda función (sin General) tiene los mismos asientos y nada vendido.
  if jsonb_array_length(j->1->'zonas') <> 2 or (select sum((x->>'capacidad')::int) from jsonb_array_elements(j->1->'zonas') x) <> 5
     or (select sum((x->>'pagados')::int + (x->>'apartados')::int) from jsonb_array_elements(j->1->'zonas') x) <> 0 then raise exception 'FALLO T3: %', j->1; end if;
  -- T4: la suma de capacidades es la misma de performance_capacity.
  if (select sum((x->>'capacidad')::int) from jsonb_array_elements(j->0->'zonas') x) <> performance_capacity(pf) then raise exception 'FALLO T4'; end if;
  -- T5: el elenco no lo ve.
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  begin perform ventas_progreso('t172_obra'); raise exception 'FALLO T5: el elenco lo vio';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform set_config('role', 'postgres', true);
end $$;

do $$ begin raise notice 'OK 0172'; end $$;
