# Pase a productivo: venta del SIM, Venta Proyectada SIM/Mayor, métodos por piezas y homologación de centros de costo

**Para:** Jean · **Fecha:** 11-dic-2026 · **Estado:** listo para aplicar
**Repo:** `JeanCaOLO/gyp_mayoreo_QA`, rama `main`
**Desde:** `1f1eb5d` (lo que hoy está en productivo; todavía no tiene etiqueta `prod-*`) · **Hasta:** `3781c69` (código)
**Documentos:** esta nota, `APLICAR-EN-PRODUCTIVO.md` y el `rollback.sql` de `metodos_por_piezas` corregidos van en el commit siguiente de `main`, que no cambia código. Toma los archivos de `main`.
**Supabase productivo:** `laiiyfjxfvilupiccosf`

## Resumen

| Commit | Fecha (UTC) | Qué es |
|---|---|---|
| `d1ab81c` | 11-dic 17:34 | La Venta del escenario **Proyectado** sale del SIM (`Gold.SIM.ventas`). Trae 1 migración, `corrida-programada` y la pantalla Proyección GyP. |
| `682eee9` | 11-dic 17:34 | **Homologación de centros de costo**: departamento y descripción de cada centro por compañía. Trae 1 migración con carga inicial, la pestaña nueva en Configuración y cambios en el Catálogo. |
| `44a5b73` | 11-dic 17:46 | Solo documentos: la nota del pase anterior y `APLICAR-EN-PRODUCTIVO.md`, `LEEME-YAM.md` y `LEEME-JEAN.md` al día. |
| `b1fedd0` | 11-dic 19:23 | Solo documentos: prueba del frontend de homologación contra QA (bitácora). |
| `45c45db` | 11-dic 19:32 | **Catálogo:** los filtros también se aplican con texto en el buscador. Solo frontend. |
| `aaa705d` | 11-dic 19:32 | Solo documentos: la nota apunta a `45c45db`. |
| `3781c69` | 11-dic 21:12 | **Venta Proyectada SIM o Mayor**, elegida en Parámetros, y **métodos editables por piezas** en «Mis fórmulas», con un método nuevo. Trae 2 migraciones, `corrida-programada` (otra vez) y la pantalla. |

- **¿Mueve cifras?** **Sí, en el Proyectado (escenario 1).** El **Causado** (escenario 2) no cambia en ningún caso.
  - **Venta del SIM** (`d1ab81c`):
    - la Venta de Beval, Febeca, Sillaca, Cofersa y Mundial pasa a ser la del SIM;
    - se recalcula lo que depende de ella: Merma %, % sobre venta, `ratio_venta`, Semi Neto/ISLR y la Colocación derivada de Prisma;
    - en QA cambiaron 38 de las 95 filas del Proyectado. Por ejemplo, la Venta de Cofersa pasó de −5.725.313,06 a −5.781.693,50.
  - **Venta Proyectada SIM/Mayor** (`3781c69`):
    - arranca en **SIM**, así que el pase en sí no mueve nada más;
    - si Control elige **Mayor**, el Proyectado vuelve a la fórmula sobre el mayor. En QA, el Proyectado pasó de Ingresos 17.861.704 · Renta Bruta 4.992.541 · Semi Neto 369.755 a 17.896.245 · 5.026.911 · 393.848.
  - **Métodos por piezas** (`3781c69`):
    - no cambia ningún número mientras nadie edite un método;
    - **excepción:** las reglas con fórmula propia pueden cambiar. La consulta 0 del paso 0 dice si hay alguna;
    - además, la corrida ahora toma los métodos de fábrica con los de la base encima, igual que la pantalla. En QA: 0 filas distintas.
  - **Homologación:** **no** mueve cifras. El catálogo y la llave Combinada no se tocan. Sí agrega centros a `centros_costos` (34 en QA).
- **¿Hay cambios en Supabase?** Sí:
  - 4 migraciones;
  - 1 carga de datos (`carga_inicial.sql`);
  - 1 Edge Function (`corrida-programada`).
- **Pasos:**
  0. comprobaciones previas;
  1. a 4. las 4 migraciones, por orden de timestamp (con la carga de la homologación en el 2);
  5. **puerta**: esperar a que Fabric escriba la venta del SIM;
  6. `corrida-programada`;
  7. frontend generado desde `3781c69`.

> **Ya aplicado en productivo:** nada. El inventario lo comprobó con lectura en productivo el 11-dic. Todavía faltan:
> - las 3 columnas de `proyeccion_parametro`;
> - las 2 tablas de homologación;
> - `proyeccion_config.fuente_venta`;
> - `proyeccion_metodo.pasos`.
>
> En QA está todo aplicado. `corrida-programada` va en QA por la v12.

> **Ojo, riesgo de Venta en 0.** Después de la migración 1, las columnas del SIM quedan **vacías** (NULL) hasta que el notebook de Fabric las escriba.
> - Mientras estén vacías, la función nueva y el frontend nuevo publican la **Venta en 0** en las 5 empresas, y en 0 todo lo que depende de ella.
> - Pasa lo mismo con cualquier mes que el notebook no escribió, por ejemplo si se vuelve a publicar noviembre.
> - Lee la **Puerta** en el Orden del pase.

## Qué cambió para el usuario

**Proyección GyP → Parámetros**
- Selector nuevo **«Venta Proyectada: SIM | Mayor»**.
  - **SIM:** la venta del Proyectado es la del SIM.
  - **Mayor:** sale de la fórmula sobre el mayor, como antes del SIM.
- Todo lo que depende de la venta se recalcula al instante. El Causado no cambia.
- La elección se guarda **para todos y para la corrida de las 06:50**.
- Si la base no tiene la columna, el selector se ve bloqueado, con el aviso «falta la migración 20261211201641», y se usa el SIM.
- La explicación de la fórmula de venta cambia según la opción elegida.

**Proyección GyP → cabecera y publicar**
- Insignia nueva:
  - **«Venta: SIM»** en verde cuando todo vino del SIM y al día;
  - en ámbar cuando falta algo, por ejemplo «SIM 4/5 · Mundial en 0»;
  - **«Venta: Mayor»** cuando se eligió Mayor.
