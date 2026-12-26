-- 0201: alias de una orden (cómo la conoce el equipo: "Tía de Sofi", "Maestra Rosa"). Solo lo ve el equipo en el
-- panel, junto con la nota (nota_venta, 0173). Se guarda con orden_datos_venta (mismo permiso y bitácora).
begin;

alter table orders add column if not exists alias text check (char_length(alias) <= 60);

create or replace function orden_datos_venta(p_order uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare o orders%rowtype; pid text := order_production(p_order); nuevo orders%rowtype;
begin
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'La orden no existe'; end if;
  if p ? 'canal_id' and nullif(p->>'canal_id', '') is not null
     and not exists (select 1 from venta_canales where id = (p->>'canal_id')::uuid and production_id = pid) then
    raise exception 'Ese canal no es de esta obra.';
  end if;
  if p ? 'institucion_id' and nullif(p->>'institucion_id', '') is not null
     and not exists (select 1 from instituciones where id = (p->>'institucion_id')::uuid and production_id = pid) then
    raise exception 'Esa institución no es de esta obra.';
  end if;
  if p ? 'seller_id' and nullif(p->>'seller_id', '') is not null and not exists (select 1 from sellers where id = (p->>'seller_id')::uuid) then
    raise exception 'Ese vendedor no existe.';
  end if;
  update orders set
    canal_id = case when p ? 'canal_id' then nullif(p->>'canal_id', '')::uuid else canal_id end,
    institucion_id = case when p ? 'institucion_id' then nullif(p->>'institucion_id', '')::uuid else institucion_id end,
    seller_id = case when p ? 'seller_id' then nullif(p->>'seller_id', '')::uuid else seller_id end,
    nota_venta = case when p ? 'nota_venta' then _texto_corto(p->>'nota_venta', 500) else nota_venta end,
    alias = case when p ? 'alias' then _texto_corto(p->>'alias', 60) else alias end,
    limite_pago = case when p ? 'limite_pago' then nullif(p->>'limite_pago', '')::date else limite_pago end,
    cuenta_deposito = case when p ? 'cuenta_deposito' then _texto_corto(p->>'cuenta_deposito', 80) else cuenta_deposito end
   where id = p_order returning * into nuevo;
  insert into audit_log (tabla, accion, registro_id, production_id, antes, despues)
  values ('orders', 'datos_venta', p_order::text, pid,
          jsonb_build_object('canal_id', o.canal_id, 'institucion_id', o.institucion_id, 'seller_id', o.seller_id, 'nota_venta', o.nota_venta, 'alias', o.alias, 'limite_pago', o.limite_pago, 'cuenta_deposito', o.cuenta_deposito),
          jsonb_build_object('canal_id', nuevo.canal_id, 'institucion_id', nuevo.institucion_id, 'seller_id', nuevo.seller_id, 'nota_venta', nuevo.nota_venta, 'alias', nuevo.alias, 'limite_pago', nuevo.limite_pago, 'cuenta_deposito', nuevo.cuenta_deposito));
end $$;

commit;
