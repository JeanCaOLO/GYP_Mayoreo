import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
/**
* Lleva al causado el resultado proyectado de una regla según su `modo` (§E).
*
* Función pura: mismos argumentos → mismo resultado. No lanza; ante datos del
* corte ausentes o inconsistentes cae a comportamiento seguro (ver abajo).
*
* @param resultadoProyectado  Monto proyectado al cierre de la regla (USD).
* @param modo                 Modo de causado declarado por la regla.
* @param params               Parámetros de la empresa (trans y dias hábiles).
* @param opts                 Datos del corte que cada modo pueda necesitar.
* @returns                    El monto causado al corte (USD).
*
* Comportamiento ante datos faltantes (no rompe los 190 casos ni la publicación):
*   - Venta/derivada → devuelve el proyectado sin tocar (§E, Requirement 13.3).
*   - `habiles`  con `dias` ≤ 0 → sin prorrateo posible: devuelve el proyectado.
*   - `calendario` con `diasDelMes` ≤ 0 → devuelve el proyectado.
*   - `calendario` sin `diaDelCorte` → usa los transcurridos como respaldo.
*   - `real` sin `asentadoAlCorte` → 0 (al corte no hay nada asentado aún).
*/
function llevarACausado(resultadoProyectado, modo, params, opts = {}) {
	if (opts.esVentaODerivada) return resultadoProyectado;
	switch (modo) {
		case "igual": return resultadoProyectado;
		case "habiles": {
			const dias = params.dias;
			const trans = params.trans;
			if (!(dias > 0)) return resultadoProyectado;
			return resultadoProyectado * trans / dias;
		}
		case "calendario": {
			const diasDelMes = opts.diasDelMes;
			if (!(typeof diasDelMes === "number" && diasDelMes > 0)) return resultadoProyectado;
			return resultadoProyectado * (typeof opts.diaDelCorte === "number" ? opts.diaDelCorte : params.trans) / diasDelMes;
		}
		case "real": return opts.asentadoAlCorte ?? 0;
		default: return resultadoProyectado;
	}
}
//#endregion
//#region src/pages/proyeccion-gyp/serie.ts
/**
* Operaciones sobre la serie mensual de una cuenta (solo meses CON registro).
*
* Viven aqui, y no en engine.ts, para que condicion.ts las use SIN importar el
* motor (engine.ts importa condicion.ts: seria una dependencia circular). Asi la
* condicion «promedio de N meses» calcula EXACTAMENTE lo mismo que el metodo
* «promedio». engine.ts las reexporta: quien las importaba de alli no cambia.
*/
/** Deja en la serie solo los meses CON registro (ni null ni NaN). Trampa 2. */
function conRegistro(serie) {
	return serie.filter((x) => x !== null && x !== void 0 && !Number.isNaN(x));
}
/**
* Promedio de los últimos n meses de una serie, contando SOLO los meses con
* registro. Un mes sin movimiento (null) no cuenta como cero (trampa 2).
*/
function prom(serie, n) {
	const a = conRegistro(serie.slice(-n));
	return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}
