-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0173: Ventas ordenada y ampliada (cobranza, instituciones, cortesías, dinero, metas, paquetes, configuración).
-- Solo agrega; no cambia ninguna orden, boleto ni asiento. Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
-- 0173 · Ventas ordenada y ampliada para ejecutar un plan de ventas (Diego 2026-12-13).
--   Todo es por obra y por función, y configurable (para Showman, Encanto, Grease…). Solo AGREGA tablas, columnas y
--   funciones: ninguna orden, boleto ni asiento existente cambia. Los estados de la base siguen igual; en pantalla:
--   pendiente = Apartado, aprobado = Pagado (o Cortesía si su método es cortesía), rechazado = Cancelado o Liberado.
--   * Configuración de venta por obra: WhatsApp, fecha límite de pago de apartados, metas (lugares, dinero, por semana,
--     por canal, por vendedor), tope de cortesías, comisión de escuelas, cuentas de depósito, zonas VIP.
--   * Cada orden: canal de origen, institución, nota, fecha límite propia, paquete, comprobante, cuenta y verificación
--     del pago (finanzas), descuento especial con aprobación.
--   * Cobranza: registro de cada contacto con quien apartó. Liberar = cancelar con confirmación (función de siempre).
--   * Instituciones y grupos (mini CRM) con comisión de escuelas y sus pagos.
--   * Cortesías: solicitudes con aprobación y tope (pasarse del tope solo con el Director).
--   * Paquetes (se aplican a una orden desde el panel), incentivos de vendedores y premios canjeados.
--   * Plantillas de WhatsApp editables, metas semanales y por canal.
--   * Cambiar una orden de función y un boleto de asiento. Mapa con el estado de cada lugar. Lista VIP.
--   * Bitácora: todo cambio queda en audit_log (quién, cuándo, antes y después).
begin;

-- ════════ Permisos nuevos (grupo Boletería) ════════
insert into permissions (id, grupo, descripcion, orden) values
  ('ventas.configurar', 'Boletería', 'Configurar la venta: metas, paquetes, canales, plantillas de WhatsApp y fecha límite de pago', 36),
  ('cortesias.aprobar', 'Boletería', 'Aprobar cortesías (pasarse del tope solo el Director)', 37),
  ('dinero.verificar', 'Boletería', 'Finanzas: verificar depósitos, aprobar descuentos especiales y pagar comisiones de escuelas', 38),
  ('instituciones.gestionar', 'Boletería', 'Instituciones y grupos: escuelas, empresas, alianzas, academias y parroquias', 39)
on conflict (id) do nothing;
-- Quien ya maneja funciones y venta (Producción, Dirección de la obra) los tiene; los demás se dan en Permisos.
alter table role_permissions disable trigger role_permissions_protect;
insert into role_permissions (role_id, permission_id)
select r.role_id, p.id from (values ('productor'), ('direccion_general')) r(role_id)
  cross join (values ('ventas.configurar'), ('cortesias.aprobar'), ('dinero.verificar'), ('instituciones.gestionar')) p(id)
 where exists (select 1 from panel_roles where id = r.role_id)
on conflict do nothing;
alter table role_permissions enable trigger role_permissions_protect;