- Si el SIM viene atrasado, se usa la última venta buena del mes y aparece un aviso.
- **Publicar** vuelve a leer la elección SIM/Mayor. Si otra persona la cambió, **no publica**: recalcula y pide revisar.

**Proyección GyP → Mis fórmulas**
- Los métodos del sistema se pueden **editar por piezas**: acumulado del mes, ritmo por días, % de la venta, promedio, presupuesto…
- Cada método de fábrica abre con las piezas que dan su mismo número.
- **«Volver a la de fábrica»** deshace la edición.
- **Método nuevo «Proporción de la venta en el mes»**:
  - calcula lo registrado ÷ la venta registrada × la venta proyectada;
  - sirve para que Costo de Ventas o Fletes sigan a la venta sin mover el margen;
  - nadie lo usa hasta que Control lo asigne a una regla.
- Se puede **probar una fórmula sobre una regla** antes de guardarla. No guarda nada.
- Plantillas de ejemplo: «Venta: lo registrado + ritmo…», «Costo que sigue a la venta», etc.
- En una regla de **Ventas** ya no se ofrecen fórmulas ni métodos que se calculan después de la venta, porque serían circulares.

**Corrida de las 06:50**
- Calcula igual que la pantalla:
  - venta SIM o Mayor según Parámetros;
  - métodos editados por piezas;
  - **fórmulas propias**: antes una regla con fórmula propia salía en 0 en la corrida.
- En `proyeccion_corrida`, el `mensaje` del paso `calculo` dice de dónde salió la venta. Ejemplos:
  - «venta proyectada: SIM en Beval, Febeca, …; en 0 (SIM vacío) en ninguna…»;
  - «venta proyectada: Mayor (elegida en Parámetros)…».

**Configuración → Ubicación → pestaña nueva «Homologación»**
- Lista Compañía, Código, Departamento y Descripción.
- Filtros: compañía, departamento, texto y «solo No definido».
- Permite agregar y editar, pero no borrar.
- Exporta a Excel e importa un Excel: actualiza o agrega por empresa y código, con confirmación previa. Acepta también el Excel original de negocio.
- Escribir depende del permiso de edición. Hoy todos lo tienen (`AuthContext` fija `canEdit = true`).
- Si la tabla no existe, sale un aviso ámbar y el resto sigue funcionando.

**Configuración → Centros de Costo (importador)**
- Ya no toma la columna «Descripción» como nombre del centro; solo acepta «Nombre».
- Así se evita cambiar la Combinada por error.

**Catálogo**
- **Los filtros ahora se aplican también con texto en el buscador** («Búsqueda completa en BD»).
  - El contador dice «N de M resultados … con los filtros».
  - La búsqueda trae como máximo 500 filas: si llega al tope, pide afinar el texto.
- Columnas nuevas **Departamento** y **Descripción CC**, y un filtro por departamento.
- La exportación trae «Departamento CC» y «Descripcion CC».
- Al dar de alta o editar una cuenta, el selector de centro muestra «código — descripción · departamento».
- Sin la tabla de homologación, esas columnas muestran «—».

**Lista de centros de costo**
- Aparecen los centros que crea la carga inicial (34 en QA), con `nombre = código`.

## Supabase

### Migraciones

Se aplican **en este orden** (el de su timestamp), cada una en su propia corrida del SQL Editor.

Las cuatro:
- traen `begin`/`commit`;
- son idempotentes;
- **no mueven cifras por sí solas**.

La función y el frontend **viejos** (los de `1f1eb5d`) ignoran todo lo que agregan: se pueden aplicar las cuatro antes de tocar la función.

#### 1. `supabase/migrations/20261204141429_venta_proyectada_sim.sql` (commit `d1ab81c`)

- **Qué hace:** agrega 3 columnas que aceptan vacío a `public.proyeccion_parametro`: `venta_proyectada_sim`, `venta_sim_corte` y `venta_sim_actualizada`.
- **¿Mueve cifras?** La migración sola no escribe nada. Pero en cuanto la función y el frontend **nuevos** ven las columnas, la Venta del Proyectado sale de ellas:
  - la del SIM si tienen valor;
  - **0 si están vacías**.
- **¿Se puede correr dos veces?** Sí (`add column if not exists`).
- **Sin la migración:** la función y el frontend nuevos usan la fórmula de siempre.
- **Estado:** QA aplicado (11-dic 11:56 UTC). Productivo: **no aplicado**.
- SHA-256 del archivo: `14a7ddd5da7fa6526942fae85d8a4eec438db2619543ca50edc8ddc9a06e8d31`.

```sql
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
```

Paquete: `supabase/paquetes/20261204141429_venta_proyectada_sim/`. Su LEEME se llama `LEEME-YAM.md` porque así lo exige el revisor de paquetes, pero es para ti.

#### 2. `supabase/migrations/20261211151421_centro_costo_homologacion.sql` (commit `682eee9`)

- **Qué hace:** crea dos tablas.
  - `public.centro_costo_homologacion`: una fila por (centro, compañía), con `departamento` y `descripcion`. Tiene:
    - llave única (`centro_costo_id`, `compania_id`);
    - FK `on delete cascade` a `centros_costos` y a `companias`;
    - un índice por compañía;
    - RLS con las reglas de `catalogo_gyp`: lectura para todos y escritura para quien tenga sesión.
  - `public.centros_costos_carga_homologacion`: auditoría de los centros que crea la carga. Tiene RLS sin políticas, así que no se ve por la API.
- **No toca** `centros_costos`, `catalogo_gyp` ni la Combinada.
- **¿Mueve cifras?** No.
- **¿Se puede correr dos veces?** Sí (`if not exists` y `drop policy if exists`). Los `drop policy if exists` solo afectan a las dos políticas de la tabla nueva.
- **Sin la migración:** el frontend nuevo muestra un aviso ámbar y el catálogo sin departamento.
- **Estado:** en QA se aplicó a las 15:24 UTC; el rollback se probó a las 15:44 y se volvió a aplicar. Productivo: **no aplicado**.
- SHA-256 del archivo: `767c13497d9066659ed8346bd9580e542d06e9575f80c5695c5e8a27978eacac`.

