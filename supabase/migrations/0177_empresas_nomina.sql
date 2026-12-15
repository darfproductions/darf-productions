-- 0177: DARF Productions y DARF Academy; empleados de la empresa con su nómina; cumpleaños de "tu gente".
--
-- 1. empresas: DARF Productions y DARF Academy. Cada obra o taller es de una (las que ya existen, de Productions).
--    El dinero de cada empresa va aparte; la gente (cuentas, fichas, Casa DARF) es la misma.
-- 2. empleados: personal de la empresa (no de una obra): puesto, área, contrato, sueldo, periodicidad y comisión.
--    empleado_movimientos: sueldos, comisiones, bonos, adelantos, descuentos y reembolsos, pagados o por pagar.
--    Los maneja quien tenga el permiso casa.nomina (y el admin). Cada empleado ve solo lo suyo.
-- 3. mis_cumples(): los cumpleaños de quien comparte algún crédito contigo: Casa DARF (todos la ven),
--    empleados de tu misma empresa, y el equipo y elenco de tus obras. El admin ve a todos los que tienen crédito.
begin;

-- ──────── 1. Empresas ────────
create table if not exists empresas (
  id text primary key check (id ~ '^[a-z][a-z0-9_-]*$'),
  nombre text not null check (btrim(nombre) <> ''),
  orden int not null default 0
);
insert into empresas (id, nombre, orden) values ('productions', 'DARF Productions', 1), ('academy', 'DARF Academy', 2)
  on conflict (id) do nothing;
alter table empresas enable row level security;
drop policy if exists empresas_leer on empresas;
create policy empresas_leer on empresas for select using (true);
grant select on empresas to anon, authenticated;

alter table productions add column if not exists empresa text not null default 'productions' references empresas(id);
create index if not exists idx_productions_empresa on productions(empresa);

-- ──────── 2. Empleados y nómina ────────
insert into permissions (id, grupo, descripcion, orden) values
  ('casa.nomina', 'Casa DARF', 'Empleados de la empresa: puestos, contratos, sueldos, comisiones, bonos, adelantos y descuentos', 112)
  on conflict (id) do nothing;

create table if not exists empleados (
  id uuid primary key default gen_random_uuid(),
  empresa text not null references empresas(id),
  user_id uuid not null references profiles(id) on delete restrict,
  puesto text not null check (btrim(puesto) <> '' and char_length(puesto) <= 120),
  area text check (area is null or char_length(area) <= 120),
  contrato text not null default 'nomina' check (contrato in ('nomina', 'honorarios', 'asimilados', 'proyecto', 'practicas', 'otro')),
  inicio date,
  fin date check (fin is null or inicio is null or fin >= inicio),
  sueldo numeric(12, 2) not null default 0 check (sueldo >= 0),
  periodicidad text not null default 'quincenal' check (periodicidad in ('semanal', 'quincenal', 'mensual')),
  comision_pct numeric(5, 2) check (comision_pct is null or comision_pct between 0 and 100),
  notas text check (notas is null or char_length(notas) <= 2000),
  activo boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (empresa, user_id)
);
create index if not exists idx_empleados_user on empleados(user_id);

