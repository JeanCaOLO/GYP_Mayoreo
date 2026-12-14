# Reglas condicionales — 24-nov-2026

Pedido de Control: que una regla del módulo de proyecciones pueda decidir entre
dos formas de estimar según un monto. **Si se cumple la condición, regla 1; si
no, regla 2.**

| # | Pieza | Estado |
|---|---|---|
| 1 | Motor: resolución de la condición en los dos escenarios | listo, con pruebas |
| 2 | Pantalla: bloque «Regla condicional» en el panel de la regla | listo, **sin probar en el navegador** |
| 3 | Lectura y escritura en Supabase, corrida programada, Excel | listo |
| 4 | Columna `proyeccion_regla.condicion` en QA | **falta aplicar** (Paso 6 de `APLICAR-EN-QA.md`) |

> **26-nov-2026 · Cascada de N reglas.** La condición dejó de ser de dos ramas.
> Ahora es «si A → regla 1; si no, si B → regla 2; si no, si C → regla 3; … si
> no se cumple ninguna → la última». Ver [§ Cascada](#cascada-26-nov-2026). Lo
> de abajo sigue valiendo: una condición de dos ramas es una cascada sin
> escalones intermedios.

---

## Cómo se usa

En **Reglas**, abrir la regla → marcar **«Regla condicional»** (cifras de
ejemplo):

```
Si [lo que trae la cuenta al corte ▾] [es mayor que ▾] [  50000 ]  ☐ sin signo
Se cumple    → regla 1: El promedio (lo elegido arriba)
No se cumple → regla 2: [Un monto fijo ▾] [Monto 12000] [Cómo se causa ▾]
Hoy: acumulado 61.200 · regla 1 proyectado 74.414 · regla 1 causado 16.803 → va la regla 1
```

La regla 1 es la regla tal como está configurada arriba (método, valor, meses y
causado). La regla 2 se arma dentro del bloque.

### Qué se puede mirar

| Sujeto | Qué es |
|---|---|
| Lo que trae la cuenta al corte | el acumulado real del mes en curso (`acum` de la regla) |
| Lo que da la regla 1 en el proyectado | el monto de la regla 1 en el escenario proyectado |
| Lo que da la regla 1 en el causado | el monto de la regla 1 en el escenario causado |

Operadores: mayor, mayor o igual, menor, menor o igual, igual, distinto, **entre**
y **fuera de** (los dos últimos con dos límites, en cualquier orden, incluidos).

### Los signos

Se compara con el **signo crudo**, el mismo que muestra la pestaña Reglas. Los
ingresos vienen negativos: «venta mayor que 1.000.000» en crudo es
`< −1.000.000`. Para no tener que pensarlo existe **«sin signo»**, que compara
`|monto|`.

---

## Cómo lo calcula el motor

En `calcularEscenarios` (engine.ts), con la lógica en `condicion.ts`:

1. Se corren los dos escenarios con **todas** las reglas en su regla 1.
2. Cada regla condicional decide su rama con esos montos y su acumulado.
3. Se corren los dos escenarios otra vez, cada regla con la rama elegida.

**La rama se decide una vez y vale para los dos escenarios.** Si cada escenario
decidiera por su cuenta, el proyectado de una cuenta podría salir de la regla 1 y
su causado de la regla 2, y ese par no lo explica nadie.

La regla 2 **arrastra** como cualquier regla: si cambia Ventas, cambian los
«% de la venta» de la empresa; si cambia un gasto, cambia el Semi Neto.

**Sin ninguna regla condicional no hay pasada extra**: el motor hace exactamente
las dos llamadas de antes y el oráculo de 190 casos no se mueve (el snapshot
sigue igual).

### Dónde se ve qué rama salió

- **Tabla de reglas**: etiqueta `condicional` bajo «Cómo se estima», con la rama.
- **«¿Por qué este número?»**: primera línea «Condición», con el monto comparado;
  el resto de la traza explica la rama que se aplicó, no la regla 1.
- **Resultado y Comparar**: muestran el método de la rama aplicada.
- **Excel de reglas**: dos columnas nuevas al final, `Condicion` (la frase
  completa) y `Regla aplicada`. Las columnas de método y valor siguen siendo las
  de la regla 1.

---

## Archivos

| Archivo | Qué |
|---|---|
| `src/pages/proyeccion-gyp/condicion.ts` | tipos, comparación, lectura segura del jsonb, validación, resolución en dos pasadas, frases |
| `src/pages/proyeccion-gyp/condicion.test.ts` | 14 pruebas contra el motor real y la foto del 7-oct |
| `src/pages/proyeccion-gyp/engine.ts` | `Regla.condicion`; `calcularEscenarios` resuelve y devuelve `condiciones` |
| `src/pages/proyeccion-gyp/data.ts` | lee y escribe `condicion` |
| `src/pages/proyeccion-gyp/page.tsx` | arma, guarda y muestra; `reglasAplicadas` para las pestañas que explican |
| `components/PanelRegla.tsx` | el bloque «Regla condicional» |
| `components/PestanaReglas.tsx` | etiqueta en la tabla y línea en la traza |
| `components/exportarReglas.ts` (+ prueba) | columnas `Condicion` y `Regla aplicada` |
| `supabase/functions/_shared/cargarInsumos.ts`, `motor.ts` | la corrida programada lee la condición |
| `supabase/dashboard/corrida-programada.ts` | bundle regenerado (`npm run bundle:corrida`) |
| `supabase/migrations/20261124130000_regla_condicional.sql` | columna + `clonar_reglas` que la copia |

---

## Decisiones y por qué

**La condición solo viaja a la base si la regla es o fue condicional.** Si
`efectivos()` la mandara siempre, mientras la columna no exista **todo** guardado
de reglas fallaría. Así, antes de la migración solo falla guardar una
condicional.

**La regla 2 no puede ser una fórmula de «Mis fórmulas».** La corrida programada
no lee `proyeccion_formula` (tampoco lee `formula_id`; ver más abajo): allí la
regla 2 no encontraría su método y la cuenta saldría en 0 sin error. La pantalla
no las ofrece y la validación lo bloquea.

**El método de la regla 2 se sube a `proyeccion_metodo` al guardar**, igual que
el de la regla 1, porque la corrida programada solo conoce los métodos de la base.

**jsonb y no columnas.** La condición y su regla 2 se leen y escriben juntas. El
`check` de la base solo impide un valor que no sea objeto; la forma la valida
`normalizarCondicion`, y una condición rota se trata como «sin condición».

---

## Límites conocidos

1. **Condicionales encadenadas.** Si la regla 1 de una condicional lee a otra
   condicional (un % de un concepto que también es condicional) y la condición
   mira el proyectado o el causado, la pasada 1 usa la regla 1 de la otra, no su
   rama final. No itera hasta estabilizar. Con reglas encadenadas conviene mirar
   el acumulado, que no depende de nadie.
2. **Una regla «solo proyectado» que mire su causado** compara contra 0, porque
   en el causado no participa. La línea «Hoy» del panel lo muestra.
3. **Reglas por cuenta (`nivel = 'cuenta'`).** El «resto» del concepto se calcula
   con la operación de la regla 1 del concepto. Si la regla 2 usa otra operación
   con distinta necesidad de historia, el resto no se recalcula para ella.

## Hallazgo fuera de alcance

`cargarInsumos.ts` (corrida programada) **no lee `formula_id`**, y `data.ts` sí
(C9). Una regla con fórmula propia asignada publica distinto a mano que en la
corrida programada. No se tocó: es anterior a este cambio.

---

## Compuertas

Comparadas contra `scripts/compuertas.baseline.json` (fijado 12-nov-2026):

| Compuerta | Baseline | Ahora |
|---|---|---|
| `npm test` | 118 + 4 pendientes | **156 + 4** (141 de antes + 14 condicionales + 1 del Excel) |
| `npm run type-check` | 18 errores | **18**, ninguno en archivos de este cambio |
| `npm run lint` | 17 avisos | **17** |
| `npm run build` | — | compila |
| `npm run bundle:corrida` | — | regenerado, incluye la resolución |

**No ejecutado:** la pantalla no se levantó en el navegador, y no se guardó una
regla condicional contra QA porque la columna todavía no existe.


---

## Cascada (26-nov-2026)

Pedido de Control: no solo regla 1 o regla 2, sino **regla 1, 2, 3… las que
hagan falta**, cada una con su propia condición.

```
Regla 1 · Si [el acumulado ▾] [es mayor que ▾] [100000]      → El promedio (lo de arriba)
Regla 2 · Si no, si [el acumulado ▾] [es mayor que ▾] [50000] → [Lo típico ▾] [6 meses]   Quitar
Regla 3 · Si no, si [el acumulado ▾] [está entre ▾] [1] y [50000] → [Un monto fijo ▾] [12000]  Quitar
          [+ Agregar otra condición (regla 4)]
Regla 4 · Si no se cumple ninguna → [Igual que el mes pasado ▾]
Hoy: acumulado 61.200 · … → va la regla 2
```

- Se revisan **en orden** y se aplica la **primera** que se cumple. Si se
  cumplen varias, gana la de número más bajo.
- Cada escalón elige su monto (acumulado, proyectado o causado **de la regla
  1**), su operador, su límite, «sin signo», y su forma de estimar con su
  causado. Todas miran los mismos tres montos de la regla 1: la condición de la
  regla 3 no mira lo que daría la regla 2.
- El escalón nuevo copia qué mira y cómo compara el anterior, con el límite
  vacío: lo habitual es escalonar el mismo monto.
- La rama ganadora se resalta en el panel, y la tabla dice «va la regla K de N».

### Forma guardada

Se agrega `ademas` (opcional) al mismo jsonb. **No hace falta otra migración**:
el `check` sigue pidiendo solo que sea objeto con `sino`.

```json
{ "sujeto": "acumulado", "operador": ">", "valor": 100000, "absoluto": false,
  "ademas": [
    { "sujeto": "acumulado", "operador": ">", "valor": 50000,
      "regla": { "metodo": "m_mediana", "valor": null, "n": 6 } }
  ],
  "sino": { "metodo": "m_ultimo", "valor": null, "n": null } }
```

Sin escalones, la pantalla **no escribe** `ademas`: la condición queda con la
forma de antes. Si un escalón guardado está roto, `normalizarCondicion` descarta
la condición entera, porque aplicar la cascada sin ese escalón daría otra regla
en silencio.

### Archivos de este paso

| Archivo | Qué |
|---|---|
| `condicion.ts` | `ademas`, `elegirRama`, `numeroDeRamas`, `alternativaDeRama`, `comparacionDeRama`, `metodoDeRama`; `rama` pasa de `1 \| 2` a número |
| `condicion.test.ts` | 10 pruebas nuevas de cascada |
| `components/PanelRegla.tsx` | la cascada en pantalla (`EditorComparacion`, `EditorAlternativa`, `EtiquetaRama`) |
| `components/PestanaReglas.tsx` | «va la regla K de N» en la tabla y en la traza |
| `components/exportarReglas.ts` | `Regla aplicada` = `Regla K` |
| `page.tsx` | sube a `proyeccion_metodo` el método de **cada** escalón |
| `supabase/dashboard/corrida-programada.ts` | bundle regenerado |
| `supabase/migrations/20261124130000_regla_condicional.sql` | solo comentarios: la forma nueva |

### Compuertas

| Compuerta | Baseline | Ahora |
|---|---|---|
| `npm test` | 118 + 4 | **166 + 4** (156 + 10 de cascada) |
| `npm run type-check` | 18 | **18**, ninguno en `proyeccion-gyp` |
| `npm run lint` | 17 | **17** |
| `npm run bundle:corrida` | — | regenerado, incluye `ademas` |

---

## Más montos y «comparar con otro monto» (2-dic-2026)

Pedido de Control: que la condición pueda mirar también el promedio pasado, el
mes pasado, el presupuesto y la venta de la empresa, y compararse contra **otro
monto**, no solo contra un número.

### Qué se puede mirar ahora

| Grupo | Sujeto | Monto |
|---|---|---|
| De esta cuenta | `acumulado`, `proyectado`, `causado` | como antes |
| | `promedio` | promedio de los últimos **N** meses (`meses`, por defecto 3). **El mismo cálculo que el método «promedio»** (`serie.ts`): hay una prueba que lo exige |
| | `ultimo` | el último mes con registro (el «mes pasado») |
| | `presupuesto` | el presupuesto del mes de la cuenta |
| De la empresa | `venta_acumulada` | la venta al corte: Σ acumulado de sus reglas de Ventas |
| | `venta_proyectada` | la venta de la regla 1 en el proyectado: el mismo número de los «% de la venta» |

### Comparar con otro monto

«Comparar con: [un número | otro monto]». Con otro monto el límite es
`factor × monto` — p. ej. «el acumulado es mayor o igual que 1,2 × el promedio
de 3 meses». Solo con operadores de un límite («entre» y «fuera de» siguen con
números). «Sin signo» se aplica a los dos lados.

### Forma guardada

Dos campos opcionales en el mismo jsonb; **no hace falta otra migración**:

```json
{ "sujeto": "acumulado", "operador": ">=", "valor": 0,
  "contra": { "sujeto": "promedio", "meses": 3, "factor": 1.2 },
  "sino": { "metodo": "m_fijo", "valor": 5000, "n": null } }
```

Una condición guardada antes se lee igual (hay prueba). Un sujeto desconocido
invalida la condición, como antes.

### Reglas nuevas de validación

- Una regla de **Ventas** no puede mirar `venta_proyectada` de su empresa: se
  miraría a sí misma. Para la venta, mirar `venta_acumulada`.
- `promedio` necesita meses (1 o más); «otro monto» necesita factor.

### Archivos

`condicion.ts` (sujetos, `contra`, montos, validación, frases), `serie.ts`
(nuevo: `prom`, `mediana`, `ultimo`, `sumaN` salen de engine.ts sin cambios y
engine.ts los reexporta — así condicion.ts no importa el motor), `engine.ts`
(la pasada 1 entrega la venta por empresa), `PanelRegla.tsx` (selector agrupado,
meses, «comparar con», línea «Hoy» con los montos que usa la condición),
`page.tsx` (la simulación trae la venta de la empresa), pruebas en
`condicion.test.ts` (+13), bundle de la corrida regenerado.

### Límite conocido (nuevo)

Prisma no tiene concepto «Ventas»: su venta de la empresa da 0, igual que en los
«% de la venta» del motor.

## Solo en el causado y «la misma forma de arriba» (3-dic-2026)

Pedido de Control: «si lo que ya trae la cuenta al corte supera el causado, el
causado es el real; el proyectado no se toca». Se podía armar, pero la rama valía
para los dos escenarios y había que repetir en la regla 2 el mismo método y los
mismos meses. En la prueba se puso Mediana arriba y Último mes cerrado abajo, y
eso cambiaba el proyectado sin que nadie lo quisiera.

### Qué cambia

- **¿Dónde aplica?** «En proyectado y causado» (lo de siempre) o **«Solo en el
  causado»**. Con solo causado, la rama se decide igual, pero el proyectado corre
  siempre con la regla 1. Las reglas alternativas quedan fijas en «la misma forma»
  y solo eligen cómo se causa.
- **«La misma forma de arriba»** (`metodo: "igual_regla1"`): conserva método,
  meses y valor de la regla 1 y cambia solo el causado. Es la opción por defecto de
  una alternativa nueva. Sin «cómo se causa» no cambia nada, así que no deja guardar.
- **Atajo «El causado nunca por debajo del real»**: arma la condición entera
  (solo causado; el real al corte es menor que el causado de la forma de arriba →
  regla 1; si no → misma forma, causado «lo asentado al corte»). Marca «sin signo»
  si la cuenta viene en negativo. No aparece en la fórmula de venta ni en la
  derivada, porque su causado ya es el real.
- **Textos**: «El real al corte», «El causado de la forma de arriba», «un número
  fijo / otro monto», «→ Entonces:». La línea «Hoy» es una frase con ✓/✗ por
  condición y dice qué pasa con la regla que sale. El aviso de signo aparece solo
  en cuentas que vienen en negativo.
- Elegir la forma de una alternativa ya **no pisa** el «cómo se causa» elegido;
  solo lo sugiere si estaba vacío.

### Forma guardada

Un campo opcional más en el mismo jsonb; **sin migración**: el CHECK solo pide un
objeto con `sino`.

```json
{ "sujeto": "acumulado", "operador": "<", "valor": 0,
  "contra": { "sujeto": "causado", "factor": 1 },
  "sino": { "metodo": "igual_regla1", "valor": null, "n": null, "causado": "real" },
  "aplica": "causado" }
```

Sin `aplica` (todo lo guardado hasta el 2-dic) vale para los dos escenarios, como
antes. Un `aplica` desconocido también se lee como los dos.

### Cómo lo calcula el motor

`resolverCondiciones` devuelve `reglasProyeccion` y `reglasCausado`.
`calcularEscenarios` corre cada escenario con las suyas. `ramaEnEscenario` dice
qué rama vale en cada uno; la usan la traza (Reglas, Resultado, Comparar) para
explicar el número del escenario que se mira.

### Archivos

`condicion.ts` (`aplica`, `MISMA_FORMA`, `ramaEnEscenario`, `esSoloCausado`,
`NOMBRE_CAUSADO`, validación y frases), `engine.ts` (`calcularEscenarios`),
`PanelRegla.tsx` (¿Dónde aplica?, atajo, «Hoy» en frases, aviso de signo, editor
de alternativas), `PestanaReglas.tsx` (etiqueta «condicional · solo causado» y
traza), `PestanaComparar.tsx` y `PestanaResultado.tsx` (traza del causado con sus
reglas), `page.tsx` (reglas aplicadas por escenario), pruebas en
`condicion.test.ts` (+12) y bundle de la corrida regenerado.

### Despliegue

Sin cambio de esquema. En productivo: desplegar el frontend y volver a pegar
`supabase/dashboard/corrida-programada.ts` en la Edge Function
`corrida-programada` (lo hace Yam), **antes** de que alguien guarde una condición
nueva. La función vieja no conoce `igual_regla1`: una cuenta que caiga en esa
rama sale en **0** en lo publicado, y una condición «solo en el causado» se
calcula como «en los dos». Lo mismo vale para la función de QA.
