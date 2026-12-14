# Bitácora de QA · 20261204141429_venta_proyectada_sim

Lo que se ejecutó en **Supabase QA** (`lhswzvjeuegmnonbemza`), literal y en orden.
Jean repite en productivo **exactamente** lo que figura aquí, en el mismo orden.
Una operación que no está aquí no se hizo.

| # | Fecha y hora (UTC) | Tipo | Qué | Resultado |
|---|---|---|---|---|
| 0 | 2026-12-04 | lectura | Comprobación del acceso: con la clave secreta de QA se leen y escriben datos por la API REST. No hay RPC de SQL ni token para DDL | sin cambios |
| 1 | 2026-12-11 11:50 | lectura | Token personal limitado a QA (Project settings lectura, Database y Edge Functions lectura/escritura, 7 días). Políticas, grants y respaldo de la función | productivo vedado (403) |
| 2 | 2026-12-11 11:56:54 | DDL | Migración `20261204141429_venta_proyectada_sim.sql`, literal | 3 columnas creadas |
| 3 | 2026-12-11 11:59:26 | despliegue | `corrida-programada` con el bundle de la rama | versión 9 → 10, ACTIVE |
| 4 | 2026-12-11 11:59:52 | datos | Venta del SIM de diciembre (corte 2026-12-10) en 5 empresas | 5 filas actualizadas |
| 5 | 2026-12-11 12:01:45 | corrida | Corrida manual con la v10 (`{"manual": true}`) → publica diciembre | venta = SIM (dif 0,00 ×5); causado sin cambios (0 de 95) |
| 6 | 2026-12-11 12:02:30 | datos + corrida | Prueba de fallas: Mundial con SIM NULL y Beval con corte 2026-12-05 | Mundial en 0 con aviso; Beval conserva la venta con aviso de atrasada |
| 7 | 2026-12-11 12:02:51 | datos + corrida | Restaurar los valores reales y volver a publicar | dif 0,00 ×5 |

---

## 0 · Comprobación del acceso (solo lectura)

- **Qué devuelve `GET /rest/v1/`** (OpenAPI) con la clave secreta de QA: 40 tablas o vistas y 9 RPC. Ninguna RPC ejecuta SQL.
- **Columnas de `proyeccion_parametro` antes del cambio:** `id, periodo, empresa, dias_habiles_mes, dias_transcurridos, factor_correccion, tasa_local, corte, created_at, updated_at`.
- **Reglas de Ventas del periodo:** una por empresa, todas con `m_venta`.
  - `4.1.1.01.2.001`: Beval, Febeca, Sillaca.
  - `4-01-01-01-00`: Cofersa.
  - `4-1-35-06-01`: Mundial.
- **Mes de trabajo del aplicativo QA:** `2026-11`. Última publicación en `v_proyeccion_final`: `2026-12-04T10:50:04Z`.

## 1 · Token y lecturas previas (solo lectura)
- **Hora:** 2026-12-11 11:50 UTC.
- **Token:** personal, `claude-qa-gyp`, con *Resource access* limitado a `GYP Mayoreo QA` y vencimiento a 7 días.
  - Permisos: Project settings (lectura), Database (lectura/escritura) y Edge Functions (lectura/escritura).
  - `GET /v1/projects/laiiyfjxfvilupiccosf` (productivo) → **403**. `GET /v1/projects/lhswzvjeuegmnonbemza` → `GYP Mayoreo QA`, `ACTIVE_HEALTHY`.
- **RLS en QA:**
  - `proyeccion_parametro`: **sin RLS** (`relrowsecurity = false`). Grants completos para `anon`, `authenticated` y `service_role`. La migración no toca políticas.
  - `centros_costos`: RLS activo con solo dos políticas: `SELECT` público e `INSERT` a `authenticated`. No tiene `UPDATE` ni `DELETE`. No tiene índice único fuera de la PK.
- **Respaldo de la función antes del despliegue:** `corrida-programada` **v9**, ACTIVE, `verify_jwt=true`, desplegada el 2026-10-31. Se guardó como eszip de 654.858 bytes (fuera del repo).

