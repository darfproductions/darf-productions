-- 0202: cobros extra (vestuario, fotos, viaje…), Parte 1 sin tarjeta y sin recargo.
-- El equipo (mensualidades.gestionar) crea un cobro con monto, fecha límite, formas de pago y para quién (como 0198:
-- todo el elenco, por grupos o por persona). La lista se fija al crearlo y luego se agrega o quita gente; a cada quien se le
-- puede cambiar el monto o perdonar. Se paga con el «Ya pagué» de 0191 (concepto 'extra' + cobro_id) o el equipo registra
-- «Recibí efectivo». Los pagos van a member_payments (con folio y recibo, 0079) o, sin cuenta, a member_payments_ficha (0111).
-- Recordatorios: 3 días antes y después de la fecha límite (notify_cobros, llamado desde notify_pagos).
-- mis_pagos_pendientes(): todo lo que debo (mensualidades, inscripción y extras) en todas mis obras, para la app.
begin;

-- ════════ Tablas ════════
create table if not exists cobros (
  id uuid primary key default gen_random_uuid(),
  production_id text not null references productions(id) on delete cascade,
  concepto text not null check (char_length(btrim(concepto)) between 2 and 80),
  descripcion text check (descripcion is null or char_length(descripcion) <= 500),
  monto numeric(10,2) not null check (monto > 0 and monto <= 1000000),
  fecha_limite date,
  -- Para quién (como 0198): todos = todo el elenco; equipos = grupos del elenco en `roles`; personas = elegidas.
  audiencia text not null default 'todos' check (audiencia in ('todos', 'equipos', 'personas')),
  roles text[] not null default '{}',
  metodos text[] not null default '{efectivo,transferencia}'
    check (cardinality(metodos) > 0 and metodos <@ array['efectivo', 'transferencia', 'tarjeta']),
  creado_por uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  cancelado_at timestamptz,
  cancelado_por uuid references auth.users(id) on delete set null
);
create index if not exists idx_cobros_obra on cobros (production_id, created_at desc);

-- La lista de quién debe se fija al crear el cobro (luego se agrega o se quita a mano).
-- Con cuenta (user_id) o, quien aún no tiene cuenta, por su ficha (person_id, como 0111).
create table if not exists cobro_personas (
  id uuid primary key default gen_random_uuid(),
  cobro_id uuid not null references cobros(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  person_id uuid references people(id) on delete cascade,
  monto numeric(10,2) not null check (monto >= 0 and monto <= 1000000),
  perdonado_at timestamptz,
  perdonado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (person_id is null))
);
create unique index if not exists cobro_personas_user on cobro_personas (cobro_id, user_id) where user_id is not null;
create unique index if not exists cobro_personas_person on cobro_personas (cobro_id, person_id) where person_id is not null;
create index if not exists idx_cobro_personas_user on cobro_personas (user_id) where user_id is not null;

-- Recordatorios automáticos de cada cobro (3 días antes y después de la fecha límite), uno por persona.
create table if not exists cobro_recordatorios (
  cobro_id uuid not null references cobros(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('antes', 'despues')),
  sent_at timestamptz not null default now(),
  primary key (cobro_id, user_id, tipo)
);

alter table cobros enable row level security;
alter table cobro_personas enable row level security;
alter table cobro_recordatorios enable row level security;
-- Ayudantes sin RLS para que las políticas de una tabla no consulten la otra (evita que se llamen en círculo).
create or replace function _cobro_obra(p_cobro uuid) returns text
language sql stable security definer set search_path = public as $$ select production_id from cobros where id = p_cobro $$;
create or replace function _cobro_es_mio(p_cobro uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cobro_personas where cobro_id = p_cobro and user_id = auth.uid()) $$;
drop policy if exists cobros_equipo on cobros;
create policy cobros_equipo on cobros for select to authenticated using (has_perm(production_id, 'mensualidades.gestionar'));
drop policy if exists cobros_mios on cobros;
create policy cobros_mios on cobros for select to authenticated using (_cobro_es_mio(id));
drop policy if exists cobro_personas_equipo on cobro_personas;
create policy cobro_personas_equipo on cobro_personas for select to authenticated
  using (has_perm(_cobro_obra(cobro_id), 'mensualidades.gestionar'));
drop policy if exists cobro_personas_mias on cobro_personas;
create policy cobro_personas_mias on cobro_personas for select to authenticated using (user_id = auth.uid());
-- Todo lo que escribe pasa por las funciones de abajo (security definer, con su permiso y bitácora).

-- ════════ Pagos con concepto 'extra' ════════
alter table member_payments add column if not exists cobro_id uuid references cobros(id) on delete restrict;
alter table member_payments_ficha add column if not exists cobro_id uuid references cobros(id) on delete restrict;
alter table member_requests add column if not exists cobro_id uuid references cobros(id) on delete cascade;
alter table member_payments alter column periodo drop not null;
alter table member_payments_ficha alter column periodo drop not null;

alter table member_payments drop constraint if exists member_payments_concepto_check;
alter table member_payments add constraint member_payments_concepto_check check (concepto in ('mensualidad', 'inscripcion', 'extra'));
alter table member_payments drop constraint if exists member_payments_extra_check;
alter table member_payments add constraint member_payments_extra_check
  check (case when concepto = 'extra' then cobro_id is not null and periodo is null else cobro_id is null and periodo is not null end);
alter table member_payments_ficha drop constraint if exists member_payments_ficha_concepto_check;
alter table member_payments_ficha add constraint member_payments_ficha_concepto_check check (concepto in ('mensualidad', 'inscripcion', 'extra'));
alter table member_payments_ficha drop constraint if exists member_payments_ficha_extra_check;
alter table member_payments_ficha add constraint member_payments_ficha_extra_check
  check (case when concepto = 'extra' then cobro_id is not null and periodo is null else cobro_id is null and periodo is not null end);
alter table member_requests drop constraint if exists member_requests_concepto_check;
alter table member_requests add constraint member_requests_concepto_check check (concepto in ('mensualidad', 'inscripcion', 'extra'));
alter table member_requests drop constraint if exists member_requests_extra_check;
alter table member_requests add constraint member_requests_extra_check check ((concepto = 'extra') = (cobro_id is not null));
create index if not exists idx_member_payments_cobro on member_payments (cobro_id) where cobro_id is not null;
create index if not exists idx_member_payments_ficha_cobro on member_payments_ficha (cobro_id) where cobro_id is not null;

-- ════════ Ayudantes ════════
/** "17 de enero". */
create or replace function fecha_corta_es(d date) returns text language sql immutable as $$
  select extract(day from d)::int || ' de ' || (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from d)::int]
$$;
create or replace function pago_concepto(p_concepto text, p_periodo date, p_cobro uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when p_concepto = 'extra' then coalesce((select c.concepto from cobros c where c.id = p_cobro), 'cobro extra')
              else pago_concepto(p_concepto, p_periodo) end
$$;
create or replace function pago_concepto(p_concepto text, p_periodo date) returns text
language sql immutable as $$
  select case when p_concepto = 'inscripcion' then 'inscripción' when p_concepto = 'extra' then 'cobro extra'
              else 'mensualidad de ' || mes_es(p_periodo) end
$$;

/** Lo pagado (vigente) de una persona en un cobro, con cuenta o por ficha. */
create or replace function _cobro_pagado(cp cobro_personas) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(p.monto) from member_payments p where p.cobro_id = cp.cobro_id and cp.user_id is not null
                     and p.user_id = cp.user_id and p.anulado_at is null), 0)
       + coalesce((select sum(f.monto) from member_payments_ficha f where f.cobro_id = cp.cobro_id and cp.person_id is not null
                     and f.person_id = cp.person_id), 0)
