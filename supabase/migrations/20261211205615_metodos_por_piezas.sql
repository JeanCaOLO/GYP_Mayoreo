-- Migración 20261211205615_metodos_por_piezas
-- «Mis fórmulas» por piezas: Control edita los métodos del sistema con piezas
-- (la «Fórmula de venta» = lo registrado + ritmo × días + ritmo × días de cierre × factor)
-- y tiene un método de fábrica nuevo, «Proporción de la venta en el mes».
--   1. proyeccion_metodo.pasos (jsonb, NULL = el método de fábrica): las piezas del método editado.
--   2. La operación 'proporcion_venta_mes' entra en la lista permitida de proyeccion_metodo.operacion.
-- No cambia ningún número: sin pasos, cada método calcula como siempre.
-- Paquete completo (rollback, verificación, nota para Jean): supabase/paquetes/20261211205615_metodos_por_piezas/
begin;

alter table public.proyeccion_metodo
  add column if not exists pasos jsonb;

comment on column public.proyeccion_metodo.pasos is
  'Piezas del metodo cuando Control lo edito en Mis formulas (lista de pasos del motor v2, se SUMAN). NULL = el metodo de fabrica.';

alter table public.proyeccion_metodo
  drop constraint if exists proyeccion_metodo_operacion_check;
alter table public.proyeccion_metodo
  add constraint proyeccion_metodo_operacion_check check (operacion = any (array[
    'porcentaje', 'multiplicar', 'sumar', 'restar', 'valor_fijo', 'promedio', 'formula_venta',
    'derivada', 'mediana', 'ultimo', 'ratio_venta', 'presupuesto', 'proporcion_venta_mes'
  ]));

notify pgrst, 'reload schema';

commit;