```sql
-- Migración 20261211151421_centro_costo_homologacion
-- Tabla de homologación: departamento y descripción de cada centro de costo POR compañía
-- (Excel Homologacion_Departamentos_Centros_Costo). No toca centros_costos ni catalogo_gyp,
-- y no forma parte de la llave Combinada.
-- Paquete completo (carga inicial, rollback, verificación, nota para Jean):
--   supabase/paquetes/20261211151421_centro_costo_homologacion/
begin;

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
comment on column public.centro_costo_homologacion.departamento is
  'Ej.: 080 — Administración. "No definido" si no se ha homologado.';
comment on column public.centro_costo_homologacion.descripcion is
  'Descripción del centro para esa compañía, en tipo título y sin el código.';

-- Auditoría de la carga inicial: centros que creó (para que el rollback borre solo esos).
create table if not exists public.centros_costos_carga_homologacion (
  centro_costo_id uuid primary key,
  creado_en       timestamptz not null default now()
);
alter table public.centros_costos_carga_homologacion enable row level security;  -- sin políticas: no se expone por la API

-- RLS: las mismas reglas que catalogo_gyp (lectura pública, todo para el usuario con sesión).
-- No las de centros_costos: allá no hay UPDATE ni DELETE y no se podría editar una descripción.
alter table public.centro_costo_homologacion enable row level security;
drop policy if exists "Lectura para todos" on public.centro_costo_homologacion;
create policy "Lectura para todos" on public.centro_costo_homologacion
  for select using (true);
drop policy if exists "Escritura para usuarios con sesion" on public.centro_costo_homologacion;
create policy "Escritura para usuarios con sesion" on public.centro_costo_homologacion
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

notify pgrst, 'reload schema';

commit;
```

#### 2b. Carga inicial: `supabase/paquetes/20261211151421_centro_costo_homologacion/carga_inicial.sql`

- **Qué hace:**
  - carga las 300 filas del Excel de homologación, sin OLO: BEVAL 59, COFERSA 61, FEBECA 47, MUNDIAL DE PARTES 16, PRISMA 94 y SILLACA 23;
  - crea los centros que no existen, con `nombre = código`;
  - pone «No definido» a cada (centro, compañía) del catálogo que no está en el Excel.
- **Cómo cruza:** por **nombre de compañía y código de centro**, nunca por id. El mismo archivo sirve para QA y para productivo.
- **¿Mueve cifras?** No.
  - **Sí escribe datos:** inserta filas en `centros_costos` (34 en QA). Ninguna cuenta las usa.
  - La aserción A5 aborta si cambia el catálogo o algún centro que ya existía.
- **¿Se puede correr dos veces?** **No.**
  - La aserción A0 aborta si la tabla ya tiene filas o si falta la migración.
  - Abortar no deja nada a medias.
- **Estado:** QA aplicado, con 335 homologaciones, 35 «No definido», 34 centros nuevos y el catálogo sin diferencias. Productivo: no aplicado.
- **Cómo se corre:**
  - el archivo **completo**, de 417 líneas, sacado del commit: `git show 3781c69:supabase/paquetes/20261211151421_centro_costo_homologacion/carga_inicial.sql`;
  - SHA-256 `ebb951084c25dedc2cb64f8d64b41ddcdb21fde4ad23a0b4fe332aada45577b1` (no cambió desde `682eee9`);
  - ya trae `begin`/`commit`;
  - se corre **después** de la migración 2 y en otra ejecución.
- **Estructura clave**, literal. Se omiten aquí las 300 filas de datos (líneas 27 a 326 del archivo):

```sql
begin;

-- A0 · se corre una sola vez: si ya hay homologaciones, pisaría lo editado en Configuración.
do $$ begin
  if to_regclass('public.centro_costo_homologacion') is null then
    raise exception 'Falta la migración 20261211151421_centro_costo_homologacion';
  end if;
  if exists (select 1 from public.centro_costo_homologacion) then
    raise exception 'centro_costo_homologacion ya tiene filas: la carga inicial ya se corrió';
  end if;
end $$;

create temp table tmp_hom (compania text, codigo text, departamento text, descripcion text) on commit drop;
insert into tmp_hom (compania, codigo, departamento, descripcion) values
  ('BEVAL', '01.01.001.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  -- … 300 filas en total (ver el archivo) …
  ('SILLACA', '99.01.090.01', '090 — Compras', 'Compras');

-- A1 · llegaron las 300 filas y cada una cruza con su compañía
do $$ begin
  if (select count(*) from tmp_hom) <> 300 then
    raise exception 'tmp_hom no tiene 300 filas';
  end if;
  if exists (select 1 from tmp_hom h
             left join public.companias c on upper(trim(c.nombre)) = h.compania
             where c.id is null) then
    raise exception 'Hay compañías del Excel que no existen en companias';
  end if;
end $$;

-- foto del catálogo y de los centros antes de cargar
create temp table tmp_cat_antes on commit drop as
  select id, cuenta, centro_costo_id, compania_id from public.catalogo_gyp;
create temp table tmp_cc_antes on commit drop as
  select id, codigo, nombre, pais_id, compania_id from public.centros_costos;

-- A2 · un código que hay que crear no puede venir de dos países (no sabríamos su pais_id)
do $$ begin
  if exists (select h.codigo from tmp_hom h
             join public.companias c on upper(trim(c.nombre)) = h.compania
             where not exists (select 1 from public.centros_costos cc where upper(trim(cc.codigo)) = h.codigo)
             group by h.codigo having count(distinct c.pais_id) > 1) then
    raise exception 'Un código nuevo viene de compañías de países distintos';
  end if;
end $$;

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

-- A3 · ahora cada fila del Excel tiene al menos un centro con su código
do $$ begin
  if exists (select 1 from tmp_hom h
             where not exists (select 1 from public.centros_costos cc where upper(trim(cc.codigo)) = h.codigo)) then
    raise exception 'Quedaron filas del Excel sin centro de costo';
  end if;
end $$;

-- 2 · homologación del Excel: cada centro con ese código × la compañía de la fila
--     (si un código está repetido en centros_costos, ambos ids reciben la homologación)
insert into public.centro_costo_homologacion (centro_costo_id, compania_id, departamento, descripcion)
select cc.id, c.id, h.departamento, h.descripcion
from tmp_hom h
join public.companias c       on upper(trim(c.nombre)) = h.compania
join public.centros_costos cc on upper(trim(cc.codigo)) = h.codigo;

-- 3 · "No definido" para las cuentas cuyo (centro, compañía) no está en el Excel
insert into public.centro_costo_homologacion (centro_costo_id, compania_id, departamento, descripcion)
select distinct cat.centro_costo_id, cat.compania_id, 'No definido', null
from public.catalogo_gyp cat
where cat.centro_costo_id is not null and cat.compania_id is not null
on conflict (centro_costo_id, compania_id) do nothing;

-- A4 · toda cuenta con centro y compañía tiene homologación
do $$ begin
  if exists (select 1 from public.catalogo_gyp cat
             left join public.centro_costo_homologacion h
               on h.centro_costo_id = cat.centro_costo_id and h.compania_id = cat.compania_id
             where cat.centro_costo_id is not null and cat.compania_id is not null and h.id is null) then
    raise exception 'Quedaron cuentas sin homologación';
  end if;
end $$;

-- A5 · el catálogo NO cambió y los centros que ya existían tampoco (código, nombre, país, compañía)
do $$ begin
  if (select count(*) from tmp_cat_antes) <> (select count(*) from public.catalogo_gyp)
     or exists (select * from tmp_cat_antes
                except select id, cuenta, centro_costo_id, compania_id from public.catalogo_gyp) then
    raise exception 'El catálogo cambió durante la carga';
  end if;
  if exists (select * from tmp_cc_antes
             except select id, codigo, nombre, pais_id, compania_id from public.centros_costos) then
    raise exception 'Un centro de costo existente cambió durante la carga';
  end if;
  if (select count(*) from public.centros_costos)
     <> (select count(*) from tmp_cc_antes) + (select count(*) from public.centros_costos_carga_homologacion) then
    raise exception 'El número de centros no cuadra con los creados por la carga';
  end if;
end $$;

commit;
```

