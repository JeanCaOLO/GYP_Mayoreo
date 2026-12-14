-- Verificación de 20261211205615_metodos_por_piezas

-- 0. ANTES de aplicar: ¿hay fórmulas propias en uso? En QA, 0 y 0.
--    Si la segunda da > 0, esas reglas pueden cambiar de número con este pase
--    (el turno de una fórmula ahora sale de sus piezas, antes era siempre el 4).
--    Avisar antes de publicar el front y el bundle.
select (select count(*) from public.proyeccion_formula) as formulas,
       (select count(*) from public.proyeccion_regla
         where coalesce(eliminada, false) = false and (formula_id is not null or metodo ~ '^f[0-9]+$')) as reglas_con_formula;

-- 1. La columna existe. Debe devolver 1 fila: pasos | jsonb | YES
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'proyeccion_metodo' and column_name = 'pasos';

-- 2. La restricción admite la operación nueva. Debe devolver 1 fila que incluya 'proporcion_venta_mes'.
select conname, pg_get_constraintdef(oid)
from pg_constraint where conname = 'proyeccion_metodo_operacion_check';

-- 3. Ningún método cambió: todos con pasos NULL justo después de aplicar.
select id, operacion, turno, pasos is not null as editado from public.proyeccion_metodo order by turno, id;
