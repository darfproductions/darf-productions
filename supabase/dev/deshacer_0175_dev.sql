-- DARF 2.0 — SOLO PARA "DARF 2.0 DEV". Deshace 0175 (honorarios: método de cada pago, "no me llegó" y totales por obra).
-- OJO: borra el método guardado en cada pago y los avisos de "no me llegó". Los pagos, comprobantes y confirmaciones se quedan.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
begin;
drop function if exists mis_honorarios_obras();
drop function if exists hon_no_me_llego(date, text);
drop function if exists hon_cierre_no_me_llego(uuid, text);
drop function if exists hon_marcar_pagado(date, uuid, text, text);
drop function if exists hon_cierre_marcar_pagado(uuid, uuid, text, text);
-- Las versiones de 0151/0152.
create or replace function hon_marcar_pagado(p_periodo date, p_person uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hon_cabeza() then raise exception 'Solo las cabezas de DARF.'; end if;
  p_periodo := date_trunc('month', p_periodo)::date;
  p_path := nullif(btrim(coalesce(p_path, '')), '');
  if p_path is not null and p_path not like to_char(p_periodo, 'YYYY-MM') || '/' || p_person || '/%' then
    raise exception 'Comprobante no válido.';
  end if;
  update hon_mes_personas set pagado_at = coalesce(pagado_at, now()), pagado_por = coalesce(pagado_por, auth.uid()),
         comprobante_path = coalesce(p_path, comprobante_path), folio = coalesce(folio, hon_folio_next())
   where periodo = p_periodo and person_id = p_person;
  if not found then raise exception 'Esa persona no tiene pago en ese mes (¿ya se cerró el mes?).'; end if;
end $$;
revoke all on function hon_marcar_pagado(date, uuid, text) from public, anon;
grant execute on function hon_marcar_pagado(date, uuid, text) to authenticated;
create or replace function hon_cierre_marcar_pagado(p_cierre uuid, p_person uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hon_cabeza() then raise exception 'Solo las cabezas de DARF.'; end if;
  p_path := nullif(btrim(coalesce(p_path, '')), '');
  if p_path is not null and p_path not like 'cierre-' || p_cierre || '/' || p_person || '/%' then
    raise exception 'Comprobante no válido.';
  end if;
  update hon_cierre_personas set pagado_at = coalesce(pagado_at, now()), pagado_por = coalesce(pagado_por, auth.uid()),
         comprobante_path = coalesce(p_path, comprobante_path), folio = coalesce(folio, hon_folio_next())
   where cierre_id = p_cierre and person_id = p_person;
  if not found then raise exception 'Esa persona no tiene pago en ese cierre.'; end if;
end $$;
revoke all on function hon_cierre_marcar_pagado(uuid, uuid, text) from public, anon;
grant execute on function hon_cierre_marcar_pagado(uuid, uuid, text) to authenticated;
create or replace function hon_ya_me_llego(p_periodo date) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hon_mes_personas set recibido_at = now()
   where periodo = date_trunc('month', p_periodo)::date and hon_es_mi_persona(person_id) and pagado_at is not null and recibido_at is null;
  if not found then raise exception 'No hay un pago marcado para confirmar.'; end if;
end $$;
create or replace function hon_cierre_me_llego(p_cierre uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update hon_cierre_personas set recibido_at = now()
   where cierre_id = p_cierre and hon_es_mi_persona(person_id) and pagado_at is not null and recibido_at is null;
  if not found then raise exception 'No hay un pago marcado para confirmar.'; end if;
end $$;
drop function if exists hon_metodo_de(uuid);
alter table hon_mes_personas drop column if exists metodo, drop column if exists no_llego_at, drop column if exists no_llego_nota;
alter table hon_cierre_personas drop column if exists metodo, drop column if exists no_llego_at, drop column if exists no_llego_nota;
commit;