#### 3. `supabase/migrations/20261211201641_fuente_venta_proyectada.sql` (commit `3781c69`)

- **Qué hace:** agrega `public.proyeccion_config.fuente_venta`:
  - `text not null default 'sim'`;
  - con la restricción `proyeccion_config_fuente_venta_chk`, que solo acepta `'sim'` o `'mayor'`.
- La fila única de `proyeccion_config` queda en `'sim'`. No toca datos, vistas ni políticas.
- **Requisito:** la migración 1.
- **¿Mueve cifras?** No. `'sim'` es lo mismo que hace la migración 1. Solo si Control elige **Mayor** después cambia el Proyectado, y eso es una decisión de negocio, no del pase.
- **¿Se puede correr dos veces?** Sí (`add column if not exists` y el `check` dentro de un `if not exists`).
- **Sin la migración:**
  - la función y el frontend nuevos usan el SIM;
  - el selector se ve bloqueado.
- **Si se aplica con la función vieja:** la función la ignora. No pasa nada.
- **Estado:** QA aplicado (11-dic 20:30 UTC), probado en modo Mayor y de vuelta en SIM, con 0 diferencias. Productivo: **no aplicado**.
- SHA-256 del archivo: `e91308c97233a7033a7acc394c1323bc9a9dd0f0999f2c2ad7f44098917b7b5d`.

```sql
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
```

#### 4. `supabase/migrations/20261211205615_metodos_por_piezas.sql` (commit `3781c69`)

- **Qué hace:**
  1. agrega `public.proyeccion_metodo.pasos` (`jsonb`, NULL = el método de fábrica);
  2. **reemplaza** la restricción `proyeccion_metodo_operacion_check`: la borra (`drop constraint if exists`) y la vuelve a crear con la misma lista **más** `'proporcion_venta_mes'`.
- No toca datos, vistas ni políticas.
- **Requisitos:** migraciones 1 y 3.
- **Antes de aplicarla:** consulta 0 de su `verificacion.sql` (en el paso 0, abajo). **No avanzar si `reglas_con_formula` es mayor que 0**: hay que avisar a Eric. Esas reglas pueden cambiar de número con la función y el frontend nuevos por dos razones:
  - el turno de una fórmula ahora sale de sus piezas (antes era siempre el 4);
  - lo registrado en el mes ya no se prorratea en el Causado.
- **¿Mueve cifras?** No. Sin `pasos`, cada método calcula igual que antes.
- **¿Se puede correr dos veces?** Sí (`add column if not exists`, y la restricción se borra y se vuelve a crear).
  - Al recrearla, Postgres revisa las filas que ya existen.
  - Si algún método de productivo tiene una operación fuera de la lista, la migración falla y no deja nada. La lista nueva incluye todas las anteriores.
- **Sin la migración:**
  - la pantalla y la corrida nuevas funcionan con los métodos de fábrica;
  - guardar un método **con piezas** da error a propósito, para no perderlas;
  - asignar «Proporción de la venta en el mes» falla por la restricción.
- **Si se aplica con la función vieja:** la función ignora `pasos`. Nadie puede llenarlo hasta que esté el frontend nuevo.
- **Estado:** QA aplicado (11-dic 21:04 UTC), con `corrida-programada` v12. Se probaron la fórmula de venta editada, el método nuevo en Mayor y SIM y la vuelta a la de fábrica, con 0 diferencias contra la foto. Productivo: **no aplicado**.
- SHA-256 del archivo: `e27bdc13fb29eb8869dfd7ba817dd95b8730accfe2d2672f3ef1532e921c7daa`.

