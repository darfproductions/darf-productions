-- DARF 2.0 — SOLO PARA EL PROYECTO SUPABASE "DARF 2.0 DEV" (la base de darfproductions.com).
-- 0175: honorarios — cómo se pagó cada pago (transferencia o efectivo), "no me llegó" y totales por obra.
-- Solo agrega; no borra datos. Se puede correr más de una vez. Si la base no es DEV, aborta.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
-- 0175 · Honorarios: cómo se pagó cada pago, "no me llegó" y totales por obra (Diego 2026-12-15, app fase 6c).
--   * Cada pago (de mes o de cierre) guarda si fue por transferencia o en efectivo. Al marcarlo pagado se elige; si no,
--     se usa lo que la persona prefiere (hon_datos_pago) y, si no lo ha dicho, transferencia.
--   * El comprobante sirve para los dos: la foto de la transferencia o la del recibo firmado del efectivo.
--   * En efectivo el pago no cuenta como cobrado hasta que la persona confirma "Ya me llegó" (eso ya existía, 0151).
--   * La persona puede decir "No me llegó" con una nota: las cabezas lo ven junto a su pago; al volver a marcarlo
--     pagado (o cuando la persona confirma que sí le llegó) el aviso se quita.
--   * mis_honorarios_obras(): a qué obra corresponde cada parte de mis pagos (bolsa creativa de la obra o cierre de
--     temporada), para los totales por obra en Mi cuenta y en la app.
-- Precede: 0174. No borra datos.

begin;

alter table hon_mes_personas
  add column if not exists metodo text check (metodo is null or metodo in ('transferencia', 'efectivo')),
  add column if not exists no_llego_at timestamptz,
  add column if not exists no_llego_nota text check (no_llego_nota is null or length(no_llego_nota) <= 300);
alter table hon_cierre_personas
  add column if not exists metodo text check (metodo is null or metodo in ('transferencia', 'efectivo')),
  add column if not exists no_llego_at timestamptz,
  add column if not exists no_llego_nota text check (no_llego_nota is null or length(no_llego_nota) <= 300);

-- Lo que la persona prefiere (o transferencia).
create or replace function hon_metodo_de(p_person uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select metodo from hon_datos_pago where person_id = p_person), 'transferencia')
$$;
revoke all on function hon_metodo_de(uuid) from public, anon, authenticated;

