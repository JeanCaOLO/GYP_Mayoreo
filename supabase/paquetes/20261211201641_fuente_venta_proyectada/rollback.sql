-- Rollback de 20261211201641_fuente_venta_proyectada
-- Quita la elección. La pantalla y la corrida siguen funcionando: leen
-- proyeccion_config con select('*') y, sin la columna, usan el SIM (lo de la
-- migración 20261204141429). El selector de Parámetros se ve bloqueado.
begin;

alter table public.proyeccion_config
  drop constraint if exists proyeccion_config_fuente_venta_chk;
alter table public.proyeccion_config
  drop column if exists fuente_venta;

notify pgrst, 'reload schema';

commit;
