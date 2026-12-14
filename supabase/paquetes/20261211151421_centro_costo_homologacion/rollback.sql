-- Rollback de 20261211151421_centro_costo_homologacion (migración + carga inicial juntas)
-- Borra la tabla de homologación y SOLO los centros que creó la carga inicial.
-- Si alguno de esos centros ya se usó en una cuenta, la FK lo impide y TODO el rollback
-- aborta (no queda a medias): primero hay que reasignar esas cuentas.
begin;

drop table if exists public.centro_costo_homologacion;

do $$ begin
  if to_regclass('public.centros_costos_carga_homologacion') is not null then
    delete from public.centros_costos
    where id in (select centro_costo_id from public.centros_costos_carga_homologacion);
  end if;
end $$;

drop table if exists public.centros_costos_carga_homologacion;

notify pgrst, 'reload schema';

commit;