-- Marcar pagado (mes). Igual que 0152 más el método. Volver a marcarlo quita el aviso de "no me llegó".
drop function if exists hon_marcar_pagado(date, uuid, text);
create or replace function hon_marcar_pagado(p_periodo date, p_person uuid, p_path text, p_metodo text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hon_cabeza() then raise exception 'Solo las cabezas de DARF.'; end if;
  if p_metodo is not null and p_metodo not in ('transferencia', 'efectivo') then raise exception 'Elige transferencia o efectivo.'; end if;
  p_periodo := date_trunc('month', p_periodo)::date;
  p_path := nullif(btrim(coalesce(p_path, '')), '');
  if p_path is not null and p_path not like to_char(p_periodo, 'YYYY-MM') || '/' || p_person || '/%' then
    raise exception 'Comprobante no válido.';
  end if;
  update hon_mes_personas set pagado_at = coalesce(pagado_at, now()), pagado_por = coalesce(pagado_por, auth.uid()),
         comprobante_path = coalesce(p_path, comprobante_path), folio = coalesce(folio, hon_folio_next()),
         metodo = coalesce(p_metodo, metodo, hon_metodo_de(p_person)),
         no_llego_at = null, no_llego_nota = null
   where periodo = p_periodo and person_id = p_person;
  if not found then raise exception 'Esa persona no tiene pago en ese mes (¿ya se cerró el mes?).'; end if;
end $$;
revoke all on function hon_marcar_pagado(date, uuid, text, text) from public, anon;
grant execute on function hon_marcar_pagado(date, uuid, text, text) to authenticated;

drop function if exists hon_cierre_marcar_pagado(uuid, uuid, text);
create or replace function hon_cierre_marcar_pagado(p_cierre uuid, p_person uuid, p_path text, p_metodo text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hon_cabeza() then raise exception 'Solo las cabezas de DARF.'; end if;
  if p_metodo is not null and p_metodo not in ('transferencia', 'efectivo') then raise exception 'Elige transferencia o efectivo.'; end if;
  p_path := nullif(btrim(coalesce(p_path, '')), '');
  if p_path is not null and p_path not like 'cierre-' || p_cierre || '/' || p_person || '/%' then
    raise exception 'Comprobante no válido.';
  end if;
  update hon_cierre_personas set pagado_at = coalesce(pagado_at, now()), pagado_por = coalesce(pagado_por, auth.uid()),
         comprobante_path = coalesce(p_path, comprobante_path), folio = coalesce(folio, hon_folio_next()),
         metodo = coalesce(p_metodo, metodo, hon_metodo_de(p_person)),
         no_llego_at = null, no_llego_nota = null
   where cierre_id = p_cierre and person_id = p_person;
  if not found then raise exception 'Esa persona no tiene pago en ese cierre.'; end if;
end $$;
revoke all on function hon_cierre_marcar_pagado(uuid, uuid, text, text) from public, anon;
grant execute on function hon_cierre_marcar_pagado(uuid, uuid, text, text) to authenticated;

-- "Ya me llegó" también quita el aviso de "no me llegó".
create or replace function hon_ya_me_llego(p_periodo date) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hon_mes_personas set recibido_at = now(), no_llego_at = null, no_llego_nota = null
   where periodo = date_trunc('month', p_periodo)::date and hon_es_mi_persona(person_id) and pagado_at is not null and recibido_at is null;
  if not found then raise exception 'No hay un pago marcado para confirmar.'; end if;
end $$;

create or replace function hon_cierre_me_llego(p_cierre uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hon_cierre_personas set recibido_at = now(), no_llego_at = null, no_llego_nota = null
   where cierre_id = p_cierre and hon_es_mi_persona(person_id) and pagado_at is not null and recibido_at is null;
  if not found then raise exception 'No hay un pago marcado para confirmar.'; end if;
end $$;

-- "No me llegó": solo de un pago marcado y que no he confirmado.
create or replace function hon_no_me_llego(p_periodo date, p_nota text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hon_mes_personas set no_llego_at = now(), no_llego_nota = nullif(left(btrim(coalesce(p_nota, '')), 300), '')
   where periodo = date_trunc('month', p_periodo)::date and hon_es_mi_persona(person_id) and pagado_at is not null and recibido_at is null;
  if not found then raise exception 'Solo puedes avisar de un pago marcado como pagado que no has confirmado.'; end if;
end $$;
revoke all on function hon_no_me_llego(date, text) from public, anon;
grant execute on function hon_no_me_llego(date, text) to authenticated;

create or replace function hon_cierre_no_me_llego(p_cierre uuid, p_nota text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hon_cierre_personas set no_llego_at = now(), no_llego_nota = nullif(left(btrim(coalesce(p_nota, '')), 300), '')
   where cierre_id = p_cierre and hon_es_mi_persona(person_id) and pagado_at is not null and recibido_at is null;
  if not found then raise exception 'Solo puedes avisar de un pago marcado como pagado que no has confirmado.'; end if;
end $$;
revoke all on function hon_cierre_no_me_llego(uuid, text) from public, anon;
grant execute on function hon_cierre_no_me_llego(uuid, text) to authenticated;

-- A qué obra corresponde cada cosa de mis pagos: 'creativa:<obra>' (bolsa creativa de la obra) y 'cierre:<id>'.
create or replace function mis_honorarios_obras() returns table (clave text, production_id text, nombre text)
language sql stable security definer set search_path = public as $$
  select distinct 'creativa:' || p.id, p.id, p.nombre
    from hon_mes_personas m
    cross join lateral jsonb_array_elements(m.partes) x
    join productions p on 'creativa:' || p.id = x->>'bolsa'
   where hon_es_mi_persona(m.person_id)
  union
  select 'cierre:' || c.id, p.id, p.nombre
    from hon_cierre_personas cp join hon_cierres c on c.id = cp.cierre_id join productions p on p.id = c.production_id
   where hon_es_mi_persona(cp.person_id)
$$;
revoke all on function mis_honorarios_obras() from public, anon;
grant execute on function mis_honorarios_obras() to authenticated;

-- Los pagos que ya estaban marcados: el método que la persona prefería.
update hon_mes_personas set metodo = hon_metodo_de(person_id) where pagado_at is not null and metodo is null;
update hon_cierre_personas set metodo = hon_metodo_de(person_id) where pagado_at is not null and metodo is null;

commit;
