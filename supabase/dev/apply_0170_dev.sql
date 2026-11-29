-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0170: venta física eligiendo en el mapa (zona, fila completa o asientos sueltos). Solo agrega una función.
-- Correr DESPUÉS de apply_0169_dev.sql. Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
  if to_regclass('lote_boletos') is null then raise exception 'ABORTADO: falta correr apply_0169_dev.sql.'; end if;
end $$;
-- DARF 2.0 — 0170: venta física eligiendo en el mapa (Diego 2026-11-29).
-- Antes el lote se armaba por la «sección» del asiento (centro, izquierda…). Ahora se elige en el mapa: toda una zona
-- (Preferente, VIP…), una fila completa o asientos sueltos. lote_fisico_crear_asientos aparta exactamente esos
-- asientos; los que ya no estén libres (alguien los compró mientras tanto) se saltan y se avisa cuántos.

create or replace function lote_fisico_crear_asientos(p_performance uuid, p_nombre text, p_seats uuid[])
returns json language plpgsql security definer set search_path = public as $$
declare pid text; v_lote uuid; r record; n int := 0; v_folio text; pedidos int := coalesce(cardinality(p_seats), 0);
begin
  select production_id into pid from performances where id = p_performance;
  if pid is null then raise exception 'La función no existe.'; end if;
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  if exists (select 1 from performances where id = p_performance and cancelada_at is not null) then raise exception 'Esta función se canceló.'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'Ponle nombre al lote (por ejemplo «Feria del circo»).'; end if;
  if pedidos = 0 then raise exception 'Elige al menos un asiento en el mapa.'; end if;
  if pedidos > 600 then raise exception 'Son demasiados asientos para un solo lote (máximo 600).'; end if;
  if not exists (select 1 from _lote_libres(p_performance) l where l.seat_id = any(p_seats)) then
    raise exception 'Esos asientos ya no están libres. Actualiza el mapa.';
  end if;
  insert into lotes_fisicos (performance_id, nombre) values (p_performance, left(btrim(p_nombre), 80)) returning id into v_lote;
  for r in select * from _lote_libres(p_performance) l where l.seat_id = any(p_seats)
            order by l.seccion, length(l.fila), l.fila, l.numero nulls last loop
    -- blocked_seats tiene llave por función y asiento: si otro lo apartó al mismo tiempo, no se inserta y se salta.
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
  if n = 0 then raise exception 'Alguien apartó o vendió esos asientos al mismo tiempo. Actualiza el mapa.'; end if;
  return json_build_object('lote', v_lote, 'apartados', n, 'omitidos', pedidos - n);
end $$;
revoke all on function lote_fisico_crear_asientos(uuid, text, uuid[]) from public, anon;
grant execute on function lote_fisico_crear_asientos(uuid, text, uuid[]) to authenticated;


select 'Listo: 0170 aplicada (venta física con el mapa).' as resultado;