```sql
-- Migración 20261211205615_metodos_por_piezas
-- «Mis fórmulas» por piezas: Control edita los métodos del sistema con piezas
-- (la «Fórmula de venta» = lo registrado + ritmo × días + ritmo × días de cierre × factor)
-- y tiene un método de fábrica nuevo, «Proporción de la venta en el mes».
--   1. proyeccion_metodo.pasos (jsonb, NULL = el método de fábrica): las piezas del método editado.
--   2. La operación 'proporcion_venta_mes' entra en la lista permitida de proyeccion_metodo.operacion.
-- No cambia ningún número: sin pasos, cada método calcula como siempre.
-- Paquete completo (rollback, verificación, nota para Jean): supabase/paquetes/20261211205615_metodos_por_piezas/
begin;

alter table public.proyeccion_metodo
  add column if not exists pasos jsonb;

comment on column public.proyeccion_metodo.pasos is
  'Piezas del metodo cuando Control lo edito en Mis formulas (lista de pasos del motor v2, se SUMAN). NULL = el metodo de fabrica.';

alter table public.proyeccion_metodo
  drop constraint if exists proyeccion_metodo_operacion_check;
alter table public.proyeccion_metodo
  add constraint proyeccion_metodo_operacion_check check (operacion = any (array[
    'porcentaje', 'multiplicar', 'sumar', 'restar', 'valor_fijo', 'promedio', 'formula_venta',
    'derivada', 'mediana', 'ultimo', 'ratio_venta', 'presupuesto', 'proporcion_venta_mes'
  ]));

notify pgrst, 'reload schema';

commit;
```

### Edge Functions

**`corrida-programada`: sí cambia.** Productivo pasa directamente de la versión de `1f1eb5d` a la de `3781c69`. En QA hubo tres despliegues intermedios (v10, v11 y v12); aquí se pega uno solo.

- **Por qué cambia:** usa el mismo motor que la pantalla. En concreto:
  - lee la venta del SIM (`proyeccion_parametro`, con `select('*')`);
  - lee la elección SIM/Mayor (`proyeccion_config.fuente_venta`; sin la columna, usa SIM);
  - lee los métodos editados (`proyeccion_metodo.pasos`);
  - lee las **fórmulas propias** (`proyeccion_formula` y `formula_id` de cada regla). Antes no las leía y esas reglas salían en 0 a las 06:50;
  - arma los métodos así: **los de fábrica y, encima, los de la base**, igual que la pantalla. Antes, si la base traía métodos, usaba solo esos;
  - deja escrito en `mensaje` de dónde salió la venta.
- **Archivo a pegar** en Dashboard → Edge Functions → `corrida-programada`:
  - `git show 3781c69:supabase/dashboard/corrida-programada.ts`;
  - SHA-256 `5a2c44c600cb95f92709296585c845bd7ab8cb86a7d93fe7b7fb8b6361cc092b`, 71.876 bytes, con finales LF, tal como sale de git;
  - es el mismo archivo desplegado en QA como **v12**;
  - regenerado con `rolldown` desde las fuentes de `3781c69`, sale idéntico: el bundle está al día;
  - mantén `verify_jwt` y los secretos que ya tiene;
  - **antes de pegarlo, copia el código que hoy tiene la función** y guárdalo como respaldo.
- **Cuándo:** después de las 4 migraciones y **después de la Puerta**.
- **Si no se actualiza:** la corrida de las 06:50 sigue con la fórmula vieja y no conoce SIM/Mayor, las piezas ni las fórmulas propias, mientras la pantalla nueva sí. Lo publicado a las 06:50 no cuadraría con lo que se ve.
- **Si se actualiza con las columnas del SIM vacías:** publica la Venta en 0. Ver la **Puerta**.

**No cambian:** `publicar-proyeccion`, `refrescar-proyeccion-fabric`, `cargar-asientos-mayoreo-excel`, `cargar-montos-excel`, `cargar-premisas-mayoreo-excel`, `cargar-presupuesto-excel`, `cargar-presupuesto-mayoreo-excel`, `crear-usuarios-mayoreo`, `fix-gerencial-unique-index`, `fix-unique-index` y `test-excel-download`. Solo `corrida-programada` importa `_shared`.

## Frontend

- **Build desde `3781c69`:**
  - en un clon limpio o con `git checkout 3781c69`;
  - comando `npm run build`, que escribe en `out/`;
  - con las variables `VITE_SUPABASE_*` de **productivo**.
- **El `out/` que está en `main` está viejo:** se tocó por última vez en `092e8f1` (27-nov). No publiques ese `out/`.
- **Cuándo:** al final, después de la función y de la Puerta.
- **Qué tolera el frontend nuevo:**
  - sin la tabla de homologación: aviso ámbar y catálogo sin departamento;
  - sin las columnas del SIM: usa la fórmula de siempre;
  - sin `fuente_venta`: selector bloqueado y usa SIM;
  - sin `pasos`: métodos de fábrica; guardar uno con piezas da error.
- **No tolera** las columnas del SIM **vacías**: la Venta del Proyectado sale en 0.

## Orden del pase

