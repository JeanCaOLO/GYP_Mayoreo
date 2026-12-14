# Bitácora QA · 20261211151421_centro_costo_homologacion

Proyecto **QA** `lhswzvjeuegmnonbemza` (nunca productivo). Management API
`POST /v1/projects/lhswzvjeuegmnonbemza/database/query`, con un token personal limitado a QA
y con vencimiento. Los archivos que se corrieron son **los mismos** que recibe Jean, sin editar.

| # | Hora (UTC) 2026-12-11 | Qué | Resultado |
|---|---|---|---|
| 1 | 15:24:11 | Foto del catálogo y de `centros_costos`, antes | 8.770 cuentas · 437 centros |
| 2 | 15:24:15 | **Ensayo**: migración + carga en UNA transacción que aborta al final a propósito | Todas las aserciones pasaron; 335 homologaciones, 34 centros nuevos; se deshizo |
| 3 | 15:24:16 | Comprobar que el ensayo no dejó nada | Sin tablas nuevas, 437 centros |
| 4 | 15:24:28 | Migración `supabase/migrations/20261211151421_centro_costo_homologacion.sql` | OK |
| 5 | 15:24:29 | `carga_inicial.sql` (generado por `homologacion_cc.py sql`) | OK (A0–A5 pasaron) |
| 6 | 15:24:32 | Foto después + `verificacion.sql` | Ver abajo: catálogo con 0 diferencias |
| 7 | 15:44:34 | **Rollback** `rollback.sql`, tal cual | OK. Sin tablas; 437 centros; catálogo y centros con **0 diferencias** contra la foto del paso 1 |
| 8 | 15:44:49 | Volver a aplicar la migración | OK |
| 9 | 15:44:51 | Volver a aplicar `carga_inicial.sql` | OK: 335 homologaciones, 35 «No definido», 34 centros nuevos, 0 cuentas sin homologación |
| 10 | 15:44:53 | Foto tras reaplicar | Catálogo con 0 diferencias contra el paso 1; centros viejos intactos; los 34 nuevos iguales a los de la 1.ª aplicación (con otro `id`) |

## 2 · Ensayo
Se concatenó el cuerpo de la migración y de la carga (sin sus `begin;`/`commit;`) entre
`begin;` y este bloque final, que aborta la transacción llevando los conteos en el mensaje:
```sql
do $$ declare t int; nd int; nv int; ex int; begin
  select count(*), count(*) filter (where departamento='No definido') into t, nd from public.centro_costo_homologacion;
  select count(*) into nv from public.centros_costos_carga_homologacion;
  select count(*) into ex from public.centro_costo_homologacion where departamento <> 'No definido';
  raise exception 'ENSAYO OK (se deshace): total=% excel=% no_definido=% centros_nuevos=%', t, ex, nd, nv;
end $$;
```
Salida: `ENSAYO OK (se deshace): total=335 excel=300 no_definido=35 centros_nuevos=34`.

Después: `to_regclass` de las dos tablas = `null`, `count(*) from centros_costos` = 437.

## 4–5 · Aplicación
Se corrieron los dos archivos tal cual, uno detrás del otro. Las dos respuestas: `201 []`.

## 6 · Verificación (`verificacion.sql`)
1. Tablas: `centro_costo_homologacion` y `centros_costos_carga_homologacion` existen.
2. Políticas: `Escritura para usuarios con sesion` (ALL, `auth.uid() IS NOT NULL`) y `Lectura para todos` (SELECT, `true`).
3. Por compañía:

   | Compañía | Total | No definido |
   |---|---|---|
   | BEVAL | 67 | 7 |
   | COFERSA | 61 | 1 |
   | FEBECA | 56 | 9 |
   | MUNDIAL DE PARTES | 18 | 2 |
   | PRISMA | 105 | 11 |
   | SILLACA | 28 | 5 |
   | **Total** | **335** | **35** |

   Los 35 «No definido» son los 34 pares del catálogo que no están en el Excel, más una fila
   que el propio Excel trae con departamento «No definido».
