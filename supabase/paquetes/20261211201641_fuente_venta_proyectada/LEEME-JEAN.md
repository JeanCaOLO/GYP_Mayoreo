# 20261211201641_fuente_venta_proyectada

> Para **Jean**, que aplica en productivo. Lo que se corrió en QA, literal y en orden, está en [`BITACORA-QA.md`](BITACORA-QA.md).

## Qué
Agrega `proyeccion_config.fuente_venta` (`'sim'` o `'mayor'`, default `'sim'`) con una restricción `check`. No toca datos, vistas ni políticas (`proyeccion_config` no tiene RLS).

## Por qué
Control quiere elegir, en Proyección GyP → Parámetros, de dónde sale la venta del escenario **Proyectado**:
- **SIM**: la venta proyectada del SIM (lo que trae la migración `20261204141429_venta_proyectada_sim`);
- **Mayor**: la fórmula del aplicativo sobre el mayor, como antes del SIM.

Todo lo que depende de la venta se recalcula sobre la elegida. El **Causado** no cambia. La elección se guarda aquí para que la pantalla y la corrida de las 06:50 usen la misma.

## Orden
1. Requisito: la migración `20261204141429_venta_proyectada_sim` (columnas del SIM en `proyeccion_parametro`).
2. Aplicar `supabase/migrations/20261211201641_fuente_venta_proyectada.sql` en el SQL editor.
3. Correr `verificacion.sql` y comparar con lo esperado.
4. Pegar el bundle de `corrida-programada` del mismo commit (lee la elección) y publicar el front del mismo commit.

**Estado en QA:** aplicada el 2026-12-11 20:30 UTC, verificada, `corrida-programada` v11 desplegada y probada en los dos modos (Mayor y vuelta a SIM). Detalle en `BITACORA-QA.md`.

## Cómo comprobarlo
- `verificacion.sql`: 1 fila por consulta, `fuente_venta = sim`.
- En el aplicativo: Proyección GyP → Parámetros → «Venta Proyectada» con **SIM** marcado; la insignia de la cabecera dice «Venta: SIM».
- Al elegir **Mayor**: la insignia dice «Venta: Mayor», el proyectado vuelve a la fórmula y la siguiente corrida deja en `proyeccion_corrida.mensaje` «venta proyectada: Mayor (elegida en Parámetros)…».

## Si algo sale mal
Correr `rollback.sql`. Sin la columna, la pantalla y la corrida usan el SIM y el selector se ve bloqueado. No se pierde nada más que la elección.
