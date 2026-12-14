# Pase a productivo: venta proyectada del SIM y homologación de centros de costo

> **Para:** Jean, que aplica en productivo (`laiiyfjxfvilupiccosf`).
> **Estado:** aplicado y probado en QA el 11-dic-2026; en `main` desde `682eee9`. El SQL de este documento es la **versión de diseño**: el que se corre es el de los paquetes de `supabase/paquetes/` (migración, carga, rollback, verificación, `BITACORA-QA.md` y LEEME), que es exactamente lo que se corrió en QA. El paso a paso del pase está en [`PROXIMO-PASE.md`](PROXIMO-PASE.md).
> **Base:** `main` (`1f1eb5d`). Productivo está en `1f1eb5d` (sin etiqueta todavía). Lo que haya en la carpeta sin commit **no entra**.
> **Contraparte de Fabric:** `Agent GYP Fabric/docs/planes/2026-12-11-notebooks-venta-sim-y-homologacion-cc.md` (lo hace el equipo Fabric).

## Resumen del pase

| Paso | Qué | Tipo | ¿Reversible? |
|---|---|---|---|
| 1 | Migración `venta_proyectada_sim`: 3 columnas en `proyeccion_parametro` | DDL | sí, `rollback.sql` |
| 2 | Pegar el bundle de `corrida-programada` | edge function | sí, se pega el anterior |
| 3 | Migración `centro_costo_homologacion`: tabla nueva + auditoría | DDL | sí, `rollback.sql` |
| 4 | Carga inicial de la homologación (desde el Excel de negocio) | datos | sí, el mismo `rollback.sql` |
| 5 | Desplegar el front (mismo commit) | front | sí, el commit anterior |
| 6 | Fabric importa el notebook y ajusta la extracción (equipo Fabric) | Fabric | — |

**Orden:** 1 → 2 → 3 → 4 → 5. Las partes 1-2 (SIM) y 3-4 (homologación) son independientes entre sí. El front (5) funciona aunque falte la migración: lee con `select('*')` y tolera que falten la tabla o las columnas.

---

# Parte 1 · Venta proyectada del SIM

## Por qué
La venta proyectada que publicamos no coincidía con la del SIM. La fórmula es la misma; lo que cambia es la venta operativa de base.

Desde este cambio, **la Venta del escenario Proyectado (1) es la del SIM** (`Gold.SIM.ventas.Ventas_DolarProyectado`):
- Fabric la escribe en `proyeccion_parametro`.
- El aplicativo recalcula sobre ella todo lo que depende de la venta: Merma %, % sobre venta, `ratio_venta` y Semi Neto/ISLR.
- La publicación sigue igual: `v_proyeccion_final` → Bronze → reporte.

**El Causado (escenario 2) no cambia.** Sigue con el acumulado real.

### Reglas de negocio (decididas el 2026-12-04)
| Lo que trae el SIM | Qué se publica |
|---|---|
| Valor válido | Venta = SIM |
| Hoy vacío o 0 | La **última venta buena del mes** (Fabric no sobrescribe) + resto recalculado; aviso "Venta del SIM atrasada" |
| El mes no tiene ninguna venta buena | **Venta en 0** y lo que depende de ella también; aviso. No se usa nuestra fórmula |
| La base no tiene las columnas | La fórmula de siempre |

## Paso 1 · Migración `20261204141429_venta_proyectada_sim.sql`
```sql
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

notify pgrst, 'reload schema';

commit;
```
**Por qué así:**
- Son tres columnas **nulas**, sin cambio de políticas ni de vistas.
- `notify pgrst` hace que la API vea las columnas al confirmar.

**Verificación:** consulta 1 de `supabase/paquetes/20261204141429_venta_proyectada_sim/verificacion.sql`. Tiene que dar 3 filas.

## Paso 2 · Edge function `corrida-programada`
- Pegar `supabase/dashboard/corrida-programada.ts` del commit del pase en el editor de la función y darle Deploy.
- **Por qué:** la corrida de las 06:50 calcula con el mismo motor que la pantalla. Si no se redespliega, la corrida publica con la venta vieja y la pantalla muestra la del SIM: el reporte no cuadraría con lo que se ve.
- **Qué hace de más:** en `proyeccion_corrida` (paso `calculo`) el mensaje dice qué empresas usaron la venta del SIM, cuáles quedaron en 0 y cuáles usaron la fórmula.

