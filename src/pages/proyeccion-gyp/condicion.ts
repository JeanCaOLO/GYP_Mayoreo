/**
 * Reglas condicionales de la Proyección del GyP — «si pasa A, regla 1; si no,
 * si pasa B, regla 2; si no, si pasa C, regla 3; … si no se cumple ninguna,
 * la última».
 *
 * Pedido de Control (24-nov-2026): que una regla pueda decidir entre varias
 * formas de estimar según un monto. Primero fueron dos ramas (26-nov-2026: N).
 *
 *   - Regla 1      → la regla tal como está (su método, valor, meses y causado).
 *                    Se aplica si se cumple la condición principal.
 *   - Reglas 2…N−1 → `ademas`, en orden. Cada una con SU condición y SU método.
 *                    Se aplica la PRIMERA cuya condición se cumpla.
 *   - Regla N      → `sino`. Se aplica si no se cumple ninguna condición.
 *
 * Con `ademas` vacío es exactamente lo de antes: «si se cumple, regla 1; si no,
 * regla 2». Una condición guardada antes del 26-nov se lee igual y da lo mismo.
 *
 * ── Qué se puede mirar (el «sujeto») ──
 * De la cuenta de la regla:
 *   - `acumulado`   → lo que trae la cuenta al corte (el real del mes en curso).
 *   - `proyectado`  → lo que da la REGLA 1 en el escenario proyectado.
 *   - `causado`     → lo que da la REGLA 1 en el escenario causado.
 *   - `promedio`    → promedio de los últimos N meses (N = `meses`; el MISMO
 *                     cálculo que el método «promedio», ver serie.ts).
 *   - `ultimo`      → el último mes con registro (el «mes pasado»).
 *   - `presupuesto` → el presupuesto del mes de la cuenta.
 * De la empresa de la regla (2-dic-2026):
 *   - `venta_acumulada`  → la venta al corte: Σ acumulado de sus reglas de Ventas.
 *   - `venta_proyectada` → la venta que da la regla 1 en el proyectado: el mismo
 *                          número que usan los «% de la venta» (engine.ts).
 * Todas las condiciones de la cascada miran esos mismos montos: la condición de
 * la regla 3 no mira lo que daría la regla 2, mira lo de la 1.
 *
 * ── Contra qué se compara ──
 * Un número fijo (`valor`), u OTRO monto por un factor (`contra`, 2-dic-2026):
 * «el acumulado es mayor o igual que 1,2 × el promedio de 3 meses». `contra`
 * solo vale con operadores de un límite; «entre» y «fuera de» usan números.
 *
 * ── Cómo se resuelve (dos pasadas) ──
 *   1. Se corren los dos escenarios con TODAS las reglas en su regla 1. De ahí
 *      salen el proyectado y el causado de cada una.
 *   2. Cada regla condicional decide su rama con esos números y el acumulado.
 *   3. Se corren los dos escenarios otra vez, cada regla con la rama elegida.
 *
 * La rama se decide UNA vez y se aplica en LOS DOS escenarios. Si se decidiera
 * por separado en cada escenario, el proyectado podría salir de la regla 1 y el
 * causado de la regla 3 de la misma cuenta, y nadie sabría explicar el número.
 *
 * ── Solo en el causado (`aplica: 'causado'`, 3-dic-2026) ──
 * Pedido de Control: «que la condición cambie el causado y el proyectado siga con
 * la regla 1». Con `aplica: 'causado'` la rama elegida se usa SOLO en el escenario
 * causado; el proyectado corre siempre con la regla 1. Es una decisión explícita
 * del usuario, no el desfase que se evita arriba. Sin `aplica` (todo lo guardado
 * antes del 3-dic) vale para los dos, como siempre.
 *
 * ── La misma forma de arriba (`MISMA_FORMA`, 3-dic-2026) ──
 * Una regla alternativa puede decir «la misma forma que la regla 1» y cambiar
 * solo cómo se causa. Así no hay que repetir método, meses y valor (y no se
 * desfasan si alguien cambia la regla 1 después).
 *
 * ── Los signos ──
 * Se compara con el signo CRUDO, el mismo que muestra la pestaña Reglas: los
 * ingresos vienen negativos (créditos). «Venta mayor que 1.000.000» en crudo es
 * `< −1.000.000`. Para no obligar a nadie a pensar eso existe `absoluto`, que
 * compara sin signo.
 *
 * ── Límite conocido ──
 * Si una regla condicional mira el proyectado de su regla 1 y esa regla 1 lee
 * OTRA regla condicional (un % de un concepto que también es condicional), la
 * pasada 1 usa la regla 1 de la otra, no su rama final. No itera hasta
 * estabilizar: con reglas encadenadas así, conviene que la condición mire el
 * acumulado, que no depende de nadie.
 *
 * Módulo PURO: sin React ni Supabase. Sin ninguna regla condicional,
 * `resolverCondiciones` devuelve las mismas reglas y el motor no se entera, así
 * que el oráculo de 190 casos no se mueve.
 */

