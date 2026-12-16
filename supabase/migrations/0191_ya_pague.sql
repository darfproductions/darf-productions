-- 0191 (Diego 2026-12-16): «Ya pagué» de mensualidades e inscripción.
--   Todo pago pasa por la página: el alumno marca en su mes «Ya pagué», dice cómo pagó y cuándo.
--   * Efectivo: se manda sin comprobante (antes el comprobante era obligatorio siempre).
--   * Transferencia (u otro): sigue pidiendo el comprobante.
--   * La fecha en que pagó queda en la solicitud (fecha_pago) y, al aprobarse, pasa al pago registrado
--     (de esa fecha depende el recargo, 0149). Quien aprueba la ve antes de aprobar.
--   * No se puede mandar dos veces el mismo mes (o la inscripción) mientras una sigue por revisar.
--   Aprobar o rechazar sigue igual (request_review, mensualidades.gestionar).
-- Precede: 0190.

begin;

alter table member_requests add column if not exists fecha_pago date;

-- El comprobante ya no es obligatorio cuando se pagó en efectivo.
alter table member_requests drop constraint if exists member_requests_check3;
alter table member_requests drop constraint if exists member_requests_pago;
alter table member_requests add constraint member_requests_pago check (
  tipo <> 'pago' or (concepto is not null and monto is not null and metodo is not null
                     and (archivo_path is not null or metodo = 'efectivo')
                     and (concepto <> 'mensualidad' or periodo is not null)));

-- «Ya pagué»: devuelve el id de la solicitud.
create or replace function pago_ya_pague(pid text, p_concepto text, p_periodo date, p_monto numeric, p_metodo text,
  p_fecha date, p_archivo text, p_nota text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_periodo date := case when p_concepto = 'mensualidad' and p_periodo is not null then date_trunc('month', p_periodo)::date end;
  v_fecha date := coalesce(p_fecha, hoy_mx());
  v_id uuid;
begin
  if uid is null then raise exception 'Necesitas iniciar sesión.'; end if;
  if not is_active_member(pid, uid) then raise exception 'Solo el elenco de la obra puede avisar sus pagos.'; end if;
  if p_concepto not in ('mensualidad', 'inscripcion') then raise exception 'Elige si es mensualidad o inscripción.'; end if;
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

  insert into member_requests (production_id, user_id, tipo, motivo, archivo_path, concepto, periodo, monto, metodo, fecha_pago)
  values (pid, uid, 'pago', nullif(btrim(left(coalesce(p_nota, ''), 1000)), ''), p_archivo, p_concepto, v_periodo, p_monto, p_metodo, v_fecha)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function pago_ya_pague(text, text, date, numeric, text, date, text, text) from public, anon;
grant execute on function pago_ya_pague(text, text, date, numeric, text, date, text, text) to authenticated;

-- La solicitud vieja (Pedir o avisar → Comprobante de pago) también acepta efectivo sin archivo.
create or replace function request_submit(pid text, p_tipo text, p_motivo text, p_archivo text, p_doc_type uuid,
  p_doc_nombre text, p_concepto text, p_periodo date, p_monto numeric, p_metodo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); v_nombre text := nullif(btrim(coalesce(p_doc_nombre, '')), ''); v_id uuid;
begin
  if uid is null then raise exception 'Necesitas iniciar sesión.'; end if;
  if p_tipo not in ('documento', 'pago', 'otro') then raise exception 'Tipo de solicitud no válido.'; end if;
  if not is_active_member(pid, uid) then raise exception 'Solo el elenco de la obra puede mandar solicitudes.'; end if;
  if (select count(*) from member_requests where production_id = pid and user_id = uid and estado = 'pendiente') >= 20 then
    raise exception 'Tienes muchas solicitudes pendientes. Espera a que las revisen.';
  end if;
  if p_archivo is not null and p_archivo not like pid || '/' || uid::text || '/%' then raise exception 'Archivo no válido.'; end if;
  if p_tipo = 'documento' then
    if p_archivo is null then raise exception 'Sube el archivo del documento.'; end if;
    if p_doc_type is not null then
      select nombre into v_nombre from member_doc_types where id = p_doc_type and production_id = pid;
      if not found then raise exception 'Documento no válido.'; end if;
    end if;
    if v_nombre is null then raise exception 'Escribe el nombre del documento.'; end if;
  elsif p_tipo = 'pago' then
    if p_archivo is null and coalesce(p_metodo, 'transferencia') <> 'efectivo' then raise exception 'Sube el comprobante.'; end if;
    if p_concepto not in ('mensualidad', 'inscripcion') then raise exception 'Elige si es mensualidad o inscripción.'; end if;
    if coalesce(p_monto, 0) <= 0 then raise exception 'Escribe el monto que pagaste.'; end if;
    if p_concepto = 'mensualidad' and p_periodo is null then raise exception 'Elige el mes que pagaste.'; end if;
  elsif coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Escribe tu solicitud.';
  end if;

  insert into member_requests (production_id, user_id, tipo, motivo, archivo_path, doc_type_id, doc_nombre, concepto, periodo, monto, metodo, fecha_pago)
  values (pid, uid, p_tipo, nullif(btrim(coalesce(p_motivo, '')), ''), p_archivo,
          case when p_tipo = 'documento' then p_doc_type end,
          case when p_tipo = 'documento' then v_nombre end,
          case when p_tipo = 'pago' then p_concepto end,
          case when p_tipo = 'pago' and p_periodo is not null then date_trunc('month', p_periodo)::date end,
          case when p_tipo = 'pago' then p_monto end,
          case when p_tipo = 'pago' then coalesce(p_metodo, 'transferencia') end,
          case when p_tipo = 'pago' then hoy_mx() end)
  returning id into v_id;
  return v_id;
end $$;

-- Al aprobarse, el pago registrado lleva la fecha en que se pagó (y con ella el recargo) y una nota clara.
create or replace function pago_aprobado_fecha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'pago' and new.payment_id is not null and old.payment_id is null then
    update member_payments
       set fecha_pago = coalesce(new.fecha_pago, fecha_pago),
           nota = case when new.metodo = 'efectivo' and new.archivo_path is null then 'Ya pagué (efectivo), aprobado'
                       else 'Ya pagué con comprobante, aprobado' end
     where id = new.payment_id and hon_mes is null;
  end if;
  return new;
end $$;
drop trigger if exists pago_aprobado_fecha on member_requests;
create trigger pago_aprobado_fecha after update of payment_id on member_requests
  for each row execute function pago_aprobado_fecha();

-- En los avisos: «Ya pagué: Mensualidad de enero (efectivo)».
create or replace function request_label(q member_requests) returns text
language sql stable as $$
  select case q.tipo when 'falta' then 'Falta justificada'
                     when 'llegada' then 'Llegada tarde (' || coalesce(hora_mx(q.llegada_hora), '') || ')' when 'documento' then 'Documento: ' || coalesce(q.doc_nombre, '')
                     when 'pago' then 'Ya pagué: ' || case when q.concepto = 'inscripcion' then 'Inscripción'
                                                          else 'Mensualidad de ' || coalesce(mes_es(q.periodo), 'mes') end
                                      || ' (' || coalesce(q.metodo, '') || ')'
                     else 'Solicitud' end
$$;

commit;
