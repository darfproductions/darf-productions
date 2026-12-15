-- 0188 (Diego 2026-12-15): DARF Academy fase 2, cómo pagan la mensualidad los alumnos.
--   * La mensualidad se paga por transferencia o en efectivo (decisión de Diego). Los datos de la cuenta y dónde se
--     paga en efectivo los escribe Casa DARF en el panel (DARF Academy) y los ven los alumnos de las obras de Academy
--     en su página de la obra, junto a sus pagos.
--   * No es público: solo lo leen las cuentas con sesión (los alumnos), no cualquiera en internet.
--   * Lo cambian quienes pueden cambiar Academy (puede_academy) y queda en la bitácora.
-- Precede: 0187. No borra datos.

begin;

create table if not exists academy_pago (
  id boolean primary key default true check (id),
  transferencia text check (char_length(transferencia) <= 600),
  efectivo text check (char_length(efectivo) <= 600),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into academy_pago (id) values (true) on conflict do nothing;

alter table academy_pago enable row level security;
drop policy if exists academy_pago_read on academy_pago;
create policy academy_pago_read on academy_pago for select to authenticated using (true);
revoke all on academy_pago from anon;
grant select on academy_pago to authenticated;

create or replace function academy_como_pagar(p_transferencia text, p_efectivo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  t text := nullif(btrim(p_transferencia), '');
  e text := nullif(btrim(p_efectivo), '');
begin
  if not puede_academy() then raise exception 'No autorizado.'; end if;
  if char_length(t) > 600 or char_length(e) > 600 then raise exception 'Máximo 600 caracteres en cada uno.'; end if;
  insert into audit_log (tabla, accion, antes, despues)
  select 'academy_pago', 'como_pagar', jsonb_build_object('transferencia', transferencia, 'efectivo', efectivo),
         jsonb_build_object('transferencia', t, 'efectivo', e)
    from academy_pago where transferencia is distinct from t or efectivo is distinct from e;
  update academy_pago set transferencia = t, efectivo = e, updated_at = now(), updated_by = auth.uid();
end $$;
revoke all on function academy_como_pagar(text, text) from public, anon;
grant execute on function academy_como_pagar(text, text) to authenticated;

commit;
