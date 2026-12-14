# Cómo aplicar en PRODUCTIVO (laiiyfjxfvilupiccosf) — 2026-11-09

Merge de los cambios de Eric (QA) con lo que ya corría en productivo. Todo en el
**SQL Editor** del proyecto **laiiyfjxfvilupiccosf**: confirmá arriba que es
productivo. Cada archivo se pega **completo** y se ejecuta una sola vez.

> **NO correr** `20261028120000_cron_corrida_programada.sql` ni
> `PEGAR-EN-QA-pasos-0-a-3.sql`: son de QA y reemplazarían el cron que hoy
> funciona por uno sin bitácora.

| # | Qué | Dónde | ¿Mueve cifras? |
|---|---|---|---|
| 1 | Secreto `gyp_functions_url` | SQL Editor | No |
| 2 | `20261109120000_disparador_url_vault.sql` | SQL Editor | No |
| 3 | `20261030130000_mes_de_trabajo.sql` | SQL Editor | No |
| 4 | `20261030140000_publicar_dos_escenarios.sql` | SQL Editor | No |
| 5 | `20261030150000_clonar_reglas.sql` | SQL Editor | No |
| 6 | Edge Function `publicar-proyeccion` | Dashboard → Edge Functions | No |
| 7 | Edge Function `corrida-programada` (bundle) | Dashboard → Edge Functions | No |
| 8 | Edge Function `refrescar-proyeccion-fabric` | Dashboard → Edge Functions | No |
| 9 | `20261030160000_parametrizacion_oct_2026.sql` | SQL Editor | **Sí** |
| 10 | Frontend (`out/`) | donde se publique la app | — |

## 1 · Secreto de la URL

```sql
select vault.create_secret('https://laiiyfjxfvilupiccosf.supabase.co', 'gyp_functions_url');
```

`gyp_cron_key` ya existe: no se toca.

## 2 a 5 · Migraciones sin cifras

Pegar cada archivo tal cual, en ese orden. El 3 crea `proyeccion_config` con el
mes ya guardado (2026-10), no con el del calendario.

## 6 a 8 · Edge Functions

- `publicar-proyeccion` → pegar `supabase/functions/publicar-proyeccion/index.ts`.
- `corrida-programada` → pegar `supabase/dashboard/corrida-programada.ts` (bundle,
  ya incluye `_shared`). Regenerar con `npm run bundle:corrida` si cambia algo.
- `refrescar-proyeccion-fabric` → pegar `supabase/functions/refrescar-proyeccion-fabric/index.ts`.

Mantener la config que ya tengan (verify_jwt, secretos).

## 9 · Parametrización de octubre (C12) — mueve el P&L

Pegar completo. Guarda respaldo en `respaldo_regla_pre_c12`, aplica las 95
reglas y **verifica el estado final**; si no cuadra, lanza error y no cambia
nada. Lo esperado al final:

| método | total |
|---|---:|
| m_mediana | 29 |
| m_pct_venta | 20 |
| m_ultimo | 14 |
| m_venta | 13 |
| m_ratio_venta | 11 |
| m_promedio | 6 |
| m_derivada / m_pct_semineto | 1 / 1 |

Productivo ya tenía reglas editadas: los «29/14/11/9/6 cambios» del documento
no aplican aquí, pero el estado final es el mismo del documento. La query para
volver atrás está en el encabezado del archivo.

## 24-nov-2026 · Reglas condicionales: la columna `condicion` (migración)

**Va antes que todo lo del 3-dic.** En el SQL Editor de productivo, correr completo
`20261124130000_regla_condicional.sql`. Agrega `proyeccion_regla.condicion` (jsonb,
nula), un `check` y reemplaza `clonar_reglas` para que el mes nuevo copie la
condición. No mueve cifras y se puede correr dos veces.

> Esta sección faltaba: hasta el 7-dic, esta guía solo decía «sin migración» (lo del
> 3-dic) y omitía la columna del 24-nov.

## 3-dic-2026 · Reglas condicionales «solo en el causado»

Sin migración **adicional** (requiere la del 24-nov, arriba). Solo hay que volver a pegar `supabase/dashboard/corrida-programada.ts`
en la Edge Function `corrida-programada` (Dashboard → Edge Functions), junto con el
despliegue del frontend y **antes** de que Control guarde condiciones nuevas. La
función vieja no conoce «la misma forma de arriba» (`igual_regla1`): esa cuenta
saldría en **0** en lo publicado. Detalle en `17-reglas-condicionales-24-nov-2026.md`.

## 11-dic-2026 · Venta del SIM, Venta Proyectada SIM/Mayor, métodos por piezas y homologación de centros de costo

Cuatro migraciones, cada una en su propia transacción y ya probadas en QA (el rollback
de la homologación también se ejecutó y se reaplicó). Todo sale del commit `3781c69`.
Antes de empezar, las comprobaciones de solo lectura del paso 0 de `PROXIMO-PASE.md`.
En orden:

1. `20261204141429_venta_proyectada_sim.sql`: agrega 3 columnas a
   `proyeccion_parametro`. No mueve cifras.
2. `20261211151421_centro_costo_homologacion.sql` y después, en otra corrida,
   `supabase/paquetes/20261211151421_centro_costo_homologacion/carga_inicial.sql`.
   La carga crea los centros que faltan y **no cambia** el catálogo ni los centros
   que ya existen. Si algo no cuadra, aborta sola.
3. `20261211201641_fuente_venta_proyectada.sql`: agrega `proyeccion_config.fuente_venta`
   (`'sim'` por defecto; Control puede elegir `'mayor'` en Parámetros). No mueve cifras.
4. `20261211205615_metodos_por_piezas.sql`: agrega `proyeccion_metodo.pasos` y el
   método `proporcion_venta_mes` a la restricción. **Antes**, correr la consulta 0 de su
   `verificacion.sql`: si productivo ya tiene reglas con fórmula propia, avisar a Eric
   antes de seguir (pueden cambiar de turno o de causado). No mueve cifras.
5. **Puerta:** esperar a que el notebook de Fabric escriba la venta del SIM (consulta 2
   del `verificacion.sql` de `20261204141429`: las 5 empresas con valor, Prisma en
   NULL). Con las columnas vacías, la función y el front nuevos publican la Venta en
   **0**.
6. Respaldar el código actual y volver a pegar `supabase/dashboard/corrida-programada.ts`
   (de `3781c69`) en la Edge Function `corrida-programada`.
7. Publicar el frontend generado desde `3781c69`.

Cada paquete trae su rollback, su verificación y su bitácora de QA en
`supabase/paquetes/`. El paso a paso completo está en
[`docs/pases-productivo/PROXIMO-PASE.md`](../../docs/pases-productivo/PROXIMO-PASE.md).

## Comprobaciones (las hace Claude con la anon key)

- `proyeccion_config` → una fila, `periodo_trabajo = 2026-10`.
- `proyeccion_tick` → ticks nuevos sin «Falta el secreto…».
- `/rest/v1/` lista `rpc/publicar_proyeccion_dos_escenarios` y `rpc/clonar_reglas`.
- `proyeccion_regla?periodo=eq.2026-10` → totales de la tabla del paso 9.
