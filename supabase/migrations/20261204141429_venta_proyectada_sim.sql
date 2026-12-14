-- Migración 20261204141429_venta_proyectada_sim
-- Agrega a proyeccion_parametro la venta proyectada del SIM (USD), su corte y cuándo se escribió.
-- Paquete completo (rollback, verificación, bitácora de QA, nota para Jean): supabase/paquetes/20261204141429_venta_proyectada_sim/
begin;

alter table public.proyeccion_parametro
  add column if not exists venta_proyectada_sim  numeric,
  add column if not exists venta_sim_corte       date,
  add column if not exists venta_sim_actualizada timestamptz;

comment on column public.proyeccion_parametro.venta_proyectada_sim is
  'Venta proyectada del SIM en USD positivo (Gold.SIM.ventas.Ventas_DolarProyectado). Si es nula, la venta proyectada se publica en 0 (refleja el fallo del SIM). Solo escenario Proyectado.';
comment on column public.proyeccion_parametro.venta_sim_corte is
  'Ultima fecha con datos en Gold.SIM.ventas para el mes';
comment on column public.proyeccion_parametro.venta_sim_actualizada is
  'Cuando escribio Fabric la venta del SIM';

-- PostgREST recarga el esquema al confirmar, para que la API vea las columnas.
notify pgrst, 'reload schema';

commit;
