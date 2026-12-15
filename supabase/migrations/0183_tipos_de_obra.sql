-- 0183 (Diego 2026-12-15): dejar cada obra con su tipo, sin borrar nada.
--   * High School Musical y Mamma Mia!: escuela. Conservan encendidas Fan Zone y Fotos (tienen contenido ahí).
--   * Showman: taller (cuotas y adeudos ya vienen encendidos en taller). Conserva Vendedores (tiene ventas con vendedor).
--   * Teen Beach Movie (escuela), La Familia Madrigal y Greased Lightning (taller) ya estaban así.
-- Solo cambia el tipo y qué secciones se ven; ningún dato se borra. Lo que el tipo esconde se sigue viendo en
-- "Más > No aplica a este tipo".
-- Precede: 0182.

begin;

insert into audit_log (tabla, accion, production_id, antes, despues)
select 'productions', 'tipo', p.id, jsonb_build_object('tipo', p.tipo, 'secciones_extra', p.secciones_extra),
       jsonb_build_object('tipo', n.tipo, 'secciones_extra', n.extra)
  from productions p
  join (values ('hsm', 'escuela', array['fanzone', 'fotos']), ('mm', 'escuela', array['fanzone', 'fotos']),
               ('showman', 'taller', array['vendedores'])) as n(id, tipo, extra) on n.id = p.id
 where p.tipo is distinct from n.tipo or p.secciones_extra is distinct from n.extra;

update productions p set tipo = n.tipo, secciones_extra = n.extra, updated_at = now()
  from (values ('hsm', 'escuela', array['fanzone', 'fotos']), ('mm', 'escuela', array['fanzone', 'fotos']),
               ('showman', 'taller', array['vendedores'])) as n(id, tipo, extra)
 where p.id = n.id;

commit;
