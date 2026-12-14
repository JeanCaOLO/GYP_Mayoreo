# 20261204141429_venta_proyectada_sim

> Para **Jean**, que aplica en productivo. El archivo conserva el nombre
> `LEEME-YAM.md` porque así lo exige el revisor de paquetes.
> Todo lo que se corrió en QA, literal y en orden, está en [`BITACORA-QA.md`](BITACORA-QA.md).

## Qué
Se agregan tres columnas a `public.proyeccion_parametro`:

- `venta_proyectada_sim numeric`
- `venta_sim_corte date`
- `venta_sim_actualizada timestamptz`

Las tres son nulas por defecto. No se cambia ninguna otra tabla, vista ni política.

## Por qué
La venta proyectada que publicamos no coincidía con la del SIM. La fórmula es la misma; lo que difiere es la venta operativa de base.

Desde este cambio, la venta del escenario **Proyectado** es la del SIM (`Gold.SIM.ventas.Ventas_DolarProyectado`). Fabric la escribe en estas columnas, y el aplicativo recalcula sobre ella todo lo que depende de la venta: Merma %, % sobre venta, `ratio_venta` y Semi Neto. Después publica `v_proyeccion_final` como siempre.

El **Causado** no cambia. Tarea: TASK-2026-12-04-013.

**Si un día el SIM falla** (venta vacía o en 0), el notebook no sobrescribe: queda la última venta buena del mes, el resto se recalcula con los datos de hoy y el aplicativo avisa que la venta del SIM está atrasada.

**Si el mes todavía no tiene ninguna venta buena**, la columna queda en NULL y la venta proyectada se publica en **0**, igual que lo que depende de ella. No se calcula nuestra fórmula. Ambas son decisiones de negocio del 4-dic-2026.

Antes de la migración, cuando la columna todavía no existe, se sigue usando la fórmula de siempre.

## Orden en productivo
1. Aplicar `supabase/migrations/20261204141429_venta_proyectada_sim.sql` en el SQL editor.
2. Correr la consulta 1 de `verificacion.sql`: tienen que salir 3 filas.
3. Volver a desplegar la edge function **`corrida-programada`**.
   - Pegar `supabase/dashboard/corrida-programada.ts` en el editor de la función, igual que en `APLICAR-EN-PRODUCTIVO.md`.
   - Ese bundle ya fue regenerado con `npm run bundle:corrida` y trae el motor con la venta del SIM.
   - Si no se redespliega, la corrida de las 06:50 calcula con la venta vieja y la pantalla con la del SIM: se publicaría algo distinto de lo que se ve.
4. Desplegar el front, con el mismo commit.
5. Importar en Fabric el notebook `Gold_a_Supabase_proyeccion`, que ya escribe las tres columnas. Lo hace el equipo de Fabric.
6. Tras la próxima corrida y publicación, correr la consulta 3 de `verificacion.sql`.

Los pasos 3 a 5 son **seguros en cualquier orden**. El código lee `select('*')` y, sin las columnas o sin dato, usa la fórmula de siempre. El notebook revisa si las columnas existen antes de escribirlas.

**Excepción: columnas que existen pero están vacías.** Entre el paso 1 y la primera escritura del notebook, `venta_proyectada_sim` está en NULL y la función y el front nuevos publican la **Venta en 0** (y en 0 lo que depende de ella). Lo mismo para un mes que el notebook no escribió (p. ej. republicar un mes pasado). Por eso: aplicar el paso 1, esperar la siguiente corrida diaria de Fabric, confirmar con la consulta 2 que las 5 empresas tienen valor (Prisma va en NULL) y **después** los pasos 3 y 4. Mientras tanto, nadie publica desde la pantalla.

**Estado en QA:** aplicado el 2026-12-11. Incluye la migración, el bundle desplegado (v10), la corrida manual con venta = SIM (diferencia 0,00) y el causado sin cambios. También se probaron el SIM vacío y el SIM atrasado. Detalle en [`BITACORA-QA.md`](BITACORA-QA.md).

## Cómo comprobarlo
- **Consulta 1:** 3 filas, con los tipos `numeric`, `timestamp with time zone` y `date`.
- **Consulta 2:** las 6 empresas del mes con sus días, factor y tasa intactos.
- **Consulta 3:** `dif` cercana a 0 (menos de 1 USD) en Beval, Febeca, Sillaca, Cofersa y Mundial.
- **En el aplicativo:** la cabecera muestra «Venta: SIM». Si el SIM vino vacío en alguna empresa, la insignia sale en ámbar («Beval en 0») y la confirmación de publicar lo avisa.
- **En `proyeccion_corrida`:** el paso `calculo` dice en `mensaje` qué empresas usaron la venta del SIM.

## Si algo sale mal
Correr `rollback.sql`. Se quitan las tres columnas y el aplicativo vuelve solo a la fórmula de venta propia, sin desplegar nada. Se pierde únicamente el dato de la venta del SIM guardado.