import type { Causado, Metodo, Regla } from './engine';
import { prom, ultimo } from './serie';

/** Qué monto mira la condición. */
export type SujetoCondicion =
  | 'acumulado'
  | 'proyectado'
  | 'causado'
  | 'promedio'
  | 'ultimo'
  | 'presupuesto'
  | 'venta_acumulada'
  | 'venta_proyectada';

/** Meses del promedio cuando la condición no los dice. */
export const MESES_DEFECTO = 3;

/** «Otro monto» contra el que se compara: `factor × monto(sujeto)`. */
export interface ContraCondicion {
  sujeto: SujetoCondicion;
  /** Meses, solo si `sujeto` es `promedio`. */
  meses?: number | null;
  factor: number;
}

/** Cómo se compara. `entre` y `fuera` usan `valor` y `valor2` (incluidos). */
export type OperadorCondicion = '>' | '>=' | '<' | '<=' | '=' | '!=' | 'entre' | 'fuera';

/** Dónde aplica la rama elegida: en los dos escenarios o solo en el causado. */
export type AplicaCondicion = 'ambos' | 'causado';

/**
 * Método de una regla alternativa que significa «la misma forma que la regla 1»:
 * conserva su método, meses y valor, y solo cambia cómo se causa.
 */
export const MISMA_FORMA = 'igual_regla1';

/** Una regla alternativa (2, 3, … o la última): cómo se estima si le toca. */
export interface ReglaAlternativa {
  /** Id del método, o {@link MISMA_FORMA}. */
  metodo: string;
  /** Sobrescribe el valor del método (% en tanto por uno, o monto). */
  valor: number | null;
  /** Meses a mirar (promedio, mediana, según la venta). */
  n: number | null;
  /** Cómo se causa. Sin él, conserva el causado de la regla 1. */
  causado?: Causado;
}

/** Una comparación: «el acumulado es mayor que 50.000». */
export interface Comparacion {
  sujeto: SujetoCondicion;
  /** Meses, solo si `sujeto` es `promedio`. Ausente = {@link MESES_DEFECTO}. */
  meses?: number | null;
  operador: OperadorCondicion;
  /** Límite fijo. Se ignora si hay `contra`. */
  valor: number;
  /** Límite superior; solo `entre` y `fuera`. */
  valor2?: number | null;
  /** Compara sin signo (|monto|), en los DOS lados. Útil con ingresos, que vienen negativos. */
  absoluto?: boolean;
  /** Compara contra otro monto (× factor) en vez de `valor`. */
  contra?: ContraCondicion | null;
}

/** Un escalón intermedio de la cascada: si se cumple `Comparacion`, `regla`. */
export interface CasoCondicion extends Comparacion {
  regla: ReglaAlternativa;
}

/**
 * Condición de una regla. Se guarda tal cual en `proyeccion_regla.condicion`.
 *
 * Los campos de `Comparacion` en la raíz son la condición de la REGLA 1; así se
 * guardaban antes del 26-nov y así se siguen guardando, para no migrar nada.
 */