create or replace function _venta_ve(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm(pid, 'ventas.ver') or has_perm(pid, 'ventas.operar') or has_perm(pid, 'reportes.ver')
      or has_perm(pid, 'dinero.verificar') or has_perm(pid, 'cortesias.aprobar') or has_perm(pid, 'instituciones.gestionar')
      or has_perm(pid, 'ventas.configurar')
$$;

-- ════════ Configuración por obra ════════
create table if not exists venta_config (
  production_id text primary key references productions(id) on delete cascade,
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$'),
  fecha_limite_pago date,
  meta_lugares int check (meta_lugares is null or meta_lugares >= 0),
  meta_dinero numeric(12,2) check (meta_dinero is null or meta_dinero >= 0),
  meta_dinero_desde date,
  cortesias_tope int check (cortesias_tope is null or cortesias_tope >= 0),
  comision_escuela numeric(10,2) not null default 40 check (comision_escuela >= 0),
  meta_elenco int not null default 15 check (meta_elenco >= 0),
  meta_equipo int not null default 7 check (meta_equipo >= 0),
  cuentas text[] not null default '{}',
  zonas_vip text[] not null default '{VIP}',
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

create table if not exists venta_canales (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  meta int check (meta is null or meta >= 0),
  orden int not null default 0,
  activo boolean not null default true,
  unique (production_id, nombre)
);

create table if not exists venta_metas_semana (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  fecha date not null,
  meta int not null check (meta >= 0),
  alerta int check (alerta is null or alerta >= 0),
  unique (production_id, fecha)
);

create table if not exists venta_plantillas (
  production_id text not null references productions(id) on delete cascade,
  clave text not null check (clave ~ '^[a-z_]{2,40}$'),
  texto text not null check (length(texto) between 1 and 2000),
  updated_at timestamptz not null default now(),
  primary key (production_id, clave)
);

-- Paquetes: se aplican a una orden desde el panel (no cambian el precio de la página pública).
--   precio_fijo: cada lugar a ese precio. pct_descuento: % a todos. cada_n + ultimo_pct: el N-ésimo de cada N con ese %
--   ("Familia 4: el 4o a mitad"). cortesias_cada: 1 cortesía por cada N (grupo 10+, maestro por cada 20).
--   zonas: en qué zonas aplica (vacío = todas). comision: lo que se queda la escuela por lugar.
create table if not exists venta_paquetes (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  descripcion text check (length(descripcion) <= 400),
  activo boolean not null default true,
  min_lugares int not null default 1 check (min_lugares >= 1),
  precio_fijo numeric(10,2) check (precio_fijo is null or precio_fijo >= 0),
  pct_descuento numeric(5,2) check (pct_descuento is null or pct_descuento between 0 and 100),
  cada_n int check (cada_n is null or cada_n >= 2),
  ultimo_pct numeric(5,2) check (ultimo_pct is null or ultimo_pct between 0 and 100),
  cortesias_cada int check (cortesias_cada is null or cortesias_cada >= 1),
  zonas uuid[] not null default '{}',
  comision numeric(10,2) check (comision is null or comision >= 0),
  regalo boolean not null default false,
  orden int not null default 0
);

create table if not exists venta_incentivos (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  pagados int not null check (pagados >= 1),
  premio text not null check (length(btrim(premio)) between 1 and 200),
  para text not null default 'todos' check (para in ('todos', 'elenco', 'equipo', 'externo')),
  orden int not null default 0
);

create table if not exists venta_premios (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  seller_id uuid not null references sellers(id) on delete cascade,
  incentivo_id uuid not null references venta_incentivos(id) on delete cascade,
  canjeado_at timestamptz not null default now(),
  canjeado_por uuid default auth.uid(),
  nota text check (length(nota) <= 300),
  unique (seller_id, incentivo_id)
);

create table if not exists venta_metas_vendedor (
  production_id text not null references productions(id) on delete cascade,
  seller_id uuid not null references sellers(id) on delete cascade,
  meta int not null check (meta >= 0),
  primary key (production_id, seller_id)
);

-- ════════ Instituciones y grupos (mini CRM) ════════
create table if not exists instituciones (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 1 and 120),
  tipo text not null default 'escuela' check (tipo in ('escuela', 'empresa', 'alianza', 'academia', 'parroquia', 'grupo', 'otro')),
  zona text check (length(zona) <= 80),
  contacto text check (length(contacto) <= 120),
  telefono text check (length(telefono) <= 30),
  responsable text check (length(responsable) <= 80),
  estado text not null default 'por_contactar' check (estado in ('por_contactar', 'contactado', 'propuesta', 'visita', 'cerrado', 'perdido')),
  proxima_accion text check (length(proxima_accion) <= 200),
  proxima_fecha date,
  lugares_comprometidos int check (lugares_comprometidos is null or lugares_comprometidos >= 0),
  performance_id uuid references performances(id) on delete set null,
  paquete_id uuid references venta_paquetes(id) on delete set null,
  comision_por_lugar numeric(10,2) check (comision_por_lugar is null or comision_por_lugar >= 0),
  notas text check (length(notas) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists instituciones_obra_idx on instituciones(production_id, estado);

create table if not exists institucion_comision_pagos (
  id uuid primary key default gen_random_uuid(),
  institucion_id uuid not null references instituciones(id) on delete cascade,
  monto numeric(10,2) not null check (monto > 0),
  nota text check (length(nota) <= 300),
  pagado_at timestamptz not null default now(),
  pagado_por uuid default auth.uid()
);

-- ════════ Cortesías: solicitudes con aprobación ════════
create table if not exists cortesia_solicitudes (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  performance_id uuid references performances(id) on delete set null,
  para text not null check (length(btrim(para)) between 1 and 120),
  motivo text not null check (motivo in ('premio_vendedor', 'organizador', 'influencer', 'prensa', 'invitado', 'maestro', 'produccion', 'otro')),
  pidio text check (length(pidio) <= 80),
  lugares int not null default 1 check (lugares between 1 and 50),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada', 'entregada')),
  nota text check (length(nota) <= 300),
  aprobada_por uuid references auth.users(id) on delete set null,
  aprobada_at timestamptz,
  order_id uuid references orders(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists cortesia_solicitudes_obra_idx on cortesia_solicitudes(production_id, estado);

-- ════════ Órdenes: datos de venta ════════
alter table orders
  add column if not exists canal_id uuid references venta_canales(id) on delete set null,
  add column if not exists institucion_id uuid references instituciones(id) on delete set null,
  add column if not exists nota_venta text check (length(nota_venta) <= 500),
  add column if not exists limite_pago date,
  add column if not exists paquete_id uuid references venta_paquetes(id) on delete set null,
  add column if not exists comprobante_path text,
  add column if not exists cuenta_deposito text check (length(cuenta_deposito) <= 80),
  add column if not exists pago_verificado_at timestamptz,
  add column if not exists pago_verificado_por uuid references auth.users(id) on delete set null,
  add column if not exists descuento_especial boolean not null default false,
  add column if not exists descuento_aprobado_por uuid references auth.users(id) on delete set null,
  add column if not exists descuento_aprobado_at timestamptz;
create index if not exists orders_canal_idx on orders(canal_id) where canal_id is not null;
create index if not exists orders_institucion_idx on orders(institucion_id) where institucion_id is not null;

create table if not exists cobranza_contactos (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  at timestamptz not null default now(),
  por uuid default auth.uid() references auth.users(id) on delete set null,
  medio text not null default 'whatsapp' check (medio in ('whatsapp', 'llamada', 'en_persona', 'otro')),
  resultado text not null check (resultado in ('recordatorio', 'va_a_pagar', 'pago', 'no_contesta', 'ya_no_quiere', 'otro')),
  nota text check (length(nota) <= 300)
);
create index if not exists cobranza_contactos_order_idx on cobranza_contactos(order_id);

-- ════════ Acceso (RLS) ════════
alter table venta_config enable row level security;
alter table venta_canales enable row level security;
alter table venta_metas_semana enable row level security;
alter table venta_plantillas enable row level security;
alter table venta_paquetes enable row level security;
alter table venta_incentivos enable row level security;
alter table venta_premios enable row level security;
alter table venta_metas_vendedor enable row level security;
alter table instituciones enable row level security;
alter table institucion_comision_pagos enable row level security;
alter table cortesia_solicitudes enable row level security;
alter table cobranza_contactos enable row level security;

do $$ declare t text; begin
  -- Configuración: la ve quien ve ventas; la cambia quien la configura.
  foreach t in array array['venta_config', 'venta_canales', 'venta_metas_semana', 'venta_plantillas', 'venta_paquetes', 'venta_incentivos', 'venta_metas_vendedor'] loop
    execute format('drop policy if exists %1$s_ver on %1$s', t);
    execute format('create policy %1$s_ver on %1$s for select to authenticated using (_venta_ve(production_id))', t);
    execute format('drop policy if exists %1$s_editar on %1$s', t);
    execute format('create policy %1$s_editar on %1$s for all to authenticated using (has_perm(production_id, ''ventas.configurar'')) with check (has_perm(production_id, ''ventas.configurar''))', t);
  end loop;
end $$;

drop policy if exists venta_premios_ver on venta_premios;
create policy venta_premios_ver on venta_premios for select to authenticated using (_venta_ve(production_id));
drop policy if exists venta_premios_editar on venta_premios;
create policy venta_premios_editar on venta_premios for all to authenticated
  using (has_perm(production_id, 'vendedores.gestionar') or has_perm(production_id, 'ventas.operar'))
  with check (has_perm(production_id, 'vendedores.gestionar') or has_perm(production_id, 'ventas.operar'));

drop policy if exists instituciones_ver on instituciones;
create policy instituciones_ver on instituciones for select to authenticated using (_venta_ve(production_id));
drop policy if exists instituciones_editar on instituciones;
create policy instituciones_editar on instituciones for all to authenticated
  using (has_perm(production_id, 'instituciones.gestionar')) with check (has_perm(production_id, 'instituciones.gestionar'));

drop policy if exists institucion_comision_pagos_ver on institucion_comision_pagos;
create policy institucion_comision_pagos_ver on institucion_comision_pagos for select to authenticated
  using (exists (select 1 from instituciones i where i.id = institucion_id and _venta_ve(i.production_id)));
drop policy if exists institucion_comision_pagos_editar on institucion_comision_pagos;
create policy institucion_comision_pagos_editar on institucion_comision_pagos for all to authenticated
  using (exists (select 1 from instituciones i where i.id = institucion_id and has_perm(i.production_id, 'dinero.verificar')))
  with check (exists (select 1 from instituciones i where i.id = institucion_id and has_perm(i.production_id, 'dinero.verificar')));

drop policy if exists cortesia_solicitudes_ver on cortesia_solicitudes;
create policy cortesia_solicitudes_ver on cortesia_solicitudes for select to authenticated using (_venta_ve(production_id));
-- Pedir: quien vende o aprueba. Aprobar, rechazar y ligar la orden: con las funciones de abajo.
drop policy if exists cortesia_solicitudes_pedir on cortesia_solicitudes;
create policy cortesia_solicitudes_pedir on cortesia_solicitudes for insert to authenticated
  with check ((has_perm(production_id, 'ventas.operar') or has_perm(production_id, 'cortesias.aprobar')) and estado = 'pendiente' and aprobada_por is null);

-- Obra de una orden, para las reglas de acceso (order_production no se abre a las cuentas).
create or replace function _orden_obra(oid uuid) returns text
language sql stable security definer set search_path = public as $$
  select pf.production_id from orders o join performances pf on pf.id = o.performance_id where o.id = oid
$$;
revoke all on function _orden_obra(uuid) from public, anon;
grant execute on function _orden_obra(uuid) to authenticated;

drop policy if exists cobranza_contactos_ver on cobranza_contactos;
create policy cobranza_contactos_ver on cobranza_contactos for select to authenticated using (_venta_ve(_orden_obra(order_id)));
drop policy if exists cobranza_contactos_crear on cobranza_contactos;
create policy cobranza_contactos_crear on cobranza_contactos for insert to authenticated
  with check (has_perm(_orden_obra(order_id), 'ventas.operar') and por = auth.uid());

revoke all on venta_config, venta_canales, venta_metas_semana, venta_plantillas, venta_paquetes, venta_incentivos, venta_premios,
  venta_metas_vendedor, instituciones, institucion_comision_pagos, cortesia_solicitudes, cobranza_contactos from anon;

-- Bitácora de todo lo nuevo.
do $$ declare t text; begin
  foreach t in array array['venta_config', 'venta_canales', 'venta_metas_semana', 'venta_plantillas', 'venta_paquetes', 'venta_incentivos', 'venta_premios',
                           'venta_metas_vendedor', 'instituciones', 'institucion_comision_pagos', 'cortesia_solicitudes', 'cobranza_contactos'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
end $$;

-- ════════ Carpeta privada de comprobantes de depósito ════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 3145728, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = excluded.allowed_mime_types;
-- Ruta: <obra>/<orden>/<archivo>.
drop policy if exists comprobantes_read on storage.objects;
create policy comprobantes_read on storage.objects for select to authenticated
  using (bucket_id = 'comprobantes' and _venta_ve(split_part(name, '/', 1)));
drop policy if exists comprobantes_upload on storage.objects;
create policy comprobantes_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'comprobantes' and (has_perm(split_part(name, '/', 1), 'ventas.operar') or has_perm(split_part(name, '/', 1), 'dinero.verificar')));
drop policy if exists comprobantes_remove on storage.objects;
create policy comprobantes_remove on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and has_perm(split_part(name, '/', 1), 'dinero.verificar'));

-- ════════ Canales por omisión (la lista se edita en Configuración) ════════
create or replace function venta_canales_iniciar(pid text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _venta_ve(pid) then raise exception 'No autorizado'; end if;
  if exists (select 1 from venta_canales where production_id = pid) then return; end if;
  insert into venta_canales (production_id, nombre, orden)
  select pid, n, k from unnest(array['Elenco', 'Equipo', 'Escuela', 'Alianza o empresa', 'Academia', 'Parroquia o grupo',
                                     'Grupo de Facebook', 'Redes orgánicas', 'Anuncio', 'Influencer', 'Referido de comprador', 'Otro'])
         with ordinality as x(n, k);
end $$;

-- Canal de una orden: el que se registró; si no, Elenco o Equipo según su vendedor; si no, null (sin registrar).
create or replace function _orden_canal(o orders, pid text) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(o.canal_id, (
    select c.id from venta_canales c
     where c.production_id = pid and o.seller_id is not null
       and lower(c.nombre) = (select case when s.user_id is not null and seller_in_cast(s.user_id, pid) then 'elenco'
                                          when s.user_id is not null and exists (select 1 from production_members m where m.production_id = pid and m.user_id = s.user_id) then 'equipo'
                                     end from sellers s where s.id = o.seller_id)
     limit 1))
$$;

-- Tipo de vendedor en una obra: elenco, equipo o externo.
create or replace function _vendedor_tipo(sid uuid, pid text) returns text
language sql stable security definer set search_path = public as $$
  select case when s.user_id is not null and seller_in_cast(s.user_id, pid) then 'elenco'
              when s.user_id is not null and exists (select 1 from production_members m where m.production_id = pid and m.user_id = s.user_id) then 'equipo'
              else 'externo' end
    from sellers s where s.id = sid
$$;

-- ════════ Datos de venta de una orden ════════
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
    limite_pago = case when p ? 'limite_pago' then nullif(p->>'limite_pago', '')::date else limite_pago end,
    cuenta_deposito = case when p ? 'cuenta_deposito' then _texto_corto(p->>'cuenta_deposito', 80) else cuenta_deposito end
   where id = p_order returning * into nuevo;
  insert into audit_log (tabla, accion, registro_id, production_id, antes, despues)
  values ('orders', 'datos_venta', p_order::text, pid,
          jsonb_build_object('canal_id', o.canal_id, 'institucion_id', o.institucion_id, 'seller_id', o.seller_id, 'nota_venta', o.nota_venta, 'limite_pago', o.limite_pago, 'cuenta_deposito', o.cuenta_deposito),
          jsonb_build_object('canal_id', nuevo.canal_id, 'institucion_id', nuevo.institucion_id, 'seller_id', nuevo.seller_id, 'nota_venta', nuevo.nota_venta, 'limite_pago', nuevo.limite_pago, 'cuenta_deposito', nuevo.cuenta_deposito));
end $$;

-- Comprobante del depósito (ya subido a la carpeta "comprobantes").
create or replace function orden_comprobante(p_order uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := order_production(p_order);
begin
  if not (has_perm(pid, 'ventas.operar') or has_perm(pid, 'dinero.verificar')) then raise exception 'No autorizado'; end if;
  if p_path is not null and (p_path not like pid || '/' || p_order || '/%' or p_path like '%..%') then raise exception 'Ruta no válida.'; end if;
  update orders set comprobante_path = p_path where id = p_order;
  perform _audit_venta('comprobante', p_order, jsonb_build_object('comprobante', p_path is not null));
end $$;

-- Finanzas: el depósito se vio en la cuenta.
create or replace function orden_verificar_pago(p_order uuid, p_ok boolean, p_cuenta text default null) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := order_production(p_order);
begin
  if not has_perm(pid, 'dinero.verificar') then raise exception 'No autorizado'; end if;
  if p_ok and not exists (select 1 from orders where id = p_order and status = 'aprobado') then raise exception 'Solo se verifica una orden pagada.'; end if;
  update orders set pago_verificado_at = case when p_ok then now() end, pago_verificado_por = case when p_ok then auth.uid() end,
                    cuenta_deposito = coalesce(_texto_corto(p_cuenta, 80), cuenta_deposito)
   where id = p_order;
  perform _audit_venta(case when p_ok then 'pago_verificado' else 'pago_sin_verificar' end, p_order, jsonb_strip_nulls(jsonb_build_object('cuenta', p_cuenta)));
end $$;

-- Precio de lista de un boleto: el de su zona en su función.
create or replace function _precio_lista(t tickets) returns numeric
language sql stable security definer set search_path = public as $$
  select ppc.price from performance_price_categories ppc
   where ppc.performance_id = t.performance_id
     and ppc.price_category_id = coalesce((select s.price_category_id from seats s where s.id = t.seat_id), t.price_category_id)
$$;

-- Precio especial de un boleto (fuera de paquete): si queda abajo del de lista, la orden queda con descuento especial
-- por aprobar (finanzas).
create or replace function boleto_precio(p_ticket uuid, p_precio numeric) returns void
language plpgsql security definer set search_path = public as $$
declare t tickets%rowtype; pid text; lista numeric;
begin
  select * into t from tickets where id = p_ticket and is_active for update;
  if not found then raise exception 'El boleto no existe o está cancelado.'; end if;
  pid := order_production(t.order_id);
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  if p_precio is null or p_precio < 0 then raise exception 'Precio no válido.'; end if;
  lista := _precio_lista(t);
  update tickets set unit_price = p_precio where id = p_ticket;
  if lista is not null and p_precio < lista then
    update orders set descuento_especial = true, descuento_aprobado_por = null, descuento_aprobado_at = null
     where id = t.order_id and paquete_id is null;
  end if;
  perform _audit_venta('precio_boleto', t.order_id, jsonb_build_object('boleto', p_ticket, 'antes', t.unit_price, 'despues', p_precio, 'lista', lista));
end $$;

create or replace function orden_aprobar_descuento(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_perm(order_production(p_order), 'dinero.verificar') then raise exception 'No autorizado'; end if;
  update orders set descuento_aprobado_por = auth.uid(), descuento_aprobado_at = now() where id = p_order and descuento_especial;
  if not found then raise exception 'Esta orden no tiene descuento especial.'; end if;
  perform _audit_venta('descuento_aprobado', p_order);
end $$;

-- Aplicar un paquete a una orden: recalcula el precio de sus boletos desde el de lista. VIP u otras zonas fuera del
-- paquete no cambian; si ningún boleto entra o no llega al mínimo, no se aplica.
create or replace function orden_aplicar_paquete(p_order uuid, p_paquete uuid) returns json
language plpgsql security definer set search_path = public as $$
declare pid text := order_production(p_order); pk venta_paquetes%rowtype; o orders%rowtype; r record; k int := 0; n int; antes numeric; nuevo numeric;
begin
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  select * into o from orders where id = p_order for update;
  if o.metodo_pago = 'cortesia' then raise exception 'Una cortesía no lleva paquete.'; end if;
  if o.status = 'rechazado' then raise exception 'La orden está cancelada.'; end if;
  antes := o.total;
  if p_paquete is null then
    -- Quitar el paquete: todo regresa a precio de lista.
    update tickets t set unit_price = coalesce(_precio_lista(t), t.unit_price) where t.order_id = p_order and t.is_active;
    update orders set paquete_id = null where id = p_order;
    perform _audit_venta('paquete', p_order, jsonb_build_object('paquete', null, 'antes', antes));
    return json_build_object('aplicados', 0);
  end if;
  select * into pk from venta_paquetes where id = p_paquete and production_id = pid;
  if not found then raise exception 'Ese paquete no es de esta obra.'; end if;
  if not pk.activo then raise exception 'Ese paquete está desactivado.'; end if;
  select count(*) into n from tickets t
   where t.order_id = p_order and t.is_active
     and (cardinality(pk.zonas) = 0 or coalesce((select s.price_category_id from seats s where s.id = t.seat_id), t.price_category_id) = any(pk.zonas));
  if n = 0 then raise exception 'Ningún lugar de esta orden entra en ese paquete (revisa las zonas).'; end if;
  if n < pk.min_lugares then raise exception 'Ese paquete es desde % lugares; esta orden tiene %.', pk.min_lugares, n; end if;
  for r in select t.id, coalesce(_precio_lista(t), t.unit_price) as lista from tickets t
            where t.order_id = p_order and t.is_active
              and (cardinality(pk.zonas) = 0 or coalesce((select s.price_category_id from seats s where s.id = t.seat_id), t.price_category_id) = any(pk.zonas))
            order by 2 desc, t.id loop
    k := k + 1;
    nuevo := coalesce(pk.precio_fijo, r.lista);
    if pk.pct_descuento is not null then nuevo := round(nuevo * (1 - pk.pct_descuento / 100), 2); end if;
    if pk.cada_n is not null and pk.ultimo_pct is not null and k % pk.cada_n = 0 then nuevo := round(nuevo * (1 - pk.ultimo_pct / 100), 2); end if;
    update tickets set unit_price = nuevo where id = r.id;
  end loop;
  update orders set paquete_id = p_paquete, descuento_especial = false where id = p_order;
  perform _audit_venta('paquete', p_order, jsonb_build_object('paquete', pk.nombre, 'antes', antes, 'lugares', k));
  return json_build_object('aplicados', k);
end $$;

-- ════════ Cambiar de función y de asiento ════════
create or replace function orden_cambiar_funcion(p_order uuid, p_funcion uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := order_production(p_order); o orders%rowtype; r record;
begin
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'La orden no existe'; end if;
  if o.status = 'rechazado' then raise exception 'La orden está cancelada.'; end if;
  if o.performance_id = p_funcion then return; end if;
  if not exists (select 1 from performances where id = p_funcion and production_id = pid and cancelada_at is null) then
    raise exception 'Esa función no es de esta obra o está cancelada.';
  end if;
  -- Asientos: los mismos, si están libres y sin bloquear en la otra función.
  if exists (select 1 from tickets t where t.order_id = p_order and t.is_active and t.seat_id is not null
               and (exists (select 1 from tickets x where x.performance_id = p_funcion and x.seat_id = t.seat_id and x.is_active)
                    or exists (select 1 from blocked_seats b where b.performance_id = p_funcion and b.seat_id = t.seat_id))) then
    raise exception 'Alguno de sus asientos ya está ocupado o bloqueado en esa función. Cambia primero los asientos.';
  end if;
  -- Entrada general: que haya cupo en esa zona.
  for r in select t.price_category_id as zona, count(*)::int as n from tickets t
            where t.order_id = p_order and t.is_active and t.seat_id is null group by 1 loop
    if coalesce((select g.libres from general_availability(p_funcion) g where g.price_category_id = r.zona), 0) < r.n then
      raise exception 'No hay cupo suficiente en esa zona de la otra función.';
    end if;
  end loop;
  update orders set performance_id = p_funcion where id = p_order;
  update tickets set performance_id = p_funcion, seat_id = seat_id where order_id = p_order;
  perform _audit_venta('cambio_funcion', p_order, jsonb_build_object('de', o.performance_id, 'a', p_funcion));
end $$;

create or replace function boleto_cambiar_asiento(p_ticket uuid, p_seat uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t tickets%rowtype; pid text; antes text; despues text;
begin
  select * into t from tickets where id = p_ticket and is_active for update;
  if not found then raise exception 'El boleto no existe o está cancelado.'; end if;
  pid := order_production(t.order_id);
  if not has_perm(pid, 'ventas.operar') then raise exception 'No autorizado'; end if;
  if t.seat_id is null then raise exception 'Este boleto es de entrada general (sin asiento).'; end if;
  if not exists (select 1 from seats where id = p_seat and production_id = pid and is_active) then raise exception 'Ese asiento no existe.'; end if;
  if exists (select 1 from tickets x where x.performance_id = t.performance_id and x.seat_id = p_seat and x.is_active and x.id <> p_ticket)
     or exists (select 1 from blocked_seats b where b.performance_id = t.performance_id and b.seat_id = p_seat) then
    raise exception 'Ese asiento ya está ocupado o bloqueado.';
  end if;
  select seat_label into antes from seats where id = t.seat_id;
  select seat_label into despues from seats where id = p_seat;
  update tickets set seat_id = p_seat where id = p_ticket;
  perform _audit_venta('cambio_asiento', t.order_id, jsonb_build_object('de', antes, 'a', despues));
end $$;

-- ════════ Cortesías ════════
-- Lugares de cortesía de la obra: boletos de órdenes cortesía + solicitudes aprobadas sin entregar.
create or replace function _cortesias_usadas(pid text) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from tickets t join orders o on o.id = t.order_id join performances pf on pf.id = o.performance_id
           where pf.production_id = pid and t.is_active and o.status = 'aprobado' and o.metodo_pago = 'cortesia')
       + coalesce((select sum(lugares)::int from cortesia_solicitudes where production_id = pid and estado = 'aprobada' and order_id is null), 0)
$$;

create or replace function cortesia_decidir(p_id uuid, p_aprobar boolean, p_nota text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s cortesia_solicitudes%rowtype; tope int;
begin
  select * into s from cortesia_solicitudes where id = p_id for update;
  if not found then raise exception 'La solicitud no existe.'; end if;
  if not has_perm(s.production_id, 'cortesias.aprobar') then raise exception 'No autorizado'; end if;
  if s.estado <> 'pendiente' then raise exception 'Esta solicitud ya se decidió.'; end if;
  if p_aprobar then
    select cortesias_tope into tope from venta_config where production_id = s.production_id;
    if tope is not null and _cortesias_usadas(s.production_id) + s.lugares > tope and not is_admin() then
      raise exception 'Con esta se pasa del tope de cortesías (%). Solo el Director la puede aprobar.', tope;
    end if;
  end if;
  update cortesia_solicitudes set estado = case when p_aprobar then 'aprobada' else 'rechazada' end,
         aprobada_por = auth.uid(), aprobada_at = now(), nota = coalesce(_texto_corto(p_nota, 300), nota)
   where id = p_id;
end $$;

-- Ligar la orden de cortesía (hecha en taquilla) con su solicitud aprobada.
create or replace function cortesia_entregar(p_id uuid, p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s cortesia_solicitudes%rowtype;
begin
  select * into s from cortesia_solicitudes where id = p_id for update;
  if not found then raise exception 'La solicitud no existe.'; end if;
  if not (has_perm(s.production_id, 'ventas.operar') or has_perm(s.production_id, 'cortesias.aprobar')) then raise exception 'No autorizado'; end if;
  if s.estado <> 'aprobada' then raise exception 'Primero se aprueba la cortesía.'; end if;
  if order_production(p_order) is distinct from s.production_id then raise exception 'Esa orden no es de esta obra.'; end if;
  if not exists (select 1 from orders where id = p_order and status = 'aprobado' and metodo_pago = 'cortesia') then
    raise exception 'Esa orden no está marcada como cortesía.';
  end if;
  update cortesia_solicitudes set estado = 'entregada', order_id = p_order where id = p_id;
end $$;

-- ════════ Lista de órdenes con todo lo de venta ════════
create or replace function ventas_ordenes(pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not _venta_ve(pid) then raise exception 'No autorizado'; end if;
  -- (El vencimiento automático lo corre la página antes; aquí solo se lee.)
  return (
    select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', o.id, 'codigo', o.order_code, 'funcion', o.performance_id, 'status', o.status,
        'estado', case when o.status = 'pendiente' then 'apartado'
                       when o.status = 'aprobado' and o.metodo_pago = 'cortesia' then 'cortesia'
                       when o.status = 'aprobado' then 'pagado'
                       when o.vencida_at is not null or o.motivo ilike 'liberad%' then 'liberado'
                       else 'cancelado' end,
        'comprador', o.buyer_nombre, 'telefono', o.buyer_telefono,
        'lugares', (select count(*) from tickets t where t.order_id = o.id and (t.is_active or o.status = 'rechazado')),
        'detalle', (select string_agg(coalesce(s.seat_label, pc.nombre), ', ' order by s.seat_label) from tickets t
                      left join seats s on s.id = t.seat_id
                      left join price_categories pc on pc.id = coalesce(s.price_category_id, t.price_category_id)
                     where t.order_id = o.id and (t.is_active or o.status = 'rechazado')),
        'zonas', (select coalesce(jsonb_agg(distinct coalesce(s.price_category_id, t.price_category_id)), '[]') from tickets t
                    left join seats s on s.id = t.seat_id where t.order_id = o.id),
        'lista', (select coalesce(sum(coalesce(_precio_lista(t), t.unit_price)), 0) from tickets t where t.order_id = o.id and t.is_active),
        'total', o.total, 'metodo', o.metodo_pago, 'referencia', o.referencia,
        'canal_id', _orden_canal(o, pid), 'canal_registrado', o.canal_id is not null,
        'seller_id', o.seller_id, 'vendedor', (select s.nombre from sellers s where s.id = o.seller_id),
        'institucion_id', o.institucion_id, 'paquete_id', o.paquete_id, 'nota', o.nota_venta,
        'limite', coalesce(o.limite_pago, (select c.fecha_limite_pago from venta_config c where c.production_id = pid), o.expires_at::date),
        'comprobante', o.comprobante_path is not null, 'cuenta', o.cuenta_deposito,
        'verificado', o.pago_verificado_at, 'descuento_especial', o.descuento_especial and o.descuento_aprobado_at is null,
        'created_at', o.created_at, 'approved_at', o.approved_at, 'rejected_at', o.rejected_at,
        'registro', case when o.created_by_staff_id is null then 'pagina' else 'panel' end,
        'contactos', (select count(*) from cobranza_contactos c where c.order_id = o.id),
        'ultimo_contacto', (select max(c.at) from cobranza_contactos c where c.order_id = o.id)
      ) as x
        from orders o join performances pf on pf.id = o.performance_id
       where pf.production_id = pid
    ) q
  );
end $$;

-- ════════ Tablero (Resumen) ════════
create or replace function ventas_tablero(pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg venta_config%rowtype;
begin
  if not _venta_ve(pid) then raise exception 'No autorizado'; end if;
  select * into cfg from venta_config where production_id = pid;
  return jsonb_build_object(
    'funciones', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', pf.id, 'starts_at', pf.starts_at, 'capacidad', performance_capacity(pf.id),
        'pagados', (select count(*) from tickets t join orders o on o.id = t.order_id where t.performance_id = pf.id and t.is_active and o.status = 'aprobado' and coalesce(o.metodo_pago, '') <> 'cortesia'),
        'cortesias', (select count(*) from tickets t join orders o on o.id = t.order_id where t.performance_id = pf.id and t.is_active and o.status = 'aprobado' and o.metodo_pago = 'cortesia'),
        'apartados', (select count(*) from tickets t join orders o on o.id = t.order_id where t.performance_id = pf.id and t.is_active and o.status = 'pendiente'),
        'bloqueados', (select count(*) from blocked_seats b join seats s on s.id = b.seat_id and s.is_active where b.performance_id = pf.id
                         and not exists (select 1 from tickets t where t.performance_id = pf.id and t.seat_id = b.seat_id and t.is_active))
      ) order by pf.starts_at nulls last), '[]'::jsonb)
        from performances pf where pf.production_id = pid and pf.cancelada_at is null),
    'dinero', (
      select jsonb_build_object(
        'cobrado', coalesce(sum(o.total) filter (where o.status = 'aprobado'), 0),
        'cobrado_desde', coalesce(sum(o.total) filter (where o.status = 'aprobado' and (cfg.meta_dinero_desde is null or coalesce(o.approved_at, o.created_at) >= cfg.meta_dinero_desde)), 0),
        'por_cobrar', coalesce(sum(o.total) filter (where o.status = 'pendiente'), 0),
        'cobrado_hoy', coalesce(sum(o.total) filter (where o.status = 'aprobado' and (coalesce(o.approved_at, o.created_at) at time zone 'America/Mexico_City')::date = hoy_mx()), 0),
        'sin_verificar', count(*) filter (where o.status = 'aprobado' and coalesce(o.metodo_pago, '') not in ('cortesia', 'efectivo') and o.total > 0 and o.pago_verificado_at is null),
        'descuentos', coalesce(sum((select coalesce(sum(coalesce(_precio_lista(t), t.unit_price) - t.unit_price), 0) from tickets t where t.order_id = o.id and t.is_active))
                                 filter (where o.status = 'aprobado' and coalesce(o.metodo_pago, '') <> 'cortesia'), 0),
        'descuentos_por_aprobar', count(*) filter (where o.descuento_especial and o.descuento_aprobado_at is null and o.status <> 'rechazado'))
        from orders o join performances pf on pf.id = o.performance_id where pf.production_id = pid),
    'comision_escuelas', (
      select coalesce(sum(greatest(0, debe - pagado)), 0) from (
        select i.id,
               (select count(*) from tickets t join orders o on o.id = t.order_id where o.institucion_id = i.id and o.status = 'aprobado' and t.is_active and coalesce(o.metodo_pago, '') <> 'cortesia')
                 * coalesce(i.comision_por_lugar, (select p.comision from venta_paquetes p where p.id = i.paquete_id), case when i.tipo = 'escuela' then coalesce(cfg.comision_escuela, 40) else 0 end) as debe,
               (select coalesce(sum(monto), 0) from institucion_comision_pagos c where c.institucion_id = i.id) as pagado
          from instituciones i where i.production_id = pid) x),
    -- Avance acumulado por día (lugares ocupados: pagados, cortesías y apartados vivos), para la gráfica.
    'diario', (
      select coalesce(jsonb_agg(jsonb_build_object('fecha', d, 'lugares', n) order by d), '[]'::jsonb) from (
        select (o.created_at at time zone 'America/Mexico_City')::date as d, count(*)::int as n
          from tickets t join orders o on o.id = t.order_id join performances pf on pf.id = o.performance_id
         where pf.production_id = pid and t.is_active and o.status in ('aprobado', 'pendiente')
         group by 1) z),
    'canales', (
      select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'meta', c.meta, 'lugares', coalesce(v.lugares, 0), 'pagados', coalesce(v.pagados, 0)) order by c.orden, c.nombre), '[]'::jsonb)
        from venta_canales c
        left join (
          select _orden_canal(o, pid) as canal, count(*)::int as lugares, count(*) filter (where o.status = 'aprobado')::int as pagados
            from tickets t join orders o on o.id = t.order_id join performances pf on pf.id = o.performance_id
           where pf.production_id = pid and t.is_active and o.status in ('aprobado', 'pendiente')
           group by 1) v on v.canal = c.id
       where c.production_id = pid and c.activo),
    'sin_canal', (
      select count(*)::int from tickets t join orders o on o.id = t.order_id join performances pf on pf.id = o.performance_id
       where pf.production_id = pid and t.is_active and o.status in ('aprobado', 'pendiente') and _orden_canal(o, pid) is null),
    'top_semana', (
      select coalesce(jsonb_agg(jsonb_build_object('seller_id', x.seller_id, 'nombre', x.nombre, 'lugares', x.n) order by x.n desc, x.nombre), '[]'::jsonb) from (
        select o.seller_id, s.nombre, count(*)::int as n
          from tickets t join orders o on o.id = t.order_id join performances pf on pf.id = o.performance_id join sellers s on s.id = o.seller_id
         where pf.production_id = pid and t.is_active and o.status = 'aprobado' and coalesce(o.metodo_pago, '') <> 'cortesia'
           and coalesce(o.approved_at, o.created_at) >= now() - interval '7 days'
         group by 1, 2 order by 3 desc, 2 limit 5) x),
    'apartados_vencidos', (
      select count(*)::int from orders o join performances pf on pf.id = o.performance_id
       where pf.production_id = pid and o.status = 'pendiente' and coalesce(o.limite_pago, cfg.fecha_limite_pago) < hoy_mx()),
    'cortesias_usadas', _cortesias_usadas(pid),
    'cortesias_por_aprobar', (select count(*)::int from cortesia_solicitudes where production_id = pid and estado = 'pendiente'),
    'config', to_jsonb(cfg),
    'metas_semana', (select coalesce(jsonb_agg(jsonb_build_object('fecha', fecha, 'meta', meta, 'alerta', alerta) order by fecha), '[]'::jsonb) from venta_metas_semana where production_id = pid)
  );
end $$;

-- ════════ Vendedores: avance, metas y premios ════════
create or replace function ventas_vendedores(pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cfg venta_config%rowtype;
begin
  if not _venta_ve(pid) then raise exception 'No autorizado'; end if;
  select * into cfg from venta_config where production_id = pid;
  return (
    select coalesce(jsonb_agg(x order by (x->>'pagados')::int desc, x->>'nombre'), '[]'::jsonb) from (
      select jsonb_build_object(
        'seller_id', l.seller_id, 'nombre', l.nombre, 'codigo', l.codigo, 'activo', l.activo, 'tipo', _vendedor_tipo(l.seller_id, pid),
        'pagados', coalesce(v.pagados, 0), 'apartados', coalesce(v.apartados, 0), 'semana', coalesce(v.semana, 0),
        'meta', coalesce((select m.meta from venta_metas_vendedor m where m.production_id = pid and m.seller_id = l.seller_id),
                         case _vendedor_tipo(l.seller_id, pid) when 'elenco' then coalesce(cfg.meta_elenco, 15) when 'equipo' then coalesce(cfg.meta_equipo, 7) end),
        'premios', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'pagados', i.pagados, 'premio', i.premio,
                                                                 'canjeado', exists (select 1 from venta_premios p where p.seller_id = l.seller_id and p.incentivo_id = i.id))
                                              order by i.pagados), '[]'::jsonb)
                      from venta_incentivos i
                     where i.production_id = pid and coalesce(v.pagados, 0) >= i.pagados and (i.para = 'todos' or i.para = _vendedor_tipo(l.seller_id, pid)))
      ) as x
        from seller_list(pid) l
        left join (
          select o.seller_id,
                 count(*) filter (where o.status = 'aprobado' and coalesce(o.metodo_pago, '') <> 'cortesia')::int as pagados,
                 count(*) filter (where o.status = 'pendiente')::int as apartados,
                 count(*) filter (where o.status = 'aprobado' and coalesce(o.metodo_pago, '') <> 'cortesia' and coalesce(o.approved_at, o.created_at) >= now() - interval '7 days')::int as semana
            from tickets t join orders o on o.id = t.order_id join performances pf on pf.id = o.performance_id
           where pf.production_id = pid and t.is_active and o.seller_id is not null
           group by 1) v on v.seller_id = l.seller_id
    ) q
  );
