-- DARF 2.0 — SOLO PARA "DARF 2.0 DEV". Deshace 0173 si algo saliera mal (no toca lo que ya existía antes de 0173).
-- OJO: borra lo que se haya capturado en las secciones nuevas (instituciones, cobranza, cortesías, metas, paquetes,
-- configuración) y los datos nuevos de cada orden (canal, nota, comprobante, verificación). Las órdenes y boletos quedan.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
begin;
drop function if exists ventas_ordenes(text), ventas_tablero(text), ventas_vendedores(text), lugares_funcion(uuid), acceso_vip(uuid),
  cortesia_decidir(uuid, boolean, text), cortesia_entregar(uuid, uuid), _cortesias_usadas(text), boleto_cambiar_asiento(uuid, uuid),
  orden_cambiar_funcion(uuid, uuid), orden_aplicar_paquete(uuid, uuid), orden_aprobar_descuento(uuid), boleto_precio(uuid, numeric),
  _precio_lista(tickets), orden_verificar_pago(uuid, boolean, text), orden_comprobante(uuid, text), orden_datos_venta(uuid, jsonb),
  _vendedor_tipo(uuid, text), _orden_canal(orders, text), venta_canales_iniciar(text);
drop policy if exists comprobantes_read on storage.objects;
drop policy if exists comprobantes_upload on storage.objects;
drop policy if exists comprobantes_remove on storage.objects;
alter table orders
  drop column if exists canal_id, drop column if exists institucion_id, drop column if exists nota_venta, drop column if exists limite_pago,
  drop column if exists paquete_id, drop column if exists comprobante_path, drop column if exists cuenta_deposito,
  drop column if exists pago_verificado_at, drop column if exists pago_verificado_por, drop column if exists descuento_especial,
  drop column if exists descuento_aprobado_por, drop column if exists descuento_aprobado_at;
drop table if exists cobranza_contactos, cortesia_solicitudes, institucion_comision_pagos, instituciones, venta_metas_vendedor,
  venta_premios, venta_incentivos, venta_paquetes, venta_plantillas, venta_metas_semana, venta_canales, venta_config;
drop function if exists _orden_obra(uuid), _venta_ve(text);
alter table role_permissions disable trigger role_permissions_protect;
delete from role_permissions where permission_id in ('ventas.configurar', 'cortesias.aprobar', 'dinero.verificar', 'instituciones.gestionar');
alter table role_permissions enable trigger role_permissions_protect;
delete from permissions where id in ('ventas.configurar', 'cortesias.aprobar', 'dinero.verificar', 'instituciones.gestionar');
commit;
-- La carpeta "comprobantes" se queda (Supabase no deja borrar una carpeta con archivos desde SQL).