## Verificación de la Parte 1 (después de la primera publicación)
Consulta 3 de `verificacion.sql`: la `dif` tiene que ser menor a 1 USD en Beval, Febeca, Sillaca, Cofersa y Mundial. Prisma no tiene venta del SIM y sigue con su Colocación derivada.

## Rollback de la Parte 1
`supabase/paquetes/20261204141429_venta_proyectada_sim/rollback.sql` borra las tres columnas. El aplicativo vuelve solo a la fórmula propia, sin desplegar nada.

---

# Parte 2 · Homologación de centros de costo

## Por qué
Negocio necesita ver cada cuenta del catálogo con el **departamento** y la **descripción** de su centro de costo, y elegirlos al dar de alta una cuenta. La fuente es el Excel `Homologacion_Departamentos_Centros_Costo.xlsx`: 300 filas sin OLO, 226 códigos y 22 departamentos.

**Por qué una tabla nueva y no columnas en `centros_costos`.** Lo encontramos al revisar QA:
1. **El mismo código tiene distinta descripción según la empresa.** Ejemplo: 01.01.080.01 es "Administración" en Beval y "Administración General - Administración" en Prisma. Hace falta guardar una fila por **(centro, compañía)**.
2. **`centros_costos` es compartida por código:** una sola fila por código para todas las empresas. Además, en QA 433 de 437 filas figuran como COFERSA.
   - Duplicar centros por empresa obligaría a reasignar las 8.770 cuentas del catálogo.
   - También rompería las búsquedas **por nombre** de Presupuestos, Cuentas ajustadas, Asientos, Factores, Cobros Cofersa y de la edge function `cargar-presupuesto-mayoreo-excel`.
3. **La llave Combinada de Fabric usa `initcap(centros_costos.nombre)`.** Si se cambia `nombre`, se rompe el cruce del mayor, el presupuesto y el catálogo en el reporte.

**La tabla nueva no toca nada de eso:**
- no se modifica ninguna cuenta;
- no se toca `nombre`;
- ningún otro módulo cambia;
- la Combinada no se puede mover.

El catálogo muestra el departamento y la descripción de cada cuenta por su (`centro_costo_id`, `compania_id`). Si alguien edita una descripción en Configuración, la cuenta la muestra al instante y Fabric la toma en la siguiente extracción.

## Paso 3 · Migración `centro_costo_homologacion` (diseño)
```sql
begin;

-- Homologación: departamento y descripción de un centro de costo PARA una compañía.
create table if not exists public.centro_costo_homologacion (
  id              uuid primary key default gen_random_uuid(),
  centro_costo_id uuid not null references public.centros_costos(id) on delete cascade,
  compania_id     uuid not null references public.companias(id)      on delete cascade,
  departamento    text not null,
  descripcion     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint centro_costo_homologacion_centro_compania_uk unique (centro_costo_id, compania_id)
);
create index if not exists centro_costo_homologacion_compania_idx
  on public.centro_costo_homologacion (compania_id);

comment on table public.centro_costo_homologacion is
  'Departamento y descripción del centro de costo por compañía (Excel Homologacion_Departamentos_Centros_Costo). No forma parte de la llave Combinada.';
comment on column public.centro_costo_homologacion.departamento is 'Ej.: 080 — Administración. "No definido" si no se ha homologado.';
comment on column public.centro_costo_homologacion.descripcion  is 'Descripción del centro para esa compañía, en tipo título y sin el código.';

-- Auditoría de la carga inicial: centros creados por ella (para el rollback).
create table if not exists public.centros_costos_carga_homologacion (
  centro_costo_id uuid primary key,
  creado_en       timestamptz not null default now()
);
alter table public.centros_costos_carga_homologacion enable row level security;  -- sin políticas: no se expone por la API

-- RLS: las mismas reglas que catalogo_gyp (no las de centros_costos: ver nota).
alter table public.centro_costo_homologacion enable row level security;
create policy "Lectura para todos" on public.centro_costo_homologacion
  for select using (true);
create policy "Escritura para usuarios con sesion" on public.centro_costo_homologacion
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

notify pgrst, 'reload schema';

commit;
```
**Nota sobre RLS (leído en QA el 2026-12-11).** Las políticas de `centros_costos` no están versionadas en el repo. En QA, `centros_costos` tiene solo `SELECT` público e `INSERT` a `authenticated`, **sin `UPDATE` ni `DELETE`**.
- Si se copiaran tal cual, no se podría editar una descripción, que es justo lo que se pide. Por eso la tabla nueva usa las reglas de `catalogo_gyp`: lectura pública y todo para el usuario con sesión (`allow_all_authenticated`).
- Antes de aplicar en productivo, Jean corre la consulta de abajo allá. Si productivo tiene políticas distintas en `catalogo_gyp`, lo comentamos antes de crear la tabla.
- Aparte, y sin tocarlo en este pase: si `centros_costos` en productivo tampoco tiene `UPDATE`/`DELETE`, editar o borrar un centro desde Configuración no hace nada. Conviene revisarlo.
```sql
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' and tablename in ('centros_costos', 'catalogo_gyp')
order by 1, 2;
```

