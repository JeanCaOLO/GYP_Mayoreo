# 20261211151421_centro_costo_homologacion

## Qué
- Crea dos tablas:
  - `centro_costo_homologacion`: departamento y descripción de cada centro de costo **por compañía**. Tiene una fila por (`centro_costo_id`, `compania_id`).
  - `centros_costos_carga_homologacion`: auditoría de los centros que crea la carga, para el rollback.
- `carga_inicial.sql` llena la primera con el Excel `Homologacion_Departamentos_Centros_Costo` y crea los centros que faltan.
- No modifica `catalogo_gyp` ni ningún centro existente.

## Por qué
- Negocio quiere ver y editar en Configuración → Ubicación → Homologación el departamento y la descripción de cada centro, y verlos en el Catálogo.
- No se guardan en `centros_costos` porque:
  - **`nombre` forma la llave Combinada** que cruza mayor, catálogo y presupuesto;
  - el mismo código significa cosas distintas en cada compañía;
  - 9 tablas tienen FK a `centros_costos`.

  Una tabla aparte no puede mover la llave.

## Orden
1. En productivo, correr primero la consulta de políticas de la sección "Nota sobre RLS" del MD de diseño (`docs/pases-productivo/2026-12-venta-sim-y-homologacion-cc.md`). Si `catalogo_gyp` tiene políticas distintas a las de QA, hay que hablarlo antes de seguir.
2. Aplicar `supabase/migrations/20261211151421_centro_costo_homologacion.sql` en el SQL editor.
3. Aplicar `carga_inicial.sql`, una sola vez: si la tabla ya tiene filas, aborta.
4. Correr `verificacion.sql` y comparar con lo esperado.
5. Publicar el front del mismo commit.

**Estado en QA:** aplicado el 2026-12-11 (15:24 UTC), con un ensayo previo en una transacción abortada. El **rollback se ejecutó de verdad** (15:44) y dejó QA idéntico a la foto previa; después se volvió a aplicar todo, con los mismos conteos. Detalle literal en `BITACORA-QA.md`.

## Cómo comprobarlo
- `verificacion.sql`: existen las 2 tablas; hay 2 políticas; ninguna cuenta queda sin homologación (consulta 5 = 0); los centros creados se cuentan en la consulta 4.
- En QA dio 335 homologaciones, 35 «No definido» y 34 centros nuevos. En productivo los números pueden ser otros, porque el catálogo no es idéntico.
- En el aplicativo: el Catálogo muestra las columnas Departamento y Descripción del centro, y Configuración → Ubicación → Homologación permite editarlas.

## Si algo sale mal
- Correr `rollback.sql`. Borra las dos tablas y **solo** los centros que creó la carga.
- Si alguno de esos centros ya se usó, la FK lo impide y el rollback entero se deshace, sin quedar a medias. Antes hay que reasignar lo que lo use.
  - En QA, las 9 tablas que apuntan a `centros_costos` tienen la FK en `NO ACTION`: `catalogo_gyp`, `cobros_cofersa`, `cuentas_ajustadas`, `cuentas_ajustadas_montos_mensuales`, `presupuestos_cargas`, `presupuestos_lineas`, `factores`, `premisas_proyeccion` y `ventas_proyeccion`.
  - Por eso el borrado nunca deja huérfanos. Conviene confirmarlo en productivo con:
    `select conrelid::regclass, confdeltype from pg_constraint where contype='f' and confrelid='public.centros_costos'::regclass;` (`a` = NO ACTION).
- Sin la tabla, el aplicativo sigue funcionando: el catálogo simplemente no muestra el departamento.
