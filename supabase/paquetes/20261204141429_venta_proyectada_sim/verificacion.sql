-- Verificación de 20261204141429_venta_proyectada_sim: cada consulta dice qué debe devolver.

-- 1. Las tres columnas existen. Debe devolver 3 filas:
--    venta_proyectada_sim numeric · venta_sim_actualizada timestamp with time zone · venta_sim_corte date
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'proyeccion_parametro'
  and column_name in ('venta_proyectada_sim', 'venta_sim_corte', 'venta_sim_actualizada')
order by column_name;

-- 2. Nada más cambió: las filas del mes siguen iguales. Debe devolver las 6 empresas
--    del periodo con sus días, factor y tasa de antes; las columnas nuevas en NULL
--    hasta que Fabric (o el script de prueba) escriba la venta del SIM.
select periodo, empresa, dias_habiles_mes, dias_transcurridos, factor_correccion, tasa_local, corte,
       venta_proyectada_sim, venta_sim_corte, venta_sim_actualizada
from public.proyeccion_parametro
where periodo = to_char(current_date - 1, 'YYYY-MM')
order by empresa;

-- 3. Después de que Fabric escriba la venta del SIM y se publique: la Ventas del
--    escenario 1 de cada empresa = -venta_proyectada_sim. Debe devolver diferencia ~0
--    (|dif| < 1 USD) en Beval, Febeca, Sillaca, Cofersa y Mundial.
select p.empresa,
       p.venta_proyectada_sim,
       v.venta_publicada,
       round(coalesce(v.venta_publicada, 0) + p.venta_proyectada_sim, 2) as dif
from public.proyeccion_parametro p
left join (
  select "Empresa" as empresa, periodo, sum("Monto_USD") as venta_publicada
  from public.v_proyeccion_final
  where "Proyeccion" = 1
    and "CUENTA_CONTABLE" in ('4.1.1.01.2.001', '4-01-01-01-00', '4-1-35-06-01')
  group by 1, 2
) v on v.empresa = p.empresa and v.periodo = p.periodo
where p.periodo = to_char(current_date - 1, 'YYYY-MM')
  and p.venta_proyectada_sim is not null
order by p.empresa;
