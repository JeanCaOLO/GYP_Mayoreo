-- Verificación de 20261211151421_centro_costo_homologacion: cada consulta dice qué debe devolver.
-- En productivo los conteos pueden diferir de QA (los catálogos no son idénticos): se reportan tal cual.

-- 1. Las dos tablas existen. Debe devolver: centro_costo_homologacion | centros_costos_carga_homologacion
select to_regclass('public.centro_costo_homologacion') as homologacion,
       to_regclass('public.centros_costos_carga_homologacion') as auditoria;

-- 2. Políticas de la tabla nueva. Debe devolver 2 filas: "Lectura para todos" (SELECT) y
--    "Escritura para usuarios con sesion" (ALL).
select policyname, cmd, qual, with_check
from pg_policies where schemaname = 'public' and tablename = 'centro_costo_homologacion'
order by 1;

-- 3. (después de carga_inicial.sql) Homologaciones por compañía y cuántas son "No definido".
--    QA 2026-12-11: ver BITACORA-QA.md.
select c.nombre, count(*) as total,
       count(*) filter (where h.departamento = 'No definido') as no_definido
from public.centro_costo_homologacion h join public.companias c on c.id = h.compania_id
group by 1 order by 1;

-- 4. (después de la carga) Centros creados por la carga. QA: 34 códigos distintos.
select count(*) as centros_creados from public.centros_costos_carga_homologacion;

-- 5. (después de la carga) Cuentas del catálogo SIN homologación. Debe devolver 0.
select count(*) as cuentas_sin_homologacion
from public.catalogo_gyp cat
left join public.centro_costo_homologacion h
  on h.centro_costo_id = cat.centro_costo_id and h.compania_id = cat.compania_id
where cat.centro_costo_id is not null and cat.compania_id is not null and h.id is null;

-- 6. Muestra: 10 cuentas con su departamento y descripción.
select cat.cuenta, c.nombre as compania, cc.codigo, h.departamento, h.descripcion
from public.catalogo_gyp cat
join public.companias c       on c.id = cat.compania_id
join public.centros_costos cc on cc.id = cat.centro_costo_id
join public.centro_costo_homologacion h
  on h.centro_costo_id = cat.centro_costo_id and h.compania_id = cat.compania_id
where h.departamento <> 'No definido'
order by random() limit 10;
