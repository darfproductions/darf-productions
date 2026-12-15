-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada).
-- Precede: 0174 aplicada.

insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-0000-0000-0000000174a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't174_alumno@test.local'),
  ('00000000-0000-0000-0000-0000000174b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't174_equipo@test.local'),
  ('00000000-0000-0000-0000-0000000174c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't174_fan@test.local');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Una obra activa cualquiera: el alumno como integrante y la otra persona como productora (expedientes.ver).
create temp table t174 as select id as pid from productions where estado <> 'archivada' order by created_at desc limit 1;
grant select on t174 to authenticated;
insert into production_members (production_id, user_id, role_id)
select pid, '00000000-0000-0000-0000-0000000174a1', 'integrante' from t174;
insert into production_members (production_id, user_id, role_id)
select pid, '00000000-0000-0000-0000-0000000174b1', 'productor' from t174;

-- T1: un fan sin obra no tiene requisitos.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174c1');
  if mis_requisitos() is not null then raise exception 'T1: el fan no debería tener requisitos'; end if;
  reset role;
end $$;

-- T2: el alumno tiene cuenta y expediente; sin WhatsApp ni expediente, no está completo; no le piden identificación.
do $$ declare r json; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174a1');
  r := mis_requisitos();
  if (r->>'equipo')::boolean then raise exception 'T2: el alumno no es equipo'; end if;
  if (r->>'completo')::boolean then raise exception 'T2: no debería estar completo'; end if;
  if json_array_length(r->'pasos') <> 2 then raise exception 'T2: esperaba 2 pasos, hay %', json_array_length(r->'pasos'); end if;
  if not (r->'pasos'->0->'falta')::jsonb ? 'WhatsApp' then raise exception 'T2: falta WhatsApp'; end if;
  reset role;
end $$;

-- T3: el equipo además debe subir identificación.
do $$ declare r json; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174b1');
  r := mis_requisitos();
  if not (r->>'equipo')::boolean then raise exception 'T3: debería ser equipo'; end if;
  if not exists (select 1 from json_array_elements(r->'pasos') p where p->>'clave' = 'identificacion') then
    raise exception 'T3: falta el paso de identificación'; end if;
  -- Guardar su identificación la marca completa.
  perform mi_identificacion_guardar('ine', '00000000-0000-0000-0000-0000000174b1/identificacion/ine.pdf');
  r := mis_requisitos();
  if exists (select 1 from json_array_elements(r->'pasos') p where p->>'clave' = 'identificacion' and not (p->>'completo')::boolean) then
    raise exception 'T3: la identificación debería quedar completa'; end if;
  reset role;
end $$;

-- T4: nadie guarda una identificación en la carpeta de otra persona.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174a1');
  begin
    perform mi_identificacion_guardar('ine', '00000000-0000-0000-0000-0000000174b1/identificacion/x.pdf');
    raise exception 'T4: no debió aceptar la ruta ajena';
  exception when raise_exception then
    if sqlerrm like 'T4:%' then raise; end if;
  end;
  reset role;
end $$;

-- T5: la productora sube un contrato del alumno ligado a su obra, hasta que cierre; el alumno lo ve, el fan no.
do $$ declare cid uuid; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174b1');
  if not puede_usar_personal('00000000-0000-0000-0000-0000000174a1/contratos/temporada.pdf', true) then
    raise exception 'T5: la productora debería poder subir el archivo'; end if;
  cid := contrato_guardar('00000000-0000-0000-0000-0000000174a1', 'Contrato de temporada',
    '00000000-0000-0000-0000-0000000174a1/contratos/temporada.pdf', 'producciones', current_date, 'cierre', null,
    array[(select pid from t174)]);
  if (select count(*) from contratos_de('00000000-0000-0000-0000-0000000174a1')) <> 1 then raise exception 'T5: la productora debería verlo'; end if;
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174a1');
  if (select count(*) from mis_contratos()) <> 1 then raise exception 'T5: el alumno debería ver su contrato'; end if;
  if (select (x->>'termino') from mis_contratos() x) <> 'cierre' then raise exception 'T5: el término debería ser cierre'; end if;
  if json_array_length((select x->'obras' from mis_contratos() x)) <> 1 then raise exception 'T5: debería traer su obra'; end if;
  if puede_usar_personal('00000000-0000-0000-0000-0000000174a1/contratos/otro.pdf', true) then
    raise exception 'T5: el alumno no sube contratos'; end if;
  if not puede_usar_personal('00000000-0000-0000-0000-0000000174a1/contratos/temporada.pdf', false) then
    raise exception 'T5: el alumno debería poder ver su contrato'; end if;
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174c1');
  if (select count(*) from contratos) <> 0 then raise exception 'T5: el fan no debería ver contratos'; end if;
  if puede_usar_personal('00000000-0000-0000-0000-0000000174a1/contratos/temporada.pdf', false) then
    raise exception 'T5: el fan no debería ver el archivo'; end if;
  reset role;
end $$;

-- T6: el alumno no se sube contratos; la productora no puede hacer uno de Casa DARF ni de la empresa.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174a1');
  begin
    insert into contratos (user_id, archivo_path, ambito, vigente_desde, termino)
    values ('00000000-0000-0000-0000-0000000174a1', '00000000-0000-0000-0000-0000000174a1/contratos/yo.pdf', 'empresa', current_date, 'indefinido');
    raise exception 'T6: no debió insertar directo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform contrato_guardar('00000000-0000-0000-0000-0000000174a1', 'Yo', '00000000-0000-0000-0000-0000000174a1/contratos/yo.pdf',
      'producciones', current_date, 'indefinido', null, array[(select pid from t174)]);
    raise exception 'T6: el alumno no debió subir su contrato';
  exception when raise_exception then if sqlerrm like 'T6:%' then raise; end if;
  end;
  reset role;

  perform pg_temp.as_user('00000000-0000-0000-0000-0000000174b1');
  if not has_casa('casa.personas') then
    begin
      perform contrato_guardar('00000000-0000-0000-0000-0000000174a1', 'Casa', '00000000-0000-0000-0000-0000000174a1/contratos/casa.pdf',
        'casa', current_date, 'indefinido', null, null);
      raise exception 'T6: sin Personas no debió subir uno de Casa DARF';
    exception when raise_exception then if sqlerrm like 'T6:%' then raise; end if;
    end;
  end if;
  -- "Hasta que cierre" no aplica a Casa DARF, y una fecha final antes de la inicial no se acepta.
  begin
    perform contrato_guardar('00000000-0000-0000-0000-0000000174a1', 'Mal', '00000000-0000-0000-0000-0000000174a1/contratos/mal.pdf',
      'producciones', current_date, 'fecha', current_date - 1, array[(select pid from t174)]);
    raise exception 'T6: fecha final inválida aceptada';
  exception when raise_exception then if sqlerrm like 'T6:%' then raise; end if;
  end;
  reset role;
end $$;

select 'ok 0174' as resultado;