end $$;

-- ════════ Mapa: estado de cada lugar en una función ════════
create or replace function lugares_funcion(p_funcion uuid)
returns table (seat_id uuid, etiqueta text, fila text, numero int, seccion text, lado text, pos_x real, pos_y real, zona_id uuid,
               estado text, order_id uuid, codigo text, comprador text, vendedor text)
language plpgsql stable security definer set search_path = public as $$
declare pid text;
begin
  select production_id into pid from performances where id = p_funcion;
  if pid is null or not _venta_ve(pid) then raise exception 'No autorizado'; end if;
  return query
    select s.id, s.seat_label, s.seat_row, s.seat_number, s.section, s.lado, s.pos_x, s.pos_y, s.price_category_id,
           case when o.id is null and b.seat_id is not null then 'bloqueado'
                when o.id is null then 'libre'
                when o.status = 'pendiente' then 'apartado'
                when o.metodo_pago = 'cortesia' then 'cortesia'
                else 'pagado' end,
           o.id, o.order_code, o.buyer_nombre, (select sl.nombre from sellers sl where sl.id = o.seller_id)
      from seats s
      left join tickets t on t.seat_id = s.id and t.performance_id = p_funcion and t.is_active
      left join orders o on o.id = t.order_id
      left join blocked_seats b on b.seat_id = s.id and b.performance_id = p_funcion
     where s.production_id = pid and s.is_active
     order by s.section, s.seat_row, s.seat_number;