**Por qué cada parte:**
- `unique (centro_costo_id, compania_id)`: una sola homologación por centro y compañía. Además permite el *upsert* del importador.
- `on delete cascade`: si se borra un centro o una compañía, su homologación no queda huérfana. El catálogo sigue impidiendo borrar un centro en uso por su propia FK.
- La tabla de auditoría permite que el rollback borre **solo** los centros que creó la carga.

## Paso 4 · Carga inicial (`carga_inicial.sql`)
**Qué hace:**
- carga las 300 filas del Excel;
- crea los centros que no existen (34 códigos en QA);
- pone "No definido" en las cuentas cuyo centro no está en el Excel (34 pares compañía-centro en QA, 1.903 cuentas: sobre todo los "sin centro" `00.00.000.00`, `0-00-00`, `00-00-00` y los códigos `.00`).

**Cómo:**
- **Cruza por nombre de compañía y código, nunca por id**, para no depender de los ids (hoy coinciden entre QA y productivo, pero nada lo garantiza).
- Todo va en **una transacción con aserciones**: si algo no cuadra, aborta y no queda nada a medias.

**Las descripciones van normalizadas** (decisión del 2026-12-11):
- sin el código del inicio;
- en tipo título (`DEPARTAMENTO DE ADMINISTRACION` → `Departamento de Administración`);
- con la ortografía corregida por un diccionario fijo, que negocio revisó en `revision_descripciones.xlsx`.

El archivo lo genera `Agent GYP Fabric/herramientas/homologacion_cc.py`; el mismo archivo sirve para QA y para productivo.

Estructura (el archivo final trae las 300 filas):
```sql
begin;

create temp table tmp_hom (compania text, codigo text, departamento text, descripcion text) on commit drop;
insert into tmp_hom values
  ('BEVAL',   '01.01.080.01', '080 — Administración', 'Administración'),
  ('PRISMA',  '01.01.080.01', '080 — Administración', 'Administración General - Administración'),
  ('COFERSA', '1-02-01',      '080 — Administración', 'Gerencia');
  -- … 300 filas en total

-- A1 · cada fila cruza con su compañía
do $$ begin
  if exists (select 1 from tmp_hom h left join public.companias c on upper(trim(c.nombre)) = h.compania where c.id is null)
  then raise exception 'Hay compañías del Excel que no existen en companias'; end if;
end $$;

-- foto del catálogo antes de cargar
create temp table tmp_cat_antes on commit drop as
  select id, cuenta, centro_costo_id, compania_id from public.catalogo_gyp;

-- 1 · centros que no existen (nombre = código: es lo que usa la llave Combinada y lo que trae el mayor)
with nuevos as (
  insert into public.centros_costos (pais_id, compania_id, codigo, nombre)
  select distinct on (h.codigo) c.pais_id, c.id, h.codigo, h.codigo
  from tmp_hom h join public.companias c on upper(trim(c.nombre)) = h.compania
  where not exists (select 1 from public.centros_costos cc where upper(trim(cc.codigo)) = h.codigo)
  order by h.codigo, c.nombre
  returning id
)
insert into public.centros_costos_carga_homologacion (centro_costo_id) select id from nuevos;

-- 2 · homologación del Excel: cada centro con ese código × la compañía de la fila
insert into public.centro_costo_homologacion (centro_costo_id, compania_id, departamento, descripcion)
select cc.id, c.id, h.departamento, h.descripcion
from tmp_hom h
join public.companias c       on upper(trim(c.nombre)) = h.compania
join public.centros_costos cc on upper(trim(cc.codigo)) = h.codigo
on conflict (centro_costo_id, compania_id)
do update set departamento = excluded.departamento, descripcion = excluded.descripcion, updated_at = now();

-- 3 · "No definido" para las cuentas cuyo centro no está en el Excel
insert into public.centro_costo_homologacion (centro_costo_id, compania_id, departamento, descripcion)
select distinct cat.centro_costo_id, cat.compania_id, 'No definido', null
from public.catalogo_gyp cat
where cat.centro_costo_id is not null and cat.compania_id is not null
on conflict (centro_costo_id, compania_id) do nothing;

-- A2 · el catálogo NO cambió (ni una fila, ni un centro, ni una compañía)
do $$ begin
  if (select count(*) from tmp_cat_antes) <> (select count(*) from public.catalogo_gyp)
     or exists (select * from tmp_cat_antes except select id, cuenta, centro_costo_id, compania_id from public.catalogo_gyp)
  then raise exception 'El catálogo cambió durante la carga'; end if;
end $$;

-- A3 · toda cuenta con centro tiene homologación
do $$ begin
  if exists (select 1 from public.catalogo_gyp cat
             left join public.centro_costo_homologacion h
               on h.centro_costo_id = cat.centro_costo_id and h.compania_id = cat.compania_id
             where cat.centro_costo_id is not null and cat.compania_id is not null and h.id is null)
  then raise exception 'Quedaron cuentas sin homologación'; end if;
end $$;

commit;
```

