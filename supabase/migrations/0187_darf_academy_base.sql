-- 0187 (Diego 2026-12-15): base de DARF Academy en la página (fase 0).
--   * academy_config: un solo renglón con el interruptor "abrir DARF Academy al público". Mientras está apagado,
--     la sección /academy y la parte de Academy del panel solo la ve Casa DARF.
--   * Cada obra de Academy elige si sale también en DARF Productions (cartelera y lista de producciones, y ahí se
--     puede destacar) y su grupo público: Young o Adult.
--   * Permiso de Casa nuevo: casa.academy (configurar DARF Academy). También pueden el admin y las cabezas.
--   * Transición: La Familia Madrigal (Young) y Greased Lightning (Adult) pasan a DARF Academy y salen también en
--     Productions; Teen Beach Movie pasa a DARF Academy sin salir en Productions. No se borra nada; queda en audit_log.
-- Precede: 0186.

begin;

insert into permissions (id, grupo, descripcion, orden) values
  ('casa.academy', 'Casa DARF', 'DARF Academy: abrirla al público, qué obras salen también en DARF Productions y sus grupos', 113)
  on conflict (id) do nothing;

create or replace function puede_academy() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (is_admin() or has_casa('casa.academy') or hon_cabeza())
$$;

create table if not exists academy_config (
  id boolean primary key default true check (id),
  publica boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null
);
insert into academy_config (id) values (true) on conflict (id) do nothing;
alter table academy_config enable row level security;
drop policy if exists academy_config_leer on academy_config;
create policy academy_config_leer on academy_config for select using (true);
grant select on academy_config to anon, authenticated;

alter table productions add column if not exists academy_en_productions boolean not null default true;
alter table productions add column if not exists academy_grupo text check (academy_grupo is null or academy_grupo in ('young', 'adult'));

-- Abrir o cerrar DARF Academy al público.
create or replace function academy_abrir(p_publica boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not puede_academy() then raise exception 'No autorizado.'; end if;
  insert into audit_log (tabla, accion, antes, despues)
  select 'academy_config', 'publica', jsonb_build_object('publica', publica), jsonb_build_object('publica', p_publica)
    from academy_config where publica is distinct from p_publica;
  update academy_config set publica = p_publica, updated_at = now(), updated_by = auth.uid();
end $$;

-- Configurar una obra: de qué empresa es, si sale también en Productions y su grupo.
create or replace function academy_obra(p_production text, p_empresa text, p_en_productions boolean, p_grupo text)
returns void language plpgsql security definer set search_path = public as $$
declare v productions%rowtype;
begin
  if not puede_academy() then raise exception 'No autorizado.'; end if;
  if p_empresa not in ('productions', 'academy') then raise exception 'Empresa no válida.'; end if;
  if p_grupo is not null and p_grupo not in ('young', 'adult') then raise exception 'Grupo no válido.'; end if;
  select * into v from productions where id = p_production;
  if not found then raise exception 'No existe esa obra.'; end if;
  insert into audit_log (tabla, accion, production_id, antes, despues)
  values ('productions', 'academy', p_production,
          jsonb_build_object('empresa', v.empresa, 'academy_en_productions', v.academy_en_productions, 'academy_grupo', v.academy_grupo),
          jsonb_build_object('empresa', p_empresa, 'academy_en_productions', coalesce(p_en_productions, true), 'academy_grupo', p_grupo));
  update productions set empresa = p_empresa, academy_en_productions = coalesce(p_en_productions, true),
         academy_grupo = case when p_empresa = 'academy' then p_grupo end, updated_at = now()
   where id = p_production;
end $$;

grant execute on function puede_academy() to authenticated;
grant execute on function academy_abrir(boolean) to authenticated;
grant execute on function academy_obra(text, text, boolean, text) to authenticated;

-- Transición que pidió Diego.
insert into audit_log (tabla, accion, production_id, antes, despues)
select 'productions', 'academy', p.id,
       jsonb_build_object('empresa', p.empresa, 'academy_en_productions', p.academy_en_productions, 'academy_grupo', p.academy_grupo),
       jsonb_build_object('empresa', 'academy', 'academy_en_productions', n.en_prod, 'academy_grupo', n.grupo)
  from productions p
  join (values ('lafamiliamadrigal', true, 'young'), ('greasedlightning', true, 'adult'), ('teenbeachmovie', false, null))
       as n(id, en_prod, grupo) on n.id = p.id
 where p.empresa is distinct from 'academy' or p.academy_en_productions is distinct from n.en_prod or p.academy_grupo is distinct from n.grupo;

update productions p set empresa = 'academy', academy_en_productions = n.en_prod, academy_grupo = n.grupo, updated_at = now()
  from (values ('lafamiliamadrigal', true, 'young'), ('greasedlightning', true, 'adult'), ('teenbeachmovie', false, null::text))
       as n(id, en_prod, grupo)
 where p.id = n.id;

commit;