## 2 · Migración
- **Hora:** inicio 2026-12-11 11:56:54 UTC.
- **Tipo:** DDL, por `POST /v1/projects/lhswzvjeuegmnonbemza/database/query`.
- **SQL:** el archivo `supabase/migrations/20261204141429_venta_proyectada_sim.sql` completo y sin cambios, en una transacción.
- **Respuesta:** `201 []`.
- **Rollback:** `rollback.sql` de este paquete.
- **Verificación 1** (11:59:03): 3 filas. `venta_proyectada_sim` es `numeric`, `venta_sim_actualizada` es `timestamp with time zone` y `venta_sim_corte` es `date`.
- **Verificación 2:** las 6 empresas de 2026-12 con días, factor, tasa y corte (2026-12-10) intactos; columnas nuevas en NULL.

## 3 · Despliegue de `corrida-programada`
- **Hora:** 2026-12-11 11:59:26 UTC.
- **Archivo:** `supabase/dashboard/corrida-programada.ts`, el mismo bundle que Jean pega en el editor de la función. Rama `feature/venta-sim-y-homologacion-cc`, regenerado con `npm run bundle:corrida`. SHA-256 `496bfd63a39a600edaacde8a4d075d93cd7eb08c450be5f11c5b64061190affd`.
- **Comando:** `POST /v1/projects/lhswzvjeuegmnonbemza/functions/deploy?slug=corrida-programada`, con metadata `{"name":"corrida-programada","entrypoint_path":"index.ts","verify_jwt":true}`.
- **Resultado:** versión **10**, ACTIVE, `verify_jwt=true`.
- **Ojo:** la v9 de QA era anterior a las reglas condicionales. Desde la v10, QA corre lo mismo que `main` más la venta del SIM.
- **Rollback:** volver a desplegar la v9 desde el respaldo, o pegar el bundle de `main` (`1f1eb5d`).

## 4 · Venta del SIM de diciembre (datos de prueba)
- **Hora:** 2026-12-11 11:59:52 UTC.
- **Tipo:** datos. Los escribió `herramientas/venta_sim_a_supabase.py --periodo 2026-12 --escribir` con PATCH por REST.
- **Lectura del SIM**, solo lectura en Fabric Gold:
  ```sql
  SELECT Empresa, CAST(SUM(Ventas_DolarProyectado) AS decimal(18,2)) AS venta_proy, CONVERT(char(10), MAX(Fecha), 120) AS corte FROM SIM.ventas WHERE Mes = '2026-12-01' GROUP BY Empresa
  ```
- **SQL equivalente:**
  ```sql
  UPDATE public.proyeccion_parametro SET venta_proyectada_sim = 1475845.38, venta_sim_corte = '2026-12-10', venta_sim_actualizada = now() WHERE periodo = '2026-12' AND empresa = 'Beval';
  UPDATE public.proyeccion_parametro SET venta_proyectada_sim = 8023620.37, venta_sim_corte = '2026-12-10', venta_sim_actualizada = now() WHERE periodo = '2026-12' AND empresa = 'Febeca';
  UPDATE public.proyeccion_parametro SET venta_proyectada_sim = 1412413.05, venta_sim_corte = '2026-12-10', venta_sim_actualizada = now() WHERE periodo = '2026-12' AND empresa = 'Sillaca';
  UPDATE public.proyeccion_parametro SET venta_proyectada_sim = 5781693.50, venta_sim_corte = '2026-12-10', venta_sim_actualizada = now() WHERE periodo = '2026-12' AND empresa = 'Cofersa';
  UPDATE public.proyeccion_parametro SET venta_proyectada_sim = 924889.57, venta_sim_corte = '2026-12-10', venta_sim_actualizada = now() WHERE periodo = '2026-12' AND empresa = 'Mundial';
  ```
- **Resultado:** 1 fila actualizada por empresa. Prisma queda en NULL (no tiene venta en el SIM).
- **En productivo esto no se corre a mano:** lo escribe el notebook `Gold_a_Supabase_proyeccion` cada día.