export interface CondicionRegla extends Comparacion {
  /** Reglas 2…N−1, en el orden en que se evalúan. Vacío o ausente = solo dos ramas. */
  ademas?: CasoCondicion[];
  /** La última regla: si no se cumple ninguna condición. */
  sino: ReglaAlternativa;
  /** Dónde aplica la rama elegida. Ausente = `'ambos'` (lo de antes del 3-dic). */
  aplica?: AplicaCondicion;
}

/** Qué decidió una regla condicional, para mostrarlo y explicarlo. */
export interface DecisionCondicion {
  /**
   * Regla que se aplicó: 1 = la regla tal cual; 2…N−1 = `ademas[rama − 2]`;
   * N = `sino` (N = total de ramas, ver {@link numeroDeRamas}).
   */
  rama: number;
  /**
   * El monto de la condición que decidió (ya con `absoluto` aplicado). Si no se
   * cumplió ninguna, el de la condición de la regla 1.
   */
  monto: number;
  /** ¿Se cumplió alguna condición? `false` = se aplicó la última regla. */
  cumple: boolean;
  /** El límite contra el que se comparó, si era otro monto (`contra`). */
  umbral?: number;
  /** La rama solo se aplica en el causado; el proyectado va con la regla 1. */
  soloCausado?: boolean;
}

/**
 * Los montos que una condición puede mirar. Los opcionales faltan en llamadas
 * viejas (o en pruebas) y valen 0; `serie` vacía da promedio y último en 0,
 * igual que el método «promedio» sin historia.
 */
export interface MontosCondicion {
  acumulado: number;
  proyectado: number;
  causado: number;
  /** Serie mensual de la cuenta (para `promedio` y `ultimo`). */
  serie?: number[];
  presupuesto?: number;
  ventaAcumulada?: number;
  ventaProyectada?: number;
}

export const SUJETOS: { id: SujetoCondicion; label: string; grupo: 'cuenta' | 'empresa' }[] = [
  { id: 'acumulado', label: 'El real al corte', grupo: 'cuenta' },
  { id: 'proyectado', label: 'El proyectado de la forma de arriba', grupo: 'cuenta' },
  { id: 'causado', label: 'El causado de la forma de arriba', grupo: 'cuenta' },
  { id: 'promedio', label: 'El promedio de los últimos meses', grupo: 'cuenta' },
  { id: 'ultimo', label: 'El mes pasado', grupo: 'cuenta' },
  { id: 'presupuesto', label: 'El presupuesto del mes', grupo: 'cuenta' },
  { id: 'venta_acumulada', label: 'La venta de la empresa al corte', grupo: 'empresa' },
  { id: 'venta_proyectada', label: 'La venta proyectada de la empresa', grupo: 'empresa' },
];

/** El monto crudo (con signo) de un sujeto. */
export function montoDeSujeto(sujeto: SujetoCondicion, meses: number | null | undefined, m: MontosCondicion): number {
  switch (sujeto) {
    case 'acumulado':
      return m.acumulado ?? 0;
    case 'proyectado':
      return m.proyectado ?? 0;
    case 'causado':
      return m.causado ?? 0;
    case 'promedio':
      return prom(m.serie ?? [], meses && meses >= 1 ? meses : MESES_DEFECTO);
    case 'ultimo':
      return ultimo(m.serie ?? []);
    case 'presupuesto':
      return m.presupuesto ?? 0;
    case 'venta_acumulada':
      return m.ventaAcumulada ?? 0;
    case 'venta_proyectada':
      return m.ventaProyectada ?? 0;
    default:
      return 0;
  }
}

/**
 * Venta de cada empresa al corte: Σ acumulado de sus reglas de Ventas. El mismo
 * criterio con el que el motor arma la venta (`concepto === 'Ventas'`): dos
 * reglas de Ventas de una empresa se SUMAN. Lo usan el motor y la pantalla.
 */
export function ventaAcumuladaPorEmpresa(reglas: Regla[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of reglas) {
    if (r.concepto === 'Ventas') out[r.empresa] = (out[r.empresa] ?? 0) + (r.acum ?? 0);
  }
  return out;
}

