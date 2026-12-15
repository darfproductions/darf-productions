-- 0189 (Diego 2026-12-15): DARF Academy, obra destacada.
--   * La portada de /academy lleva una obra en grande, como la destacada de DARF Productions (en lugar del "5, 6, 7, 8").
--   * Se elige en el panel (DARF Academy). Si no hay ninguna elegida, sale la primera obra vigente de Academy.
--   * Solo puede ser una obra de Academy; si la obra regresa a Productions, deja de ser la destacada.
-- Precede: 0188. No borra datos.

begin;

alter table academy_config add column if not exists destacada text references productions(id) on delete set null;

create or replace function academy_destacar(p_production text) returns void
language plpgsql security definer set search_path = public as $$
declare v text := nullif(btrim(p_production), '');
begin
  if not puede_academy() then raise exception 'No autorizado.'; end if;
  if v is not null and not exists (select 1 from productions where id = v and empresa = 'academy') then
    raise exception 'Esa obra no es de DARF Academy.';
  end if;
  insert into audit_log (tabla, accion, production_id, antes, despues)
  select 'academy_config', 'destacada', v, jsonb_build_object('destacada', destacada), jsonb_build_object('destacada', v)
    from academy_config where destacada is distinct from v;
  update academy_config set destacada = v, updated_at = now(), updated_by = auth.uid();
end $$;
revoke all on function academy_destacar(text) from public, anon;
grant execute on function academy_destacar(text) to authenticated;

-- Si una obra regresa a DARF Productions, deja de ser la destacada de Academy.
create or replace function academy_destacada_limpia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.empresa is distinct from 'academy' then
    update academy_config set destacada = null where destacada = new.id;
  end if;
  return null;
end $$;
drop trigger if exists academy_destacada_limpia on productions;
create trigger academy_destacada_limpia after update of empresa on productions
  for each row execute function academy_destacada_limpia();

commit;
