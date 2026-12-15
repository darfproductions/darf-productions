-- 0182 (Diego 2026-12-15, pedido de la app): en puerta_sincronizar la entrada acepta también `ref` (referencia corta
-- del boleto, 10 caracteres) en lugar de `token`, para las entradas marcadas a mano buscando por nombre en el respaldo.
-- Lo demás igual que 0180.
-- Precede: 0181.

begin;

create or replace function puerta_sincronizar(p_performance uuid, p_dispositivo text, p_desde timestamptz, p_hasta timestamptz,
                                              p_registros jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_pid text; v_ses uuid; reg jsonb; v_lid text; v_tipo text; v_at timestamptz; v_res jsonb; v_prev jsonb;
  v_out jsonb := '[]'; v_conf int := 0; v_n int := 0;
  v_tok uuid; tk record; v_upd int; v_tid uuid; v_ben uuid; v_ref text;
  v_zone uuid; v_cant int; v_cupo int; v_ocup int; v_precio numeric(10,2); v_monto numeric(10,2); v_unit numeric(10,2);
  v_seller uuid; v_order uuid; v_code text; v_zona text; v_lleno boolean;
begin
  if not _puede_puerta(p_performance) then raise exception 'No autorizado'; end if;
  select production_id into v_pid from performances where id = p_performance;
  if v_pid is null then raise exception 'No se encontró la función.'; end if;
  if p_registros is null or jsonb_typeof(p_registros) <> 'array' then raise exception 'Faltan los registros.'; end if;
  if jsonb_array_length(p_registros) > 5000 then raise exception 'Son demasiados registros para una sola subida; súbelos en partes.'; end if;

  insert into puerta_sin_internet_sesiones (performance_id, dispositivo, usuario, desde, hasta)
  values (p_performance, left(coalesce(nullif(btrim(p_dispositivo), ''), 'Teléfono'), 120), auth.uid(), p_desde, least(p_hasta, now()))
  returning id into v_ses;

  for reg in select * from jsonb_array_elements(p_registros) loop
    v_lid := left(nullif(btrim(reg->>'local_id'), ''), 120);
    v_tipo := reg->>'tipo';
    v_res := null;
    if v_lid is null then
      v_out := v_out || jsonb_build_array(jsonb_build_object('local_id', null, 'resultado', 'error', 'detalle', 'Falta local_id.'));
      v_conf := v_conf + 1; continue;
    end if;

    -- Ya se subió antes (el teléfono reintentó): se contesta lo mismo, sin hacer nada otra vez.
    select resultado into v_prev from puerta_sin_internet_registros where local_id = v_lid;
    if found then
      v_out := v_out || jsonb_build_array(v_prev);
      continue;
    end if;

    begin
      v_at := least(coalesce((reg->>'at')::timestamptz, now()), now());
    exception when others then v_at := now();
    end;

    begin
      if v_tipo = 'entrada' then
        begin v_tok := btrim(reg->>'token')::uuid; exception when others then v_tok := null; end;
        -- Sin token (la entrada se marcó a mano buscando por nombre): se busca por la referencia corta del boleto.
        v_ref := lower(nullif(btrim(reg->>'ref'), ''));
        if v_tok is null and v_ref is not null and length(v_ref) >= 8
           and (select count(*) from tickets where performance_id = p_performance and _ticket_ref(id) = v_ref) = 1 then
          select qr_token into v_tok from tickets where performance_id = p_performance and _ticket_ref(id) = v_ref;
        end if;
        select t.id, t.order_id, t.performance_id, t.is_active, t.checked_in_at, t.checked_in_by, o.status, o.buyer_nombre,
               coalesce(s.seat_label, 'General · ' || pc.nombre, 'General') as lugar
          into tk
          from tickets t join orders o on o.id = t.order_id
          left join seats s on s.id = t.seat_id left join price_categories pc on pc.id = t.price_category_id
         where t.qr_token = v_tok;
        if v_tok is null or not found then
          v_res := jsonb_build_object('resultado', 'no_encontrado', 'detalle',
                     jsonb_build_object('dudoso', coalesce((reg->>'dudoso')::boolean, false)));
        elsif tk.performance_id <> p_performance then
          v_res := jsonb_build_object('resultado', 'otra_funcion', 'detalle', jsonb_build_object('comprador', tk.buyer_nombre, 'lugar', tk.lugar));
        elsif not tk.is_active then
          v_res := jsonb_build_object('resultado', 'cancelado', 'detalle', jsonb_build_object('comprador', tk.buyer_nombre, 'lugar', tk.lugar));
        elsif tk.status <> 'aprobado' then
          v_res := jsonb_build_object('resultado', 'no_aprobado', 'detalle', jsonb_build_object('comprador', tk.buyer_nombre, 'lugar', tk.lugar));
        else
          update tickets set checked_in_at = v_at, checked_in_by = auth.uid()
           where id = tk.id and is_active and checked_in_at is null;
          get diagnostics v_upd = row_count;
          if v_upd = 0 then
            v_res := jsonb_build_object('resultado', 'ya_usado', 'detalle', jsonb_build_object(
                       'comprador', tk.buyer_nombre, 'lugar', tk.lugar, 'checked_in_at', tk.checked_in_at,
                       'marcado_por', (select nombre from profiles where id = tk.checked_in_by)));
          else
            v_res := jsonb_build_object('resultado', 'ok', 'detalle', jsonb_build_object('comprador', tk.buyer_nombre, 'lugar', tk.lugar,
                       'dudoso', coalesce((reg->>'dudoso')::boolean, false)));
            perform _audit_venta('entrada_sin_internet', tk.order_id, jsonb_build_object('ticket_id', tk.id, 'at', v_at,
                       'dispositivo', p_dispositivo, 'dudoso', coalesce((reg->>'dudoso')::boolean, false)));
          end if;
        end if;

      elsif v_tipo = 'entrega' then
        if not (is_staff() or has_perm(v_pid, 'puerta.validar') or has_perm(v_pid, 'ventas.operar') or has_perm(v_pid, 'funciones.gestionar')) then
          raise exception 'No autorizado';
        end if;
        v_tid := null;
        begin v_tid := (reg->>'ticket_id')::uuid; exception when others then v_tid := null; end;
        v_ref := lower(nullif(btrim(reg->>'ref'), ''));
        if v_tid is null and v_ref is not null and length(v_ref) >= 8 then
          select id into v_tid from tickets where performance_id = p_performance and _ticket_ref(id) = v_ref;
          if (select count(*) from tickets where performance_id = p_performance and _ticket_ref(id) = v_ref) > 1 then v_tid := null; end if;
        end if;
        begin v_ben := (reg->>'beneficio_id')::uuid; exception when others then v_ben := null; end;
        if v_tid is null or not exists (select 1 from tickets where id = v_tid) then
          v_res := jsonb_build_object('resultado', 'no_encontrado', 'detalle', 'No se encontró el boleto.');
        elsif (select performance_id from tickets where id = v_tid) <> p_performance then
          v_res := jsonb_build_object('resultado', 'otra_funcion', 'detalle', 'El boleto es de otra función.');
        elsif v_ben is null then
          v_res := jsonb_build_object('resultado', 'error', 'detalle', 'Falta el beneficio.');
        elsif exists (select 1 from beneficio_entregas where ticket_id = v_tid and beneficio_id = v_ben) then
          v_res := jsonb_build_object('resultado', 'ya_usado', 'detalle', (select jsonb_build_object('entregado_at', e.entregado_at,
                     'marcado_por', (select nombre from profiles where id = e.entregado_por))
                     from beneficio_entregas e where e.ticket_id = v_tid and e.beneficio_id = v_ben));
        else
          perform beneficio_marcar(v_tid, v_pid, v_ben, true, 'Entregado sin internet');
          update beneficio_entregas set entregado_at = v_at where ticket_id = v_tid and beneficio_id = v_ben;
          v_res := jsonb_build_object('resultado', 'ok', 'detalle', jsonb_build_object('ticket_id', v_tid));
        end if;

      elsif v_tipo = 'venta' then
        if not has_perm(v_pid, 'ventas.operar') then raise exception 'No autorizado para vender en taquilla.'; end if;
        select id, order_code into v_order, v_code from orders where offline_id = v_lid;
        if found then
          v_res := jsonb_build_object('resultado', 'ok', 'detalle', jsonb_build_object('order_code', v_code));
        else
          begin v_zone := (reg->>'zone_id')::uuid; exception when others then v_zone := null; end;
          v_cant := coalesce((reg->>'cantidad')::int, 0);
          if v_cant < 1 or v_cant > 50 then raise exception 'La cantidad de boletos no es válida.'; end if;
          select pc.nombre into v_zona from price_categories pc
           where pc.id = v_zone and pc.production_id = v_pid and pc.cupo is not null for update;
          if not found then raise exception 'Esa zona de entrada general no existe en esta obra.'; end if;
          select promo_precio(ppc.performance_id, ppc.price_category_id, ppc.price), coalesce(ppc.cupo, (select cupo from price_categories where id = v_zone))
            into v_precio, v_cupo
            from performance_price_categories ppc where ppc.performance_id = p_performance and ppc.price_category_id = v_zone;
          if not found then raise exception 'Esa zona no tiene precio en esta función.'; end if;
          select count(*) into v_ocup from tickets t
           where t.performance_id = p_performance and t.price_category_id = v_zone and t.seat_id is null and t.is_active;
          v_lleno := v_ocup + v_cant > v_cupo;
          -- Lo que se cobró en la puerta manda; si no viene, el precio de la zona.
          v_monto := coalesce(nullif(reg->>'monto', '')::numeric, v_precio * v_cant);
          if v_monto < 0 then raise exception 'El monto no es válido.'; end if;
          v_unit := round(v_monto / v_cant, 2);
          v_seller := null;
          if nullif(btrim(reg->>'seller_codigo'), '') is not null then
            select s.id into v_seller from sellers s where s.codigo = upper(btrim(reg->>'seller_codigo')) and s.active
               and seller_active_in(s.id, v_pid);
          end if;
          insert into orders (performance_id, status, buyer_nombre, buyer_telefono, total, seller_id, created_by_staff_id,
                              approved_by, approved_at, created_at, metodo_pago, offline_id, nota_venta)
          values (p_performance, 'aprobado',
                  left(coalesce(nullif(btrim(reg->>'nombre'), ''), 'Venta en taquilla'), 120),
                  left(coalesce(nullif(btrim(reg->>'telefono'), ''), 'Sin teléfono'), 40),
                  v_unit * v_cant, v_seller, auth.uid(), auth.uid(), v_at, v_at, 'efectivo', v_lid,
                  'Venta en taquilla sin internet' || case when v_lleno then '. REVISAR: la zona ya no tenía cupo (la gente ya entró).' else '' end)
          returning id, order_code into v_order, v_code;
          insert into tickets (order_id, performance_id, seat_id, price_category_id, unit_price, is_active, checked_in_at, checked_in_by)
          select v_order, p_performance, null, v_zone, v_unit, true, v_at, auth.uid() from generate_series(1, v_cant);
          perform _audit_venta('venta_sin_internet', v_order, jsonb_build_object('cantidad', v_cant, 'zona', v_zona, 'at', v_at,
                     'dispositivo', p_dispositivo, 'sin_cupo', v_lleno, 'vendedor_no_encontrado',
                     nullif(btrim(reg->>'seller_codigo'), '') is not null and v_seller is null));
          v_res := jsonb_build_object('resultado', case when v_lleno then 'sin_cupo' else 'ok' end,
                     'detalle', jsonb_build_object('order_code', v_code, 'total', v_unit * v_cant,
                       'revisar', case when v_lleno then 'Se vendió sin cupo; la orden quedó marcada para revisión.' end));
        end if;

      else
        v_res := jsonb_build_object('resultado', 'error', 'detalle', 'Tipo de registro no válido.');
      end if;
    exception when others then
      v_res := jsonb_build_object('resultado', 'error', 'detalle', sqlerrm);
    end;

    v_res := jsonb_build_object('local_id', v_lid) || v_res;
    -- Los errores no se guardan: así el teléfono puede volver a intentarlos.
    if v_res->>'resultado' <> 'error' then
      insert into puerta_sin_internet_registros (local_id, sesion_id, performance_id, dispositivo, usuario, tipo, resultado)
      values (v_lid, v_ses, p_performance, p_dispositivo, auth.uid(), coalesce(v_tipo, 'entrada'), v_res)
      on conflict (local_id) do nothing;
    end if;
    v_n := v_n + 1;
    if v_res->>'resultado' <> 'ok' then v_conf := v_conf + 1; end if;
    v_out := v_out || jsonb_build_array(v_res);
  end loop;

  update puerta_sin_internet_sesiones set registros = v_n, conflictos = v_conf where id = v_ses;
  return jsonb_build_object('sesion_id', v_ses, 'resultados', v_out);
end $$;
revoke all on function puerta_sincronizar(uuid, text, timestamptz, timestamptz, jsonb) from public, anon;
grant execute on function puerta_sincronizar(uuid, text, timestamptz, timestamptz, jsonb) to authenticated;

commit;