export const OPERADORES: { id: OperadorCondicion; label: string }[] = [
  { id: '>', label: 'es mayor que' },
  { id: '>=', label: 'es mayor o igual que' },
  { id: '<', label: 'es menor que' },
  { id: '<=', label: 'es menor o igual que' },
  { id: '=', label: 'es igual a' },
  { id: '!=', label: 'es distinto de' },
  { id: 'entre', label: 'está entre' },
  { id: 'fuera', label: 'está fuera de' },
];

const SUJETO_CORTO: Record<SujetoCondicion, string> = {
  acumulado: 'el real al corte',
  proyectado: 'el proyectado',
  causado: 'el causado',
  promedio: 'el promedio',
  ultimo: 'el mes pasado',
  presupuesto: 'el presupuesto',
  venta_acumulada: 'la venta de la empresa al corte',
  venta_proyectada: 'la venta proyectada de la empresa',
};

/** «el promedio de 3 meses», «el acumulado»… para frases y para la línea «Hoy». */
export function nombreSujeto(sujeto: SujetoCondicion, meses?: number | null): string {
  if (sujeto === 'promedio') return `el promedio de ${meses && meses >= 1 ? meses : MESES_DEFECTO} meses`;
  return SUJETO_CORTO[sujeto] ?? sujeto;
}

/** Tolerancia de «igual»: medio céntimo, el mismo umbral que usa la pantalla. */
const TOLERANCIA = 0.005;

const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * ¿El id es de una fórmula propia (`f<id>`, ver `idMetodoDeFormula` en data.ts)?
 * No sirven como regla alternativa: la corrida programada no las carga.
 */
export const esFormulaPropia = (idMetodo: string): boolean => /^f\d+$/.test(idMetodo);

/** ¿El operador usa un segundo límite? */
export const usaDosLimites = (op: OperadorCondicion): boolean => op === 'entre' || op === 'fuera';

/** Cuántas reglas tiene la cascada: la 1, las de `ademas` y la de `sino`. */
export const numeroDeRamas = (c: CondicionRegla): number => (c.ademas?.length ?? 0) + 2;

/** El monto que mira una comparación, ya con `absoluto` aplicado. */
export function montoComparado(c: Comparacion, montos: MontosCondicion): number {
  const crudo = montoDeSujeto(c.sujeto, c.meses, montos);
  return c.absoluto ? Math.abs(crudo) : crudo;
}

/** ¿La comparación usa «otro monto» como límite? Solo con operadores de un límite. */
export const comparaContraMonto = (c: Comparacion): boolean => !!c.contra && !usaDosLimites(c.operador);

/**
 * El límite de una comparación: `valor`, o `factor × monto(contra)` si compara
 * contra otro monto. `absoluto` se aplica también a ese monto (los dos lados).
 */
export function umbralComparado(c: Comparacion, montos: MontosCondicion): number {
  if (!comparaContraMonto(c)) return c.valor;
  const k = c.contra!;
  const crudo = montoDeSujeto(k.sujeto, k.meses, montos);
  return (Number.isFinite(k.factor) ? k.factor : 1) * (c.absoluto ? Math.abs(crudo) : crudo);
}

/**
 * ¿Se cumple la comparación con estos montos? Pura.
 *
 * `entre` y `fuera` aceptan los límites en cualquier orden: escribir «entre
 * 5.000 y 1.000» significa lo mismo que «entre 1.000 y 5.000».
 */
export function cumpleCondicion(c: Comparacion, montos: MontosCondicion): boolean {
  const x = montoComparado(c, montos);
  const a = umbralComparado(c, montos);
  switch (c.operador) {
    case '>':
      return x > a;
    case '>=':
      return x >= a - TOLERANCIA;
    case '<':
      return x < a;
    case '<=':
      return x <= a + TOLERANCIA;
    case '=':
      return Math.abs(x - a) < TOLERANCIA;
    case '!=':
      return Math.abs(x - a) >= TOLERANCIA;
    case 'entre':
    case 'fuera': {
      const b = esNumero(c.valor2) ? c.valor2 : a;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const dentro = x >= lo - TOLERANCIA && x <= hi + TOLERANCIA;
      return c.operador === 'entre' ? dentro : !dentro;
    }
    default:
      return true;
  }
}