**Verificación después de la carga:**
```sql
-- homologaciones por compañía y cuántas son "No definido"
select c.nombre, count(*) as total, count(*) filter (where h.departamento = 'No definido') as no_definido
from public.centro_costo_homologacion h join public.companias c on c.id = h.compania_id
group by 1 order by 1;
-- centros creados por la carga (QA: 34)
select count(*) from public.centros_costos_carga_homologacion;
-- muestra: 10 cuentas con su departamento y descripción
select cat.cuenta, c.nombre as compania, cc.codigo, h.departamento, h.descripcion
from public.catalogo_gyp cat
join public.companias c on c.id = cat.compania_id
join public.centros_costos cc on cc.id = cat.centro_costo_id
join public.centro_costo_homologacion h on h.centro_costo_id = cat.centro_costo_id and h.compania_id = cat.compania_id
limit 10;
```
En productivo los conteos pueden diferir de QA, porque los catálogos no son idénticos. Se reportan tal cual salgan.

## Rollback de la Parte 2 (pasos 3 y 4 juntos)
```sql
begin;
drop table if exists public.centro_costo_homologacion;
-- borra solo los centros que creó la carga; si alguno ya se usó en una cuenta, la FK lo impide y el rollback aborta
delete from public.centros_costos
where id in (select centro_costo_id from public.centros_costos_carga_homologacion);
drop table if exists public.centros_costos_carga_homologacion;
notify pgrst, 'reload schema';
commit;
```
Si el `delete` falla porque alguien ya usó un centro nuevo, primero hay que reasignar esas cuentas. El aplicativo funciona sin la tabla: el catálogo simplemente no muestra departamento.

---

# Paso 5 · Front: qué cambia y por qué

| Archivo | Cambio | Por qué |
|---|---|---|
| `src/pages/proyeccion-gyp/engine.ts`, `ventaSim.ts`, `data.ts`, `page.tsx` | La venta del SIM entra al motor en el escenario 1; insignia "Venta: SIM" y avisos al publicar | Parte 1 |
| `supabase/functions/_shared/cargarInsumos.ts`, `motor.ts`, `corrida-programada/index.ts` y el bundle | La corrida usa el mismo motor y registra la fuente de la venta | Que la corrida y la pantalla publiquen lo mismo |
| `src/types/index.ts` | Tipo `HomologacionCC` | Parte 2 |
| `src/contexts/UbicacionesContext.tsx` | Carga centros y homologaciones **paginando** (`src/lib/traerTodo.ts`); expone la homologación por (centro, compañía). Si la tabla aún no existe, sigue funcionando sin departamento | PostgREST corta en 1.000 filas sin avisar; hoy hay 471 centros y 335 homologaciones en QA, que crecen. La tolerancia cubre el rato entre publicar el front y correr la migración |
| `src/pages/configuracion/homologacion.ts` (nuevo, con pruebas) | Lógica pura: etiqueta "código — descripción · departamento", quitar el código, **tipo título** y lectura del Excel | La misma regla de formato que la carga inicial, para que lo que se escriba después no mezcle mayúsculas |
| `src/pages/configuracion/components/HomologacionCentrosTab.tsx` (nuevo) y `PaisesCentrosTab.tsx` | En **Ubicación**, pestaña nueva **"Homologación"**: Compañía, Código, Departamento y Descripción; filtros (compañía, departamento, texto, solo «No definido»); agregar y editar (sin borrar: lo que no se sabe queda «No definido»); exportar, que sirve de plantilla, e **importación con upsert por (empresa, código)** y confirmación previa. Acepta también el Excel original de negocio | Aquí se mantiene la homologación; editar una descripción cambia el catálogo al instante |
| ídem | El importador de **centros** deja de leer el encabezado "Descripción" como `nombre` | Hoy un Excel con columna "Descripción" escribiría la descripción en `nombre`, y eso **cambia la Combinada** de Fabric |
| `src/pages/catalogo/components/CatalogoModal.tsx` | El selector de centro muestra "código — descripción · departamento" de la compañía elegida (primero los homologados de esa compañía) y el departamento resultante | Que al dar de alta una cuenta se elija por descripción y no solo por código |
| `src/pages/catalogo/page.tsx` | Columnas **Departamento** y **Descripción CC** en la tabla y en la exportación; filtro por departamento | El catálogo "final" trae las dos columnas |