/**
* Mediana de los últimos n meses de una serie, solo meses con registro (§D).
* Con cantidad par promedia los dos centrales. Sin registros → 0.
*/
function mediana(serie, n) {
	const a = conRegistro(serie.slice(-n)).sort((x, y) => x - y);
	if (!a.length) return 0;
	const m = Math.floor(a.length / 2);
	return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
/** Último mes CON registro de la serie (§D: `m_ultimo`). Sin registros → 0. */
function ultimo(serie) {
	const a = conRegistro(serie);
	return a.length ? a[a.length - 1] : 0;
}
/** Suma de los últimos n meses con registro (base para `ratio_venta`). */
function sumaN(serie, n) {
	return conRegistro(serie.slice(-n)).reduce((x, y) => x + y, 0);
}
const SUJETOS = [
	{
		id: "acumulado",
		label: "El real al corte",
		grupo: "cuenta"
	},
	{
		id: "proyectado",
		label: "El proyectado de la forma de arriba",
		grupo: "cuenta"
	},
	{
		id: "causado",
		label: "El causado de la forma de arriba",
		grupo: "cuenta"
	},
	{
		id: "promedio",
		label: "El promedio de los últimos meses",
		grupo: "cuenta"
	},
	{
		id: "ultimo",
		label: "El mes pasado",
		grupo: "cuenta"
	},
	{
		id: "presupuesto",
		label: "El presupuesto del mes",
		grupo: "cuenta"
	},
	{
		id: "venta_acumulada",
		label: "La venta de la empresa al corte",
		grupo: "empresa"
	},
	{
		id: "venta_proyectada",
		label: "La venta proyectada de la empresa",
		grupo: "empresa"
	}
];
/** El monto crudo (con signo) de un sujeto. */
function montoDeSujeto(sujeto, meses, m) {
	switch (sujeto) {
		case "acumulado": return m.acumulado ?? 0;
		case "proyectado": return m.proyectado ?? 0;
		case "causado": return m.causado ?? 0;
		case "promedio": return prom(m.serie ?? [], meses && meses >= 1 ? meses : 3);
		case "ultimo": return ultimo(m.serie ?? []);
		case "presupuesto": return m.presupuesto ?? 0;
		case "venta_acumulada": return m.ventaAcumulada ?? 0;
		case "venta_proyectada": return m.ventaProyectada ?? 0;
		default: return 0;
	}
}
/**
* Venta de cada empresa al corte: Σ acumulado de sus reglas de Ventas. El mismo
* criterio con el que el motor arma la venta (`concepto === 'Ventas'`): dos
* reglas de Ventas de una empresa se SUMAN. Lo usan el motor y la pantalla.
*/
function ventaAcumuladaPorEmpresa(reglas) {
	const out = {};
	for (const r of reglas) if (r.concepto === "Ventas") out[r.empresa] = (out[r.empresa] ?? 0) + (r.acum ?? 0);
	return out;
}
const OPERADORES = [
	{
		id: ">",
		label: "es mayor que"
	},
	{
		id: ">=",
		label: "es mayor o igual que"
	},
	{
		id: "<",
		label: "es menor que"
	},
	{
		id: "<=",
		label: "es menor o igual que"
	},
	{
		id: "=",
		label: "es igual a"
	},
	{
		id: "!=",
		label: "es distinto de"
	},
	{
		id: "entre",
		label: "está entre"
	},
	{
		id: "fuera",
		label: "está fuera de"
	}
];
/** Tolerancia de «igual»: medio céntimo, el mismo umbral que usa la pantalla. */
const TOLERANCIA = .005;
const esNumero = (x) => typeof x === "number" && Number.isFinite(x);
/** ¿El operador usa un segundo límite? */
const usaDosLimites = (op) => op === "entre" || op === "fuera";
/** El monto que mira una comparación, ya con `absoluto` aplicado. */
function montoComparado(c, montos) {
	const crudo = montoDeSujeto(c.sujeto, c.meses, montos);
	return c.absoluto ? Math.abs(crudo) : crudo;
}
/** ¿La comparación usa «otro monto» como límite? Solo con operadores de un límite. */
const comparaContraMonto = (c) => !!c.contra && !usaDosLimites(c.operador);
/**
* El límite de una comparación: `valor`, o `factor × monto(contra)` si compara
* contra otro monto. `absoluto` se aplica también a ese monto (los dos lados).
*/
function umbralComparado(c, montos) {
	if (!comparaContraMonto(c)) return c.valor;
	const k = c.contra;
	const crudo = montoDeSujeto(k.sujeto, k.meses, montos);
	return (Number.isFinite(k.factor) ? k.factor : 1) * (c.absoluto ? Math.abs(crudo) : crudo);
}
/**
* ¿Se cumple la comparación con estos montos? Pura.
*
* `entre` y `fuera` aceptan los límites en cualquier orden: escribir «entre
* 5.000 y 1.000» significa lo mismo que «entre 1.000 y 5.000».
*/
function cumpleCondicion(c, montos) {
	const x = montoComparado(c, montos);
	const a = umbralComparado(c, montos);
	switch (c.operador) {
		case ">": return x > a;
		case ">=": return x >= a - TOLERANCIA;
		case "<": return x < a;
		case "<=": return x <= a + TOLERANCIA;
		case "=": return Math.abs(x - a) < TOLERANCIA;
		case "!=": return Math.abs(x - a) >= TOLERANCIA;
		case "entre":
		case "fuera": {
			const b = esNumero(c.valor2) ? c.valor2 : a;
			const lo = Math.min(a, b);
			const hi = Math.max(a, b);
			const dentro = x >= lo - TOLERANCIA && x <= hi + TOLERANCIA;
			return c.operador === "entre" ? dentro : !dentro;
		}
		default: return true;
	}
}
/**
* Qué regla le toca con estos montos: la primera cuya condición se cumpla, en
* orden (1, luego cada una de `ademas`), o la última si no se cumple ninguna.
*/
function elegirRama(c, montos) {
	const escalones = [c, ...c.ademas ?? []];
	const decision = (e, rama, cumple) => ({
		rama,
		cumple,
		monto: montoComparado(e, montos),
		...comparaContraMonto(e) && { umbral: umbralComparado(e, montos) }
	});
	for (let k = 0; k < escalones.length; k++) if (cumpleCondicion(escalones[k], montos)) return decision(escalones[k], k + 1, true);
	return decision(c, escalones.length + 1, false);
}
/** Lee una comparación de un objeto cualquiera; `null` si no tiene la forma. */
const leerNumero = (x) => {
	const v = typeof x === "string" ? parseFloat(x) : x;
	return esNumero(v) ? v : null;
};
/** Meses válidos (entero ≥ 1) o `null`. */
const leerMeses = (x) => {
	const v = leerNumero(x);
	return v != null && v >= 1 ? Math.round(v) : null;
};
const esSujeto = (x) => SUJETOS.some((s) => s.id === x);
/** Lee `contra`; `null` si no viene o no tiene la forma. */
function leerContra(x) {
	if (!x || typeof x !== "object") return null;
	const s = x;
	if (!esSujeto(s.sujeto)) return null;
	const factor = leerNumero(s.factor);
	return {
		sujeto: s.sujeto,
		meses: leerMeses(s.meses),
		factor: factor ?? 1
	};
}
/**
* Lee una comparación de un objeto cualquiera; `null` si no tiene la forma.
* Una condición guardada antes del 2-dic (sin `meses` ni `contra`) se lee igual.
*/
function leerComparacion(o) {
	const sujeto = o.sujeto;
	const operador = o.operador;
	if (!esSujeto(sujeto)) return null;
	if (!OPERADORES.some((s) => s.id === operador)) return null;
	const contra = leerContra(o.contra);
	const valor = leerNumero(o.valor) ?? (contra ? 0 : null);
	if (valor == null) return null;
	return {
		sujeto,
		...sujeto === "promedio" && { meses: leerMeses(o.meses) ?? 3 },
		operador,
		valor,
		valor2: leerNumero(o.valor2),
		absoluto: o.absoluto === true,
		...contra && { contra }
	};
}
/** Lee una regla alternativa; `null` si no trae método. */
function leerAlternativa(x) {
	if (!x || typeof x !== "object") return null;
	const s = x;
	if (typeof s.metodo !== "string" || !s.metodo) return null;
	return {
		metodo: s.metodo,
		valor: esNumero(s.valor) ? s.valor : null,
		n: esNumero(s.n) ? s.n : null,
		...typeof s.causado === "string" && { causado: s.causado }
	};
}
/**
* Lee una condición que viene de la base (jsonb) o de cualquier lado.
* Devuelve `null` si no tiene la forma esperada: el motor la trata como «sin
* condición». Si UN escalón de la cascada está roto se descarta la condición
* entera: aplicar una cascada a la que le falta un escalón daría una regla
* distinta de la que se armó, y en silencio. La pantalla no deja guardar una
* condición inválida (ver {@link validarCondicion}), así que esto solo filtra
* datos rotos a mano.
*/
function normalizarCondicion(x) {
	if (!x || typeof x !== "object") return null;
	const o = x;
	const principal = leerComparacion(o);
	const sino = leerAlternativa(o.sino);
	if (!principal || !sino) return null;
	const ademas = [];
	if (o.ademas != null) {
		if (!Array.isArray(o.ademas)) return null;
		for (const e of o.ademas) {
			if (!e || typeof e !== "object") return null;
			const comp = leerComparacion(e);
			const regla = leerAlternativa(e.regla);
			if (!comp || !regla) return null;
			ademas.push({
				...comp,
				regla
			});
		}
	}
	const soloCausado = o.aplica === "causado";
	return {
		...principal,
		...ademas.length > 0 && { ademas },
		sino,
		...soloCausado && { aplica: "causado" }
	};
}
/** ¿La condición se aplica solo en el causado? */
const esSoloCausado = (c) => c?.aplica === "causado";
/** La regla alternativa de la rama `rama` (2…N); `null` para la 1. */
function alternativaDeRama(c, rama) {
	if (rama <= 1) return null;
	const ademas = c.ademas ?? [];
	return rama - 2 < ademas.length ? ademas[rama - 2].regla : c.sino;
}
/** La regla con la rama elegida aplicada, y sin condición (ya se resolvió). */
function aplicarRama(r, rama) {
	const { condicion, ...resto } = r;
	const s = condicion ? alternativaDeRama(condicion, rama) : null;
	if (!s) return resto;
	if (s.metodo === "igual_regla1") return {
		...resto,
		causado: s.causado ?? r.causado
	};
	return {
		...resto,
		metodo: s.metodo,
		valor: s.valor,
		n: s.n,
		causado: s.causado ?? r.causado
	};
}
/**
* Decide la rama de cada regla condicional (pasos 1 y 2 de la cabecera).
*
* `calcularRegla1` corre los dos escenarios sobre las reglas que se le pasan y
* devuelve el monto por regla de cada uno. Se inyecta para que este módulo no
* dependa del motor (engine.ts ya importa este módulo) y para poder probarlo
* con números a mano.
*
* Sin reglas condicionales no llama a `calcularRegla1`: cero costo extra.
*/
function resolverCondiciones(reglas, calcularRegla1) {
	if (!reglas.some((r) => r.condicion)) return {
		reglas,
		reglasProyeccion: reglas,
		reglasCausado: reglas,
		decisiones: reglas.map(() => null)
	};
	const pasada1 = calcularRegla1(reglas.map((r) => aplicarRama(r, 1)));
	const ventaAcum = ventaAcumuladaPorEmpresa(reglas);
	const decisiones = reglas.map((r, i) => {
		const c = r.condicion;
		if (!c) return null;
		const d = elegirRama(c, {
			acumulado: r.acum ?? 0,
			proyectado: pasada1.proyeccion[i] ?? 0,
			causado: pasada1.causado[i] ?? 0,
			serie: r.serie ?? [],
			presupuesto: r.presupuesto ?? 0,
			ventaAcumulada: ventaAcum[r.empresa] ?? 0,
			ventaProyectada: pasada1.ventaProyeccion?.[r.empresa] ?? 0
		});
		return esSoloCausado(c) ? {
			...d,
			soloCausado: true
		} : d;
	});
	const reglasCausado = reglas.map((r, i) => aplicarRama(r, ramaEnEscenario(decisiones[i], "CAUSADO")));
	return {
		reglas: reglasCausado,
		reglasProyeccion: reglas.map((r, i) => aplicarRama(r, ramaEnEscenario(decisiones[i], "PROYECCION"))),
		reglasCausado,
		decisiones
	};
}
/**
* La rama que vale en un escenario: la decidida, salvo en el PROYECTADO de una
* condición «solo en el causado», que va siempre con la regla 1.
*/
function ramaEnEscenario(d, escenario) {
	if (!d) return 1;
	if (d.soloCausado && escenario === "PROYECCION") return 1;
	return d.rama;
}
//#endregion
//#region src/pages/proyeccion-gyp/engine.ts
/**
* Motor de cálculo de la Proyección del GyP Mayoreo — v2.
*
* Es una función PURA: mismos datos de entrada → mismo resultado. Está separada
* de la interfaz para poder probarse sola contra las cifras de aceptación.
*
* ── Modelo v2 (CP-18, Parte II §D del paquete 12-cambios-para-produccion) ──
* Un método es una secuencia de `pasos`: fold de izquierda a derecha, sin
* precedencia ni paréntesis. El primer paso parte de su base; cada siguiente
* opera sobre el resultado del anterior.
*
* Operaciones: formula_venta, promedio, mediana, ultimo, ratio_venta,
* porcentaje, presupuesto, valor_fijo, multiplicar, sumar, restar, componentes,
* derivada.
*
* TRAMPA CRÍTICA CP-18: el `valor` de la regla sobrescribe el del paso SOLO en
* métodos de un único paso. Con varios pasos NO se propaga a todos.
*
* ── Retrocompatibilidad ──
* El tipo `Metodo` v1 (op/base/valor/invertir/orden) se conserva: la interfaz y
* la capa de datos siguen trabajando con él. Internamente `calcular()` expresa
* cada `Metodo` v1 como un `MetodoV2` de un solo paso equivalente a las 8
* operaciones v1 y evalúa con el fold de pasos. La aritmética coincide AL
* CÉNTIMO con el motor v1 (ver seed.ts → CIFRAS_VALIDADAS y engine.test.ts).
*
* Las reglas de agregación, signos y turnos están en la Parte II §A, §B, §C.
* No cambiar la aritmética sin volver a correr la prueba de los 190 casos.
*/
/**
* Lee `proyeccion_parametro.venta_proyectada_sim` (numeric: PostgREST puede
* devolverlo como texto). Nulo, vacío o no numérico → null (el SIM no trajo
* dato: la venta irá en 0). Un número se devuelve en positivo, 0 incluido.
*
* OJO: quien llama distingue la columna AUSENTE (→ undefined, fórmula de
* siempre) de la columna en NULL (→ esta función devuelve null). Ver
* `ventaSimDeParametro`.
*/
function ventaSimDeFila(v) {
	if (v == null || v === "") return null;
	const n = Number(v);
	return Number.isFinite(n) ? Math.abs(n) : null;
}
/**
* Venta del SIM de una fila de `proyeccion_parametro`: undefined si la fila no
* trae la columna (migración sin aplicar), si no lo que dé `ventaSimDeFila`.
*/
function ventaSimDeParametro(row) {
	if (!("venta_proyectada_sim" in row)) return void 0;
	return ventaSimDeFila(row.venta_proyectada_sim);
}
/**
* Operaciones que ya son su propio causado (§E): en el escenario CAUSADO no se
* les aplica el modo de causado de la regla. Las piezas del mes devuelven lo
* registrado al corte; la fórmula de venta y la derivada, como siempre.
*/
const OPS_SU_PROPIO_CAUSADO = [
	"formula_venta",
	"derivada",
	"acumulado_mes",
	"ritmo_mes",
	"proporcion_venta_mes"
];
const TURNO_DE_BASE = {
	ninguna: 2,
	venta: 3,
	semineto: 5
};
/**
* Turno de un paso según lo que necesita leer (§C). Una pieza solo puede leer
* lo que se calculó en turnos anteriores, así que el turno de un método por
* piezas es el MAYOR de sus pasos. Coincide con el de los métodos de fábrica:
* fórmula de venta 1; historia, montos y presupuesto 2; sobre la venta 3;
* derivada y sobre otras reglas o grupos 4; sobre el Semi Neto 5.
*/
function turnoDePaso(p) {
	switch (p.op) {
		case "formula_venta":
		case "acumulado_mes":
		case "ritmo_mes": return 1;
		case "promedio":
		case "mediana":
		case "ultimo":
		case "presupuesto":
		case "valor_fijo": return 2;
		case "ratio_venta":
		case "proporcion_venta_mes": return 3;
		case "derivada": return 4;
		default: {
			const ref = p.base?.ref ?? "ninguna";
			if (p.base?.origen === "otra_regla") return 4;
			return TURNO_DE_BASE[ref] || 4;
		}
	}
}
/** Turno de un método por piezas: el mayor de sus pasos (2 si no tiene ninguno). */
function turnoDePasos(pasos) {
	return pasos.length ? Math.max(...pasos.map(turnoDePaso)) : 2;
}
/** País derivado de la empresa (el catálogo no es confiable). */
const PAIS = {
	Beval: "Venezuela",
	Sillaca: "Venezuela",
	Febeca: "Venezuela",
	Prisma: "Venezuela",
	Cofersa: "Costa Rica",
	Mundial: "Colombia"
};
/**
* Fórmula de venta del §B (`m_venta`). Replica AL CÉNTIMO la especificación de
* referencia; no cambiar sin volver a correr el oráculo de los 190 casos.
*
*   ritmo      = acumulado ÷ días transcurridos
*   restantes  = días hábiles del mes − transcurridos
*   Proyección = acumulado
*              + ritmo × max(restantes − 5, 0)        (días normales)
*              + ritmo × factor × min(restantes, 5)   (últimos 5 días hábiles)
*   Causado    = acumulado                            (lo resuelve el escenario, 5.3)
*
* - El `factor` multiplica el ritmo de los últimos 5 días hábiles (cierre de
*   mes) y es editable por empresa y por mes (viene en `Parametro.factor`).
* - Si no hay acumulado, usa el promedio histórico (respaldo).
* - `min(restantes, 5)` es un tope OBLIGATORIO: con menos de 5 días hábiles
*   evita que `max(restantes − 5, 0)` quede negativo (de ahí el `max(…, 0)`) y
*   que el último tramo del mes dé resultados absurdos.
*
* Días hábiles (§B): Venezuela trabaja sábados; el resto, lunes a viernes. Ese
* conteo NO vive en el motor: `q.dias` (hábiles del mes) y `q.trans`
* (transcurridos) llegan ya calculados desde la extracción de Fabric, y solo se
* ajustan a mano si hace falta. El motor los consume tal cual.
*
* Nota (§E): el causado NO aplica a esta fórmula —ya usa el acumulado—; el
* escenario Causado toma directamente `acumulado` (ver 5.3).
*/
function formulaVenta(acum, serie, q, n) {
	if (!acum) return prom(serie, n);
	const rest = q.dias - q.trans;
	const ritmo = q.trans ? acum / q.trans : 0;
	return acum + (rest - 5 > 0 ? ritmo * (rest - 5) : 0) + Math.min(rest, 5) * ritmo * q.factor;
}
/** Convierte una Base v1 plana en una BaseCapas v2 por referencia directa. */
function baseV1aV2(b) {
	if (typeof b === "string" && b.indexOf("c:") === 0) return {
		origen: "otra_regla",
		ref: b
	};
	return {
		origen: "real",
		ref: b
	};
}
/**
* Expresa un `Metodo` v1 como un `MetodoV2` de un solo paso equivalente.
*
* Las 8 operaciones v1 se mapean 1:1 a operaciones de paso. El causado por
* defecto se deja en 'igual' (la v1 no lo modelaba; el motor v1 solo calculaba
* el escenario proyectado). Esto es el puente que mantiene la aritmética idéntica.
*/
function metodoV1aV2(m) {
	if (m.pasos && m.pasos.length) return {
		id: m.id,
		nombre: m.nombre,
		orden: m.orden,
		causadoDefault: "calendario",
		deFabrica: false,
		pasos: m.pasos,
		combinar: m.combinar ?? "suma"
	};
	return {
		id: m.id,
		nombre: m.nombre,
		orden: m.orden,
		causadoDefault: "igual",
		deFabrica: m.fijo,
		pasos: [{
			op: m.op,
			base: baseV1aV2(m.base),
			valor: m.valor,
			n: null,
			invertir: m.invertir
		}]
	};
}
/** Resuelve el valor de una base plana v1 expresada en una BaseCapas (puente). */
function resolverBaseRef(b, ctx) {
	const ref = b.ref;
	if (!ref || ref === "ninguna") return 0;
	if (ref === "venta") return ctx.venta[ctx.regla.empresa] || 0;
	if (ref === "semineto") {
		const a = ctx.agg[ctx.regla.empresa];
		return a ? a.sn : 0;
	}
	if (ref.indexOf("g:") === 0) {
		const g = ref.slice(2);
		const gg = ctx.grupo[ctx.regla.empresa];
		return gg ? gg[g] || 0 : 0;
	}
	if (ref.indexOf("c:") === 0) return ctx.refConcepto(ctx.regla.empresa, ref.slice(2));
	return 0;
}
/**
* Evalúa un solo paso dado el acumulador `acc` del paso anterior.
* El primer paso recibe `acc` indefinido (parte de su base).
*/
function evaluarPaso(paso, acc, valorEfectivo, ctx) {
	const r = ctx.regla;
	const n = paso.n ?? r.n ?? ctx.gn;
	const v = valorEfectivo != null ? valorEfectivo : paso.valor != null ? paso.valor : 0;
	const sg = paso.invertir ? -1 : 1;
	const esc = paso.escala ?? 1;
	switch (paso.op) {
		case "formula_venta":
			if (ctx.escenario === "CAUSADO") return r.acum;
			return formulaVenta(r.acum, r.serie, ctx.param, n);
		case "promedio": return sg * prom(r.serie, n) * esc;
		case "mediana": return sg * mediana(r.serie, n) * esc;
		case "ultimo": return sg * ultimo(r.serie) * esc;
		case "presupuesto": return sg * (r.presupuesto ?? 0) * esc;
		case "acumulado_mes":
			if (ctx.escenario !== "CAUSADO" && !r.acum && paso.respaldo) return sg * prom(r.serie, n) * esc;
			return sg * r.acum * esc;
		case "ritmo_mes": {
			if (ctx.escenario === "CAUSADO") return 0;
			const q = ctx.param;
			const k = paso.cierre ?? 5;
			const rest = q.dias - q.trans;
			return sg * ((q.trans ? r.acum / q.trans : 0) * (paso.dias === "normales" ? rest - k > 0 ? rest - k : 0 : paso.dias === "cierre" ? Math.min(rest, k) : rest) * (paso.conFactor ? q.factor : 1)) * esc;
		}
		case "proporcion_venta_mes": {
			if (ctx.escenario === "CAUSADO") return sg * r.acum * esc;
			const vp = ctx.venta[r.empresa] || 0;
			const va = ctx.ventaAcum?.(r.empresa) ?? 0;
			if (va && r.acum) return sg * (r.acum / va) * vp * esc;
			const sv = sumaN(ctx.serieVenta?.(r.empresa) ?? [], n);
			if (sv === 0) return 0;
			return sg * (sumaN(r.serie, n) / sv) * vp * esc;
		}
		case "valor_fijo": return sg * v;
		case "ratio_venta": {
			const sumaVenta = sumaN(ctx.serieVenta?.(r.empresa) ?? [], n);
			if (sumaVenta === 0) return 0;
			return sg * (sumaN(r.serie, n) / sumaVenta) * (ctx.venta[r.empresa] || 0) * esc;
		}
		case "derivada": return -ctx.cargoFijoDemas(r.empresa);
		case "componentes": return sg * (acc !== void 0 ? acc : resolverBaseRef(paso.base, ctx));
		case "porcentaje":
		case "multiplicar": return sg * (v * (acc !== void 0 ? acc : resolverBaseRef(paso.base, ctx)));
		case "sumar": return sg * ((acc !== void 0 ? acc : resolverBaseRef(paso.base, ctx)) + v);
		case "restar": return sg * ((acc !== void 0 ? acc : resolverBaseRef(paso.base, ctx)) - v);
		default: return acc ?? 0;
	}
}
/**
* Evalúa un método v2 completo: fold de izquierda a derecha sobre sus pasos.
*
* TRAMPA CP-18: `regla.valor` sobrescribe el valor del paso SOLO si el método
* tiene un único paso. Con varios pasos, cada paso conserva su propio valor.
*/
function evaluarMetodoV2(m, ctx) {
	const unSoloPaso = m.pasos.length === 1;
	if (m.combinar === "suma" && !unSoloPaso) {
		let total = 0;
		for (const paso of m.pasos) total += evaluarPaso(paso, void 0, paso.valor, ctx);
		return total;
	}
	let acc;
	for (let i = 0; i < m.pasos.length; i++) {
		const paso = m.pasos[i];
		const valorEfectivo = unSoloPaso ? ctx.regla.valor != null ? ctx.regla.valor : paso.valor : paso.valor;
		acc = evaluarPaso(paso, acc, valorEfectivo, ctx);
	}
	return acc ?? 0;
}
/**
* Un método por piezas, separado en lo que ya es su propio causado (piezas del
* mes, fórmula de venta, derivada) y lo demás. En el escenario CAUSADO el modo
* de causado de la regla se aplica solo a lo demás: «lo registrado en el mes»
* no se prorratea. Solo para métodos que SUMAN sus piezas (o de una sola).
*/
function evaluarPartesV2(m, ctx) {
	const unSoloPaso = m.pasos.length === 1;
	let propio = 0;
	let resto = 0;
	let hayPropio = false;
	let hayResto = false;
	for (const paso of m.pasos) {
		const x = evaluarPaso(paso, void 0, unSoloPaso ? ctx.regla.valor != null ? ctx.regla.valor : paso.valor : paso.valor, ctx);
		if (OPS_SU_PROPIO_CAUSADO.includes(paso.op)) {
			propio += x;
			hayPropio = true;
		} else {
			resto += x;
			hayResto = true;
		}
	}
	return {
		propio,
		resto,
		hayPropio,
		hayResto
	};
}
/**
* Calcula el monto USD de cada regla, resolviendo por TURNOS 1..5 (§C).
*
* §C · Foto por turno (la sutileza que se pierde al refactorizar): tras cada
* turno se recalculan los agregados, pero un filtro de SOLO GRUPO (bases `g:*`
* y `semineto`) usa la FOTO DEL TURNO ANTERIOR. Así el resultado NO depende del
* orden de las reglas dentro de un turno (confluencia, 12.4/12.5).
*
* Cómo se garantiza aquí: `grupo` y `agg` solo se reconstruyen en
* `recalcular()`, que se invoca UNA vez al inicio y UNA vez DESPUÉS de cada
* turno completo — nunca a mitad de turno. Durante un turno `grupo`/`agg`
* quedan congelados en la foto del turno anterior, que es exactamente lo que
* leen las bases de solo grupo. Si la base se evaluara en vivo, el resultado
* cambiaría según el orden en que se recorran las reglas.
*
* Una base sólo puede leer lo que se calculó en turnos anteriores: esa es la
* regla que impide la referencia circular. El turno de cada método se deduce de
* sus bases (§C): fórmula de venta=1; historia/fijos/presupuesto=2; sobre la
* venta=3; derivada y fórmulas sobre otras reglas=4; sobre el Semi Neto=5.
*
* Internamente expresa cada `Metodo` v1 como `MetodoV2` de un paso y evalúa con
* el fold de pasos (CP-18). La aritmética es idéntica a la v1 (oráculo de 190).
*/
function calcular({ reglas: R, metodos: M, params, empresas, gn, escenario = "PROYECCION", diaDelCorte, diasDelMes }) {
	const val = new Array(R.length).fill(0);
	const hecho = new Array(R.length).fill(false);
	const venta = {};
	const participa = (r) => {
		const e = r.escenarios ?? "AMBOS";
		return e === "AMBOS" || e === escenario;
	};
	const ordenDe = (m) => m.pasos && m.pasos.length ? turnoDePasos(m.pasos) : m.orden;
	const pasadas = [...new Set(Object.values(M).map(ordenDe))].sort((a, b) => a - b);
	let grupo = {};
	let agg = {};
	const recalcular = () => {
		grupo = {};
		agg = {};
		for (const e of empresas) {
			const s = {
				VENTAS: 0,
				GOP: 0,
				GANOP: 0,
				SEMI: 0
			};
			R.forEach((r, i) => {
				if (hecho[i] && r.empresa === e) s[r.grupo] += val[i];
			});
			grupo[e] = s;
			const rb = -s.VENTAS;
			const gop = rb - s.GOP;
			agg[e] = {
				rb,
				go: s.GOP,
				gop,
				sn: gop - s.GANOP,
				ing: -(venta[e] || 0)
			};
		}
	};
	const refConcepto = (empresa, concepto) => {
		let total = 0;
		R.forEach((x, j) => {
			if (x.empresa === empresa && x.concepto === concepto && hecho[j]) total += val[j];
		});
		return total;
	};
	const cargoFijoDemas = (empresa) => {
		let cf = 0;
		R.forEach((x, j) => {
			if (x.concepto === "Cargo Fijo" && x.empresa !== empresa && hecho[j]) cf += val[j];
		});
		return cf;
	};
	const serieVenta = (empresa) => R.find((x) => x.empresa === empresa && x.concepto === "Ventas")?.serie ?? [];
	const ventaAcumCache = {};
	const ventaAcum = (empresa) => {
		if (ventaAcumCache[empresa] !== void 0) return ventaAcumCache[empresa];
		const vistas = /* @__PURE__ */ new Set();
		let t = 0;
		for (const x of R) {
			if (x.empresa !== empresa || x.concepto !== "Ventas" || !participa(x) || vistas.has(x.combinada)) continue;
			vistas.add(x.combinada);
			t += x.acum || 0;
		}
		return ventaAcumCache[empresa] = t;
	};
	R.forEach((r, i) => {
		if (!participa(r)) hecho[i] = true;
	});
	const fuenteVenta = {};
	for (const e of empresas) fuenteVenta[e] = "aplicativo";
	/** undefined = no aplica (causado, o sin columnas del SIM); null = SIM vacío. */
	const ventaSimDe = (e) => {
		if (escenario !== "PROYECCION") return void 0;
		const p = params[e];
		if (!p || p.ventaSim === void 0) return void 0;
		const v = p.ventaSim;
		return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
	};
	const ajustarVentaSim = () => {
		for (const e of empresas) {
			if (fuenteVenta[e] !== "aplicativo") continue;
			const vs = ventaSimDe(e);
			if (vs === void 0) continue;
			const idx = [];
			R.forEach((r, i) => {
				if (r.empresa === e && r.concepto === "Ventas" && participa(r)) idx.push(i);
			});
			if (!idx.length || idx.some((i) => !hecho[i])) continue;
			const suma = idx.reduce((s, i) => s + val[i], 0);
			if (vs === null) {
				idx.forEach((i) => val[i] = 0);
				venta[e] = (venta[e] ?? 0) - suma;
				fuenteVenta[e] = "SIM_SIN_DATO";
				continue;
			}
			const objetivo = -Math.abs(vs);
			const neg = idx.filter((i) => val[i] < 0);
			const sumaNeg = neg.reduce((s, i) => s + val[i], 0);
			const metaNeg = objetivo - (suma - sumaNeg);
			if (neg.length && metaNeg <= 0) neg.forEach((i) => val[i] = val[i] * metaNeg / sumaNeg);
			else val[idx[0]] += objetivo - suma;
			venta[e] = (venta[e] ?? 0) - suma + objetivo;
			fuenteVenta[e] = "SIM";
		}
	};
	recalcular();
	for (const p of pasadas) {
		R.forEach((r, i) => {
			const m = M[r.metodo];
			if (!m || ordenDe(m) !== p || hecho[i]) return;
			const mv2 = metodoV1aV2(m);
			const ctx = {
				regla: r,
				param: params[r.empresa],
				gn,
				escenario,
				venta,
				agg,
				grupo,
				refConcepto,
				cargoFijoDemas,
				serieVenta,
				ventaAcum
			};
			let res = evaluarMetodoV2(mv2, ctx);
			const porPiezas = !!(m.pasos && m.pasos.length) && (mv2.combinar === "suma" || mv2.pasos.length === 1);
			if (escenario === "CAUSADO" && porPiezas) {
				const pt = evaluarPartesV2(mv2, ctx);
				const modo = r.causado ?? "igual";
				const restoCausado = !pt.hayResto ? 0 : modo === "real" && pt.hayPropio ? 0 : llevarACausado(pt.resto, modo, params[r.empresa], {
					esVentaODerivada: false,
					diaDelCorte,
					diasDelMes,
					asentadoAlCorte: r.acum
				});
				res = pt.propio + restoCausado;
			} else if (escenario === "CAUSADO") {
				const esVentaODerivada = m.op === "formula_venta" || m.op === "derivada" || m.op === "proporcion_venta_mes";
				res = llevarACausado(res, r.causado ?? "igual", params[r.empresa], {
					esVentaODerivada,
					diaDelCorte,
					diasDelMes,
					asentadoAlCorte: r.acum
				});
			}
			val[i] = res;
			hecho[i] = true;
			if (r.concepto === "Ventas" || m.op === "derivada") venta[r.empresa] = (venta[r.empresa] ?? 0) + res;
		});
		ajustarVentaSim();
		recalcular();
	}
	return {
		val,
		venta,
		agg,
		hecho,
		fuenteVenta
	};
}
/**
* Corre los DOS escenarios del §H (CP-01) sobre el mismo juego de reglas.
*
* No duplica lógica: invoca `calcular()` una vez por escenario. El resultado
* `proyeccion` es idéntico al de `calcular()` sin `escenario` (retrocompat), y
* `causado` cambia la base de venta al acumulado real al corte aplicando el §E.
*
* Reglas condicionales (24-nov-2026): si alguna regla trae `condicion`, primero
* se corren los dos escenarios con todas en su regla 1, cada condicional decide
* su rama con esos montos, y recién ahí se corren los escenarios definitivos.
* La rama elegida vale para LOS DOS escenarios (ver condicion.ts), salvo en las
* condiciones «solo en el causado» (`aplica: 'causado'`, 3-dic-2026): ahí el
* proyectado corre con la regla 1. Sin reglas condicionales es exactamente lo de
* antes: dos llamadas a `calcular()`.
*
* _Requirements: 16.1, 16.2_
*/
function calcularEscenarios(opts) {
	const dos = (reglas) => ({
		proyeccion: calcular({
			...opts,
			reglas,
			escenario: "PROYECCION"
		}),
		causado: calcular({
			...opts,
			reglas,
			escenario: "CAUSADO"
		})
	});
	const { reglasProyeccion, reglasCausado, decisiones } = resolverCondiciones(opts.reglas, (r1) => {
		const p1 = dos(r1);
		return {
			proyeccion: p1.proyeccion.val,
			causado: p1.causado.val,
			ventaProyeccion: p1.proyeccion.venta
		};
	});
	return {
		proyeccion: calcular({
			...opts,
			reglas: reglasProyeccion,
			escenario: "PROYECCION"
		}),
		causado: calcular({
			...opts,
			reglas: reglasCausado,
			escenario: "CAUSADO"
		}),
		condiciones: decisiones
	};
}
//#endregion
//#region src/pages/proyeccion-gyp/ventaSim.ts
/** Empresas sin venta propia: el SIM no las trae y no se espera (Prisma: Colocación derivada). */
const SIN_VENTA_SIM = ["Prisma"];
/** Lee la elección de una fila de `proyeccion_config`; sin la columna o con otro valor, 'sim'. */
function fuenteVentaDeConfig(row) {
	return (row && typeof row === "object" ? row.fuente_venta : void 0) === "mayor" ? "mayor" : "sim";
}
/**
* Parámetros que ve el motor según la elección. Con 'mayor' se quita la venta
* del SIM de cada empresa (`ventaSim: undefined`), y el motor vuelve a la
* fórmula del aplicativo. Con 'sim' se devuelven tal cual. No muta la entrada.
*/
function aplicarFuenteVenta(params, fuente) {
	if (fuente !== "mayor") return params;
	const out = {};
	for (const [e, p] of Object.entries(params)) out[e] = {
		...p,
		ventaSim: void 0
	};
	return out;
}
function resumenVentaSim(fuente, params, empresas, corte, elegida = "sim") {
	if (elegida === "mayor") return {
		conSim: [],
		sinDatoSim: [],
		aplicativo: empresas.filter((e) => !SIN_VENTA_SIM.includes(e)),
		atrasadas: [],
		avisos: [],
		elegida
	};
	const conSim = [];
	const sinDatoSim = [];
	const aplicativo = [];
	const atrasadas = [];
	for (const e of empresas) {
		if (SIN_VENTA_SIM.includes(e)) continue;
		const f = fuente?.[e] ?? "aplicativo";
		if (f === "SIM") {
			conSim.push(e);
			const cs = params[e]?.ventaSimCorte;
			if (cs && corte && cs.slice(0, 10) < corte.slice(0, 10)) atrasadas.push({
				empresa: e,
				corteSim: cs.slice(0, 10)
			});
		} else if (f === "SIM_SIN_DATO") sinDatoSim.push(e);
		else aplicativo.push(e);
	}
	const avisos = [];
	if (sinDatoSim.length) avisos.push(`Sin ninguna venta proyectada del SIM este mes para ${sinDatoSim.join(", ")}: su venta proyectada va en 0 (y lo que depende de la venta también).`);
	if (aplicativo.length) avisos.push(`Sin columnas de la venta del SIM para ${aplicativo.join(", ")}: se usó la fórmula del aplicativo.`);
	if (atrasadas.length) avisos.push("Venta del SIM atrasada (nuestro corte es " + (corte ?? "").slice(0, 10) + "): se usa la última venta buena del SIM en " + atrasadas.map((a) => `${a.empresa} (al ${a.corteSim})`).join(", ") + ". Revisar el flujo de ventas del SIM y actualizar cuando se corrija.");
	return {
		conSim,
		sinDatoSim,
		aplicativo,
		atrasadas,
		avisos,
		elegida
	};
}
Object.fromEntries([
	{
		tipo: "mes_registrado",
		grupo: "Del mes en curso",
		etiqueta: "Lo registrado en el mes",
		clase: "escala",
		usaMeses: true,
		ayuda: "Lo que ya registró la cuenta en el mes, al corte. En el Causado es lo registrado en el Mayor."
	},
	{
		tipo: "ritmo_dias",
		grupo: "Del mes en curso",
		etiqueta: "Ritmo diario × días que faltan",
		clase: "escala",
		usaMeses: false,
		ayuda: "Lo registrado ÷ días transcurridos, por los días hábiles que faltan (todos, sin los de cierre o solo los de cierre), con o sin el factor del mes. En el Causado vale 0."
	},
	{
		tipo: "pct_venta_mes",
		grupo: "Del mes en curso",
		etiqueta: "% de la venta según lo que va del mes",
		clase: "escala",
		usaMeses: true,
		ayuda: "Lo registrado ÷ la venta registrada en el mes × la venta proyectada. Sigue a la venta elegida (SIM o Mayor) sin mover el margen. En el Causado es lo registrado."
	},
	{
		tipo: "pct_venta",
		grupo: "De la venta",
		etiqueta: "Un % de la venta proyectada",
		clase: "pct",
		usaMeses: false,
		ayuda: "La venta va en negativo (es crédito): para un gasto que sale de la venta, réstala."
	},
	{
		tipo: "ratio_venta",
		grupo: "De la venta",
		etiqueta: "Proporción histórica de la venta",
		clase: "escala",
		usaMeses: true,
		ayuda: "Lo que pesó la cuenta sobre la venta en los últimos N meses × la venta proyectada."
	},
	{
		tipo: "promedio",
		grupo: "De la historia",
		etiqueta: "Promedio de N meses",
		clase: "escala",
		usaMeses: true,
		ayuda: "Promedio de los últimos N meses cerrados."
	},
	{
		tipo: "tipico_cuentas",
		grupo: "De la historia",
		etiqueta: "Lo típico (mediana de N meses)",
		clase: "escala",
		usaMeses: true,
		ayuda: "Mediana de los últimos N meses: un mes raro no la mueve."
	},
	{
		tipo: "ultimo",
		grupo: "De la historia",
		etiqueta: "Último mes cerrado",
		clase: "escala",
		usaMeses: false,
		ayuda: "El último mes cerrado con registro."
	},
	{
		tipo: "monto_fijo",
		grupo: "Otras",
		etiqueta: "Un monto fijo",
		clase: "monto",
		usaMeses: false,
		ayuda: "Un monto en USD."
	},
	{
		tipo: "presupuesto",
		grupo: "Otras",
		etiqueta: "El presupuesto del mes",
		clase: "escala",
		usaMeses: false,
		ayuda: "El presupuesto del concepto en el mes."
	},
	{
		tipo: "pct_reglas",
		grupo: "Otras",
		etiqueta: "Un % de lo que calcula otro concepto",
		clase: "pct",
		usaMeses: false,
		ayuda: "Toma lo que calculan las reglas de ese concepto en la misma empresa."
	},
	{
		tipo: "pct_grupo",
		grupo: "Otras",
		etiqueta: "Un % de un total del P&L",
		clase: "pct",
		usaMeses: false,
		ayuda: "Ventas, Gastos Operativos, Otros/Intereses/Depreciación o el Semi Neto."
	},
	{
		tipo: "cargo_fijo_demas",
		grupo: "Otras",
		etiqueta: "Cargo Fijo de las demás empresas",
		clase: "ninguno",
		usaMeses: false,
		ayuda: "Menos la suma del Cargo Fijo de las demás empresas (la Colocación de Prisma)."
	}
].map((i) => [i.tipo, i]));
/** Fila de `proyeccion_metodo` → método. Con `pasos`, suma sus piezas. */
function metodoDeFila(row) {
	const m = {
		id: row.id,
		nombre: row.nombre,
		op: row.operacion,
		base: row.base,
		valor: row.valor == null ? null : Number(row.valor),
		invertir: !!row.invertir,
		orden: row.turno,
		fijo: !!row.de_fabrica
	};
	const pasos = Array.isArray(row.pasos) ? row.pasos : [];
	return pasos.length ? {
		...m,
		pasos,
		combinar: "suma",
		orden: turnoDePasos(pasos)
	} : m;
}
/** Identificador de método de una fórmula propia (`proyeccion_regla.metodo`). */
const idMetodoDeFormula = (idFormula) => "f" + idFormula;
/** Fila de `proyeccion_formula` → método (null si no tiene piezas o está borrada). */
function metodoDeFormula(row) {
	const pasos = Array.isArray(row.pasos) ? row.pasos : [];
	if (!pasos.length || row.eliminada) return null;
	return {
		id: idMetodoDeFormula(row.id),
		nombre: row.nombre,
		op: "sumar",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: turnoDePasos(pasos),
		fijo: false,
		pasos,
		combinar: "suma"
	};
}
//#endregion
//#region src/pages/proyeccion-gyp/salida.ts
/** Empresas cuya `Tasa_Mensual` SÍ se puebla en la tabla final (CP-05). */
const EMPRESAS_CON_TASA = /* @__PURE__ */ new Set(["Cofersa", "Mundial"]);
/**
* ¿Esta empresa lleva `Tasa_Mensual` en la tabla final? Solo Cofersa y Mundial;
* las venezolanas la dejan NULL porque el mayor ya trae su local.
*/
function llevaTasaMensual(empresa) {
	return EMPRESAS_CON_TASA.has(empresa);
}
/**
* `FECHA` = día 1 del periodo, en formato `aaaa-mm-01` (CP-04). El periodo llega
* como `aaaa-mm` o `aaaa-mm-dd`; en ambos casos la fecha de salida se fija al día 1.
*/
function fechaDia1(periodo) {
	const [anio, mes] = periodo.split("-");
	return `${anio}-${mes}-01`;
}
"FECHA;Ajuste;Vista;Combinada;Pais;Empresa;Tasa_Mensual;Ajuste_USD;Monto_Local;Monto_USD;CENTRO_COSTO;CUENTA_CONTABLE;Proyeccion".split(";");
/**
* C3 · Deriva los datos del corte que necesita el causado por días calendario
* (§E) a partir del periodo (`'2026-10'`) y del corte (`'2026-10-07'`).
*
* FUENTE ÚNICA a propósito: lo usan la pantalla y la corrida programada
* server-side. Calculado por separado en cada sitio, acabarían divergiendo y
* la publicación manual y la programada darían causados distintos.
*
* Se parsea a mano, NO con `new Date('2026-10-07')`: ese constructor lee la
* cadena como UTC y en Caracas (UTC−4) `getDate()` devolvería el día anterior,
* corriendo todo el causado un día.
*/
function datosDelCorte(periodo, corte) {
	const c = (corte ?? "").split("-").map(Number);
	const p = (periodo ?? "").split("-").map(Number);
	const dia = c[2];
	const anio = p[0];
	const mes = p[1];
	return {
		diaDelCorte: Number.isFinite(dia) ? dia : void 0,
		diasDelMes: Number.isFinite(anio) && Number.isFinite(mes) ? new Date(anio, mes, 0).getDate() : void 0
	};
}
/**
* Construye las `FilaResultado` de los DOS escenarios (CP-01/CP-49): una fila por
* regla, `proyeccion.val[i]` para el escenario 1 (Proyectado, `proyeccion=1`) y
* `causado.val[i]` para el escenario 2 (Causado, `proyeccion=2`), alineados por
* índice con `reglas`. `Monto_Local = Monto_USD × tasa` de la empresa, `FECHA` =
* día 1 (CP-04), `Vista='GYP'`, `Ajuste`/`Ajuste_USD`=0, país del mapa propio
* (CP-52), `Tasa_Mensual` solo en Cofersa/Mundial con la tasa del mes (CP-05).
*
* FUENTE ÚNICA: la usan tanto la publicación manual (`page.tsx`) como la corrida
* programada server-side (`supabase/functions/_shared/motor.ts`), para que ambas
* produzcan EXACTAMENTE las mismas filas. La fusión por Combinada, la validación
* de catálogo y el DELETE+INSERT por escenario los hace `publicar-proyeccion`.
*/
function construirFilasEscenarios(periodo, insumos) {
	const { reglas, metodos, params, empresas, gn, diaDelCorte, diasDelMes } = insumos;
	const escenarios = calcularEscenarios({
		reglas,
		metodos,
		params,
		empresas: [...empresas],
		gn,
		diaDelCorte,
		diasDelMes
	});
	const fecha = fechaDia1(periodo);
	const sinTasa = [...new Set(reglas.map((r) => r.empresa))].filter((e) => !(typeof params[e]?.tasa === "number" && params[e].tasa !== 0));
	if (sinTasa.length) throw new Error(`No hay tasa del periodo para ${sinTasa.join(", ")}: Monto_Local saldria en 0 para esas empresas. Carga la tasa en proyeccion_parametro antes de publicar.`);
	const sinPais = [...new Set(reglas.map((r) => r.empresa))].filter((e) => !PAIS[e]);
	if (sinPais.length) throw new Error(`Sin pais en el mapa para ${sinPais.join(", ")}: la columna Pais saldria con el nombre de la empresa. Revisa PAIS en engine.ts.`);
	const filaDe = (r, monto, escenario) => ({
		periodo,
		fecha,
		vista: "GYP",
		combinada: r.combinada,
		pais: PAIS[r.empresa],
		empresa: r.empresa,
		tasa_mensual: llevaTasaMensual(r.empresa) ? r.tasaMensual ?? params[r.empresa]?.tasa ?? null : null,
		ajuste: 0,
		ajuste_usd: 0,
		monto_local: monto * params[r.empresa].tasa,
		monto_usd: monto,
		centro_costo: r.cc,
		cuenta_contable: r.cuenta,
		proyeccion: escenario
	});
	return [...reglas.map((r, i) => filaDe(r, escenarios.proyeccion.val[i], 1)), ...reglas.map((r, i) => filaDe(r, escenarios.causado.val[i], 2))];
}
//#endregion
//#region src/pages/proyeccion-gyp/seed.ts
const EMPRESAS = [
	"Beval",
	"Febeca",
	"Sillaca",
	"Cofersa",
	"Mundial",
	"Prisma"
];
/**
* Biblioteca de métodos de fábrica (Parte II §D de 12-cambios-para-produccion).
*
* Cada método trae su operación, valor por defecto, turno (`orden`) y causado por
* defecto del §D. El promedio por defecto (N) es 9 meses; vive en el motor (`gn`)
* y no se guarda aquí, por lo que no aparece en estos registros.
*
* Los cuatro métodos nuevos respecto a la v1 —`m_mediana`, `m_ultimo`,
* `m_ratio_venta`, `m_ppto`— se agregaron con la parametrización por backtest de
* octubre 2026. Son solo biblioteca: las 95 REGLAS_SEED siguen usando los mismos
* métodos que la v1, así que estos nuevos métodos NO mueven los 190 casos. La
* reasignación de reglas a estos métodos es la parametrización de octubre (otra
* fase, tarea 13.1).
*
* Restricciones del §D:
*   - `m_pct_semineto` solo aplica al grupo Impuesto (ISLR).
*   - `m_derivada` solo aplica a la Colocación de Prisma.
*
* El tipo `Metodo` v1 (op/base/valor/invertir/orden/fijo) se conserva: el motor
* expresa cada método como un `MetodoV2` de un paso y evalúa con el fold de pasos.
* Las operaciones nuevas (`mediana`, `ultimo`, `ratio_venta`, `presupuesto`) ya se
* evalúan en `evaluarPaso` del motor v2.
*/
const METODOS_BASE = {
	m_venta: {
		id: "m_venta",
		nombre: "Fórmula de venta",
		op: "formula_venta",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: 1,
		fijo: true
	},
	m_promedio: {
		id: "m_promedio",
		nombre: "Promedio histórico",
		op: "promedio",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: 2,
		fijo: true
	},
	m_mediana: {
		id: "m_mediana",
		nombre: "Mediana histórica",
		op: "mediana",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: 2,
		fijo: true
	},
	m_ultimo: {
		id: "m_ultimo",
		nombre: "Último mes cerrado",
		op: "ultimo",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: 2,
		fijo: true
	},
	m_ppto: {
		id: "m_ppto",
		nombre: "Presupuesto del mes",
		op: "presupuesto",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: 2,
		fijo: true
	},
	m_fijo: {
		id: "m_fijo",
		nombre: "Monto fijo",
		op: "valor_fijo",
		base: "ninguna",
		valor: 0,
		invertir: false,
		orden: 2,
		fijo: true
	},
	m_pct_venta: {
		id: "m_pct_venta",
		nombre: "% sobre venta",
		op: "porcentaje",
		base: "venta",
		valor: .01,
		invertir: true,
		orden: 3,
		fijo: true
	},
	m_ratio_venta: {
		id: "m_ratio_venta",
		nombre: "Proporción histórica de la venta",
		op: "ratio_venta",
		base: "venta",
		valor: null,
		invertir: false,
		orden: 3,
		fijo: true
	},
	m_venta_mes: {
		id: "m_venta_mes",
		nombre: "Proporción de la venta en el mes",
		op: "proporcion_venta_mes",
		base: "venta",
		valor: null,
		invertir: false,
		orden: 3,
		fijo: true
	},
	m_derivada: {
		id: "m_derivada",
		nombre: "Derivada (Cargo Fijo)",
		op: "derivada",
		base: "ninguna",
		valor: null,
		invertir: false,
		orden: 4,
		fijo: true
	},
	m_pct_semineto: {
		id: "m_pct_semineto",
		nombre: "% sobre Semi Neto",
		op: "porcentaje",
		base: "semineto",
		valor: .009,
		invertir: false,
		orden: 5,
		fijo: true
	}
};
//#endregion
//#region supabase/functions/_shared/cargarInsumos.ts
/**
* Lee de Supabase los insumos del motor para un periodo y los ensambla igual que
* el navegador. Lanza si faltan reglas o parámetros (no se publica con datos
* incompletos).
*/
async function cargarInsumos(db, periodo, gn = 9) {
	const { data: pr, error: eParam } = await db.from("proyeccion_parametro").select("*").eq("periodo", periodo);
	if (eParam) throw new Error("No se pudieron leer los parámetros: " + eParam.message);
	const params = {};
	let corte = null;
	for (const row of pr ?? []) {
		if (!EMPRESAS.includes(row.empresa)) continue;
		params[row.empresa] = {
			empresa: row.empresa,
			dias: row.dias_habiles_mes,
			trans: row.dias_transcurridos,
			factor: row.factor_correccion,
			tasa: row.tasa_local ?? 0,
			ventaSim: ventaSimDeParametro(row),
			ventaSimCorte: row.venta_sim_corte ?? null
		};
		if (row.corte && (!corte || row.corte > corte)) corte = row.corte;
	}
	if (Object.keys(params).length === 0) throw new Error(`sin parámetros para ${periodo}: no se publica con datos incompletos.`);
	const { data: cfg } = await db.from("proyeccion_config").select("*").eq("id", 1).maybeSingle();
	const fuenteVentaProyectada = fuenteVentaDeConfig(cfg);
	const paramsMotor = aplicarFuenteVenta(params, fuenteVentaProyectada);
	const metodos = {};
	for (const m of Object.values(METODOS_BASE)) metodos[m.id] = { ...m };
	const { data: mr } = await db.from("proyeccion_metodo").select("*").eq("activo", true);
	for (const row of mr ?? []) metodos[row.id] = metodoDeFila(row);
	const { data: fr } = await db.from("proyeccion_formula").select("*").eq("de_fabrica", false);
	for (const row of fr ?? []) {
		const m = metodoDeFormula(row);
		if (m) metodos[m.id] = m;
	}
	const { data: rr, error: eRegla } = await db.from("proyeccion_regla").select("*").eq("periodo", periodo).eq("activa", true);
	if (eRegla) throw new Error("No se pudieron leer las reglas: " + eRegla.message);
	const reglasBase = (rr ?? []).filter((r) => !r.eliminada);
	if (reglasBase.length === 0) throw new Error(`sin reglas activas para ${periodo}: no se publica con datos incompletos.`);
	const historico = [];
	for (let desde = 0;; desde += 1e3) {
		const { data: pagina, error: eHist } = await db.from("gyp_historico_mensual").select("periodo,empresa,concepto,monto_usd,es_venta").range(desde, desde + 999);
		if (eHist) throw new Error("No se pudo leer la historia mensual: " + eHist.message);
		if (!pagina || pagina.length === 0) break;
		historico.push(...pagina);
		if (pagina.length < 1e3) break;
	}
	const series = {};
	if (historico.length) {
		const prevPeriodos = [...new Set(historico.map((h) => h.periodo))].sort().filter((p) => p < periodo);
		for (const h of historico) {
			const key = h.empresa + "|" + h.concepto;
			if (!series[key]) series[key] = {
				a: 0,
				s: new Array(prevPeriodos.length).fill(null)
			};
			if (h.periodo === periodo) series[key].a += h.monto_usd;
			else {
				const idx = prevPeriodos.indexOf(h.periodo);
				if (idx >= 0) series[key].s[idx] = (series[key].s[idx] ?? 0) + h.monto_usd;
			}
		}
	}
	const pp = [];
	for (let desde = 0;; desde += 1e3) {
		const { data: pagina, error: ePpto } = await db.from("gyp_historico_cuenta").select("empresa,concepto,presupuesto").eq("periodo", periodo).range(desde, desde + 999);
		if (ePpto) throw new Error("No se pudo leer el presupuesto: " + ePpto.message);
		if (!pagina || pagina.length === 0) break;
		pp.push(...pagina);
		if (pagina.length < 1e3) break;
	}
	const ppto = /* @__PURE__ */ new Map();
	for (const f of pp) {
		const key = f.empresa + "|" + f.concepto;
		ppto.set(key, (ppto.get(key) ?? 0) + (Number(f.presupuesto) || 0));
	}
	const reglas = reglasBase.map((r, i) => {
		const sc = series[r.empresa + "|" + r.concepto] || {
			a: 0,
			s: []
		};
		return {
			key: "r" + i,
			empresa: r.empresa,
			concepto: r.concepto,
			grupo: r.grupo_pl,
			metodo: r.formula_id != null ? idMetodoDeFormula(r.formula_id) : r.metodo,
			valor: r.valor,
			n: r.n ?? null,
			nombre: r.nombre ?? null,
			detalle: r.detalle ?? null,
			causado: r.causado,
			escenarios: r.escenarios,
			nivel: r.nivel,
			condicion: normalizarCondicion(r.condicion),
			combinada: r.combinada,
			cc: r.centro_costo,
			cuenta: r.cuenta_contable,
			pais: PAIS[r.empresa] || r.empresa,
			tasaMensual: null,
			serie: (sc.s || []).map((x) => x == null ? NaN : x),
			acum: sc.a || 0,
			nueva: false,
			presupuesto: ppto.get(r.empresa + "|" + r.concepto) ?? null
		};
	});
	const { diaDelCorte, diasDelMes } = datosDelCorte(periodo, corte);
	return {
		reglas,
		metodos,
		params: paramsMotor,
		empresas: EMPRESAS,
		gn,
		corte,
		diaDelCorte,
		diasDelMes,
		fuenteVentaProyectada
	};
}
//#endregion
//#region supabase/functions/corrida-programada/index.ts
const corsHeaders = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
	"Access-Control-Allow-Methods": "POST, OPTIONS"
};
/**
* Inserta una fila de bitácora y devuelve su id, para luego cerrarla con
* `cerrarCorrida`. `origen` es siempre 'programada' en esta función.
*/
async function abrirCorrida(db, periodo, paso, estado, extra = {}) {
	const { data, error } = await db.from("proyeccion_corrida").insert({
		periodo,
		origen: "programada",
		paso,
		estado,
		filas: extra.filas ?? null,
		corte: extra.corte ?? null,
		mensaje: extra.mensaje ?? null,
		lanzada_por: LANZADA_POR,
		fin: estado === "en_curso" ? null : (/* @__PURE__ */ new Date()).toISOString()
	}).select("id").single();
	if (error) {
		console.error("proyeccion_corrida insert falló:", error.message);
		return null;
	}
	return data.id;
}
/** Cierra una corrida `en_curso` previamente abierta con su estado terminal. */
async function cerrarCorrida(db, id, estado, extra = {}) {
	if (id == null) return;
	const patch = {
		estado,
		fin: (/* @__PURE__ */ new Date()).toISOString()
	};
	if (extra.mensaje !== void 0) patch.mensaje = extra.mensaje;
	if (extra.filas !== void 0) patch.filas = extra.filas;
	if (extra.corte !== void 0) patch.corte = extra.corte;
	const { error } = await db.from("proyeccion_corrida").update(patch).eq("id", id);
	if (error) console.error("proyeccion_corrida update falló:", error.message);
}
/**
* Devuelve 'aaaa-mm' del mes vigente EN LA ZONA de la config (Caracas por
* defecto). La zona viaja con el dato: se usa Intl para proyectar "ahora" a la
* zona, en vez de restar −4 a mano (R-27.2). Así el mes de trabajo cambia a la
* medianoche de Caracas, no a la de UTC.
*/
function periodoVigente(zona) {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: zona,
		year: "numeric",
		month: "2-digit"
	}).format(/* @__PURE__ */ new Date()).slice(0, 7);
}
/** Quién lanzó la corrida, para la bitácora. Se fija por petición en el handler. */
let LANZADA_POR = "pg_cron";
/** Una corrida `en_curso` más vieja que esto se da por caída y no bloquea. */
const CORRIDA_COLGADA_MS = 1800 * 1e3;
/** Fecha y hora "de pared" de un instante en la zona dada. */
function partesEnZona(instante, zona) {
	const f = new Intl.DateTimeFormat("en-CA", {
		timeZone: zona,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23"
	});
	const p = Object.fromEntries(f.formatToParts(instante).map((x) => [x.type, x.value]));
	return {
		fecha: `${p.year}-${p.month}-${p.day}`,
		anio: +p.year,
		mes: +p.month,
		dia: +p.day,
		hora: +p.hour,
		minuto: +p.minute,
		segundo: +p.second
	};
}
/**
* Instante UTC que corresponde a `fecha` + `hora` (HH:MM) de pared en `zona`.
* Se calcula el desfase de la zona con Intl en vez de escribir −4 a mano (R-27.2).
*/
function instanteDeLocal(fecha, hora, zona) {
	const [a, m, d] = fecha.split("-").map(Number);
	const [hh, mm] = hora.split(":").map(Number);
	const supuesto = Date.UTC(a, m - 1, d, hh, mm, 0);
	const p = partesEnZona(new Date(supuesto), zona);
	const comoUtc = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
	return new Date(supuesto - (comoUtc - supuesto));
}
/** Día ISO (1 = lunes … 7 = domingo) de una fecha 'aaaa-mm-dd'. */
function diaIso(fecha) {
	const [a, m, d] = fecha.split("-").map(Number);
	return (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7 + 1;
}
/**
* Decide si la corrida programada toca ahora: hoy (en la zona) es un día de la
* frecuencia, ya pasó `hora_local` y no hubo corrida programada desde entonces.
* Devuelve el instante programado de hoy para la bitácora.
*/
async function tocaAhora(db, prog, zona) {
	const ahora = /* @__PURE__ */ new Date();
	const hoy = partesEnZona(ahora, zona).fecha;
	const iso = diaIso(hoy);
	if (!(prog.frecuencia === "habiles" ? iso >= 1 && iso <= 5 : prog.frecuencia === "semanal" ? iso === (prog.dia_semana ?? 1) : true)) return {
		toca: false,
		motivo: `hoy (${hoy}) no toca según la frecuencia ${prog.frecuencia}.`
	};
	const programada = instanteDeLocal(hoy, prog.hora_local.slice(0, 5), zona);
	if (ahora < programada) return {
		toca: false,
		motivo: `aún no son las ${prog.hora_local.slice(0, 5)} en ${zona}.`
	};
	const { data, error } = await db.from("proyeccion_corrida").select("id").eq("origen", "programada").gte("inicio", programada.toISOString()).limit(1);
	if (error) throw new Error(`No se pudo leer la bitácora: ${error.message}`);
	if (data && data.length > 0) return {
		toca: false,
		motivo: `ya corrió hoy después de las ${prog.hora_local.slice(0, 5)}.`
	};
	return {
		toca: true,
		motivo: `programada ${hoy} ${prog.hora_local.slice(0, 5)} (${zona}).`
	};
}
/**
* Cuántas filas dejó Fabric en `gyp_historico_mensual` para el periodo. La
* corrida NO consulta Fabric: recalcula con lo último que Fabric escribió.
*/
async function filasHistoricoDelMes(db, periodo) {
	const { count, error } = await db.from("gyp_historico_mensual").select("periodo", {
		count: "exact",
		head: true
	}).eq("periodo", periodo);
	if (error) throw new Error(`No se pudo leer gyp_historico_mensual: ${error.message}`);
	return count ?? 0;
}
/**
* Determina si los datos del mes están "frescos" para publicar. Lee el `corte`
* de la extracción en `proyeccion_parametro` y el `corte` de la última
* publicación registrada en `proyeccion_corrida`.
*
* Son VIEJOS (no se debe publicar) cuando:
*   - no hay `corte` de extracción para el periodo, o
*   - el `corte` de la extracción NO avanzó respecto al de la última publicación.
*
* (La condición "la extracción no es del día" se interpreta aquí como que el
* corte no haya avanzado desde la última publicación; el sello de "última
* extracción" lo escribe Fabric en `proyeccion_parametro` y se muestra en
* pantalla —R-27.9—, pero la señal operativa dura es el avance del corte, igual
* que en refrescar-proyeccion-fabric.)
*/
async function datosFrescos(db, periodo) {
	const { data: params, error: eParam } = await db.from("proyeccion_parametro").select("corte").eq("periodo", periodo).not("corte", "is", null);
	if (eParam) throw eParam;
	const cortes = (params ?? []).map((r) => r.corte).filter((c) => !!c).sort();
	const corteExtraccion = cortes.length ? cortes[cortes.length - 1] : null;
	if (!corteExtraccion) return {
		frescos: false,
		corteExtraccion: null,
		motivo: "la extracción del mes no tiene corte (Fabric no ha escrito datos)."
	};
	const { data: ultima, error: eCorr } = await db.from("proyeccion_corrida").select("corte").eq("periodo", periodo).eq("paso", "publicacion").eq("estado", "ok").order("inicio", { ascending: false }).limit(1);
	if (eCorr) throw eCorr;
	const cortePublicado = ultima?.[0]?.corte ?? null;
	if (cortePublicado && corteExtraccion <= cortePublicado) return {
		frescos: false,
		corteExtraccion,
		motivo: `el corte no avanzó desde la última publicación (publicado ${cortePublicado}, extracción ${corteExtraccion}).`
	};
	return {
		frescos: true,
		corteExtraccion
	};
}
/**
* Corre una versión ligera del checklist de publicación (CP-44). El checklist
* COMPLETO —prueba contable de Renta Bruta en las 6 empresas, llaves por
* escenario según CP-49, Combinada ⊂ dim_cuenta, FECHA=día 1, Pais lleno,
* Tasa_Mensual solo Cofersa/Mundial, sin Combinadas repetidas por escenario,
* suma de reglas por cuenta + resto = concepto, y el aviso (no bloqueante) de
* variación grande del total USD por empresa— es la tarea 22.1 en
* `src/pages/proyeccion-gyp/checklist.ts`.
*
* Aquí se implementan solo las comprobaciones que esta función puede hacer con
* las filas en mano, de forma barata, y se deja el hook para delegar en el
* checklist completo cuando exista. Si algún ítem BLOQUEANTE falla, la corrida NO
* publica (CP-56 #3 / R-27.5).
*/
function checklistMinimo(filas, periodo, dimCuenta) {
	const items = [];
	const dia1 = `${periodo.slice(0, 7)}-01`;
	const fechasMalas = filas.filter((f) => String(f.fecha).slice(0, 10) !== dia1);
	items.push({
		nombre: "FECHA = día 1 del periodo",
		bloqueante: true,
		ok: fechasMalas.length === 0,
		detalle: fechasMalas.length ? `${fechasMalas.length} fila(s) con FECHA distinta de ${dia1}.` : void 0
	});
	const sinPais = filas.filter((f) => !f.pais || String(f.pais).trim() === "");
	items.push({
		nombre: "Pais lleno",
		bloqueante: true,
		ok: sinPais.length === 0,
		detalle: sinPais.length ? `${sinPais.length} fila(s) sin país.` : void 0
	});
	const conTasa = /* @__PURE__ */ new Set(["Cofersa", "Mundial"]);
	const tasaMala = filas.filter((f) => {
		return conTasa.has(f.empresa) !== (f.tasa_mensual != null);
	});
	items.push({
		nombre: "Tasa_Mensual solo Cofersa/Mundial",
		bloqueante: true,
		ok: tasaMala.length === 0,
		detalle: tasaMala.length ? (() => {
			const faltan = tasaMala.filter((f) => conTasa.has(f.empresa));
			const sobran = tasaMala.length - faltan.length;
			const partes = [];
			if (faltan.length) {
				const emps = [...new Set(faltan.map((f) => f.empresa))].join(", ");
				partes.push(`${faltan.length} fila(s) de ${emps} sin Tasa_Mensual`);
			}
			if (sobran) partes.push(`${sobran} fila(s) venezolanas con Tasa_Mensual`);
			return partes.join("; ") + ".";
		})() : void 0
	});
	const porEscenario = /* @__PURE__ */ new Map();
	const repetidas = [];
	for (const f of filas) {
		const esc = String(f.proyeccion);
		if (!porEscenario.has(esc)) porEscenario.set(esc, /* @__PURE__ */ new Set());
		const vistas = porEscenario.get(esc);
		if (vistas.has(f.combinada)) repetidas.push(`${esc}:${f.combinada}`);
		else vistas.add(f.combinada);
	}
	items.push({
		nombre: "Sin Combinada repetida por escenario",
		bloqueante: true,
		ok: repetidas.length === 0,
		detalle: repetidas.length ? `${repetidas.length} repetición(es): ${repetidas.slice(0, 5).join(", ")}…` : void 0
	});
	if (dimCuenta) {
		const huerfanas = [...new Set(filas.map((f) => f.combinada).filter((c) => !dimCuenta.has(c)))];
		items.push({
			nombre: "Combinada ⊂ dim_cuenta",
			bloqueante: true,
			ok: huerfanas.length === 0,
			detalle: huerfanas.length ? `${huerfanas.length} Combinada(s) huérfana(s): ${huerfanas.slice(0, 5).join(", ")}…` : void 0
		});
	}
	const tieneEsc1 = filas.some((f) => Number(f.proyeccion) === 1);
	const tieneEsc2 = filas.some((f) => Number(f.proyeccion) === 2);
	items.push({
		nombre: "Los dos escenarios presentes",
		bloqueante: true,
		ok: tieneEsc1 && tieneEsc2,
		detalle: tieneEsc1 && tieneEsc2 ? void 0 : `falta el escenario ${!tieneEsc1 ? "1 (Proyectado)" : "2 (Causado)"}.`
	});
	return items;
}
/**
* Invoca la Edge Function `publicar-proyeccion` (ya existe) con las filas de los
* DOS escenarios. Esa función hace el filtro por escenario (CP-49), la fusión por
* Combinada (CP-06), la validación contra dim_cuenta (CP-07) y el `DELETE`+`INSERT`
* idempotente por `(periodo, escenario)` vía la RPC transaccional
* `publicar_proyeccion` (CP-02/CP-03). No se reimplementa nada de eso aquí.
*/
async function publicar(supabaseUrl, serviceKey, periodo, filas, dimCuenta) {
	const resp = await fetch(`${supabaseUrl}/functions/v1/publicar-proyeccion`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${serviceKey}`,
			apikey: serviceKey
		},
		body: JSON.stringify({
			periodo,
			filas,
			dimCuenta
		})
	});
	const cuerpo = await resp.json().catch(() => null);
	if (!resp.ok || !cuerpo || cuerpo.ok !== true) return {
		ok: false,
		error: (cuerpo && (cuerpo.error || cuerpo.mensaje)) ?? `publicar-proyeccion respondió ${resp.status}`,
		cuerpo
	};
	return {
		ok: true,
		publicado: cuerpo.publicado,
		cuerpo
	};
}
serve(async (req) => {
	if (req.method === "OPTIONS") return new Response(null, {
		headers: corsHeaders,
		status: 204
	});
	const log = [];
	const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
	const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
	const db = createClient(supabaseUrl, serviceKey, { auth: {
		autoRefreshToken: false,
		persistSession: false
	} });
	try {
		const body = await req.json().catch(() => ({}));
		const { data: progRow, error: eProg } = await db.from("proyeccion_programacion").select("id, activa, frecuencia, dia_semana, hora_local, zona, exige_datos_frescos, periodo").eq("id", 1).single();
		if (eProg) throw new Error(`No se pudo leer proyeccion_programacion: ${eProg.message}`);
		const prog = progRow;
		const zona = prog.zona || "America/Caracas";
		const manual = body.manual === true;
		LANZADA_POR = manual ? "manual" : "pg_cron";
		if (!prog.activa && !manual) {
			log.push("programación pausada (activa=false): no se ejecuta.");
			return json({
				ok: true,
				ejecutada: false,
				motivo: "pausada",
				log
			});
		}
		if (!manual) {
			const t = await tocaAhora(db, prog, zona);
			log.push(t.motivo);
			if (!t.toca) return json({
				ok: true,
				ejecutada: false,
				motivo: "fuera_de_horario",
				log
			});
		}
		let periodoConfig = null;
		{
			const { data: cfg, error: eCfg } = await db.from("proyeccion_config").select("periodo_trabajo").eq("id", 1).maybeSingle();
			if (eCfg) log.push(`aviso: no se pudo leer proyeccion_config (${eCfg.message}).`);
			else periodoConfig = cfg?.periodo_trabajo ?? null;
		}
		const periodo = typeof body.periodo === "string" && body.periodo || periodoConfig || prog.periodo || periodoVigente(zona);
		if (!periodoConfig && !prog.periodo) log.push(`aviso: sin mes de trabajo fijado; se usa el del calendario (${periodo}).`);
		log.push(`periodo de trabajo: ${periodo} (zona ${zona})`);
		const limiteColgada = (/* @__PURE__ */ new Date(Date.now() - CORRIDA_COLGADA_MS)).toISOString();
		await db.from("proyeccion_corrida").update({
			estado: "error",
			fin: (/* @__PURE__ */ new Date()).toISOString(),
			mensaje: "quedó en curso más de 30 min; se da por caída."
		}).eq("periodo", periodo).eq("estado", "en_curso").lt("inicio", limiteColgada);
		const { data: enCurso, error: eCurso } = await db.from("proyeccion_corrida").select("id, paso, inicio").eq("periodo", periodo).eq("estado", "en_curso").limit(1);
		if (eCurso) throw new Error(`No se pudo comprobar solapamiento: ${eCurso.message}`);
		if (enCurso && enCurso.length > 0) {
			const msg = "la corrida anterior sigue en curso; esta se omite.";
			log.push(msg);
			await abrirCorrida(db, periodo, "calculo", "omitida", { mensaje: msg });
			return json({
				ok: true,
				ejecutada: false,
				motivo: "solapamiento",
				periodo,
				log
			});
		}
		const filasMes = await filasHistoricoDelMes(db, periodo);
		if (filasMes === 0) {
			const msg = `gyp_historico_mensual no tiene datos de ${periodo}: Fabric aún no escribió el mes. Se conserva lo publicado.`;
			log.push(msg);
			await abrirCorrida(db, periodo, "calculo", "omitida", { mensaje: msg });
			return json({
				ok: true,
				ejecutada: false,
				motivo: "sin_datos",
				periodo,
				log
			});
		}
		log.push(`datos de Fabric en gyp_historico_mensual: ${filasMes} filas de ${periodo}.`);
		const forzar = body.forzar === true;
		let corteExtraccion = null;
		if (prog.exige_datos_frescos && !forzar) {
			const f = await datosFrescos(db, periodo);
			corteExtraccion = f.corteExtraccion;
			if (!f.frescos) {
				const msg = `datos viejos: ${f.motivo} Se conserva lo publicado.`;
				log.push(msg);
				await abrirCorrida(db, periodo, "calculo", "omitida", {
					mensaje: msg,
					corte: f.corteExtraccion
				});
				return json({
					ok: true,
					ejecutada: false,
					motivo: "datos_viejos",
					periodo,
					log
				});
			}
			log.push(`datos frescos: corte de extracción ${corteExtraccion}.`);
		} else {
			log.push(forzar ? "guardia de datos frescos saltada por 'forzar'." : "guardia de datos frescos desactivada en la config.");
			const { data: params } = await db.from("proyeccion_parametro").select("corte").eq("periodo", periodo).not("corte", "is", null);
			const cortes = (params ?? []).map((r) => r.corte).filter((c) => !!c).sort();
			corteExtraccion = cortes.length ? cortes[cortes.length - 1] : null;
		}
		const idCalculo = await abrirCorrida(db, periodo, "calculo", "en_curso", { corte: corteExtraccion });
		const dimCuenta = Array.isArray(body.dimCuenta) ? body.dimCuenta.map(String) : void 0;
		let filas = Array.isArray(body.filas) ? body.filas : [];
		let mensajeVenta;
		try {
			if (filas.length === 0) {
				const insumos = await cargarInsumos(db, periodo);
				if (insumos.corte && !corteExtraccion) corteExtraccion = insumos.corte;
				filas = construirFilasEscenarios(periodo, insumos);
				if (filas.length === 0) throw new Error("el motor no produjo filas (sin reglas activas para el periodo).");
				log.push(`recálculo server-side ok: ${filas.length} filas de los dos escenarios.`);
				try {
					const rv = resumenVentaSim(calcular({
						...insumos,
						escenario: "PROYECCION"
					}).fuenteVenta, insumos.params, insumos.empresas, insumos.corte, insumos.fuenteVentaProyectada);
					mensajeVenta = rv.elegida === "mayor" ? "venta proyectada: Mayor (elegida en Parámetros) en " + (rv.aplicativo.join(", ") || "ninguna") + "." : "venta proyectada: SIM en " + (rv.conSim.join(", ") || "ninguna") + "; en 0 (SIM vacío) en " + (rv.sinDatoSim.join(", ") || "ninguna") + "; aplicativo en " + (rv.aplicativo.join(", ") || "ninguna") + "." + (rv.avisos.length ? " " + rv.avisos.join(" ") : "");
					log.push(mensajeVenta);
				} catch (_e) {}
			} else log.push(`filas recibidas en el body: ${filas.length} (no se recalcula).`);
		} catch (errCalc) {
			const msg = "recálculo falló: " + String(errCalc instanceof Error ? errCalc.message : errCalc);
			log.push(msg);
			await cerrarCorrida(db, idCalculo, "error", {
				mensaje: msg,
				filas: 0
			});
			return json({
				ok: false,
				ejecutada: false,
				motivo: "calculo",
				periodo,
				log
			}, 200);
		}
		await cerrarCorrida(db, idCalculo, "ok", {
			filas: filas.length,
			corte: corteExtraccion,
			...mensajeVenta ? { mensaje: mensajeVenta } : {}
		});
		let catalogo = null;
		if (dimCuenta) catalogo = new Set(dimCuenta);
		else {
			const dc = [];
			for (let desde = 0;; desde += 1e3) {
				const { data: pagina, error: eCat } = await db.from("dim_cuenta").select("combinada").range(desde, desde + 999);
				if (eCat) throw new Error("No se pudo leer dim_cuenta: " + eCat.message);
				if (!pagina || pagina.length === 0) break;
				dc.push(...pagina);
				if (pagina.length < 1e3) break;
			}
			if (dc.length) catalogo = new Set(dc.map((r) => r.combinada));
		}
		const items = checklistMinimo(filas, periodo, catalogo);
		const fallos = items.filter((i) => i.bloqueante && !i.ok);
		if (fallos.length > 0) {
			const msg = "checklist bloqueante (CP-44) falló: " + fallos.map((f) => `${f.nombre}${f.detalle ? ` — ${f.detalle}` : ""}`).join("; ");
			log.push(msg);
			await abrirCorrida(db, periodo, "publicacion", "error", {
				mensaje: msg,
				corte: corteExtraccion
			});
			return json({
				ok: false,
				ejecutada: false,
				motivo: "checklist",
				periodo,
				fallos,
				log
			}, 200);
		}
		log.push(`checklist CP-44 (mínimo): ${items.length} ítems ok.`);
		const idPub = await abrirCorrida(db, periodo, "publicacion", "en_curso", { corte: corteExtraccion });
		const res = await publicar(supabaseUrl, serviceKey, periodo, filas, dimCuenta);
		if (!res.ok) {
			const msg = `publicación falló: ${res.error}`;
			log.push(msg);
			await cerrarCorrida(db, idPub, "error", {
				mensaje: msg,
				corte: corteExtraccion
			});
			return json({
				ok: false,
				ejecutada: false,
				motivo: "publicacion",
				periodo,
				detalle: res.cuerpo,
				log
			}, 200);
		}
		await cerrarCorrida(db, idPub, "ok", {
			filas: Object.values(res.publicado ?? {}).reduce((a, b) => a + b, 0),
			corte: corteExtraccion
		});
		log.push(`publicación ok: ${JSON.stringify(res.publicado)} filas por escenario.`);
		return json({
			ok: true,
			ejecutada: true,
			periodo,
			corte: corteExtraccion,
			publicado: res.publicado,
			log
		});
	} catch (err) {
		const msg = String(err instanceof Error ? err.message : err);
		log.push(`error inesperado: ${msg}`);
		return json({
			ok: false,
			error: msg,
			log
		}, 500);
	}
});
/** Respuesta JSON con los headers de CORS. */
function json(payload, status = 200) {
	return new Response(JSON.stringify(payload, null, 2), {
		status,
		headers: {
			...corsHeaders,
			"Content-Type": "application/json"
		}
	});
}
//#endregion
