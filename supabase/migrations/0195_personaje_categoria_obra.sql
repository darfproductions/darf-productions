-- DARF 2.0 — 0195: al asignar un papel, su categoría pasa sola a la obra (Diego 2026-12-17).
--   En el cast de la audición cada personaje es protagonista, de apoyo o un grupo de ensamble. Al aceptar o asignar
--   la oferta, ese personaje queda en los Personajes de la obra con su categoría (si no estaba) y el crédito de reparto
--   se liga a él. Así la página de la obra muestra Protagonistas / Reparto / grupo de ensamble / Ensamble sin pasos
--   manuales. También se corre una vez para Teen Beach Movie (Jane, Rocky, Wade, Surfistas y Motociclistas).
begin;

create or replace function _casting_personaje_obra(p_credit uuid, p_oid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o casting_offers%rowtype; r audition_roles%rowtype; v_char uuid; v_cat text;
begin
  select * into o from casting_offers where id = p_oid;
  if not found or o.application_id is null or nullif(btrim(coalesce(o.papel, '')), '') is null then return; end if;
  select ro.* into r from audition_roles ro join audition_applications ap on ap.audition_id = ro.audition_id
   where ap.id = o.application_id and unaccent_lower(ro.nombre) = unaccent_lower(o.papel) limit 1;
  if not found then return; end if;
  v_cat := _audition_categoria(r.id);
  v_char := r.character_id;
  if v_char is null or not exists (select 1 from production_characters where id = v_char and production_id = o.production_id) then
    select id into v_char from production_characters
     where production_id = o.production_id and unaccent_lower(nombre) = unaccent_lower(r.nombre) limit 1;
  end if;
  if v_char is null then
    insert into production_characters (production_id, nombre, categoria, orden)
    values (o.production_id, r.nombre, v_cat, coalesce(r.orden, 0))
    returning id into v_char;
  end if;
  update audition_roles set character_id = v_char where id = r.id and character_id is null;
  if o.tipo = 'reparto' and p_credit is not null then
    insert into credit_characters (credit_id, character_id) values (p_credit, v_char) on conflict do nothing;
  end if;
end $$;
revoke execute on function _casting_personaje_obra(uuid, uuid) from public, anon, authenticated;

create or replace function _casting_asignar(p_oid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o casting_offers%rowtype; v_person uuid; v_credit uuid; v_nombre text;
begin
  select * into o from casting_offers where id = p_oid for update;
  if not found or o.estado <> 'enviada' then return null; end if;

  select id into v_person from people where profile_id = o.user_id;
  if v_person is null then
    v_nombre := coalesce(
      nullif(btrim((select nombre from audition_applications where id = o.application_id)), ''),
      nullif(btrim((select nombre from profiles where id = o.user_id)), ''),
      split_part((select email from auth.users where id = o.user_id), '@', 1));
    insert into people (nombre, profile_id) values (v_nombre, o.user_id) returning id into v_person;
  end if;
  -- Si ya tiene ese mismo crédito en la obra, se reutiliza.
  select id into v_credit from production_credits
   where production_id = o.production_id and person_id = v_person and tipo = o.tipo and coalesce(papel, '') = coalesce(o.papel, '')
   limit 1;
  if v_credit is null then
    insert into production_credits (production_id, person_id, tipo, papel, orden)
    values (o.production_id, v_person, o.tipo, o.papel,
            coalesce((select max(orden) + 1 from production_credits where production_id = o.production_id and tipo = o.tipo), 1))
    returning id into v_credit;
  end if;
  -- 0195: el personaje (o grupo de ensamble) de la audición queda en la obra con su categoría.
  perform _casting_personaje_obra(v_credit, p_oid);
  insert into production_members (production_id, user_id, role_id, created_by)
  values (o.production_id, o.user_id, 'integrante', o.created_by)
  on conflict (production_id, user_id, role_id) do nothing;
  update casting_offers set estado = 'aceptada', respondida_at = now(), credit_id = v_credit where id = p_oid;
  if o.application_id is not null then
    update audition_applications set estado = 'seleccionado', updated_at = now()
     where id = o.application_id and estado not in ('cancelado');
  end if;
  return v_credit;
end $$;
revoke execute on function _casting_asignar(uuid) from public, anon, authenticated;

-- Una vez: Teen Beach Movie (sus ofertas ya aceptadas).
do $$
declare x record;
begin
  for x in select id, credit_id from casting_offers where production_id = 'teenbeachmovie' and estado = 'aceptada' and credit_id is not null loop
    perform _casting_personaje_obra(x.credit_id, x.id);
  end loop;
end $$;

commit;
