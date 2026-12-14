-- Verificación de 20261211201641_fuente_venta_proyectada

-- 1. La columna existe con su default. Debe devolver 1 fila: fuente_venta | text | NO | 'sim'::text
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public' and table_name = 'proyeccion_config' and column_name = 'fuente_venta';

-- 2. La restricción existe. Debe devolver 1 fila con CHECK ((fuente_venta = ANY (ARRAY['sim'::text, 'mayor'::text])))
select conname, pg_get_constraintdef(oid)
from pg_constraint where conname = 'proyeccion_config_fuente_venta_chk';

-- 3. La configuración sigue igual y arranca en SIM. Debe devolver id 1, el mismo periodo_trabajo de antes, fuente_venta = sim.
select id, periodo_trabajo, rev, fuente_venta from public.proyeccion_config;