$$;

/** pendiente / por_confirmar / pagado / perdonado / vencido. */
create or replace function _cobro_estado(cp cobro_personas, c cobros) returns text
language sql stable security definer set search_path = public as $$
  select case
    when cp.perdonado_at is not null then 'perdonado'
    when cp.monto <= 0 or _cobro_pagado(cp) >= cp.monto then 'pagado'
    when cp.user_id is not null and exists (select 1 from member_requests q where q.cobro_id = c.id and q.user_id = cp.user_id
                                             and q.tipo = 'pago' and q.estado = 'pendiente') then 'por_confirmar'
    when c.fecha_limite is not null and c.fecha_limite < hoy_mx() then 'vencido'
    else 'pendiente' end
$$;

/** Grupo del elenco de alguien por su ficha (como elenco_grupo de 0198, pero por persona). */
create or replace function _elenco_grupo_persona(pid text, p_person uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when bool_or(c.tipo = 'reparto' and exists (select 1 from credit_characters cc join production_characters ch on ch.id = cc.character_id
                                                  where cc.credit_id = c.id and ch.categoria = 'protagonista')) then 'protagonistas'
    when bool_or(c.tipo = 'reparto') then 'reparto'
    when bool_or(c.tipo = 'ensamble') then 'ensamble'
  end
  from production_credits c where c.production_id = pid and c.person_id = p_person and c.tipo in ('reparto', 'ensamble')
$$;

-- ════════ Equipo (permiso mensualidades.gestionar) ════════

/** A quién se le puede cobrar: el elenco activo con cuenta y quien paga por su ficha (sin cuenta). */
create or replace function cobro_candidatos(pid text)
returns table (user_id uuid, person_id uuid, nombre text, grupo text, sin_cuenta boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm(pid, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  return query
    select m.user_id, null::uuid,
           coalesce((select nullif(btrim(pe.nombre), '') from people pe where pe.profile_id = m.user_id limit 1), display_name(m.user_id)),
           elenco_grupo(pid, m.user_id), false
      from production_members m
     where m.production_id = pid and m.role_id = 'integrante' and is_active_member(pid, m.user_id)
    union all
    select null::uuid, pe.id, pe.nombre, _elenco_grupo_persona(pid, pe.id), true
      from ficha_cuotas fc join people pe on pe.id = fc.person_id
     where fc.production_id = pid and pe.profile_id is null and (fc.baja_at is null or fc.baja_at > hoy_mx())
    order by 3;
end $$;

create or replace function cobro_crear(pid text, p_concepto text, p_descripcion text, p_monto numeric, p_fecha_limite date,
                                       p_audiencia text, p_roles text[], p_usuarios uuid[], p_fichas uuid[], p_metodos text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_roles text[] := coalesce(p_roles, '{}'); n int; dest uuid[];
begin
  if not has_perm(pid, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  if char_length(btrim(coalesce(p_concepto, ''))) < 2 then raise exception 'Escribe qué se cobra (por ejemplo, Vestuario).'; end if;
  if coalesce(p_monto, 0) <= 0 then raise exception 'Escribe el monto.'; end if;
  if p_fecha_limite is not null and p_fecha_limite < hoy_mx() then raise exception 'La fecha límite no puede ser pasada.'; end if;
  if p_audiencia not in ('todos', 'equipos', 'personas') then raise exception 'Elige para quién es.'; end if;
  if p_audiencia = 'equipos' and not (v_roles && array['elenco', 'elenco:protagonistas', 'elenco:reparto', 'elenco:ensamble']) then
    raise exception 'Marca al menos un grupo.';
  end if;
  if cardinality(coalesce(p_metodos, '{}')) = 0 then raise exception 'Marca al menos una forma de pago.'; end if;

  insert into cobros (production_id, concepto, descripcion, monto, fecha_limite, audiencia, roles, metodos)
  values (pid, btrim(p_concepto), nullif(btrim(coalesce(p_descripcion, '')), ''), p_monto, p_fecha_limite, p_audiencia,
          case when p_audiencia = 'equipos' then v_roles else '{}' end, p_metodos)
  returning id into v_id;

  insert into cobro_personas (cobro_id, user_id, person_id, monto)
  select v_id, k.user_id, k.person_id, p_monto
    from cobro_candidatos(pid) k
   where case p_audiencia
           when 'todos' then true
           when 'equipos' then 'elenco' = any(v_roles) or ('elenco:' || k.grupo) = any(v_roles)
           else k.user_id = any(coalesce(p_usuarios, '{}')) or k.person_id = any(coalesce(p_fichas, '{}')) end;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No hay nadie a quien cobrarle con esa selección.'; end if;

  select array_agg(user_id) into dest from cobro_personas where cobro_id = v_id and user_id is not null;
  perform _cobro_avisar_nuevo(v_id, dest);
  insert into audit_log (tabla, accion, registro_id, production_id, despues)
  values ('cobros', 'crear', v_id::text, pid, jsonb_build_object('concepto', btrim(p_concepto), 'monto', p_monto, 'personas', n));
  return v_id;
end $$;

create or replace function _cobro_avisar_nuevo(p_cobro uuid, dest uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare c cobros;
begin
  select * into c from cobros where id = p_cobro;
  if cardinality(coalesce(dest, '{}')) = 0 then return; end if;
  perform notify(dest, 'pago', 'Nuevo cobro: ' || c.concepto,
    production_name(c.production_id) || ' · ' || pesos_mx(c.monto)
      || case when c.fecha_limite is not null then ' · vence el ' || fecha_corta_es(c.fecha_limite) else '' end || '. Págalo en Mis pagos.',
    '/cuenta/produccion/' || c.production_id || '#cobros', c.production_id);
end $$;

/** Cobros de la obra con su avance. */
create or replace function cobros_obra(pid text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_perm(pid, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(x order by x.cancelado_at nulls first, x.created_at desc) from (
    select c.id, c.concepto, c.descripcion, c.monto, c.fecha_limite, c.audiencia, c.roles, c.metodos, c.created_at, c.cancelado_at,
           display_name(c.creado_por) as creado_por,
           count(*) filter (where e.estado <> 'perdonado') as total,
           count(*) filter (where e.estado = 'pagado') as pagaron,
           count(*) filter (where e.estado = 'por_confirmar') as por_confirmar,
           count(*) filter (where e.estado = 'vencido') as vencidos,
           coalesce(sum(e.pagado), 0) as cobrado,
           coalesce(sum(greatest(e.monto - e.pagado, 0)) filter (where e.estado not in ('perdonado', 'pagado')), 0) as por_cobrar
      from cobros c
      left join lateral (select cp.monto, _cobro_pagado(cp) as pagado, _cobro_estado(cp, c) as estado
                           from cobro_personas cp where cp.cobro_id = c.id) e on true
     where c.production_id = pid
     group by c.id) x), '[]');
end $$;

/** Personas de un cobro con su estado, lo pagado y su «Ya pagué» por confirmar. */
create or replace function cobro_personas_lista(p_cobro uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c cobros;
begin
  select * into c from cobros where id = p_cobro;
  if not found or not has_perm(c.production_id, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  return coalesce((select jsonb_agg(x order by x.orden, x.nombre) from (
    select cp.id, cp.user_id, cp.person_id, cp.person_id is not null as sin_cuenta,
           coalesce(case when cp.person_id is not null then (select pe.nombre from people pe where pe.id = cp.person_id) end,
                    (select nullif(btrim(pe.nombre), '') from people pe where pe.profile_id = cp.user_id limit 1), display_name(cp.user_id)) as nombre,
           cp.monto, _cobro_pagado(cp) as pagado, _cobro_estado(cp, c) as estado, cp.perdonado_at,
           (select jsonb_build_object('id', q.id, 'monto', q.monto, 'metodo', q.metodo, 'fecha_pago', q.fecha_pago,
                                      'archivo_path', q.archivo_path, 'nota', q.motivo, 'created_at', q.created_at)
              from member_requests q where q.cobro_id = c.id and q.user_id = cp.user_id and q.tipo = 'pago' and q.estado = 'pendiente'
             order by q.created_at limit 1) as solicitud,
           coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'folio', p.folio, 'monto', p.monto, 'metodo', p.metodo, 'fecha_pago', p.fecha_pago)
                                      order by p.registrado_at)
                       from member_payments p where p.cobro_id = c.id and p.user_id = cp.user_id and p.anulado_at is null), '[]')
             || coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'folio', null, 'monto', f.monto, 'metodo', f.metodo, 'fecha_pago', f.fecha_pago)
                                           order by f.pagado_at)
                            from member_payments_ficha f where f.cobro_id = c.id and f.person_id = cp.person_id), '[]') as pagos,
           case _cobro_estado(cp, c) when 'por_confirmar' then 0 when 'vencido' then 1 when 'pendiente' then 2 when 'pagado' then 3 else 4 end as orden
      from cobro_personas cp where cp.cobro_id = c.id) x), '[]');