4. Centros creados por la carga: **34** (BEVAL 10, COFERSA 18, FEBECA 1, PRISMA 5), todos con `nombre = codigo`.
5. Cuentas sin homologación: **0**.
6. La muestra de 10 cuentas sale con su departamento y descripción. Por ejemplo, `5-02-03-50-00` · COFERSA · `4-03-00` → `085 — Logística` / `Departamento de Logística`.

**Comparación de las fotos, fuera de la base:**
- Catálogo: 8.770 → 8.770 cuentas, **0 diferencias** en `id`, `cuenta`, `centro_costo_id` y `compania_id`.
- Centros: 437 → 471. Ninguno de los que ya existían cambió en código, nombre, país ni compañía.
- Hay 34 centros nuevos.

La llave Combinada no se movió.

## 7–10 · Rollback probado y reaplicación
- `rollback.sql` corrió sin error.
- Dejó QA **idéntico** a la foto previa a la migración: `to_regclass` de las dos tablas = `null`; 8.770 cuentas y 437 centros, sin una sola diferencia en ninguna columna.
- Después se aplicaron otra vez la migración y la carga, con los mismos archivos.
- Los conteos coinciden con la primera aplicación.
- Los 34 centros nuevos reciben `id` nuevos, que es lo esperado: los genera `gen_random_uuid()` y nada más los referencia.

## 11 · Prueba del front contra QA (2026-12-11, 19:19–19:22 UTC)
Front local de la rama (`npm run dev`, `.env` de QA), manejado con Edge y un usuario con sesión. Objetivo: BEVAL `01.01.091.01` («091 — Ventas» / «Ventas»).

1. **Configuración → Ubicación → Homologación**: 335 registros, 35 «No definido», 335 filas; se ven Importar y Agregar, y no sale el aviso ámbar.
2. **Editar**: se escribió `01.01.091.01 prueba   edición claude`. La vista previa mostró «Prueba Edición Claude» (sin el código, espacios juntos, tipo título). Al Actualizar, QA quedó con esa descripción (`updated_at` 19:19:41).
3. **Catálogo**: la cuenta `7.1.3.19.1.001` de BEVAL en ese centro muestra Departamento «091 — Ventas» y Descripción CC «Prueba Edición Claude». Sin texto en el buscador, el filtro «091 — Ventas» deja 892 de 8.770 cuentas, todas de ese departamento. «Exportar Catálogo» trae 8.770 filas con «Departamento CC» y «Descripcion CC», y ninguna vacía.
4. **Exportar / Plantilla**: hojas «Homologacion» e «Instrucciones», 335 filas, encabezado Departamento | Empresa | Código | Descripción. Se importó un archivo de 2 filas (la de BEVAL cambiada a «Ventas Importada Prueba» y una de FEBECA sin cambios). El resumen dijo «Se crearán o reemplazarán 2 homologaciones» y QA quedó con el valor importado.
5. **Importador de centros** con encabezado «Descripción»: avisó «Nada para importar… las columnas deben llamarse «Codigo» y «Nombre»». El nombre del centro no cambió y siguen siendo 471 centros.
6. **Alta de cuenta** (se canceló sin guardar): con BEVAL y «091» en el buscador, el selector lista 18 centros como «01.01.091.01 — Ventas Importada Prueba · 091 — Ventas» y la pista dice «Departamento: 091 — Ventas · …».
7. **Vuelta atrás** desde la pantalla: la descripción volvió a «Ventas». Contra la foto reaplicada: 335 homologaciones con sus valores; catálogo 8.770 y centros 471, **0 diferencias**. Solo cambió `updated_at` en las 2 filas tocadas.

**Hallazgos que ya estaban en `main`** (no son de este cambio):
- Con texto en el buscador del Catálogo («Búsqueda completa en BD») la tabla mostraba los resultados **sin aplicar ningún filtro**. **Corregido en `45c45db`** y probado contra QA: `7.1.3.19.1.001` → 13; con «091 — Ventas» → 3 de 13; con BEVAL además → 1 de 13; sin búsqueda, el filtro sigue dando 892 de 8.770.
- `AuthContext` fija `canEdit = true` para todos («sin restricción de roles»): la restricción por permiso de la pestaña no restringe nada mientras eso siga así.
