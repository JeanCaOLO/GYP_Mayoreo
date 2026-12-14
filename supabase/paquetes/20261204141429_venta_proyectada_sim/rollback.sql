-- Rollback de 20261204141429_venta_proyectada_sim
-- Quita las tres columnas. El aplicativo y la corrida siguen funcionando: leen
-- proyeccion_parametro con select('*') y, sin las columnas, vuelven a la formula
-- de venta del aplicativo. Se pierde el dato de la venta del SIM guardado.
begin;

alter table public.proyeccion_parametro
  drop column if exists venta_proyectada_sim,
  drop column if exists venta_sim_corte,
  drop column if exists venta_sim_actualizada;

notify pgrst, 'reload schema';

commit;