**Lo que no cambia en el front:**
- La importación del catálogo resuelve el centro igual que hoy. No hay centros duplicados, así que no hay ambigüedad.
- Presupuestos, Cuentas ajustadas, Asientos, Factores y Cobros Cofersa no se tocan.
- El bundle de la corrida no depende de la homologación.

**Desplegar:** el front del mismo commit del pase, igual que siempre.

---

# Paso 6 · Fabric (lo hace el equipo Fabric, solo para que lo sepas)
- **Venta del SIM:** se importa el notebook `Gold_a_Supabase_proyeccion`. Si las columnas todavía no existen, no las escribe, así que **no depende del orden**.
- **Homologación:** se agrega la copia de `centro_costo_homologacion` a Bronze. El catálogo de Silver y Gold gana `Departamento` y `Descripcion_CC`, y se valida que **ninguna Combinada cambie**.

---

## Cómo se probó (se completa al aplicar en QA)
- [x] QA: paso 1 + verificación (3 columnas). 2026-12-11 11:56 UTC.
- [x] QA: paso 2 (bundle, `corrida-programada` v10) + corrida manual. La venta publicada = SIM (dif 0,00 en las 5 empresas), el causado tiene 0 filas cambiadas y `proyeccion_corrida.mensaje` dice la fuente. También se probaron el SIM vacío (Venta 0 + aviso) y el atrasado (conserva + aviso). Ver `supabase/paquetes/20261204141429_venta_proyectada_sim/BITACORA-QA.md`.
- [x] QA: paso 3 + políticas (las de `catalogo_gyp`). Aplicado el 2026-12-11 a las 15:24 UTC; ver `supabase/paquetes/20261211151421_centro_costo_homologacion/BITACORA-QA.md`.
- [x] QA: paso 4 → aserciones OK; 335 homologaciones (35 «No definido»), 34 centros nuevos; catálogo con 0 diferencias. **Rollback ejecutado** (15:44, QA idéntico a la foto previa) y reaplicado con los mismos conteos.
- [x] QA: front local (19:19–19:22 UTC) → editar, verlo en el catálogo, filtro por departamento, exportar catálogo y plantilla, importar 2 filas, importador de centros con «Descripción» (no escribe) y alta de cuenta eligiendo por descripción. Todo revertido: 0 diferencias. Ver la sección 11 de la bitácora de la homologación.
- [x] Compuertas del aplicativo (Vitest, tipos, lint) sin regresión contra `main`: pruebas 213 → 271 (+17 venta SIM, +41 homologación, con paridad 300/300 contra el generador de la carga), tipos 14 = 14 (todos en archivos no tocados), lint 17 = 17. Revisión `revisor-app` sin hallazgos graves; sus puntos medios ya están corregidos (sin tabla no se muestra «No definido» falso, un refetch fallido no borra la pantalla, edición solo con permiso, código repetido homologado en todos sus ids).
- [x] Fabric, con tablas `_nuevo`: Combinadas `_nuevo` = `_v2` y 0 diferencias en todas las columnas anteriores; ruta tolerante OK; `validar-contratos` OK. `chequeo-salud` queda para después del pase, porque lee productivo.

## Pendiente fuera de este pase
- `centros_costos` tiene empresa y país mal asignados (433/437 COFERSA, 435 Venezuela) y dos códigos repetidos. Se limpia en otra tarea con su propio plan, porque lo usan 9 tablas.