0. **Comprobaciones previas** (solo lectura, en el SQL Editor de productivo). Las consultas e, f y g las agregó esta nota; no están en los paquetes.
   ```sql
   -- a) políticas: si catalogo_gyp no tiene "lectura pública + todo para authenticated", parar y hablarlo
   select tablename, policyname, cmd, roles, qual, with_check
   from pg_policies where schemaname = 'public' and tablename in ('centros_costos', 'catalogo_gyp')
   order by 1, 2;
   -- b) FKs hacia centros_costos (confdeltype 'a' = NO ACTION): el rollback de la homologación depende de esto
   select conrelid::regclass, confdeltype from pg_constraint where contype='f' and confrelid='public.centros_costos'::regclass;
   -- c) mes de trabajo de la corrida: tiene que ser el mes que escribe el notebook (el de ayer, hoy 2026-12)
   select periodo_trabajo from public.proyeccion_config;
   -- d) consulta 0 de metodos_por_piezas/verificacion.sql (ANTES de aplicar). En QA: 0 | 0.
   --    Si reglas_con_formula > 0: avisar a Eric y no seguir con los pasos 4 a 7.
   select (select count(*) from public.proyeccion_formula) as formulas,
          (select count(*) from public.proyeccion_regla
            where coalesce(eliminada, false) = false and (formula_id is not null or metodo ~ '^f[0-9]+$')) as reglas_con_formula;
   -- e) (nota) restricciones CHECK de proyeccion_metodo. Debe salir UNA sobre operacion, llamada
   --    proyeccion_metodo_operacion_check. Si sale con otro nombre, avisar: la migración 4 borra por nombre.
   select conname, pg_get_constraintdef(oid) from pg_constraint
   where conrelid = 'public.proyeccion_metodo'::regclass and contype = 'c';
   -- f) (nota) ¿proyeccion_config tiene RLS? En QA: false. Si es true, avisar: el selector SIM/Mayor puede no guardar.
   select relrowsecurity from pg_class where oid = 'public.proyeccion_config'::regclass;
   -- g) (nota) reglas activas del mes de trabajo cuyo método no está activo en la base. Lo esperado: 0 filas.
   --    Si sale alguna, avisar: la corrida nueva las calcula con el método de fábrica (como ya hace la pantalla)
   --    y lo publicado a las 06:50 puede cambiar para esas reglas.
   select r.empresa, r.concepto, r.metodo
   from public.proyeccion_regla r
   where r.periodo = (select periodo_trabajo from public.proyeccion_config where id = 1)
     and r.activa and coalesce(r.eliminada, false) = false
     and r.formula_id is null and r.metodo !~ '^f[0-9]+$'
     and not exists (select 1 from public.proyeccion_metodo m where m.id = r.metodo and m.activo);
   ```
   Si la consulta d da error porque no existe `proyeccion_formula`, avisa a Eric antes de seguir.
1. **Migración 1** `20261204141429_venta_proyectada_sim.sql`. Después, las consultas 1 y 2 de su `verificacion.sql`.
2. **Migración 2** `20261211151421_centro_costo_homologacion.sql` y su verificación 1 y 2.
   - **Después**, `carga_inicial.sql` completo, en otra ejecución. Nunca al revés.
   - Luego, las consultas 3 a 6 de su verificación.
3. **Migración 3** `20261211201641_fuente_venta_proyectada.sql` y su `verificacion.sql`.
4. **Migración 4** `20261211205615_metodos_por_piezas.sql` (solo si la consulta 0d dio `reglas_con_formula = 0` o Eric dio el visto bueno) y las consultas 1 a 3 de su `verificacion.sql`.
   - Hasta aquí, productivo sigue corriendo la función y el frontend viejos. No cambia nada de lo publicado.
5. **Puerta.** No pegues la función ni publiques el frontend mientras `venta_proyectada_sim` siga en NULL para Beval, Febeca, Sillaca, Cofersa o Mundial en el mes de trabajo (consulta 2 de la migración 1).
   - Esas columnas las llena el notebook `Gold_a_Supabase_proyeccion` de Fabric en su corrida diaria. Mientras las columnas no existan, el notebook se las salta.
   - Lo práctico: aplicar los pasos 1 a 4, esperar la siguiente corrida diaria de Fabric y, cuando la consulta 2 muestre valores, seguir con el 6.
   - Si quieres hacerlo todo seguido, avísale a Eric: él dispara la escritura antes de que sigas.
6. **`corrida-programada`:** respalda el código actual, pega `git show 3781c69:supabase/dashboard/corrida-programada.ts` (SHA-256 `5a2c44c6…`) y dale Deploy.
7. **Frontend** generado desde `3781c69`.
8. **Al día siguiente:** revisa la corrida de las 06:50 (ver Verificación).

Las partes no dependen entre sí, salvo en esto:
- la venta del SIM (1 y 5) va antes que la 3, y la 3 antes que la 4;
- la homologación (2) va por su cuenta;
- la función (6) y el frontend (7) van al final y juntos.

**Después, en Fabric (lo hace el equipo de Eric, no tú):**
- el copy job de `centro_costo_homologacion` a `Bronze.supabase.brz_centro_costo_homologacion`;
- importar Silver y Gold del catálogo (`Departamento`, `Descripcion_CC`);
- el TMDL.

**Mientras no termine:**
- nadie publica la Proyección desde la pantalla;
- nadie edita ni importa la homologación antes de que corra `carga_inicial.sql`;
- nadie cambia la Venta Proyectada a Mayor ni edita métodos en «Mis fórmulas» hasta que estén la función y el frontend nuevos;
- nadie vuelve a publicar un mes pasado con la versión nueva en modo SIM: esos meses no tienen venta del SIM y saldrían con la Venta en 0.

## Verificación

**1 · Venta del SIM** (`supabase/paquetes/20261204141429_venta_proyectada_sim/verificacion.sql`):
```sql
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
```
- **Consulta 2, antes del paso 6:** las 5 empresas tienen `venta_proyectada_sim` con valor. Prisma va en NULL, y es normal.
- **Consulta 3, tras la corrida de las 06:50:** `dif` < 1 USD en las 5 empresas, siempre que `fuente_venta = 'sim'`. Con Mayor no aplica.

**2 · Homologación** (`supabase/paquetes/20261211151421_centro_costo_homologacion/verificacion.sql`):
```sql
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
```
- Referencia de QA: 335 homologaciones (35 «No definido»), 34 centros creados y 0 cuentas sin homologación.
- En productivo los números pueden ser otros. Repórtalos tal cual salgan.

**3 · Venta Proyectada SIM/Mayor** (`supabase/paquetes/20261211201641_fuente_venta_proyectada/verificacion.sql`):
```sql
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
```
En la consulta 3, `periodo_trabajo` tiene que ser el mismo que dio la consulta 0c.

**4 · Métodos por piezas** (`supabase/paquetes/20261211205615_metodos_por_piezas/verificacion.sql`; la consulta 0 ya se corrió en el paso 0d):
```sql
-- 1. La columna existe. Debe devolver 1 fila: pasos | jsonb | YES
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'proyeccion_metodo' and column_name = 'pasos';

-- 2. La restricción admite la operación nueva. Debe devolver 1 fila que incluya 'proporcion_venta_mes'.
select conname, pg_get_constraintdef(oid)
from pg_constraint where conname = 'proyeccion_metodo_operacion_check';

-- 3. Ningún método cambió: todos con pasos NULL justo después de aplicar.
select id, operacion, turno, pasos is not null as editado from public.proyeccion_metodo order by turno, id;
```