/**
 * Qué regla le toca con estos montos: la primera cuya condición se cumpla, en
 * orden (1, luego cada una de `ademas`), o la última si no se cumple ninguna.
 */
export function elegirRama(c: CondicionRegla, montos: MontosCondicion): DecisionCondicion {
  const escalones: Comparacion[] = [c, ...(c.ademas ?? [])];
  const decision = (e: Comparacion, rama: number, cumple: boolean): DecisionCondicion => ({
    rama,
    cumple,
    monto: montoComparado(e, montos),
    ...(comparaContraMonto(e) && { umbral: umbralComparado(e, montos) }),
  });
  for (let k = 0; k < escalones.length; k++) {
    if (cumpleCondicion(escalones[k], montos)) return decision(escalones[k], k + 1, true);
  }
  return decision(c, escalones.length + 1, false);
}

/** Lee una comparación de un objeto cualquiera; `null` si no tiene la forma. */
const leerNumero = (x: unknown): number | null => {
  const v = typeof x === 'string' ? parseFloat(x) : x;
  return esNumero(v) ? v : null;
};

/** Meses válidos (entero ≥ 1) o `null`. */
const leerMeses = (x: unknown): number | null => {
  const v = leerNumero(x);
  return v != null && v >= 1 ? Math.round(v) : null;
};

const esSujeto = (x: unknown): x is SujetoCondicion => SUJETOS.some((s) => s.id === x);

/** Lee `contra`; `null` si no viene o no tiene la forma. */
function leerContra(x: unknown): ContraCondicion | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Record<string, unknown>;
  if (!esSujeto(s.sujeto)) return null;
  const factor = leerNumero(s.factor);
  return { sujeto: s.sujeto, meses: leerMeses(s.meses), factor: factor ?? 1 };
}

/**
 * Lee una comparación de un objeto cualquiera; `null` si no tiene la forma.
 * Una condición guardada antes del 2-dic (sin `meses` ni `contra`) se lee igual.
 */
function leerComparacion(o: Record<string, unknown>): Comparacion | null {
  const sujeto = o.sujeto;
  const operador = o.operador as OperadorCondicion;
  if (!esSujeto(sujeto)) return null;
  if (!OPERADORES.some((s) => s.id === operador)) return null;
  const contra = leerContra(o.contra);
  // Con `contra` el número fijo no se usa: puede faltar.
  const valor = leerNumero(o.valor) ?? (contra ? 0 : null);
  if (valor == null) return null;
  return {
    sujeto,
    ...(sujeto === 'promedio' && { meses: leerMeses(o.meses) ?? MESES_DEFECTO }),
    operador,
    valor,
    valor2: leerNumero(o.valor2),
    absoluto: o.absoluto === true,
    ...(contra && { contra }),
  };
}

/** Lee una regla alternativa; `null` si no trae método. */
function leerAlternativa(x: unknown): ReglaAlternativa | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Record<string, unknown>;
  if (typeof s.metodo !== 'string' || !s.metodo) return null;
  return {
    metodo: s.metodo,
    valor: esNumero(s.valor) ? s.valor : null,
    n: esNumero(s.n) ? s.n : null,
    ...(typeof s.causado === 'string' && { causado: s.causado as Causado }),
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
export function normalizarCondicion(x: unknown): CondicionRegla | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const principal = leerComparacion(o);
  const sino = leerAlternativa(o.sino);
  if (!principal || !sino) return null;

  const ademas: CasoCondicion[] = [];
  if (o.ademas != null) {
    if (!Array.isArray(o.ademas)) return null;
    for (const e of o.ademas) {
      if (!e || typeof e !== 'object') return null;
      const comp = leerComparacion(e as Record<string, unknown>);
      const regla = leerAlternativa((e as Record<string, unknown>).regla);
      if (!comp || !regla) return null;
      ademas.push({ ...comp, regla });
    }
  }

  // `aplica` desconocido o ausente = los dos escenarios (lo de siempre).
  const soloCausado = o.aplica === 'causado';
  return { ...principal, ...(ademas.length > 0 && { ademas }), sino, ...(soloCausado && { aplica: 'causado' as const }) };
}

