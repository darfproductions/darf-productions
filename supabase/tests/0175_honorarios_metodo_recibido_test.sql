-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada).
-- Precede: 0175 aplicada. Usa un mes de prueba (2099-01) y una ficha de persona nueva ligada a un usuario de prueba.

insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-0000000175a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't175_persona@test.local');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- La ficha de persona y su pago del mes (como si el mes ya estuviera cerrado). Prefiere efectivo.
create temp table t175 as select gen_random_uuid() as person;
grant select on t175 to authenticated;
insert into people (id, nombre, profile_id) select person, 'Persona 0175', '00000000-0000-0000-0000-0000000175a1' from t175;
insert into hon_meses (periodo, total_pagado, reserva_mes, resultado) values ('2099-01-01', 990, 5, '{}'::jsonb) on conflict do nothing;
insert into hon_mes_personas (periodo, person_id, nombre, pago, bruto, partes)
select '2099-01-01', person, 'Persona 0175', 990, 995, '[]'::jsonb from t175;
insert into hon_datos_pago (person_id, metodo, titular, clabe) select person, 'efectivo', 'Persona 0175', '012180001234567899' from t175;

-- T1: marcar pagado sin método usa el que prefiere la persona (efectivo).
do $$ declare m text; begin
  perform set_config('request.jwt.claims', '{}', true);
  -- hon_cabeza() depende de quién llama: lo marcamos directo como lo haría hon_marcar_pagado.
  update hon_mes_personas set pagado_at = now(), metodo = coalesce(metodo, hon_metodo_de(person_id)) where periodo = '2099-01-01' and person_id = (select person from t175);
  select metodo into m from hon_mes_personas where periodo = '2099-01-01' and person_id = (select person from t175);
  if m is distinct from 'efectivo' then raise exception 'T1: esperaba efectivo, salió %', m; end if;
end $$;

-- T2: la persona avisa que no le llegó; luego confirma que sí y el aviso se quita.
do $$ declare r record; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000175a1');
  perform hon_no_me_llego('2099-01-15', '  No me lo entregaron  ');
  select no_llego_at, no_llego_nota into r from hon_mes_personas where periodo = '2099-01-01';
  if r.no_llego_at is null or r.no_llego_nota <> 'No me lo entregaron' then raise exception 'T2: no quedó el aviso'; end if;
  perform hon_ya_me_llego('2099-01-01');
  select recibido_at, no_llego_at into r from hon_mes_personas where periodo = '2099-01-01';
  if r.recibido_at is null or r.no_llego_at is not null then raise exception 'T2: confirmar debió quitar el aviso'; end if;
  reset role;
end $$;

-- T3: ya confirmado, no se puede avisar que no llegó.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000175a1');
  begin
    perform hon_no_me_llego('2099-01-01', null);
    raise exception 'T3: debió fallar';
  exception when others then
    if sqlerrm like 'T3:%' then raise; end if;
  end;
  reset role;
end $$;

-- T4: alguien que no es cabeza no puede marcar pagado, con o sin método.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000175a1');
  begin
    perform hon_marcar_pagado('2099-01-01', (select person from t175), null, 'transferencia');
    raise exception 'T4: debió fallar';
  exception when others then
    if sqlerrm like 'T4:%' then raise; end if;
  end;
  reset role;
end $$;

-- T5: un método que no existe no pasa el check.
do $$ begin
  begin
    update hon_mes_personas set metodo = 'cheque' where periodo = '2099-01-01';
    raise exception 'T5: debió fallar';
  exception when check_violation then null;
  end;
end $$;

-- T6: mis_honorarios_obras solo responde con lo mío (aquí: nada, el pago no tiene partes) y no truena.
do $$ declare n int; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000175a1');
  select count(*) into n from mis_honorarios_obras();
  if n <> 0 then raise exception 'T6: esperaba 0 obras, hay %', n; end if;
  reset role;
end $$;

select 'OK 0175' as resultado;