**En la app, después del paso 7:**
- **Proyección GyP:**
  - la insignia dice «Venta: SIM» en verde;
  - en Parámetros, «Venta Proyectada» tiene **SIM** marcado y **sin** el aviso ámbar de «falta la migración».
- **Mis fórmulas → Métodos del sistema → «Fórmula de venta» → Editar:**
  - muestra tres piezas;
  - probada sobre una regla de Ventas, da el mismo número de hoy;
  - **no guardes nada**.
- **Catálogo:** se ven Departamento y Descripción CC.
- **Configuración → Ubicación → Homologación:** lista las filas.

**Corrida de las 06:50 del día siguiente:**
- en `proyeccion_corrida`, el `mensaje` del paso `calculo` dice «venta proyectada: SIM en Beval, Febeca, Sillaca, Cofersa, Mundial; en 0 (SIM vacío) en ninguna…»;
- si alguna empresa sale «en 0», avisa a Eric;
- después, la consulta 3 de la venta del SIM.

## Rollback

Se deshace **en orden inverso**:
1. la función y el frontend, juntos;
2. después la migración 4;
3. luego la 3;
4. luego la homologación;
5. y por último la 1.

Ningún rollback exige volver a desplegar: la función y el frontend nuevos funcionan sin las columnas.

**Frontend y `corrida-programada`** (siempre juntos, para que la pantalla y las 06:50 calculen igual):
- frontend: vuelve a publicar el build de `1f1eb5d`;
- función: pega el respaldo que guardaste en el paso 6. Si no lo tienes, pega `git show 1f1eb5d:supabase/dashboard/corrida-programada.ts` (SHA-256 `a623bcc47bb1079d8070dda64654715256b3c3dc06ced0b5f266aead6be2beac`). No está comprobado que productivo corra exactamente ese archivo hoy.

**Métodos por piezas** (`supabase/paquetes/20261211205615_metodos_por_piezas/rollback.sql`):
- **Se pierden** las piezas guardadas en `pasos`: los métodos vuelven a la de fábrica, y si alguien editó uno, el Proyectado cambia.
- Aborta si alguna regla usa «Proporción de la venta en el mes» o si existe un método con esa operación. Antes hay que:
  - cambiar el método de las reglas que usan `m_venta_mes`;
  - borrar esa fila.
```sql
-- Rollback de 20261211205615_metodos_por_piezas
-- Aborta si algún método usa la operación nueva o alguna regla usa ese método:
-- primero hay que cambiarles el método en la pantalla (Reglas) y borrar la fila.
-- Las piezas guardadas en `pasos` se pierden: los métodos vuelven a la de fábrica.
begin;

do $$
begin
  if exists (select 1 from public.proyeccion_regla r
             where coalesce(r.eliminada, false) = false
               and (r.metodo = 'm_venta_mes'
                    or r.metodo in (select id from public.proyeccion_metodo where operacion = 'proporcion_venta_mes'))) then
    raise exception 'Hay reglas con el método «Proporción de la venta en el mes». Cámbiales el método en la pantalla (Reglas) antes del rollback.';
  end if;
  if exists (select 1 from public.proyeccion_metodo where operacion = 'proporcion_venta_mes') then
    raise exception 'Hay métodos con operacion = proporcion_venta_mes (p. ej. m_venta_mes). Cambia el método de las reglas que lo usan y bórralo antes del rollback.';
  end if;
end $$;

alter table public.proyeccion_metodo
  drop constraint if exists proyeccion_metodo_operacion_check;
alter table public.proyeccion_metodo
  add constraint proyeccion_metodo_operacion_check check (operacion = any (array[
    'porcentaje', 'multiplicar', 'sumar', 'restar', 'valor_fijo', 'promedio', 'formula_venta',
    'derivada', 'mediana', 'ultimo', 'ratio_venta', 'presupuesto'
  ]));

alter table public.proyeccion_metodo
  drop column if exists pasos;

notify pgrst, 'reload schema';

commit;
```

**Venta Proyectada SIM/Mayor** (`supabase/paquetes/20261211201641_fuente_venta_proyectada/rollback.sql`):
- Se pierde solo la elección.
- **Ojo:** si estaba en **Mayor**, el Proyectado vuelve al SIM y cambian las cifras.
- Después, el selector se ve bloqueado.
```sql
-- Rollback de 20261211201641_fuente_venta_proyectada
-- Quita la elección. La pantalla y la corrida siguen funcionando: leen
-- proyeccion_config con select('*') y, sin la columna, usan el SIM (lo de la
-- migración 20261204141429). El selector de Parámetros se ve bloqueado.
begin;

alter table public.proyeccion_config
  drop constraint if exists proyeccion_config_fuente_venta_chk;
alter table public.proyeccion_config
  drop column if exists fuente_venta;

notify pgrst, 'reload schema';

commit;
```

**Homologación**, migración y carga juntas (`supabase/paquetes/20261211151421_centro_costo_homologacion/rollback.sql`):
- Se probó en QA: dejó la base idéntica a la de antes de la migración.
- **Se pierde todo lo editado en la pestaña Homologación** después del pase.
- Si alguno de los centros creados por la carga ya se usó en una cuenta, la FK lo impide y el rollback entero se deshace. Primero hay que reasignar esas cuentas.
```sql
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
```

**Venta del SIM** (`supabase/paquetes/20261204141429_venta_proyectada_sim/rollback.sql`):
- La función y el frontend nuevos pueden quedarse: sin las columnas, usan la fórmula de siempre.
- **Se pierde** la venta del SIM guardada.
- El Proyectado vuelve a la fórmula, así que cambian las cifras.
```sql
-- Rollback de 20261204141429_venta_proyectada_sim
-- Quita las tres columnas. El aplicativo y la corrida siguen funcionando: leen
-- proyeccion_parametro con select('*') y, sin las columnas, vuelven a la formula
-- de venta del aplicativo. Se pierde el dato de la venta del SIM guardado.
begin;

alter table public.proyeccion_parametro
  drop column if exists venta_proyectada_sim,
  drop column if exists venta_sim_corte,
  drop column if exists venta_sim_actualizada;

notify pgrst, 'reload schema';

commit;
```