/** ¿La condición se aplica solo en el causado? */
export const esSoloCausado = (c: CondicionRegla | null | undefined): boolean => c?.aplica === 'causado';

/** Problemas de una comparación; `quien` dice de qué regla es, para el mensaje. */
function erroresComparacion(c: Comparacion, quien: string, concepto?: string): string[] {
  const errores: string[] = [];
  if (c.contra && usaDosLimites(c.operador)) {
    errores.push(`${quien}: «entre» y «fuera de» solo se comparan contra números, no contra otro monto.`);
  }
  if (comparaContraMonto(c)) {
    if (!esNumero(c.contra!.factor)) errores.push(`${quien}: falta el factor del otro monto (p. ej. 1 o 1,2).`);
    if (c.contra!.sujeto === 'promedio' && !(c.contra!.meses && c.contra!.meses >= 1)) {
      errores.push(`${quien}: el promedio contra el que se compara necesita los meses (1 o más).`);
    }
  } else if (!esNumero(c.valor)) {
    errores.push(`${quien}: falta el monto con el que se compara.`);
  }
  if (usaDosLimites(c.operador) && !esNumero(c.valor2)) {
    errores.push(`${quien}: «entre» y «fuera de» necesitan los dos límites.`);
  }
  if (c.sujeto === 'promedio' && !(c.meses && c.meses >= 1)) {
    errores.push(`${quien}: el promedio necesita los meses (1 o más).`);
  }
  // Una regla de Ventas que mira la venta proyectada de su empresa se mira a sí
  // misma: el número que decide depende de la rama que elija. Para la venta,
  // mirar la venta al corte.
  const usaVentaProy = c.sujeto === 'venta_proyectada' || c.contra?.sujeto === 'venta_proyectada';
  if (concepto === 'Ventas' && usaVentaProy) {
    errores.push(
      `${quien}: una regla de Ventas no puede mirar la venta proyectada de su empresa (se miraría a sí misma); usá la venta al corte.`,
    );
  }
  return errores;
}

/** Problemas de una regla alternativa. */
function erroresAlternativa(r: ReglaAlternativa | undefined, quien: string, metodos: Record<string, Metodo>): string[] {
  if (!r?.metodo) return [`${quien}: falta elegir cómo se estima.`];
  if (r.metodo === MISMA_FORMA) {
    // La misma forma con el mismo causado da exactamente la regla 1: no cambia nada.
    return r.causado ? [] : [`${quien}: con «la misma forma de arriba», elegí cómo se causa (si no, no cambia nada).`];
  }
  // La corrida programada no lee `proyeccion_formula`: allí la regla no
  // encontraría su método y la cuenta saldría en 0 sin ningún error.
  if (esFormulaPropia(r.metodo)) return [`${quien}: no puede ser una fórmula de «Mis fórmulas»; elegí un método.`];
  if (!metodos[r.metodo]) return [`${quien}: usa un método que no existe (${r.metodo}).`];
  return [];
}

/**
 * Problemas que impiden guardar una condición. Vacío = se puede guardar.
 * Lo usa la pantalla antes de Guardar; el motor no lo necesita.
 */
export function validarCondicion(
  c: CondicionRegla,
  metodos: Record<string, Metodo>,
  /** Concepto de la regla: bloquea que una regla de Ventas mire su propia venta proyectada. */
  concepto?: string,
): string[] {
  const n = numeroDeRamas(c);
  const errores = erroresComparacion(c, 'Regla 1', concepto);
  (c.ademas ?? []).forEach((e, k) => {
    errores.push(...erroresComparacion(e, `Regla ${k + 2}`, concepto));
    errores.push(...erroresAlternativa(e.regla, `Regla ${k + 2}`, metodos));
  });
  errores.push(...erroresAlternativa(c.sino, `Regla ${n} (si no se cumple ninguna)`, metodos));
  return errores;
}

