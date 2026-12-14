# Bitácora QA · 20261211201641_fuente_venta_proyectada

Proyecto QA `lhswzvjeuegmnonbemza`. Productivo no se tocó. Horas en UTC.
Operaciones por la Management API con el token personal limitado a QA (el mismo del paquete `20261204141429_venta_proyectada_sim`).

| # | Hora (UTC) | Tipo | Qué | Resultado |
|---|---|---|---|---|
| 1 | 2026-12-11 20:30:41 | DDL | Migración `20261211201641_fuente_venta_proyectada.sql` completa, en transacción | `201 []` |
| 2 | 20:30:45 | lectura | `verificacion.sql` | 3 consultas, 1 fila cada una, `fuente_venta = sim` |
| 3 | 20:31:19 | despliegue | `corrida-programada` v10 → **v11** | ACTIVE, `verify_jwt=true` |
| 4 | 20:31:45 | dato (pantalla) | Parámetros → Venta Proyectada → **Mayor** | `fuente_venta = mayor` |
| 5 | 20:32:03 | corrida | Corrida manual en modo Mayor (cálculo 135, publicación 136) | 95 + 95 filas |
| 6 | 20:34:19 | dato (pantalla) | Parámetros → Venta Proyectada → **SIM** | `fuente_venta = sim` |
| 7 | 20:34:28 | corrida | Corrida manual en modo SIM (cálculo 137, publicación 138) | 95 + 95 filas, 0 diferencias con la foto |

## 1 · Antes
`select * from public.proyeccion_config` → `id 1 · periodo_trabajo 2026-12 · rev 38`. La tabla no tiene RLS (`relrowsecurity = false`) ni políticas: la pantalla ya la actualiza para el mes de trabajo.

## 2 · Migración y verificación
- SQL: `supabase/migrations/20261211201641_fuente_venta_proyectada.sql`, el archivo completo, sin cambios.
- Verificación 1: `fuente_venta | text | NO | 'sim'::text`.
- Verificación 2: `proyeccion_config_fuente_venta_chk | CHECK ((fuente_venta = ANY (ARRAY['sim'::text, 'mayor'::text])))`.
- Verificación 3: `1 | 2026-12 | 38 | sim`. El mes de trabajo no cambió.

## 3 · Despliegue de `corrida-programada`
- Respaldo previo: la v10 (la de la venta del SIM) descargada como eszip de 515.210 bytes, fuera del repo.
- Archivo: `supabase/dashboard/corrida-programada.ts`, regenerado con `npm run bundle:corrida` en la rama `feature/venta-sim-y-homologacion-cc`. Se desplegó con finales de línea CRLF: 64.998 bytes, SHA-256 `1ed9ca196886c95c846385c8b7ae62ae6def4f6c174384f6af1ac3d6b2ae60c3`. Es el mismo contenido que el archivo con LF que queda en Git: 63.227 bytes, SHA-256 `57e9649c44ae4d8baf734784683723670433c4c50ff16ef2effb910920222a92`.
- Comando: `POST /v1/projects/lhswzvjeuegmnonbemza/functions/deploy?slug=corrida-programada`, metadata `{"name":"corrida-programada","entrypoint_path":"index.ts","verify_jwt":true}`.
- Rollback: volver a desplegar la v10 desde el respaldo, o pegar el bundle del commit anterior.

## 4 · Prueba de punta a punta
Foto previa de `v_proyeccion_final` (2026-12, modo SIM): 190 llaves (escenario, empresa, Combinada).

**Pantalla (front local de la rama contra QA):**

| | SIM | Mayor |
|---|---|---|
| Venta proyectada Beval / Febeca / Sillaca / Cofersa / Mundial | 1.475.845 / 8.023.620 / 1.412.413 / 5.781.694 / 924.890 | 1.475.725 / 8.024.199 / 1.468.081 / 5.725.313 / 959.909 |
| Ingresos · Renta Bruta · Semi Neto, **Proyectado** | 17.861.704 · 4.992.541 · 369.755 | 17.896.245 · 5.026.911 · 393.848 |
| Ingresos · Renta Bruta · Semi Neto, **Causado** | 6.307.554 · 1.762.549 · 87.477 | 6.307.554 · 1.762.549 · 87.477 |

Al recargar la página, la elección guardada se mantiene (insignia «Venta: Mayor»).

**Corrida en modo Mayor (135/136):**
- Mensaje: `venta proyectada: Mayor (elegida en Parámetros) en Beval, Febeca, Sillaca, Cofersa, Mundial.`
- Contra la foto en SIM: Causado (escenario 2) **0 filas distintas**; Proyectado 38 de 95 filas distintas (las que dependen de la venta).
- Ventas del Proyectado = lo que mostraba la pantalla (Beval −1.475.724,67; Febeca −8.024.198,88; Sillaca −1.468.080,91; Cofersa −5.725.313,06; Mundial −959.908,90). Merma = % de la regla × esa venta (p. ej. Beval 0,005 × 1.475.724,67 = 7.378,62).

**Corrida de vuelta en SIM (137/138):**
- Mensaje: `venta proyectada: SIM en Beval, Febeca, Sillaca, Cofersa, Mundial; en 0 (SIM vacío) en ninguna; aplicativo en ninguna.`
- Contra la foto: **0 filas distintas**. QA quedó como estaba, en SIM.