end $$;

-- ════════ Acceso: lista VIP de una función ════════
create or replace function acceso_vip(p_funcion uuid)
returns table (ticket_id uuid, codigo text, comprador text, telefono text, lugar text, zona text, entro timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare pid text;
begin
  select production_id into pid from performances where id = p_funcion;
  if pid is null or not (has_perm(pid, 'puerta.validar') or _venta_ve(pid)) then raise exception 'No autorizado'; end if;
  return query
    select t.id, o.order_code, o.buyer_nombre, o.buyer_telefono, coalesce(s.seat_label, pc.nombre), pc.nombre, t.checked_in_at
      from tickets t join orders o on o.id = t.order_id
      left join seats s on s.id = t.seat_id
      join price_categories pc on pc.id = coalesce(s.price_category_id, t.price_category_id)
     where t.performance_id = p_funcion and t.is_active and o.status = 'aprobado'
       and lower(pc.nombre) = any(select lower(z) from unnest(coalesce((select c.zonas_vip from venta_config c where c.production_id = pid), '{VIP}')) z)
     order by o.buyer_nombre, 5;
end $$;

-- ════════ Permisos de ejecución ════════
revoke all on function _venta_ve(text), venta_canales_iniciar(text), _orden_canal(orders, text), _vendedor_tipo(uuid, text),
  orden_datos_venta(uuid, jsonb), orden_comprobante(uuid, text), orden_verificar_pago(uuid, boolean, text), _precio_lista(tickets),
  boleto_precio(uuid, numeric), orden_aprobar_descuento(uuid), orden_aplicar_paquete(uuid, uuid), orden_cambiar_funcion(uuid, uuid),
  boleto_cambiar_asiento(uuid, uuid), _cortesias_usadas(text), cortesia_decidir(uuid, boolean, text), cortesia_entregar(uuid, uuid),
  ventas_ordenes(text), ventas_tablero(text), ventas_vendedores(text), lugares_funcion(uuid), acceso_vip(uuid) from public, anon;
grant execute on function _venta_ve(text), venta_canales_iniciar(text), orden_datos_venta(uuid, jsonb), orden_comprobante(uuid, text),
  orden_verificar_pago(uuid, boolean, text), boleto_precio(uuid, numeric), orden_aprobar_descuento(uuid), orden_aplicar_paquete(uuid, uuid),
  orden_cambiar_funcion(uuid, uuid), boleto_cambiar_asiento(uuid, uuid), cortesia_decidir(uuid, boolean, text), cortesia_entregar(uuid, uuid),
  ventas_ordenes(text), ventas_tablero(text), ventas_vendedores(text), lugares_funcion(uuid), acceso_vip(uuid) to authenticated;

commit;

-- ════════ Showman: el plan de ventas ya cargado (todo se puede cambiar en Ventas, Configuración) ════════
-- Solo si aún no tiene configuración. No toca órdenes, boletos ni asientos.
do $$ declare gen uuid; vip uuid; pid text := 'showman';
begin
  if not exists (select 1 from productions where id = pid) then return; end if;
  if exists (select 1 from venta_config where production_id = pid) then return; end if;
  insert into venta_config (production_id, whatsapp, fecha_limite_pago, meta_lugares, meta_dinero, meta_dinero_desde, cortesias_tope,
                            comision_escuela, meta_elenco, meta_equipo, zonas_vip)
  values (pid, '4465220560', '2026-12-18', 1000, 150000, '2026-12-13', 60, 40, 15, 7, '{VIP}');
  insert into venta_canales (production_id, nombre, meta, orden) values
    (pid, 'Elenco', 220, 1), (pid, 'Escuelas', 180, 2), (pid, 'Equipo', 100, 3), (pid, 'Alianzas y empresas', 100, 4),
    (pid, 'Grupos y redes', 70, 5), (pid, 'Anuncios e influencers', 57, 6), (pid, 'Referido de comprador', null, 7), (pid, 'Otro', null, 8)
  on conflict do nothing;
  insert into venta_metas_semana (production_id, fecha, meta, alerta) values
    (pid, '2026-12-20', 383, null), (pid, '2027-01-03', 553, null), (pid, '2027-01-10', 703, 620),
    (pid, '2027-01-17', 873, null), (pid, '2027-01-23', 1000, null)
  on conflict do nothing;
  insert into venta_incentivos (production_id, pagados, premio, para, orden) values
    (pid, 10, '1 cortesía', 'todos', 1),
    (pid, 20, '2 ascensos a VIP en la función de 4:00 o foto con el elenco en la de 7:00', 'todos', 2);
  select id into gen from price_categories where production_id = pid and lower(btrim(nombre)) = 'general' limit 1;
  select id into vip from price_categories where production_id = pid and lower(btrim(nombre)) = 'vip' limit 1;
  if gen is not null then
    insert into venta_paquetes (production_id, nombre, descripcion, min_lugares, cada_n, ultimo_pct, zonas, orden) values
      (pid, 'Familia 4', 'El cuarto lugar a mitad de precio. Solo zona General.', 4, 4, 50, array[gen], 1);
    insert into venta_paquetes (production_id, nombre, descripcion, min_lugares, precio_fijo, cortesias_cada, comision, zonas, orden) values
      (pid, 'Escuela', 'Cada lugar a $250; la escuela recibe $40 por lugar; 1 cortesía por cada 20.', 1, 250, 20, 40, array[gen], 3);
    insert into venta_paquetes (production_id, nombre, descripcion, min_lugares, precio_fijo, zonas, orden) values
      (pid, 'Empresa 20+', 'Desde 20 lugares, cada uno a $220.', 20, 220, array[gen], 4);
  end if;
  insert into venta_paquetes (production_id, nombre, descripcion, min_lugares, cortesias_cada, zonas, orden)
  values (pid, 'Grupo 10+', 'Desde 10 lugares: 1 cortesía por cada 10. VIP no lleva descuento.', 10, 10,
          coalesce((select array_agg(id) from price_categories where production_id = pid and id is distinct from vip), '{}'), 2);
  insert into venta_paquetes (production_id, nombre, descripcion, regalo, orden)
  values (pid, 'Regala Showman', 'Para regalar: se entrega con la tarjeta de regalo.', true, 5);
end $$;
