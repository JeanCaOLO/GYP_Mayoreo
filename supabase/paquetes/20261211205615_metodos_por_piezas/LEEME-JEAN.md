# 20261211205615_metodos_por_piezas

> Para **Jean**, que aplica en productivo. Lo que se corrió en QA, literal y en orden, está en [`BITACORA-QA.md`](BITACORA-QA.md).

## Qué
- `proyeccion_metodo.pasos` (`jsonb`, NULL por defecto): las piezas de un método del sistema cuando Control lo edita en «Mis fórmulas».
- La restricción `proyeccion_metodo_operacion_check` admite una operación más: `proporcion_venta_mes` (método de fábrica nuevo «Proporción de la venta en el mes», `m_venta_mes`).

No toca datos, vistas ni políticas. Sin `pasos`, cada método calcula exactamente como antes.

## Por qué
Control quiere poder cambiar las fórmulas (por ejemplo, la «Fórmula de venta») desde el aplicativo, sin que se toque el código. Ahora cada método del sistema se abre en «Mis fórmulas» con las piezas que dan su mismo número y se puede editar; la pantalla, la publicación y la corrida programada usan esas piezas. «Volver a la de fábrica» deja `pasos` en NULL.

El método nuevo «Proporción de la venta en el mes» (lo registrado ÷ la venta registrada × la venta proyectada) sirve para que Costo de Ventas y Fletes sigan a la venta elegida (SIM o Mayor) sin mover el margen. Nadie lo usa hasta que Control se lo asigne a una regla.

Además, la corrida programada ahora lee las fórmulas propias (`proyeccion_formula`) y el `formula_id` de cada regla. Antes una regla con fórmula propia salía en 0 a las 06:50 (hoy ninguna regla usa fórmulas).

## Antes de aplicar
Correr la consulta 0 de `verificacion.sql`. En QA dio `0 | 0`. Si `reglas_con_formula` es mayor que 0, avisar: esas reglas pueden cambiar de número, porque ahora el turno de una fórmula sale de sus piezas (antes iba siempre en el turno 4) y lo registrado en el mes ya no se prorratea en el Causado. Los métodos de fábrica no cambian.

## Orden
1. Requisitos: `20261204141429_venta_proyectada_sim` y `20261211201641_fuente_venta_proyectada`.
2. Aplicar `supabase/migrations/20261211205615_metodos_por_piezas.sql` en el SQL editor.
3. Correr `verificacion.sql` y comparar con lo esperado.
4. Pegar el bundle de `corrida-programada` del mismo commit y publicar el front del mismo commit.

**Estado en QA:** aplicada el 2026-12-11 21:04 UTC, verificada, `corrida-programada` v12 desplegada. Probado: fórmula de venta editada desde la pantalla y publicada por la corrida, el método nuevo en modo Mayor y SIM, y la vuelta a la de fábrica (0 diferencias con la foto). Detalle en `BITACORA-QA.md`.

## Cómo comprobarlo
- `verificacion.sql`: la columna, la restricción con `proporcion_venta_mes` y todos los métodos con `editado = false`.
- La siguiente corrida publica lo mismo que la anterior (ningún método tiene piezas todavía).
- En el aplicativo: Proyección GyP → Mis fórmulas → Métodos del sistema → «Fórmula de venta» → Editar muestra tres piezas y la prueba sobre una regla de Ventas da el mismo número que hoy.

## Si algo sale mal
Correr `rollback.sql`. Aborta con un mensaje si algún método usa la operación nueva: antes hay que cambiarles el método a esas reglas y borrar la fila `m_venta_mes`. Las piezas guardadas se pierden y los métodos vuelven a la de fábrica.