## Qué NO entra

Despliega **desde el commit `3781c69`**, nunca desde una carpeta de trabajo.

**Copia `gyp_mayoreo_QA-venta-sim-cc`** (rama `feature/venta-sim-y-homologacion-cc`, en `3781c69`). Lo único sin commit:
- `scripts/compuertas.mjs` y `scripts/compuertas.baseline.json`, sin seguimiento en Git: la herramienta que compara pruebas, tipos y lint contra una línea base.
  - No es código del aplicativo y no se despliega.
  - Su línea base dice `pruebas_pasan: 213`, mientras que el commit `3781c69` reporta 307.
  - No aplica ni a QA ni a productivo.

**Carpeta `gyp_mayoreo_QA`.** Está en el `main` viejo (`1f1eb5d`) y tiene cambios sin commit que no entran. Su estado en QA y en productivo **no está comprobado**.
- Copias viejas del trabajo de la venta del SIM. Lo bueno es lo que está en `3781c69`.
- Migración `20261202145932_catalogo_llave_unica.sql`.
- Migración `20261202152247_solicitud_actualizacion_reporte.sql`. Van con ella:
  - las Edge Functions `disparar-actualizacion` y `estado-actualizacion`;
  - `_shared/fabricJobs.ts`;
  - `BotonActualizarReporte.tsx` y `src/lib/actualizarReporte*`.
- `src/pages/catalogo/validarCombinadas*`, `CLAUDE.md` y `PARA-JEAN-pase-a-productivo-reglas-condicionales.md`.

**Fuera de alcance, ya conocido:**
- En QA, `public.proyeccion_disparar_corrida()` tiene fija la URL de productivo. Hoy no se usa.
- En QA, `centros_costos` solo tiene políticas de `SELECT` e `INSERT`. En productivo no está comprobado.
- `centros_costos` tiene empresa y país mal asignados en muchos centros, y dos códigos repetidos. Es otra tarea.
- `AuthContext` da permiso de edición a todos los usuarios. Eso incluye editar métodos en «Mis fórmulas» y cambiar SIM/Mayor.

## Contradicciones encontradas

1. **Resueltas en el commit de esta nota** (no cambia código):
   - `APLICAR-EN-PRODUCTIVO.md` lista las 4 migraciones, apunta a `3781c69` y sigue el mismo orden que esta nota;
   - esta nota reemplaza la anterior, que llegaba hasta `45c45db`;
   - el `rollback.sql` de `metodos_por_piezas` ahora sí aborta si alguna regla usa el método nuevo, como decía su comentario. El chequeo se probó en QA, solo lectura, sin abortar.
2. **La migración 4 borra la restricción por nombre** (`proyeccion_metodo_operacion_check`). Si en productivo se llama de otra forma, quedarían dos restricciones y el método nuevo no se podría usar. La consulta 0e lo detecta antes.
3. **Comentario de `src/pages/proyeccion-gyp/page.tsx:1115`** (antes en la línea 1020; no se corrige ahora para no cambiar el commit del build):
   - dice «el proyectado ya usó nuestra fórmula donde faltó»;
   - con SIM, el código pone la venta en 0; con Mayor sí usa la fórmula;
   - solo afecta al comentario.
4. **Comentario de la línea 9 de `carga_inicial.sql`:** dice que los ids de QA y productivo son distintos. Hoy coinciden, y no afecta porque la carga cruza por nombre y código.
5. **`LEEME-YAM.md` lleva el nombre de Yam** porque lo impone el revisor de paquetes. Su paso 5, importar el notebook en Fabric, figura como hecho en la nota anterior.
6. **Notebook de Fabric y la Puerta:**
   - la nota anterior decía que el notebook «solo escribe con datos nuevos del día»;
   - el commit `49d49e9` del repo de Fabric (11-dic 21:12) hace que también escriba la venta del SIM cuando solo hay historia;
   - **no está comprobado** si esa versión ya está importada en Fabric productivo. La Puerta se mantiene igual: mirar la consulta 2.
7. **`LEEME-JEAN.md` de `fuente_venta`** dice «`proyeccion_config` no tiene RLS». Es un dato de QA; en productivo se comprueba con la consulta 0f.
8. **El documento de diseño** (`2026-12-venta-sim-y-homologacion-cc.md`):
    - solo cubre la venta del SIM y la homologación;
    - conserva su SQL de diseño, que no es el que se corre;
    - el SQL bueno es el de los paquetes, y el paso a paso es esta nota.
9. **El `out/` de `main`** no se regenera en el repo: es del 27-nov (`092e8f1`). El build sale de `3781c69`.
10. **Productivo no tiene etiqueta `prod-*`.**
    - Falta confirmar que productivo esté en `1f1eb5d`, incluidas `regla_condicional` (24-nov) y `catalogo_conversion`.
    - `20261124120000_catalogo_conversion.sql` sigue sin figurar en `APLICAR-EN-PRODUCTIVO.md`.

## Buenas prácticas de este pase

- Desplegar **desde el commit** `3781c69`, nunca desde una carpeta de trabajo.
- Orden fijo: **migraciones → Puerta → Edge Function → frontend**.
- SQL entre `begin`/`commit`, idempotente, con verificación antes y después, y rollback a mano. La `carga_inicial.sql` es la única que **no** se corre dos veces.
- Respaldar el código actual de `corrida-programada` antes de pegar el nuevo.
- Esto **mueve cifras** en el Proyectado: avisar a Control antes y comparar después. Recordarle que elegir **Mayor** o editar un método cambia lo publicado para todos y para la corrida de las 06:50.
- Nadie usa las funciones nuevas hasta terminar todos los pasos.
- Al terminar: avisar a Eric. Se etiqueta el commit como `prod-AAAA-MM-DD` y la nota pasa a «aplicado».
