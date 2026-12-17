-- 0194 · En obras de taller o escuela el papel se asigna, no se ofrece (Diego 2026-12-17).
--
-- productions.tipo 'taller' o 'escuela': al mandar el papel (Elenco › oferta uno por uno, o el cast de la audición
-- con audition_cast_enviar) queda asignado en ese momento: ficha de persona, crédito, integrante de la obra,
-- oferta 'aceptada' y solicitud 'seleccionado'. No se puede declinar. El aviso dice "Te asignaron…".
-- 'profesional' y 'showcase' siguen igual: oferta que se acepta o se declina.
-- Las ofertas 'enviada' que ya existían en obras de taller/escuela (55 de Teen Beach Movie) se asignan aquí
-- (aprobado por Diego 2026-12-17) y cada persona recibe el aviso.
-- my_casting_offers regresa también tipo_obra (la app decide si muestra Aceptar/Declinar).

begin;

create or replace function casting_papel_asignado(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select tipo in ('taller', 'escuela') from productions where id = pid), false)
$$;
revoke execute on function casting_papel_asignado(text) from public, anon;
grant execute on function casting_papel_asignado(text) to authenticated;

-- Lo que pasaba al aceptar, para cualquier oferta 'enviada' (usa el dueño de la oferta, no la sesión).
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

-- Responder: en taller/escuela no se declina.
create or replace function casting_offer_respond(oid uuid, acepta boolean) returns json
language plpgsql security definer set search_path = public as $$
declare o casting_offers%rowtype; v_credit uuid;
begin
  select * into o from casting_offers where id = oid and user_id = auth.uid() for update;
  if not found then raise exception 'No se encontró la oferta.'; end if;
  if o.estado <> 'enviada' then raise exception 'Esta oferta ya no está disponible.'; end if;
  if casting_papel_asignado(o.production_id) then
    if not acepta then raise exception 'En obras de taller o escuela el papel se asigna; habla con la producción.'; end if;
  elsif o.responder_antes is not null and now() > o.responder_antes then
    raise exception 'El plazo para responder ya pasó. Habla con la producción.';
  end if;
  if not acepta then
    update casting_offers set estado = 'declinada', respondida_at = now() where id = oid;
    return json_build_object('estado', 'declinada');
  end if;
  v_credit := _casting_asignar(oid);
  return json_build_object('estado', 'aceptada', 'credit_id', v_credit);
end $$;

-- Toda oferta nueva en taller/escuela queda asignada al crearse (Elenco o cast de la audición).
create or replace function casting_asignar_al_crear() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'enviada' and casting_papel_asignado(new.production_id) then
    perform _casting_asignar(new.id);
  end if;
  return null;
end $$;
revoke execute on function casting_asignar_al_crear() from public, anon, authenticated;
drop trigger if exists casting_asignar_al_crear on casting_offers;
create trigger casting_asignar_al_crear after insert on casting_offers for each row execute function casting_asignar_al_crear();

-- Aviso a la persona: "Te asignaron…" en taller/escuela; "Tienes una oferta…" en las demás.
create or replace function notify_offer_sent() returns trigger
language plpgsql security definer set search_path = public as $$
declare obra text := coalesce(production_name(new.production_id), 'DARF');
begin
  begin
    if casting_papel_asignado(new.production_id) then
      perform notify(array[new.user_id], 'audicion',
        'Te asignaron ' || case when new.tipo = 'ensamble' then 'ensamble' when new.papel is not null then 'el papel ' || new.papel else 'un papel' end || ' en ' || obra,
        'Míralo en Mi cuenta', '/cuenta', new.production_id);
    else
      perform notify(array[new.user_id], 'audicion', 'Tienes una oferta en ' || obra,
        case when new.tipo = 'ensamble' then 'Ensamble' else coalesce(new.papel, '') end || ' · Respóndela en Mi cuenta', '/cuenta', new.production_id);
    end if;
  exception when others then null;
  end;
  return new;
end $$;

-- Aviso al equipo "X aceptó la oferta": no aplica cuando el papel se asignó.
create or replace function notify_offer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.estado is distinct from old.estado and new.estado in ('aceptada', 'declinada')
       and not casting_papel_asignado(new.production_id) then
      perform notify(users_with_perm(new.production_id, 'elenco.gestionar'), 'oferta',
        display_name(new.user_id) || case when new.estado = 'aceptada' then ' aceptó ' else ' declinó ' end || 'la oferta',
        concat_ws(' · ', production_name(new.production_id), new.papel), '/panel/producciones/' || new.production_id || '/elenco', new.production_id);
    end if;
  exception when others then null;
  end;
  return new;
end $$;

-- Mis papeles: también el tipo de obra.
drop function if exists my_casting_offers();
create function my_casting_offers()
returns table(id uuid, production_id text, obra text, tipo text, papel text, mensaje text, responder_antes timestamptz,
              estado text, created_at timestamptz, tipo_obra text)
language sql stable security definer set search_path = public as $$
  select o.id, o.production_id, p.nombre, o.tipo, o.papel, o.mensaje, o.responder_antes, o.estado, o.created_at, p.tipo
    from casting_offers o join productions p on p.id = o.production_id
   where o.user_id = auth.uid() and o.estado in ('enviada', 'aceptada')
   order by (o.estado = 'enviada') desc, o.created_at desc
$$;
revoke execute on function my_casting_offers() from public, anon;
grant execute on function my_casting_offers() to authenticated;

-- Las ofertas pendientes de obras de taller/escuela quedan asignadas, con su aviso.
do $$
declare r record;
begin
  for r in select o.id, o.user_id, o.production_id, o.tipo, o.papel
             from casting_offers o
            where o.estado = 'enviada' and casting_papel_asignado(o.production_id)
            order by o.created_at loop
    perform _casting_asignar(r.id);
    begin
      perform notify(array[r.user_id], 'audicion',
        'Te asignaron ' || case when r.tipo = 'ensamble' then 'ensamble' when r.papel is not null then 'el papel ' || r.papel else 'un papel' end
          || ' en ' || coalesce(production_name(r.production_id), 'DARF'),
        'Míralo en Mi cuenta', '/cuenta', r.production_id);
    exception when others then null;
    end;
  end loop;
end $$;

commit;
