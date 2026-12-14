-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada). Precede: 0001–0173 aplicadas.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000001730a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't173_a1@test.local'),
  ('00000000-0000-0000-0000-0000001730a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't173_a2@test.local'),
  ('00000000-0000-0000-0000-0000001730a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't173_a3@test.local');
insert into productions (id, nombre, estado) values ('t173_obra', 'Obra 173', 'borrador');
insert into production_members (production_id, user_id, role_id) values
  ('t173_obra', '00000000-0000-0000-0000-0000001730a1', 'direccion_general'),
  ('t173_obra', '00000000-0000-0000-0000-0000001730a2', 'integrante'),
  ('t173_obra', '00000000-0000-0000-0000-0000001730a3', 'taquilla') on conflict do nothing;

do $$ declare pf uuid; pf2 uuid; vip uuid; gen uuid; pre uuid; o1 uuid; o2 uuid; o3 uuid; fam uuid; esc uuid; inst uuid; can uuid; sol uuid; sel uuid; inc uuid;
  j jsonb; t1 uuid; s_a1 uuid; s_b1 uuid; s_b2 uuid; n int; tot numeric;
  a1 text := '00000000-0000-0000-0000-0000001730a1'; a2 text := '00000000-0000-0000-0000-0000001730a2'; a3 text := '00000000-0000-0000-0000-0000001730a3';
begin
  insert into performances (production_id, starts_at, on_sale) values ('t173_obra', now() + interval '5 days', true) returning id into pf;
  insert into performances (production_id, starts_at, on_sale) values ('t173_obra', now() + interval '5 days 3 hours', true) returning id into pf2;
  insert into price_categories (production_id, nombre, orden) values ('t173_obra', 'VIP', 1) returning id into vip;
  insert into price_categories (production_id, nombre, orden) values ('t173_obra', 'Preferente', 2) returning id into pre;
  insert into price_categories (production_id, nombre, orden, cupo) values ('t173_obra', 'General', 3, 20) returning id into gen;
  insert into performance_price_categories (performance_id, price_category_id, price) values
    (pf, vip, 400), (pf, pre, 350), (pf, gen, 250), (pf2, vip, 400), (pf2, pre, 350), (pf2, gen, 250);
  insert into seats (production_id, section, seat_row, seat_number, seat_label, price_category_id) values
    ('t173_obra', 'C', 'A', 1, 'A1', vip), ('t173_obra', 'C', 'B', 1, 'B1', pre), ('t173_obra', 'C', 'B', 2, 'B2', pre);
  select id into s_a1 from seats where production_id = 't173_obra' and seat_label = 'A1';
  select id into s_b1 from seats where production_id = 't173_obra' and seat_label = 'B1';
  select id into s_b2 from seats where production_id = 't173_obra' and seat_label = 'B2';
  insert into sellers (nombre, codigo, active) values ('Vendedora 173', 'V173', true) returning id into sel;
  insert into seller_productions (seller_id, production_id, activo) values (sel, 't173_obra', true);
  -- o1: pagada, VIP A1 + 4 de General. o2: apartada, B1. o3: cortesía de 2 General.
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total, metodo_pago, seller_id, approved_at) values (pf, 'aprobado', 'Ana', '4421112233', 0, 'transferencia', sel, now()) returning id into o1;
  insert into tickets (order_id, performance_id, seat_id, unit_price) values (o1, pf, s_a1, 400);
  insert into tickets (order_id, performance_id, price_category_id, unit_price) select o1, pf, gen, 250 from generate_series(1, 4);
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total) values (pf, 'pendiente', 'Luis', '4421112234', 0) returning id into o2;
  insert into tickets (order_id, performance_id, seat_id, unit_price) values (o2, pf, s_b1, 350);
  insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total, metodo_pago) values (pf, 'aprobado', 'Prensa', '4421112235', 0, 'cortesia') returning id into o3;
  insert into tickets (order_id, performance_id, price_category_id, unit_price) select o3, pf, gen, 0 from generate_series(1, 2);
  insert into blocked_seats (performance_id, seat_id) values (pf2, s_b2);

  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- T1: Dirección de la obra configura; canales por omisión una sola vez.
  insert into venta_config (production_id, whatsapp, fecha_limite_pago, meta_lugares, cortesias_tope) values ('t173_obra', '4465220560', current_date + 5, 1000, 3);
  perform venta_canales_iniciar('t173_obra'); perform venta_canales_iniciar('t173_obra');
  if (select count(*) from venta_canales where production_id = 't173_obra') <> 12 then raise exception 'FALLO T1: canales'; end if;
  select id into can from venta_canales where production_id = 't173_obra' and nombre = 'Escuela';

  -- T2: datos de venta de una orden, con bitácora; un canal de otra obra no se acepta.
  insert into instituciones (production_id, nombre, tipo) values ('t173_obra', 'Colegio 173', 'escuela') returning id into inst;
  perform orden_datos_venta(o1, jsonb_build_object('canal_id', can, 'institucion_id', inst, 'nota_venta', 'Maestra Rosa', 'limite_pago', (current_date + 2)::text));
  if (select canal_id from orders where id = o1) <> can or (select nota_venta from orders where id = o1) <> 'Maestra Rosa' then raise exception 'FALLO T2'; end if;
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from audit_log where registro_id = o1::text and accion = 'datos_venta' and actor = a1::uuid) then raise exception 'FALLO T2: bitácora'; end if;
  perform set_config('role', 'authenticated', true);
  begin perform orden_datos_venta(o1, jsonb_build_object('canal_id', gen_random_uuid())); raise exception 'FALLO T2: canal ajeno';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;

  -- T3: paquete Familia 4 (solo General, el 4o a mitad): 250, 250, 250, 125; VIP queda igual.
  insert into venta_paquetes (production_id, nombre, min_lugares, cada_n, ultimo_pct, zonas) values ('t173_obra', 'Familia 4', 4, 4, 50, array[gen]) returning id into fam;
  j := orden_aplicar_paquete(o1, fam)::jsonb;
  if (j->>'aplicados')::int <> 4 then raise exception 'FALLO T3: %', j; end if;
  select total into tot from orders where id = o1;
  if tot <> 400 + 250 * 3 + 125 then raise exception 'FALLO T3: total %', tot; end if;
  -- Quitar el paquete regresa a lista.
  perform orden_aplicar_paquete(o1, null);
  if (select total from orders where id = o1) <> 1400 then raise exception 'FALLO T3: quitar'; end if;
  -- Mínimo de lugares.
  insert into venta_paquetes (production_id, nombre, min_lugares, precio_fijo) values ('t173_obra', 'Empresa 20+', 20, 220) returning id into esc;
  begin perform orden_aplicar_paquete(o1, esc); raise exception 'FALLO T3: mínimo';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;

  -- T4: precio especial abajo de lista = descuento por aprobar; lo aprueba finanzas.
  select id into t1 from tickets where order_id = o1 and seat_id = s_a1;
  perform boleto_precio(t1, 300);
  if not (select descuento_especial from orders where id = o1) then raise exception 'FALLO T4'; end if;
  perform orden_aprobar_descuento(o1);
  if (select descuento_aprobado_at from orders where id = o1) is null then raise exception 'FALLO T4: aprobar'; end if;

  -- T5: cambiar de asiento y de función.
  perform boleto_cambiar_asiento((select id from tickets where order_id = o2), s_b2);
  if (select seat_id from tickets where order_id = o2) <> s_b2 then raise exception 'FALLO T5: asiento'; end if;
  -- B2 está bloqueado en la función 2: no se puede mover ahí.
  begin perform orden_cambiar_funcion(o2, pf2); raise exception 'FALLO T5: bloqueado';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform boleto_cambiar_asiento((select id from tickets where order_id = o2), s_b1);
  perform orden_cambiar_funcion(o2, pf2);
  if (select performance_id from orders where id = o2) <> pf2 or (select performance_id from tickets where order_id = o2) <> pf2 then raise exception 'FALLO T5: función'; end if;
  -- B1 sigue libre en la función 1.
  if (select estado from lugares_funcion(pf) where seat_id = s_b1) <> 'libre' then raise exception 'FALLO T5: mapa'; end if;
  if (select estado from lugares_funcion(pf2) where seat_id = s_b1) <> 'apartado' then raise exception 'FALLO T5: mapa 2'; end if;
  if (select estado from lugares_funcion(pf2) where seat_id = s_b2) <> 'bloqueado' then raise exception 'FALLO T5: mapa 3'; end if;

  -- T6: cortesías con tope 3 (ya hay 2 entregadas): 1 más se aprueba, otra más no (solo el Director).
  insert into cortesia_solicitudes (production_id, para, motivo, lugares) values ('t173_obra', 'Influencer A', 'influencer', 1) returning id into sol;
  perform cortesia_decidir(sol, true);
  insert into cortesia_solicitudes (production_id, para, motivo, lugares) values ('t173_obra', 'Influencer B', 'influencer', 1) returning id into sol;
  begin perform cortesia_decidir(sol, true); raise exception 'FALLO T6: tope';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform cortesia_decidir(sol, false, 'Ya no hay');
  if (select estado from cortesia_solicitudes where id = sol) <> 'rechazada' then raise exception 'FALLO T6: rechazar'; end if;

  -- T7: tablero y órdenes.
  j := ventas_tablero('t173_obra');
  if (j->'funciones'->0->>'pagados')::int <> 5 or (j->'funciones'->0->>'cortesias')::int <> 2 or (j->'funciones'->1->>'apartados')::int <> 1 then raise exception 'FALLO T7: %', j->'funciones'; end if;
  if (j->>'cortesias_usadas')::int <> 3 then raise exception 'FALLO T7: cortesías %', j->>'cortesias_usadas'; end if;
  if (select (c->>'lugares')::int from jsonb_array_elements(j->'canales') c where c->>'nombre' = 'Escuela') <> 5 then raise exception 'FALLO T7: canal'; end if;
  -- Comisión de escuela: 5 lugares pagados x 40 = 200 (la cortesía no cuenta).
  if (j->>'comision_escuelas')::numeric <> 200 then raise exception 'FALLO T7: comisión %', j->>'comision_escuelas'; end if;
  j := ventas_ordenes('t173_obra');
  if jsonb_array_length(j) <> 3 then raise exception 'FALLO T7: órdenes'; end if;
  if (select x->>'estado' from jsonb_array_elements(j) x where (x->>'id')::uuid = o3) <> 'cortesia' then raise exception 'FALLO T7: estado'; end if;
  if (select (x->>'limite')::date from jsonb_array_elements(j) x where (x->>'id')::uuid = o2) <> current_date + 5 then raise exception 'FALLO T7: límite'; end if;

  -- T8: vendedores con premio alcanzado; VIP en acceso.
  insert into venta_incentivos (production_id, pagados, premio) values ('t173_obra', 5, '1 cortesía') returning id into inc;
  j := ventas_vendedores('t173_obra');
  if not exists (select 1 from jsonb_array_elements(j) x where (x->>'seller_id')::uuid = sel and (x->>'pagados')::int = 5 and jsonb_array_length(x->'premios') = 1) then
    raise exception 'FALLO T8: %', j; end if;
  if (select count(*) from acceso_vip(pf)) <> 1 then raise exception 'FALLO T8: VIP'; end if;

  -- T9: taquilla vende pero no configura ni aprueba cortesías; el elenco no ve nada.
  perform set_config('request.jwt.claims', json_build_object('sub', a3, 'role', 'authenticated')::text, true);
  perform orden_datos_venta(o2, jsonb_build_object('nota_venta', 'Llamar el viernes'));
  insert into cobranza_contactos (order_id, por, resultado) values (o2, a3::uuid, 'recordatorio');
  begin update venta_config set meta_lugares = 1 where production_id = 't173_obra';
    get diagnostics n = row_count; if n > 0 then raise exception 'FALLO T9: taquilla configuró'; end if;
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin perform cortesia_decidir(sol, true); raise exception 'FALLO T9: taquilla aprobó';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated')::text, true);
  begin perform ventas_tablero('t173_obra'); raise exception 'FALLO T9: elenco vio';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  if exists (select 1 from instituciones where production_id = 't173_obra') then raise exception 'FALLO T9: elenco vio instituciones'; end if;
  perform set_config('role', 'postgres', true);
  raise notice 'OK 0173 T1-T9';
end $$;
