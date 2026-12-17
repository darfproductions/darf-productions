-- 0197: la página pública no podía leer production_characters sin sesión.
-- La política usaba in_production_team(), que anon no puede ejecutar, y la
-- consulta completa fallaba → no salían "Protagonistas" / "Reparto".
-- Se separa: público lee obras visibles; el equipo (con sesión) lee las suyas.
begin;

drop policy if exists production_characters_read on public.production_characters;

create policy production_characters_read on public.production_characters
  for select to anon, authenticated
  using (production_is_visible(production_id));

create policy production_characters_read_equipo on public.production_characters
  for select to authenticated
  using (in_production_team(production_id));

-- Mismo caso en credit_characters.
drop policy if exists credit_characters_read on public.credit_characters;

create policy credit_characters_read on public.credit_characters
  for select to anon, authenticated
  using (exists (select 1 from production_credits c
                 where c.id = credit_characters.credit_id and production_is_visible(c.production_id)));

create policy credit_characters_read_equipo on public.credit_characters
  for select to authenticated
  using (exists (select 1 from production_credits c
                 where c.id = credit_characters.credit_id and in_production_team(c.production_id)));

commit;
