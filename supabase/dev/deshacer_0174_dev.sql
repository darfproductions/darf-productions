-- DARF 2.0 — SOLO PARA "DARF 2.0 DEV". Deshace 0174 (requisitos, identificación oficial y contratos).
-- OJO: borra los contratos registrados y la identificación oficial guardada en el expediente (los archivos del
-- bucket "personales" se quedan; el bucket solo se quita si está vacío). Úsalo solo si 0174 dio problemas.
do $$ begin
  if to_regclass('darf_env.marker') is null
     or not exists (select 1 from darf_env.marker where env = 'DARF-2.0-DEV') then
    raise exception 'ABORTADO: esta base NO es DARF 2.0 DEV. No se ejecutó nada.';
  end if;
end $$;
begin;
drop function if exists mis_contratos();
drop function if exists mis_requisitos();
drop function if exists en_alguna_obra(uuid);
drop function if exists es_equipo(uuid);
drop function if exists mi_identificacion_guardar(text, text);
drop policy if exists personales_read on storage.objects;
drop policy if exists personales_insert on storage.objects;
drop policy if exists personales_remove on storage.objects;
drop function if exists puede_usar_personal(text, boolean);
drop function if exists puedo_ver_persona(uuid);
delete from storage.buckets b where b.id = 'personales' and not exists (select 1 from storage.objects o where o.bucket_id = 'personales');
drop function if exists contratos_de(uuid);
drop function if exists contrato_borrar(uuid);
drop function if exists contrato_guardar(uuid, text, text, text, date, text, date, text[]);
drop table if exists contrato_producciones;
drop table if exists contratos;
drop function if exists puedo_editar_contrato(uuid);
drop function if exists puedo_ver_contrato(uuid);
alter table person_files drop constraint if exists person_files_identificacion_tipo;
alter table person_files drop constraint if exists person_files_identificacion_path;
alter table person_files drop column if exists identificacion_tipo;
alter table person_files drop column if exists identificacion_path;
alter table person_files drop column if exists identificacion_at;
commit;
