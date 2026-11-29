-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada). Precede: 0001–0170 aplicadas.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000001700a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't170_a1@test.local');
insert into productions (id, nombre, estado) values ('t170_obra', 'Obra 170', 'borrador');
insert into production_members (production_id, user_id, role_id) values ('t170_obra', '00000000-0000-0000-0000-0000001700a1', 'direccion_general') on conflict do nothing;
create temp table ctx (k text primary key, v uuid);
grant all on ctx to public;

do $$ declare pf uuid; vip uuid; pre uuid; o uuid; seats uuid[]; j json; begin
  insert into performances (production_id, starts_at, on_sale) values ('t170_obra', now() + interval '5 days', true) returning id into pf;
  insert into price_categories (production_id, nombre) values ('t170_obra', 'VIP') returning id into vip;
  insert into price_categories (production_id, nombre) values ('t170_obra', 'Preferente') returning id into pre;
  insert into performance_price_categories (performance_id, price_category_id, price) values (pf, vip, 500), (pf, pre, 300);
  insert into seats (production_id, section, seat_row, seat_number, seat_label, price_category_id)
  select 't170_obra', 'Centro', f, n, 'C-' || f || n, case when f = 'A' then vip else pre end from unnest(array['A','B']) f, generate_series(1, 3) n;
  -- B2 ya vendido.
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total, created_by_staff_id) values (pf, 'aprobado', 'Ana', '1', 300, '00000000-0000-0000-0000-0000001700a1') returning id into o;
  insert into tickets (order_id, performance_id, seat_id, unit_price, is_active) select o, pf, id, 300, true from seats where seat_label = 'C-B2';
  select array_agg(id) into seats from seats where production_id = 't170_obra' and (seat_row = 'A' or seat_label = 'C-B2');
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000001700a1', 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  -- Toda la zona VIP (fila A) más B2, que ya estaba vendido: aparta 3 y salta 1.
  j := lote_fisico_crear_asientos(pf, 'Feria', seats);
  if (j->>'apartados')::int <> 3 or (j->>'omitidos')::int <> 1 then raise exception 'FALLO T1: %', j; end if;
  if (select sum((x->>'precio')::numeric) from json_array_elements(lote_fisico_detalle((j->>'lote')::uuid)->'boletos') x) <> 1500 then raise exception 'FALLO T1: precios'; end if;
  begin perform lote_fisico_crear_asientos(pf, 'Otra', seats); raise exception 'FALLO T2: apartó dos veces';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform set_config('role', 'postgres', true);
end $$;

do $$ begin raise notice '0170 OK'; end $$;