end $$;

create or replace function _cobro_de_persona(p_id uuid, out cp cobro_personas, out c cobros)
language plpgsql security definer set search_path = public as $$
begin
  select * into cp from cobro_personas where id = p_id for update;
  if not found then raise exception 'Esa persona ya no está en el cobro.'; end if;
  select * into c from cobros where id = cp.cobro_id;
  if not has_perm(c.production_id, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
end $$;

create or replace function cobro_persona_monto(p_id uuid, p_monto numeric) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from _cobro_de_persona(p_id);
  if p_monto is null or p_monto < 0 or p_monto > 1000000 then raise exception 'Revisa el monto.'; end if;
  update cobro_personas set monto = p_monto where id = p_id;
  insert into audit_log (tabla, accion, registro_id, production_id, antes, despues)
  values ('cobro_personas', 'monto', p_id::text, (r.c).production_id, jsonb_build_object('monto', (r.cp).monto), jsonb_build_object('monto', p_monto));
end $$;

create or replace function cobro_persona_perdonar(p_id uuid, p_perdonar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from _cobro_de_persona(p_id);
  update cobro_personas set perdonado_at = case when p_perdonar then now() end, perdonado_por = case when p_perdonar then auth.uid() end
   where id = p_id;
  insert into audit_log (tabla, accion, registro_id, production_id, despues)
  values ('cobro_personas', case when p_perdonar then 'perdonar' else 'quitar_perdon' end, p_id::text, (r.c).production_id,
          jsonb_build_object('cobro', (r.c).concepto));
end $$;

create or replace function cobro_persona_agregar(p_cobro uuid, p_user uuid, p_person uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c cobros; v_id uuid;
begin
  select * into c from cobros where id = p_cobro;
  if not found or not has_perm(c.production_id, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  if c.cancelado_at is not null then raise exception 'Este cobro está cancelado.'; end if;
  if (p_user is null) = (p_person is null) then raise exception 'Elige a una persona.'; end if;
  if not exists (select 1 from cobro_candidatos(c.production_id) k where k.user_id = p_user or k.person_id = p_person) then
    raise exception 'Esa persona no es del elenco de esta obra.';
  end if;
  if exists (select 1 from cobro_personas where cobro_id = p_cobro and (user_id = p_user or person_id = p_person)) then
    raise exception 'Esa persona ya está en el cobro.';
  end if;
  insert into cobro_personas (cobro_id, user_id, person_id, monto) values (p_cobro, p_user, p_person, c.monto) returning id into v_id;
  if p_user is not null then perform _cobro_avisar_nuevo(p_cobro, array[p_user]); end if;
  insert into audit_log (tabla, accion, registro_id, production_id, despues)
  values ('cobro_personas', 'agregar', v_id::text, c.production_id, jsonb_build_object('cobro', c.concepto, 'user_id', p_user, 'person_id', p_person));
  return v_id;
end $$;

create or replace function cobro_persona_quitar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from _cobro_de_persona(p_id);
  if _cobro_pagado(r.cp) > 0 then raise exception 'Ya tiene pagos en este cobro: anula su recibo o perdónale el resto.'; end if;
  delete from member_requests where cobro_id = (r.c).id and user_id = (r.cp).user_id and estado = 'pendiente';
  delete from cobro_personas where id = p_id;
  insert into audit_log (tabla, accion, registro_id, production_id, antes)
  values ('cobro_personas', 'quitar', p_id::text, (r.c).production_id,
          jsonb_build_object('cobro', (r.c).concepto, 'user_id', (r.cp).user_id, 'person_id', (r.cp).person_id));
end $$;

/** «Recibí efectivo»: el encargado registra el pago sin esperar el «Ya pagué» (con cuenta: recibo con folio). */
create or replace function cobro_recibi(p_id uuid, p_monto numeric, p_metodo text, p_fecha date, p_nota text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r record; v_id uuid; v_monto numeric;
begin
  select * into r from _cobro_de_persona(p_id);
  if (r.c).cancelado_at is not null then raise exception 'Este cobro está cancelado.'; end if;
  v_monto := coalesce(p_monto, greatest((r.cp).monto - _cobro_pagado(r.cp), 0));
  if v_monto <= 0 then raise exception 'No hay nada por cobrar.'; end if;
  if v_monto > 1000000 then raise exception 'Revisa el monto.'; end if;
  if coalesce(p_metodo, 'efectivo') not in ('efectivo', 'transferencia', 'tarjeta', 'otro') then raise exception 'Elige cómo pagó.'; end if;
  if (r.cp).user_id is not null then
    insert into member_payments (production_id, user_id, periodo, monto, metodo, nota, concepto, cobro_id, fecha_pago)
    values ((r.c).production_id, (r.cp).user_id, null, v_monto, coalesce(p_metodo, 'efectivo'),
            coalesce(nullif(btrim(left(coalesce(p_nota, ''), 300)), ''), 'Registrado en Cobros'), 'extra', (r.c).id, coalesce(p_fecha, hoy_mx()))
    returning id into v_id;
    -- Si había avisado «Ya pagué», se cierra con este pago.
    update member_requests set estado = 'aprobada', monto_aprobado = v_monto, payment_id = v_id, revisado_por = auth.uid(), revisado_at = now(),
                               respuesta = 'Pago registrado por el equipo'
     where cobro_id = (r.c).id and user_id = (r.cp).user_id and tipo = 'pago' and estado = 'pendiente';
  else
    insert into member_payments_ficha (production_id, person_id, concepto, periodo, monto, metodo, nota, cobro_id, fecha_pago)
    values ((r.c).production_id, (r.cp).person_id, 'extra', null, v_monto, coalesce(p_metodo, 'efectivo'),
            coalesce(nullif(btrim(left(coalesce(p_nota, ''), 300)), ''), 'Registrado en Cobros'), (r.c).id, coalesce(p_fecha, hoy_mx()))
    returning id into v_id;
  end if;
  return v_id;
end $$;

/** Avisa a quienes deben (con cuenta). Devuelve a cuántos. */
create or replace function cobro_recordar(p_cobro uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c cobros; dest uuid[];
begin
  select * into c from cobros where id = p_cobro;
  if not found or not has_perm(c.production_id, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  if c.cancelado_at is not null then raise exception 'Este cobro está cancelado.'; end if;
  select array_agg(cp.user_id) into dest from cobro_personas cp
   where cp.cobro_id = c.id and cp.user_id is not null and _cobro_estado(cp, c) in ('pendiente', 'vencido');
  if cardinality(coalesce(dest, '{}')) = 0 then return 0; end if;
  perform notify(dest, 'pago', 'Recordatorio: ' || c.concepto,
    production_name(c.production_id) || ' · ' || pesos_mx(c.monto)
      || case when c.fecha_limite is null then ''
              when c.fecha_limite < hoy_mx() then ' · venció el ' || fecha_corta_es(c.fecha_limite)
              else ' · vence el ' || fecha_corta_es(c.fecha_limite) end || '. Si ya pagaste, avísalo en Mis pagos.',
    '/cuenta/produccion/' || c.production_id || '#cobros', c.production_id);
  return cardinality(dest);
end $$;

create or replace function cobro_cancelar(p_cobro uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c cobros;
begin
  select * into c from cobros where id = p_cobro for update;
  if not found or not has_perm(c.production_id, 'mensualidades.gestionar') then raise exception 'No autorizado'; end if;
  if c.cancelado_at is not null then raise exception 'Este cobro ya estaba cancelado.'; end if;
  update cobros set cancelado_at = now(), cancelado_por = auth.uid() where id = p_cobro;
  update member_requests set estado = 'cancelada' where cobro_id = p_cobro and estado = 'pendiente';
  insert into audit_log (tabla, accion, registro_id, production_id, despues)
  values ('cobros', 'cancelar', p_cobro::text, c.production_id, jsonb_build_object('concepto', c.concepto));
end $$;

-- ════════ La persona ════════

/** Mis cobros extra de una obra (pendientes y pagados), para Mi obra. */
create or replace function mis_cobros(pid text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'concepto', c.concepto, 'descripcion', c.descripcion, 'monto', cp.monto, 'pagado', _cobro_pagado(cp),
      'fecha_limite', c.fecha_limite, 'metodos', c.metodos, 'estado', _cobro_estado(cp, c),
      'pagos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'folio', p.folio, 'monto', p.monto, 'fecha_pago', p.fecha_pago) order by p.registrado_at)
                           from member_payments p where p.cobro_id = c.id and p.user_id = cp.user_id and p.anulado_at is null), '[]'))
      order by (_cobro_estado(cp, c) in ('pagado', 'perdonado')), c.fecha_limite nulls last, c.created_at), '[]')
    from cobro_personas cp join cobros c on c.id = cp.cobro_id
   where cp.user_id = auth.uid() and c.production_id = pid and c.cancelado_at is null
$$;

/** Todo lo que debo en todas mis obras: mensualidades, inscripción y cobros extra (tarjeta de Inicio y Mis pagos).
 *  Las mensualidades se cuentan igual que en la página (meses hasta hoy, desde mi alta y hasta mi baja; beca y cuota especial). */
create or replace function mis_pagos_pendientes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); hoy date := hoy_mx();
begin
  if uid is null then raise exception 'Necesitas iniciar sesión.'; end if;
  return coalesce((select jsonb_agg(x order by x.vence nulls last, x.obra, x.periodo) from (
    -- Mensualidades
    select m.production_id, production_name(m.production_id) as obra, 'mensualidad' as tipo, null::uuid as cobro_id,
           'Mensualidad de ' || mes_es(g.periodo) as concepto, g.periodo, debe.monto - coalesce(pg.pagado, 0) as monto,
           fee_limite(f, g.periodo) as vence,
           case when exists (select 1 from member_requests q where q.production_id = m.production_id and q.user_id = uid and q.tipo = 'pago'
                               and q.estado = 'pendiente' and q.concepto = 'mensualidad' and q.periodo = g.periodo) then 'por_confirmar'
                when hoy > fee_limite(f, g.periodo) then 'vencido' else 'pendiente' end as estado,
           array['efectivo', 'transferencia']::text[] as metodos
      from production_members m
      join production_fees f on f.production_id = m.production_id and f.cobrar is not false and f.monto > 0
      left join member_fee_terms t on t.production_id = m.production_id and t.user_id = uid
      left join member_enrollment e on e.production_id = m.production_id and e.user_id = uid
      cross join lateral (select coalesce(t.cuota_especial, f.monto) as monto) debe
      cross join lateral generate_series(date_trunc('month', f.desde), date_trunc('month', least(f.hasta, hoy)), interval '1 month') gs(d)
      cross join lateral (select gs.d::date as periodo) g
      left join lateral (select sum(p.monto) as pagado from member_payments p where p.production_id = m.production_id and p.user_id = uid
                           and p.concepto = 'mensualidad' and p.periodo = g.periodo and p.anulado_at is null) pg on true
     where m.user_id = uid and m.role_id = 'integrante' and is_active_member(m.production_id, uid)
       and not coalesce(t.beca, false) and debe.monto > 0
       and (e.ingreso is null or g.periodo >= date_trunc('month', e.ingreso))
       and (e.baja_at is null or g.periodo <= date_trunc('month', e.baja_at - 1))
       and coalesce(pg.pagado, 0) < debe.monto
    union all
    -- Inscripción
    select m.production_id, production_name(m.production_id), 'inscripcion', null, 'Inscripción', null,
           f.inscripcion - coalesce(pi.pagado, 0), null::date,
           case when exists (select 1 from member_requests q where q.production_id = m.production_id and q.user_id = uid and q.tipo = 'pago'
                               and q.estado = 'pendiente' and q.concepto = 'inscripcion') then 'por_confirmar' else 'pendiente' end,
           array['efectivo', 'transferencia']::text[]
      from production_members m
      join production_fees f on f.production_id = m.production_id and f.cobrar is not false and coalesce(f.inscripcion, 0) > 0
      left join member_fee_terms t on t.production_id = m.production_id and t.user_id = uid
      left join lateral (select sum(p.monto) as pagado from member_payments p where p.production_id = m.production_id and p.user_id = uid
                           and p.concepto = 'inscripcion' and p.anulado_at is null) pi on true
     where m.user_id = uid and m.role_id = 'integrante' and is_active_member(m.production_id, uid)
       and not coalesce(t.sin_inscripcion, false) and coalesce(pi.pagado, 0) < f.inscripcion
    union all
    -- Cobros extra
    select c.production_id, production_name(c.production_id), 'extra', c.id, c.concepto, null,
           cp.monto - _cobro_pagado(cp), c.fecha_limite, _cobro_estado(cp, c), c.metodos
      from cobro_personas cp join cobros c on c.id = cp.cobro_id
     where cp.user_id = uid and c.cancelado_at is null and _cobro_estado(cp, c) in ('pendiente', 'vencido', 'por_confirmar')
  ) x), '[]');
end $$;

-- ════════ Recordatorios automáticos ════════
create or replace function notify_cobros(p_hoy date default null) returns int
language plpgsql security definer set search_path = public as $$
declare hoy date := coalesce(p_hoy, hoy_mx()); c cobros; cp cobro_personas; v_tipo text; n int := 0;
begin
  for c in select * from cobros where cancelado_at is null and fecha_limite is not null
             and hoy between fecha_limite - 3 and fecha_limite + 3 and hoy <> fecha_limite loop
    v_tipo := case when hoy < c.fecha_limite then 'antes' else 'despues' end;
    for cp in select * from cobro_personas where cobro_id = c.id and user_id is not null loop
      continue when _cobro_estado(cp, c) not in ('pendiente', 'vencido');
      insert into cobro_recordatorios (cobro_id, user_id, tipo) values (c.id, cp.user_id, v_tipo) on conflict do nothing;
      if found then
        perform notify(array[cp.user_id], 'pago',
          case when v_tipo = 'antes' then c.concepto || ': vence el ' || fecha_corta_es(c.fecha_limite) else c.concepto || ': está vencido' end,
          production_name(c.production_id) || ' · ' || pesos_mx(cp.monto - _cobro_pagado(cp)) || '. Si ya pagaste, avísalo en Mis pagos.',
          '/cuenta/produccion/' || c.production_id || '#cobros', c.production_id);
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;

-- ════════ Funciones que ya existían (0070, 0079, 0111, 0191, 0192) ════════

drop function if exists pago_ya_pague(text, text, date, numeric, text, date, text, text);
CREATE OR REPLACE FUNCTION public.pago_ya_pague(pid text, p_concepto text, p_periodo date, p_monto numeric, p_metodo text, p_fecha date, p_archivo text, p_nota text, p_cobro uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  v_periodo date := case when p_concepto = 'mensualidad' and p_periodo is not null then date_trunc('month', p_periodo)::date end;
  v_fecha date := coalesce(p_fecha, hoy_mx());
  v_id uuid;
  c cobros;
  cp cobro_personas;
begin
  if uid is null then raise exception 'Necesitas iniciar sesión.'; end if;
  if p_concepto = 'extra' then
    -- 0202: cobro extra: tiene que estar en su lista, sin pagar ni perdonar, y con una forma de pago que el cobro acepte.
    select * into c from cobros where id = p_cobro and production_id = pid;
    if not found or c.cancelado_at is not null then raise exception 'Ese cobro ya no está activo.'; end if;
    select * into cp from cobro_personas where cobro_id = c.id and user_id = uid;
    if not found then raise exception 'Ese cobro no es para ti.'; end if;
    if _cobro_estado(cp, c) in ('pagado', 'perdonado') then raise exception 'Ese cobro ya está cubierto.'; end if;
    if not (p_metodo = any(c.metodos)) then raise exception 'Ese cobro no acepta esa forma de pago.'; end if;
    if exists (select 1 from member_requests q where q.cobro_id = c.id and q.user_id = uid and q.tipo = 'pago' and q.estado = 'pendiente') then
      raise exception 'Ya avisaste este pago. Espera a que lo revisen.';
    end if;
  else
    if p_cobro is not null then raise exception 'Revisa el concepto del pago.'; end if;
    if not is_active_member(pid, uid) then raise exception 'Solo el elenco de la obra puede avisar sus pagos.'; end if;
    if p_concepto not in ('mensualidad', 'inscripcion') then raise exception 'Elige si es mensualidad o inscripción.'; end if;
  end if;
  if p_concepto = 'mensualidad' and v_periodo is null then raise exception 'Elige el mes que pagaste.'; end if;
  if coalesce(p_monto, 0) <= 0 then raise exception 'Escribe el monto que pagaste.'; end if;
  if p_monto > 1000000 then raise exception 'Revisa el monto.'; end if;
  if p_metodo not in ('efectivo', 'transferencia', 'tarjeta', 'otro') then raise exception 'Elige cómo pagaste.'; end if;
  if v_fecha > hoy_mx() then raise exception 'La fecha de pago no puede ser futura.'; end if;
  if v_fecha < hoy_mx() - 400 then raise exception 'Revisa la fecha de pago.'; end if;
  if p_archivo is not null and p_archivo not like pid || '/' || uid::text || '/%' then raise exception 'Archivo no válido.'; end if;
  if p_metodo <> 'efectivo' and p_archivo is null then raise exception 'Sube tu comprobante de la transferencia.'; end if;
  if exists (select 1 from member_requests q where q.production_id = pid and q.user_id = uid and q.tipo = 'pago'
               and q.estado = 'pendiente' and q.concepto = p_concepto and q.periodo is not distinct from v_periodo) then
    raise exception 'Ya avisaste este pago. Espera a que lo revisen.';
  end if;
  if (select count(*) from member_requests where production_id = pid and user_id = uid and estado = 'pendiente') >= 20 then
    raise exception 'Tienes muchas solicitudes pendientes. Espera a que las revisen.';
  end if;

  insert into member_requests (production_id, user_id, tipo, motivo, archivo_path, concepto, periodo, monto, metodo, fecha_pago, cobro_id)
  values (pid, uid, 'pago', nullif(btrim(left(coalesce(p_nota, ''), 1000)), ''), p_archivo, p_concepto, v_periodo, p_monto, p_metodo, v_fecha,
          case when p_concepto = 'extra' then p_cobro end)
  returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.request_review(p_id uuid, p_aprobar boolean, p_respuesta text, p_monto numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  q member_requests%rowtype;
  v_resp text := nullif(btrim(coalesce(p_respuesta, '')), '');
  v_monto numeric;
  v_pay uuid;
  cfg_faltas int;
  n_fal int;
  cfg_ret int;
  n_ret int;
  tol int;
  v_at rehearsal_attendance%rowtype;
  tarde int;
begin
  select * into q from member_requests where id = p_id for update;
  if not found then raise exception 'La solicitud no existe.'; end if;
  if not can_review_request(q.production_id, q.tipo) then raise exception 'No tienes permiso para revisar esta solicitud.'; end if;
  if q.user_id = auth.uid() then raise exception 'No puedes revisar tu propia solicitud.'; end if;
  if q.estado <> 'pendiente' then raise exception 'Esta solicitud ya fue revisada o cancelada.'; end if;

  if not p_aprobar then
    if v_resp is null then raise exception 'Escribe por qué se rechaza.'; end if;
    update member_requests set estado = 'rechazada', respuesta = v_resp, revisado_por = auth.uid(), revisado_at = now() where id = q.id;
    return;
  end if;

  if q.tipo = 'falta' then
    insert into rehearsal_attendance (rehearsal_id, user_id, estado, minutos_tarde, nota, marcado_por, marcado_at)
    select x.rehearsal_id, q.user_id, 'justificada', null, 'Falta justificada por solicitud aprobada', auth.uid(), now()
      from member_request_rehearsals x join rehearsals r on r.id = x.rehearsal_id
     where x.request_id = q.id and r.estado = 'programado' and rehearsal_cites(x.rehearsal_id, q.user_id)
    on conflict (rehearsal_id, user_id) do update
      set estado = 'justificada', minutos_tarde = null, nota = excluded.nota, marcado_por = excluded.marcado_por, marcado_at = now();
    -- Si una de esas faltas ya había generado advertencia automática, se anula la que sobra.
    select auto_faltas into cfg_faltas from production_discipline where production_id = q.production_id;
    if not found then cfg_faltas := 2; end if;
    if cfg_faltas is not null then
      select count(*) into n_fal from rehearsal_attendance a join rehearsals r on r.id = a.rehearsal_id
       where r.production_id = q.production_id and a.user_id = q.user_id and r.estado = 'programado' and a.estado = 'falta';
      update member_incidents
         set anulada_at = now(), anulada_motivo = 'Una falta se justificó con una solicitud aprobada.'
       where production_id = q.production_id and user_id = q.user_id and origen = 'auto' and anulada_at is null
         and auto_key ~ '^faltas:[0-9]+$' and split_part(auto_key, ':', 2)::int > n_fal / cfg_faltas;
    end if;
  elsif q.tipo = 'llegada' then
    -- Ya aprobada, su hora de entrada es la que pidió. Si ya llegó, se recalcula su registro con esa hora.
    update member_requests set estado = 'aprobada', respuesta = v_resp, revisado_por = auth.uid(), revisado_at = now() where id = q.id;
    select coalesce((select tolerancia_min from production_discipline where production_id = q.production_id), 10) into tol;
    for v_at in select ra.* from rehearsal_attendance ra join member_request_rehearsals x on x.rehearsal_id = ra.rehearsal_id
              where x.request_id = q.id and ra.user_id = q.user_id and ra.llegada_at is not null and ra.estado in ('presente', 'retardo') loop
      tarde := floor(extract(epoch from (v_at.llegada_at - q.llegada_hora)) / 60)::int;
      update rehearsal_attendance
         set estado = case when tarde > tol then 'retardo' else 'presente' end,
             minutos_tarde = case when tarde > tol then least(tarde, 600) end,
             nota = 'Llegada tarde aprobada (' || hora_mx(q.llegada_hora) || ')'
       where rehearsal_id = v_at.rehearsal_id and user_id = v_at.user_id;
    end loop;
    -- Si un retardo ya había generado advertencia automática, se anula la que sobra.
    select auto_retardos into cfg_ret from production_discipline where production_id = q.production_id;
    if not found then cfg_ret := 3; end if;
    if cfg_ret is not null then
      select count(*) into n_ret from rehearsal_attendance ra join rehearsals r on r.id = ra.rehearsal_id
       where r.production_id = q.production_id and ra.user_id = q.user_id and r.estado = 'programado' and ra.estado = 'retardo' and not ra.historico;
      update member_incidents
         set anulada_at = now(), anulada_motivo = 'Un retardo se justificó con una llegada tarde aprobada.'
       where production_id = q.production_id and user_id = q.user_id and origen = 'auto' and anulada_at is null
         and auto_key ~ '^retardos:[0-9]+$' and split_part(auto_key, ':', 2)::int > n_ret / cfg_ret;
    end if;
    return;
  elsif q.tipo = 'pago' then
    v_monto := coalesce(p_monto, q.monto);
    if v_monto is null or v_monto <= 0 then raise exception 'El monto debe ser mayor a cero.'; end if;
    insert into member_payments (production_id, user_id, periodo, monto, metodo, nota, concepto, registrado_por, cobro_id)
    values (q.production_id, q.user_id,
            case when q.concepto = 'extra' then null else coalesce(q.periodo, date_trunc('month', now() at time zone 'America/Mexico_City')::date) end,
            v_monto, q.metodo, 'Comprobante aprobado (solicitud)', q.concepto, auth.uid(), q.cobro_id)
    returning id into v_pay;
    update member_requests set monto_aprobado = v_monto, payment_id = v_pay where id = q.id;
  elsif q.tipo = 'documento' and q.doc_type_id is not null then
    insert into member_docs (doc_type_id, production_id, user_id, archivo_path, subido_at, entregado_at, recibido_por)
    values (q.doc_type_id, q.production_id, q.user_id, q.archivo_path, now(), now(), auth.uid())
    on conflict (doc_type_id, user_id) do update
      set archivo_path = excluded.archivo_path, subido_at = now(), entregado_at = now(), recibido_por = auth.uid();
  end if;

  update member_requests set estado = 'aprobada', respuesta = v_resp, revisado_por = auth.uid(), revisado_at = now() where id = q.id;
end $function$;

CREATE OR REPLACE FUNCTION public.notify_pago()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(current_setting('darf.sin_aviso_pago', true), '') = 'si' then return new; end if;
  perform notify(array[new.user_id], 'pago',
    'Recibo ' || new.folio || ': ' || pago_concepto(new.concepto, new.periodo, new.cobro_id) || ', ' || pesos_mx(new.monto),
    production_name(new.production_id) || '. Puedes descargar tu recibo en Mis pagos.',
    '/cuenta/produccion/' || new.production_id || '#cuotas', new.production_id);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.payment_annul(p_id uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p member_payments; m text := left(nullif(btrim(coalesce(p_motivo, '')), ''), 300);
begin
  select * into p from member_payments where id = p_id for update;
  if not found then raise exception 'Ese pago no existe.'; end if;
  if not has_perm(p.production_id, 'mensualidades.gestionar') then raise exception 'No tienes permiso para anular pagos en esta obra.'; end if;
  if p.anulado_at is not null then raise exception 'Este pago ya estaba anulado.'; end if;
  if m is null then raise exception 'Escribe por qué se anula.'; end if;
  update member_payments set anulado_at = now(), anulado_por = auth.uid(), motivo_anulacion = m where id = p_id;
  perform notify(array[p.user_id], 'pago', 'Recibo ' || p.folio || ' anulado',
    pago_concepto(p.concepto, p.periodo, p.cobro_id) || ', ' || pesos_mx(p.monto) || '. Motivo: ' || m,
    '/cuenta/produccion/' || p.production_id || '#cuotas', p.production_id);
end $function$;

CREATE OR REPLACE FUNCTION public.payment_receipt(p_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p member_payments; equipo boolean;
begin
  select * into p from member_payments where id = p_id;
  if not found then return null; end if;
  equipo := has_perm(p.production_id, 'mensualidades.gestionar');
  if not (p.user_id = auth.uid() or equipo) then return null; end if;
  return json_build_object(
    'id', p.id, 'folio', p.folio, 'production_id', p.production_id, 'obra', production_name(p.production_id),
    'user_id', p.user_id, 'nombre', coalesce((select nullif(btrim(pe.nombre), '') from people pe where pe.profile_id = p.user_id limit 1), display_name(p.user_id)),
    'concepto', p.concepto, 'periodo', p.periodo, 'cobro_id', p.cobro_id,
    'cobro', case when p.cobro_id is not null then (select c.concepto from cobros c where c.id = p.cobro_id) end, 'monto', p.monto, 'metodo', p.metodo, 'nota', p.nota,
    'registrado_at', p.registrado_at, 'registrado_por', case when p.registrado_por is not null then display_name(p.registrado_por) end,
    'anulado_at', p.anulado_at, 'motivo_anulacion', p.motivo_anulacion,
    'telefono', case when equipo then coalesce((select nullif(btrim(telefono), '') from person_files where user_id = p.user_id),
                                              (select nullif(btrim(telefono), '') from profiles where id = p.user_id)) end);
end $function$;

CREATE OR REPLACE FUNCTION public.request_label(q member_requests)
 RETURNS text
 LANGUAGE sql
 STABLE
AS $function$
  select case q.tipo when 'falta' then 'Falta justificada'
                     when 'llegada' then 'Llegada tarde (' || coalesce(hora_mx(q.llegada_hora), '') || ')' when 'documento' then 'Documento: ' || coalesce(q.doc_nombre, '')
                     when 'pago' then 'Ya pagué: ' || case when q.concepto = 'inscripcion' then 'Inscripción'
                                                          when q.concepto = 'extra' then coalesce((select c.concepto from cobros c where c.id = q.cobro_id), 'Cobro extra')
                                                          else 'Mensualidad de ' || coalesce(mes_es(q.periodo), 'mes') end
                                      || ' (' || coalesce(q.metodo, '') || ')'
                     else 'Solicitud' end
$function$;

CREATE OR REPLACE FUNCTION public.bandeja_pagos()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  v_mens json; v_boletos json; v_hon json; v_nom json; v_nom_pend json;
begin
  if uid is null then raise exception 'Necesitas iniciar sesión.'; end if;

  -- «Ya pagué» por aprobar.
  select coalesce(json_agg(x order by x.created_at), '[]') into v_mens from (
    select q.id, q.production_id, production_name(q.production_id) as obra, display_name(q.user_id) as nombre,
           q.concepto, q.periodo, (select c.concepto from cobros c where c.id = q.cobro_id) as cobro, q.monto, q.metodo, q.fecha_pago, q.archivo_path, q.motivo, q.created_at
      from member_requests q
     where q.tipo = 'pago' and q.estado = 'pendiente' and q.user_id <> uid and can_review_request(q.production_id, 'pago')
     limit 200) x;

  -- Depósitos de boletos sin verificar (por obra).
  select coalesce(json_agg(x order by x.n desc), '[]') into v_boletos from (
    select pf.production_id, production_name(pf.production_id) as obra, count(*) as n, sum(o.total) as total
      from orders o join performances pf on pf.id = o.performance_id
     where o.status = 'aprobado' and coalesce(o.metodo_pago, '') not in ('cortesia', 'efectivo') and o.total > 0
       and o.pago_verificado_at is null and has_perm(pf.production_id, 'dinero.verificar')
     group by pf.production_id) x;

  -- Honorarios: «No me llegó».
  if hon_cabeza() then
    select coalesce(json_agg(x order by x.no_llego_at), '[]') into v_hon from (
      select 'mes' as tipo, to_char(h.periodo, 'YYYY-MM') as ref, h.nombre, h.pago as monto, h.no_llego_at, h.no_llego_nota,
             'Honorarios de ' || mes_es(h.periodo) as titulo
        from hon_mes_personas h where h.no_llego_at is not null and h.recibido_at is null
      union all
      select 'cierre', h.cierre_id::text, h.nombre, h.pago, h.no_llego_at, h.no_llego_nota, coalesce(h.titulo, 'Cierre de temporada')
        from hon_cierre_personas h where h.no_llego_at is not null and h.recibido_at is null) x;
  else v_hon := '[]';
  end if;

  -- Nómina: «No me llegó» y por pagar (lo que ya pasó de fecha).
  if has_casa('casa.nomina') then
    select coalesce(json_agg(x order by x.no_llego_at), '[]') into v_nom from (
      select m.id, display_name(e.user_id) as nombre, e.empresa, m.tipo, m.monto, m.fecha, m.concepto, m.no_llego_at, m.no_llego_nota
        from empleado_movimientos m join empleados e on e.id = m.empleado_id
       where m.no_llego_at is not null and m.recibido_at is null and m.pagado) x;
    select coalesce(json_agg(x order by x.fecha), '[]') into v_nom_pend from (
      select m.id, display_name(e.user_id) as nombre, e.empresa, m.tipo, m.monto, m.fecha, m.concepto
        from empleado_movimientos m join empleados e on e.id = m.empleado_id
       where not m.pagado and m.tipo <> 'descuento' and m.fecha <= hoy_mx()
       limit 200) x;
  else v_nom := '[]'; v_nom_pend := '[]';
  end if;

  return json_build_object('mensualidades', v_mens, 'boletos', v_boletos, 'honorarios', v_hon,
                           'nomina_no_llego', v_nom, 'nomina_por_pagar', v_nom_pend,
                           've', json_build_object('honorarios', hon_cabeza(), 'nomina', has_casa('casa.nomina')));
end $function$;

CREATE OR REPLACE FUNCTION public.notify_pagos(p_hoy date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  hoy date := coalesce(p_hoy, (now() at time zone 'America/Mexico_City')::date);
  v_mes date := date_trunc('month', hoy)::date;
  f production_fees; r record; limite date; v_tipo text; v_pagado numeric; n int := 0;
begin
  for f in select * from production_fees pf where pf.cobrar and pf.monto > 0 and v_mes between date_trunc('month', pf.desde) and date_trunc('month', pf.hasta) loop
    limite := fee_limite(f, v_mes);
    if hoy between limite - 3 and limite - 1 then v_tipo := 'antes';
    elsif hoy between limite + 1 and limite + 3 then v_tipo := 'despues';
    else continue;
    end if;
    for r in
      select m.user_id, coalesce(t.cuota_especial, f.monto) as debe
        from production_members m
        left join member_fee_terms t on t.production_id = m.production_id and t.user_id = m.user_id
        left join member_enrollment e on e.production_id = m.production_id and e.user_id = m.user_id
       where m.production_id = f.production_id and m.role_id = 'integrante'
         and not coalesce(t.beca, false)
         and (e.ingreso is null or date_trunc('month', e.ingreso) <= v_mes)
         and (e.baja_at is null or e.baja_at > hoy)
    loop
      continue when r.debe <= 0;
      select coalesce(sum(p.monto), 0) into v_pagado from member_payments p
       where p.production_id = f.production_id and p.user_id = r.user_id and p.concepto = 'mensualidad'
         and p.periodo = v_mes and p.anulado_at is null;
      continue when v_pagado >= r.debe;
      insert into payment_reminders (production_id, user_id, periodo, tipo) values (f.production_id, r.user_id, v_mes, v_tipo)
      on conflict do nothing;
      if found then
        if v_tipo = 'antes' then
          perform notify(array[r.user_id], 'pago', 'Tu mensualidad de ' || mes_es(v_mes) || ' vence el ' || extract(day from limite)::int,
            production_name(f.production_id) || ' · ' || pesos_mx(r.debe - v_pagado) || '. Si ya pagaste, manda tu comprobante en Solicitudes.',
            '/cuenta/produccion/' || f.production_id || '#cuotas', f.production_id);
        else
          perform notify(array[r.user_id], 'pago', 'Tu mensualidad de ' || mes_es(v_mes) || ' está vencida',
            production_name(f.production_id) || ' · debes ' || pesos_mx(r.debe - v_pagado) || '. Si ya pagaste, manda tu comprobante en Solicitudes.',
            '/cuenta/produccion/' || f.production_id || '#cuotas', f.production_id);
        end if;
        n := n + 1;
      end if;
    end loop;
  end loop;
  -- 0202: y los cobros extra (3 días antes y después de su fecha límite).
  return n + notify_cobros(hoy);
end $function$;

CREATE OR REPLACE FUNCTION public.pagos_ficha_pasar(p_person uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid; n int;
begin
  select profile_id into uid from people where id = p_person;
  if uid is null then return 0; end if;
  insert into member_enrollment (production_id, user_id, ingreso, baja_at)
  select c.production_id, uid, coalesce(c.ingreso, hoy_mx()), c.baja_at from ficha_cuotas c where c.person_id = p_person
  on conflict (production_id, user_id) do update
    set ingreso = least(member_enrollment.ingreso, excluded.ingreso),
        baja_at = coalesce(member_enrollment.baja_at, excluded.baja_at);
  insert into member_fee_terms (production_id, user_id, beca, sin_inscripcion)
  select c.production_id, uid, c.beca, c.sin_inscripcion from ficha_cuotas c
   where c.person_id = p_person and (c.beca or c.sin_inscripcion)
  on conflict (production_id, user_id) do update
    set beca = member_fee_terms.beca or excluded.beca,
        sin_inscripcion = member_fee_terms.sin_inscripcion or excluded.sin_inscripcion;
  perform set_config('darf.sin_aviso_pago', 'si', true);
  insert into member_payments (production_id, user_id, periodo, monto, metodo, nota, registrado_at, concepto, fecha_pago, recargo, recargo_perdonado_por, recargo_perdonado_at, cobro_id)
  select f.production_id, uid, f.periodo, f.monto, f.metodo, f.nota, f.pagado_at, f.concepto, f.fecha_pago, f.recargo, f.recargo_perdonado_por, f.recargo_perdonado_at, f.cobro_id
    from member_payments_ficha f
   where f.person_id = p_person
     and (f.concepto = 'extra'
          or not exists (select 1 from member_payments p where p.production_id = f.production_id and p.user_id = uid
                          and p.concepto = f.concepto and p.periodo = f.periodo and p.anulado_at is null))
   order by f.pagado_at;
  get diagnostics n = row_count;
  perform set_config('darf.sin_aviso_pago', '', true);
  -- 0202: sus cobros extra pasan a su cuenta (si ya estaba con cuenta en ese cobro, se queda esa).
  update cobro_personas cp set user_id = uid, person_id = null
   where cp.person_id = p_person and not exists (select 1 from cobro_personas o where o.cobro_id = cp.cobro_id and o.user_id = uid);
  delete from cobro_personas where person_id = p_person;
  delete from member_payments_ficha where person_id = p_person;
  delete from ficha_cuotas where person_id = p_person;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.notify_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare dest uuid[]; enc uuid[];
begin
  begin
    if tg_op = 'INSERT' then
      if new.para is not null then
        perform notify(array[new.para], 'solicitud', display_name(new.user_id) || ' te escribió',
          concat_ws(' · ', production_name(new.production_id), left(new.motivo, 300)),
          '/panel/producciones/' || new.production_id || '/solicitudes', new.production_id);
        return new;
      end if;
      if new.tipo in ('falta', 'llegada') then
        select coalesce(array_agg(distinct e), '{}') into enc
          from member_request_rehearsals x join rehearsals r on r.id = x.rehearsal_id
          cross join lateral unnest(r.encargados) e
         where x.request_id = new.id
           and exists (select 1 from production_members m where m.production_id = r.production_id and m.user_id = e);
        dest := case when cardinality(enc) > 0 then enc else users_with_perm(new.production_id, 'ensayos.gestionar') end;
      elsif new.tipo = 'documento' then dest := users_with_perm(new.production_id, 'expedientes.ver');
      elsif new.tipo = 'pago' then dest := users_with_perm(new.production_id, 'mensualidades.gestionar');
      else
        dest := _produccion_uids(new.production_id);
        if cardinality(dest) = 0 then
          dest := users_with_perm(new.production_id, 'ensayos.gestionar') || users_with_perm(new.production_id, 'expedientes.ver')
               || users_with_perm(new.production_id, 'mensualidades.gestionar');
        end if;
      end if;
      perform notify(dest, 'solicitud', display_name(new.user_id) || ' mandó una solicitud',
        concat_ws(' · ', production_name(new.production_id), request_label(new), left(new.motivo, 120)),
        -- 0202: el «Ya pagué» de un cobro extra abre ese cobro.
        case when new.cobro_id is not null then '/panel/producciones/' || new.production_id || '/expedientes/cobros/' || new.cobro_id
             else '/panel/producciones/' || new.production_id || '/solicitudes' end, new.production_id);
    elsif old.estado = 'pendiente' and new.estado in ('aprobada', 'rechazada') then
      perform notify(array[new.user_id], 'solicitud',
        case when new.para is not null then 'Te respondieron tu mensaje'
             when new.estado = 'aprobada' then 'Tu solicitud fue aprobada' else 'Tu solicitud fue rechazada' end,
        concat_ws(' · ', production_name(new.production_id), case when new.para is null then request_label(new) end, left(new.respuesta, 160)),
        '/cuenta/produccion/' || new.production_id || '#pedir', new.production_id);
    end if;
  exception when others then null;
  end;
  return new;
end $function$;

revoke all on function cobro_candidatos(text) from public, anon;
grant execute on function cobro_candidatos(text) to authenticated;
revoke all on function cobro_crear(text, text, text, numeric, date, text, text[], uuid[], uuid[], text[]) from public, anon;
grant execute on function cobro_crear(text, text, text, numeric, date, text, text[], uuid[], uuid[], text[]) to authenticated;
revoke all on function cobros_obra(text) from public, anon;
grant execute on function cobros_obra(text) to authenticated;
revoke all on function cobro_personas_lista(uuid) from public, anon;
grant execute on function cobro_personas_lista(uuid) to authenticated;
revoke all on function cobro_persona_monto(uuid, numeric) from public, anon;
grant execute on function cobro_persona_monto(uuid, numeric) to authenticated;
revoke all on function cobro_persona_perdonar(uuid, boolean) from public, anon;
grant execute on function cobro_persona_perdonar(uuid, boolean) to authenticated;
revoke all on function cobro_persona_agregar(uuid, uuid, uuid) from public, anon;
grant execute on function cobro_persona_agregar(uuid, uuid, uuid) to authenticated;
revoke all on function cobro_persona_quitar(uuid) from public, anon;
grant execute on function cobro_persona_quitar(uuid) to authenticated;
revoke all on function cobro_recibi(uuid, numeric, text, date, text) from public, anon;
grant execute on function cobro_recibi(uuid, numeric, text, date, text) to authenticated;
revoke all on function cobro_recordar(uuid) from public, anon;
grant execute on function cobro_recordar(uuid) to authenticated;
revoke all on function cobro_cancelar(uuid) from public, anon;
grant execute on function cobro_cancelar(uuid) to authenticated;
revoke all on function mis_cobros(text) from public, anon;
grant execute on function mis_cobros(text) to authenticated;
revoke all on function mis_pagos_pendientes() from public, anon;
grant execute on function mis_pagos_pendientes() to authenticated;
revoke all on function pago_ya_pague(text, text, date, numeric, text, date, text, text, uuid) from public, anon;
grant execute on function pago_ya_pague(text, text, date, numeric, text, date, text, text, uuid) to authenticated;
revoke all on function _cobro_avisar_nuevo(uuid, uuid[]) from public, anon, authenticated;
revoke all on function _cobro_de_persona(uuid) from public, anon, authenticated;
revoke all on function notify_cobros(date) from public, anon, authenticated;
revoke all on function _cobro_pagado(cobro_personas) from public, anon, authenticated;
revoke all on function _cobro_estado(cobro_personas, cobros) from public, anon, authenticated;
revoke all on function _elenco_grupo_persona(text, uuid) from public, anon, authenticated;
revoke all on function _cobro_obra(uuid) from public, anon;
revoke all on function _cobro_es_mio(uuid) from public, anon;

commit;
