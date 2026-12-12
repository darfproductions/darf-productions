-- Ejecutar SOLO en una transacción que termina abortada (no persiste nada). Precede: 0001–0171 aplicadas.
-- a1: dirección general (maneja el equipo) · a2: integrante (elenco) · a3: integrante de otra obra.
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000001710a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't171_a1@test.local'),
  ('00000000-0000-0000-0000-0000001710a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't171_a2@test.local'),
  ('00000000-0000-0000-0000-0000001710a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 't171_a3@test.local');
insert into productions (id, nombre, estado) values ('t171_obra', 'Obra 171', 'borrador'), ('t171_otra', 'Otra 171', 'borrador');
insert into production_members (production_id, user_id, role_id) values
  ('t171_obra', '00000000-0000-0000-0000-0000001710a1', 'direccion_general'),
  ('t171_obra', '00000000-0000-0000-0000-0000001710a2', 'integrante'),
  ('t171_otra', '00000000-0000-0000-0000-0000001710a3', 'integrante') on conflict do nothing;

create or replace function pg_temp.como(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true)
$$;

do $$ declare t uuid; f uuid; j jsonb; p text[]; n int;
  a1 text := '00000000-0000-0000-0000-0000001710a1'; a2 text := '00000000-0000-0000-0000-0000001710a2'; a3 text := '00000000-0000-0000-0000-0000001710a3';
begin
  -- T1: quien maneja el equipo ve a quién asignar (a2 como elenco) y crea la tarea; a2 recibe aviso.
  perform pg_temp.como(a1);
  if (select grupo from tarea_personas('t171_obra') where user_id = a2::uuid) <> 'elenco' then raise exception 'FALLO T1: grupo'; end if;
  if (select grupo from tarea_personas('t171_obra') where user_id = a1::uuid) <> 'equipo' then raise exception 'FALLO T1: grupo equipo'; end if;
  t := tarea_crear('t171_obra', 'Traer vestuario', 'Planchado', hoy_mx() + 3, array[a2::uuid, a2::uuid]);
  if (select cardinality(personas) from tareas where id = t) <> 1 then raise exception 'FALLO T1: personas repetidas'; end if;
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from notifications where user_id = a2::uuid and tipo = 'tarea' and href = '/cuenta/tareas') then raise exception 'FALLO T1: aviso'; end if;

  -- T2: no se asigna a alguien de otra obra; el elenco no crea tareas; otra obra no la ve.
  perform pg_temp.como(a1);
  begin perform tarea_crear('t171_obra', 'X', null, null, array[a3::uuid]); raise exception 'FALLO T2: asignó fuera de la obra';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform pg_temp.como(a2);
  begin perform tarea_crear('t171_obra', 'X', null, null, array[a2::uuid]); raise exception 'FALLO T2: el elenco creó';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  begin perform tareas_obra('t171_obra'); raise exception 'FALLO T2: el elenco vio la obra';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform pg_temp.como(a3);
  if (select count(*) from tareas) <> 0 or jsonb_array_length(mis_tareas()) <> 0 then raise exception 'FALLO T2: otra persona la ve'; end if;
  begin perform tarea_marcar(t, true); raise exception 'FALLO T2: otra persona la marcó';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;

  -- T3: a2 la ve en Mis tareas, sube foto (ruta válida) y la marca lista; a1 recibe aviso.
  perform pg_temp.como(a2);
  j := mis_tareas();
  if jsonb_array_length(j) <> 1 or j->0->>'obra' <> 'Obra 171' then raise exception 'FALLO T3: mis tareas %', j; end if;
  begin perform tarea_agregar_foto(t, 'otra/' || t || '/a.jpg'); raise exception 'FALLO T3: ruta ajena';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  f := tarea_agregar_foto(t, 't171_obra/' || t || '/a.jpg');
  perform tarea_marcar(t, true, 'Listo, en camerino');
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from tareas where id = t and estado = 'lista' and hecha_por = a2::uuid and nota = 'Listo, en camerino') then raise exception 'FALLO T3: estado'; end if;
  if not exists (select 1 from notifications where user_id = a1::uuid and tipo = 'tarea' and titulo like 'Tarea lista%') then raise exception 'FALLO T3: aviso al creador'; end if;

  -- T4: la carpeta: a2 puede subir a su tarea, a3 no; leer igual.
  insert into storage.objects (bucket_id, name, owner) values ('tareas', 't171_obra/' || t || '/a.jpg', a2::uuid);
  perform pg_temp.como(a3);
  if exists (select 1 from storage.objects where bucket_id = 'tareas') then raise exception 'FALLO T4: a3 ve la foto'; end if;
  begin insert into storage.objects (bucket_id, name, owner) values ('tareas', 't171_obra/' || t || '/b.jpg', a3::uuid); raise exception 'FALLO T4: a3 subió';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  perform pg_temp.como(a2);
  if not exists (select 1 from storage.objects where bucket_id = 'tareas') then raise exception 'FALLO T4: a2 no ve su foto'; end if;
  insert into storage.objects (bucket_id, name, owner) values ('tareas', 't171_obra/' || t || '/c.jpg', a2::uuid);

  -- T5: máximo 10 fotos; quitar la propia devuelve la ruta.
  for n in 2..10 loop perform tarea_agregar_foto(t, 't171_obra/' || t || '/f' || n || '.jpg'); end loop;
  begin perform tarea_agregar_foto(t, 't171_obra/' || t || '/f11.jpg'); raise exception 'FALLO T5: once fotos';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;
  if tarea_quitar_foto(f) <> 't171_obra/' || t || '/a.jpg' then raise exception 'FALLO T5: ruta'; end if;
  -- Volver a pendiente.
  perform tarea_marcar(t, false);
  if (select estado from tareas where id = t) <> 'pendiente' then raise exception 'FALLO T5: pendiente'; end if;
  -- El elenco no la borra.
  begin perform tarea_borrar(t); raise exception 'FALLO T5: el elenco borró';
  exception when others then if sqlerrm like 'FALLO%' then raise; end if; end;

  -- T6: quien maneja el equipo la ve en la obra y la borra (devuelve las rutas de sus fotos).
  perform pg_temp.como(a1);
  j := tareas_obra('t171_obra');
  if jsonb_array_length(j) <> 1 or jsonb_array_length(j->0->'fotos') <> 9 or j->0->'personas'->0->>'nombre' is null then raise exception 'FALLO T6: lista %', j; end if;
  p := tarea_borrar(t);
  if cardinality(p) <> 9 then raise exception 'FALLO T6: rutas'; end if;
  if exists (select 1 from tareas where id = t) then raise exception 'FALLO T6: no se borró'; end if;
  -- Ya sin la tarea, quien maneja el equipo todavía puede borrar los archivos.
  delete from storage.objects where bucket_id = 'tareas' and name like 't171_obra/' || t || '/%';
  perform set_config('role', 'postgres', true);
  if exists (select 1 from storage.objects where bucket_id = 'tareas' and name like 't171_obra/%') then raise exception 'FALLO T6: archivos'; end if;
  perform pg_temp.como(a1);
  perform set_config('role', 'postgres', true);
end $$;

do $$ begin raise notice 'OK 0171'; end $$;
