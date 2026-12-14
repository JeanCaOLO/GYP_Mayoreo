-- Migración 20261211201641_fuente_venta_proyectada
-- Venta del escenario Proyectado: SIM o Mayor, elegida en Proyección GyP → Parámetros.
-- Se guarda junto al mes de trabajo para que la pantalla y la corrida programada usen la misma.
-- Default 'sim' = el comportamiento de la migración 20261204141429 (venta proyectada del SIM).
-- Paquete completo (rollback, verificación, nota para Jean): supabase/paquetes/20261211201641_fuente_venta_proyectada/
begin;

alter table public.proyeccion_config
  add column if not exists fuente_venta text not null default 'sim';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'proyeccion_config_fuente_venta_chk') then
    alter table public.proyeccion_config
      add constraint proyeccion_config_fuente_venta_chk check (fuente_venta in ('sim', 'mayor'));
  end if;
end $$;

comment on column public.proyeccion_config.fuente_venta is
  'Venta del escenario Proyectado: sim = venta proyectada del SIM (proyeccion_parametro.venta_proyectada_sim); mayor = formula del aplicativo sobre el mayor. El Causado no cambia.';

notify pgrst, 'reload schema';

commit;