create table if not exists empleado_movimientos (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references empleados(id) on delete cascade,
  tipo text not null check (tipo in ('sueldo', 'comision', 'bono', 'adelanto', 'descuento', 'reembolso')),
  monto numeric(12, 2) not null check (monto > 0),
  fecha date not null default ((now() at time zone 'America/Mexico_City')::date),
  concepto text check (concepto is null or char_length(concepto) <= 300),
  pagado boolean not null default false,
  pagado_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_empleado_mov on empleado_movimientos(empleado_id, fecha desc);

alter table empleados enable row level security;
alter table empleado_movimientos enable row level security;
drop policy if exists empleados_leer on empleados;
drop policy if exists empleados_nomina on empleados;
drop policy if exists empleado_mov_leer on empleado_movimientos;
drop policy if exists empleado_mov_nomina on empleado_movimientos;
create policy empleados_leer on empleados for select to authenticated using (user_id = auth.uid() or has_casa('casa.nomina'));
create policy empleados_nomina on empleados for all to authenticated using (has_casa('casa.nomina')) with check (has_casa('casa.nomina'));
create policy empleado_mov_leer on empleado_movimientos for select to authenticated
  using (has_casa('casa.nomina') or exists (select 1 from empleados e where e.id = empleado_id and e.user_id = auth.uid()));
create policy empleado_mov_nomina on empleado_movimientos for all to authenticated using (has_casa('casa.nomina')) with check (has_casa('casa.nomina'));
revoke all on empleados, empleado_movimientos from anon;
grant select, insert, update, delete on empleados, empleado_movimientos to authenticated;

do $$ declare t text; begin
  foreach t in array array['empleados', 'empleado_movimientos', 'empresas'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
end $$;

-- Cuentas dadas de alta como empleado (para el directorio de Personas).
create or replace function public.cuentas_empleados()
 returns table(user_id uuid, empresa text, puesto text)
 language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not (has_casa('casa.personas') or has_casa('casa.nomina')) then raise exception 'No autorizado.'; end if;
  return query select e.user_id, e.empresa, e.puesto from empleados e where e.activo;
end $function$;
revoke all on function public.cuentas_empleados() from public, anon;
grant execute on function public.cuentas_empleados() to authenticated;

-- ──────── 3. Cumpleaños de tu gente ────────
create or replace function public.mis_cumples()
 returns table(user_id uuid, nombre text, dia integer, mes integer, foto_path text, motivo text)
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare yo uuid := auth.uid(); admin boolean;
begin
  if yo is null then raise exception 'No autorizado.'; end if;
  admin := exists (select 1 from profiles where id = yo and rol = 'admin');
  return query
    with mis_obras as (
      select p.id as pid from productions p where admin and p.estado <> 'archivada'
      union
      select m.production_id from production_members m
       where m.user_id = yo and (m.role_id <> 'integrante' or is_active_member(m.production_id, yo))
      union
      select c.production_id from production_credits c join people pe on pe.id = c.person_id
       where pe.profile_id = yo and c.activo
    ),
    mis_empresas as (
      select e.empresa from empleados e where e.user_id = yo and e.activo
      union
      select x.id from empresas x where admin
    ),
    gente as (
      select cm.user_id as uid, 'Casa DARF'::text as motivo from casa_members cm
      union
      select e.user_id, x.nombre from empleados e join mis_empresas me on me.empresa = e.empresa join empresas x on x.id = e.empresa
       where e.activo
      union
      select m.user_id, p.nombre from production_members m join mis_obras o on o.pid = m.production_id join productions p on p.id = m.production_id
       where m.role_id <> 'integrante' or is_active_member(m.production_id, m.user_id)
      union
      select pe.profile_id, p.nombre from production_credits c join people pe on pe.id = c.person_id
        join mis_obras o on o.pid = c.production_id join productions p on p.id = c.production_id
       where c.activo and pe.profile_id is not null
    )
    select pr.id, pr.nombre, extract(day from pr.fecha_nacimiento)::int, extract(month from pr.fecha_nacimiento)::int,
           case when can_see_avatar(pr.id) then pr.foto_path end,
           string_agg(distinct g.motivo, ', ' order by g.motivo)
      from gente g join profiles pr on pr.id = g.uid
     where pr.fecha_nacimiento is not null and coalesce(btrim(pr.nombre), '') <> ''
     group by pr.id, pr.nombre, pr.fecha_nacimiento, pr.foto_path
     order by 4, 3, 2;
end $function$;
revoke all on function public.mis_cumples() from public, anon;
grant execute on function public.mis_cumples() to authenticated;

commit;