## 5 · Corrida manual con la versión nueva
- **Hora:** 2026-12-11 12:01:45 UTC.
- **Antes:** foto de `v_proyeccion_final` publicada por la v9 a las 10:50 UTC (corte 2026-12-10), 95 + 95 filas.
- **Disparo:** el mismo mecanismo del cron (`pg_net` con los secretos `gyp_functions_url` y `gyp_cron_key` del Vault de QA). Cuerpo: `{"manual": true}`.
  ```sql
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'gyp_functions_url') || '/functions/v1/corrida-programada',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gyp_cron_key')),
    body := '{"manual": true}'::jsonb, timeout_milliseconds := 300000);
  ```
- **Respuesta:** `200`, `ejecutada: true`. El log dice "venta proyectada: SIM en Beval, Febeca, Sillaca, Cofersa, Mundial; en 0 (SIM vacío) en ninguna; aplicativo en ninguna." Publicó `{"1":95,"2":95}`.
- **Verificación 3:** `dif = 0.00` en las 5 empresas.
- **Contra la foto de la v9:**
  - mismas 190 llaves;
  - **escenario 2 (causado): 0 filas cambian**;
  - escenario 1: cambian 38 filas, que son la Venta de las 5 empresas y lo que depende de ella. Por ejemplo, Cofersa 4-01-01-01-00 pasa de −5.725.313,06 a −5.781.693,50 y su 4-02-25-00-00 de 87.998,06 a 88.864,63. También cambia la Colocación derivada de Prisma (6.1.1.20.1.001): de −242.383,35 a −243.241,99.

## 6 · Prueba de fallas del SIM
- **Hora:** 2026-12-11 12:02:30 UTC.
- **Datos de prueba:**
  ```sql
  update public.proyeccion_parametro set venta_proyectada_sim = null where periodo='2026-12' and empresa='Mundial';
  update public.proyeccion_parametro set venta_sim_corte = '2026-12-05' where periodo='2026-12' and empresa='Beval';
  ```
- **Corrida manual** (igual que en el 5). Log y `proyeccion_corrida.mensaje`:
  > venta proyectada: SIM en Beval, Febeca, Sillaca, Cofersa; en 0 (SIM vacío) en Mundial; aplicativo en ninguna. Sin ninguna venta proyectada del SIM este mes para Mundial: su venta proyectada va en 0 (y lo que depende de la venta también). Venta del SIM atrasada (nuestro corte es 2026-12-10): se usa la última venta buena del SIM en Beval (al 2026-12-05). Revisar el flujo de ventas del SIM y actualizar cuando se corrija.
- **Publicado:**
  - Mundial 4-1-35-06-01 = 0; sus dependientes 5-1-15-05-00 y 5-2-35-50-00 = 0.
  - Beval 4.1.1.01.2.001 = −1.475.845,38: se conservó.

## 7 · Restaurar
- **Hora:** 2026-12-11 12:02:51 UTC.
  ```sql
  update public.proyeccion_parametro set venta_proyectada_sim = 924889.57 where periodo='2026-12' and empresa='Mundial';
  update public.proyeccion_parametro set venta_sim_corte = '2026-12-10' where periodo='2026-12' and empresa='Beval';
  ```
- **Corrida manual:** "SIM en Beval, Febeca, Sillaca, Cofersa, Mundial". Verificación 3: `dif = 0.00` ×5.

## Hallazgo fuera del paquete (no se tocó)
`public.proyeccion_disparar_corrida()` de QA tiene fija la URL de **productivo** (`https://laiiyfjxfvilupiccosf.supabase.co/functions/v1/corrida-programada`). Hoy no se usa:
- el cron de QA llama por `gyp_functions_url`, que sí apunta a QA;
- el último tick de esa función es del 2026-10-30, con 600 errores entre el 28 y el 30 de octubre.

Hay que corregirla en QA para que lea `gyp_functions_url`. Es otra tarea.

<!-- Las entradas siguientes se agregan al ejecutar cada paso:
## N · <título>
- Hora:
- Tipo: DDL / despliegue / datos
- SQL o comando (literal):
- Rollback:
- Verificación y salida:
-->