/** La regla alternativa de la rama `rama` (2…N); `null` para la 1. */
export function alternativaDeRama(c: CondicionRegla, rama: number): ReglaAlternativa | null {
  if (rama <= 1) return null;
  const ademas = c.ademas ?? [];
  return rama - 2 < ademas.length ? ademas[rama - 2].regla : c.sino;
}

/** La regla con la rama elegida aplicada, y sin condición (ya se resolvió). */
export function aplicarRama(r: Regla, rama: number): Regla {
  const { condicion, ...resto } = r;
  const s = condicion ? alternativaDeRama(condicion, rama) : null;
  if (!s) return resto;
  // «La misma forma de arriba»: método, meses y valor de la regla; solo el causado cambia.
  if (s.metodo === MISMA_FORMA) return { ...resto, causado: s.causado ?? r.causado };
  return {
    ...resto,
    metodo: s.metodo,
    valor: s.valor,
    n: s.n,
    causado: s.causado ?? r.causado,
  };
}

/** Resultado de resolver las condiciones de un juego de reglas. */
export interface CondicionesResueltas {
  /**
   * Las reglas con su rama ya aplicada, en el mismo orden: las del CAUSADO.
   * Igual a `reglasCausado`; se conserva por compatibilidad.
   */
  reglas: Regla[];
  /** Las reglas para el escenario PROYECTADO (las «solo causado» van en su regla 1). */
  reglasProyeccion: Regla[];
  /** Las reglas para el escenario CAUSADO. */
  reglasCausado: Regla[];
  /** Decisión por regla, en el mismo orden; `null` si la regla no es condicional. */
  decisiones: (DecisionCondicion | null)[];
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
export function resolverCondiciones(
  reglas: Regla[],
  calcularRegla1: (reglas: Regla[]) => {
    proyeccion: number[];
    causado: number[];
    /** Venta por empresa del proyectado (la de los «% de la venta»). */
    ventaProyeccion?: Record<string, number>;
  },
): CondicionesResueltas {
  const hay = reglas.some((r) => r.condicion);
  if (!hay) return { reglas, reglasProyeccion: reglas, reglasCausado: reglas, decisiones: reglas.map(() => null) };

  const regla1 = reglas.map((r) => aplicarRama(r, 1));
  const pasada1 = calcularRegla1(regla1);
  const ventaAcum = ventaAcumuladaPorEmpresa(reglas);

  const decisiones = reglas.map((r, i): DecisionCondicion | null => {
    const c = r.condicion;
    if (!c) return null;
    const d = elegirRama(c, {
      acumulado: r.acum ?? 0,
      proyectado: pasada1.proyeccion[i] ?? 0,
      causado: pasada1.causado[i] ?? 0,
      serie: r.serie ?? [],
      presupuesto: r.presupuesto ?? 0,
      ventaAcumulada: ventaAcum[r.empresa] ?? 0,
      ventaProyectada: pasada1.ventaProyeccion?.[r.empresa] ?? 0,
    });
    return esSoloCausado(c) ? { ...d, soloCausado: true } : d;
  });

  const reglasCausado = reglas.map((r, i) => aplicarRama(r, ramaEnEscenario(decisiones[i], 'CAUSADO')));
  const reglasProyeccion = reglas.map((r, i) => aplicarRama(r, ramaEnEscenario(decisiones[i], 'PROYECCION')));
  return { reglas: reglasCausado, reglasProyeccion, reglasCausado, decisiones };
}

/**
 * La rama que vale en un escenario: la decidida, salvo en el PROYECTADO de una
 * condición «solo en el causado», que va siempre con la regla 1.
 */
export function ramaEnEscenario(
  d: DecisionCondicion | null | undefined,
  escenario: 'PROYECCION' | 'CAUSADO',
): number {
  if (!d) return 1;
  if (d.soloCausado && escenario === 'PROYECCION') return 1;
  return d.rama;
}

/** Número en es-VE sin decimales salvo que los tenga (para las frases). */
function num(v: number): string {
  return v.toLocaleString('es-VE', { maximumFractionDigits: 2 });
}

/**
 * «el proyectado es mayor que 1.000», «el acumulado es mayor o igual que 1,2 × el
 * promedio de 3 meses» — una comparación en lenguaje humano.
 */
export function fraseCondicion(c: Comparacion): string {
  const sinSigno = (s: string) => (c.absoluto ? 'el valor absoluto de ' + s : s);
  const quien = sinSigno(nombreSujeto(c.sujeto, c.meses));
  const op = OPERADORES.find((o) => o.id === c.operador)?.label ?? c.operador;
  let limites: string;
  if (comparaContraMonto(c)) {
    const k = c.contra!;
    const factor = Number.isFinite(k.factor) && k.factor !== 1 ? `${num(k.factor)} × ` : '';
    limites = factor + sinSigno(nombreSujeto(k.sujeto, k.meses));
  } else if (usaDosLimites(c.operador)) {
    limites = `${num(Math.min(c.valor, c.valor2 ?? c.valor))} y ${num(Math.max(c.valor, c.valor2 ?? c.valor))}`;
  } else {
    limites = num(c.valor);
  }
  return `${quien} ${op} ${limites}`;
}

/**
 * Los montos distintos que mira una condición (cada escalón y cada «otro
 * monto»), sin repetir, para la línea «Hoy» del panel.
 */
export function sujetosUsados(c: CondicionRegla): { sujeto: SujetoCondicion; meses: number | null }[] {
  const out: { sujeto: SujetoCondicion; meses: number | null }[] = [];
  const agregar = (sujeto: SujetoCondicion, meses?: number | null) => {
    const m = sujeto === 'promedio' ? (meses && meses >= 1 ? meses : MESES_DEFECTO) : null;
    if (!out.some((x) => x.sujeto === sujeto && x.meses === m)) out.push({ sujeto, meses: m });
  };
  for (const e of [c, ...(c.ademas ?? [])]) {
    agregar(e.sujeto, e.meses);
    if (comparaContraMonto(e)) agregar(e.contra!.sujeto, e.contra!.meses);
  }
  return out;
}

/** La comparación que lleva a la rama `rama`; `null` para la última (`sino`). */
export function comparacionDeRama(c: CondicionRegla, rama: number): Comparacion | null {
  if (rama === 1) return c;
  return c.ademas?.[rama - 2] ?? null;
}

/**
 * La regla completa en una frase, para la tabla y el Excel:
 * «Si el acumulado es mayor que 1.000: El promedio; si no, si el acumulado es
 * mayor que 500: Lo típico; si no: Un monto fijo».
 */
export function describirCondicion(
  c: CondicionRegla,
  metodoRegla1: string,
  metodos: Record<string, Metodo>,
): string {
  const nombre = (id: string) => metodos[id]?.nombre ?? id;
  const alternativa = (a: ReglaAlternativa) => {
    const causa = a.causado ? `causado ${NOMBRE_CAUSADO[a.causado] ?? a.causado}` : '';
    // «La misma forma»: lo único que cambia es el causado, así que solo se dice eso.
    if (a.metodo === MISMA_FORMA) return causa || 'la misma forma';
    return causa ? `${nombre(a.metodo)}, ${causa}` : nombre(a.metodo);
  };
  const partes = [`Si ${fraseCondicion(c)}: ${nombre(metodoRegla1)}`];
  (c.ademas ?? []).forEach((e) => partes.push(`si no, si ${fraseCondicion(e)}: ${alternativa(e.regla)}`));
  partes.push(`si no: ${alternativa(c.sino)}`);
  const frase = partes.join('; ');
  return esSoloCausado(c) ? `${frase} (solo en el causado)` : frase;
}

/** Cómo se causa, en palabras (para las frases). Mismos textos que la pantalla. */
export const NOMBRE_CAUSADO: Record<Causado, string> = {
  igual: 'igual que el proyectado',
  habiles: 'por días hábiles',
  calendario: 'por días de calendario',
  real: 'el real al corte (sin cálculo)',
};

/** El nombre del método que aplica la rama `rama` (para la tabla y la traza). */
export function metodoDeRama(c: CondicionRegla, rama: number, metodoRegla1: string): string {
  const m = alternativaDeRama(c, rama)?.metodo;
  return !m || m === MISMA_FORMA ? metodoRegla1 : m;
}
