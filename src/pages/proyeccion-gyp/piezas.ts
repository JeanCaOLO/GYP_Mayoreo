/**
 * Piezas para armar fórmulas (11-dic-2026).
 *
 * Una fórmula es una SUMA de piezas, cada una con su signo. Con estas piezas
 * Control arma fórmulas propias en «Mis fórmulas» y también edita los métodos
 * del sistema: cada método de fábrica se puede expresar con piezas que dan el
 * mismo número al céntimo (ver `piezasDeMetodo` y engine.piezas.test.ts). Así,
 * si en un mes Control quiere cambiar cómo se proyecta la venta, lo hace en la
 * pantalla y el motor, la publicación y la corrida programada se adaptan solos.
 *
 * Módulo PURO (sin React ni Supabase): lo usan la pantalla, la capa de datos y
 * la corrida programada (supabase/functions/_shared/motor.ts lo re-exporta).
 */
import { turnoDePasos, type Base, type Metodo, type OpPaso, type Paso, type Regla } from './engine';

/** Tipos de pieza que ofrece el armador. */
export type TipoPieza =
  // ── Del mes en curso ──
  | 'mes_registrado' // lo registrado en el mes, al corte
  | 'ritmo_dias' // ritmo diario × días que faltan
  | 'pct_venta_mes' // % de la venta según lo que va del mes
  // ── De la venta ──
  | 'pct_venta' // un % de la venta proyectada
  | 'ratio_venta' // proporción histórica de la venta
  // ── De la historia ──
  | 'promedio' // promedio de N meses
  | 'tipico_cuentas' // lo típico: mediana de N meses
  | 'ultimo' // último mes cerrado
  // ── Otros ──
  | 'monto_fijo' // un monto fijo
  | 'presupuesto' // el presupuesto del mes
  | 'pct_reglas' // un % de lo que calcula otro concepto
  | 'pct_grupo' // un % de un total del P&L
  | 'cargo_fijo_demas'; // Cargo Fijo de las demás empresas (Prisma)

/** Qué días cuenta la pieza «ritmo diario». */
export type DiasRitmo = 'restantes' | 'normales' | 'cierre';

/** Totales del P&L que puede tomar «un % de un total». */
export type TotalPL = 'g:VENTAS' | 'g:GOP' | 'g:GANOP' | 'semineto';

export interface Pieza {
  id: string;
  tipo: TipoPieza;
  /** +1 suma, −1 resta. */
  signo: 1 | -1;
  /** % en tanto por uno (pct_*) o monto (monto_fijo). */
  valor: number;
  /** Multiplicador de las piezas sin `valor` (1 = 100 %). */
  escala: number;
  /** Meses a mirar; null = los de la regla (o 9). */
  meses: number | null;
  /** ritmo_dias: qué días. */
  dias: DiasRitmo;
  /** ritmo_dias: cuántos días hábiles de cierre (los últimos del mes). */
  cierre: number;
  /** ritmo_dias: × el factor del mes (Parámetros). */
  conFactor: boolean;
  /** mes_registrado: sin movimiento en el mes, usar el promedio de N meses. */
  respaldo: boolean;
  /** pct_reglas: el concepto cuyo cálculo se toma. */
  concepto: string;
  /** pct_grupo: el total del P&L. */
  total: TotalPL;
}

/** Cómo se escribe el número de la pieza en el armador. */
export type ClaseValor = 'pct' | 'monto' | 'escala' | 'ninguno';

export interface InfoPieza {
  tipo: TipoPieza;
  etiqueta: string;
  grupo: 'Del mes en curso' | 'De la venta' | 'De la historia' | 'Otras';
  ayuda: string;
  clase: ClaseValor;
  usaMeses: boolean;
}

export const CATALOGO_PIEZAS: InfoPieza[] = [
  { tipo: 'mes_registrado', grupo: 'Del mes en curso', etiqueta: 'Lo registrado en el mes', clase: 'escala', usaMeses: true,
    ayuda: 'Lo que ya registró la cuenta en el mes, al corte. En el Causado es lo registrado en el Mayor.' },
  { tipo: 'ritmo_dias', grupo: 'Del mes en curso', etiqueta: 'Ritmo diario × días que faltan', clase: 'escala', usaMeses: false,
    ayuda: 'Lo registrado ÷ días transcurridos, por los días hábiles que faltan (todos, sin los de cierre o solo los de cierre), con o sin el factor del mes. En el Causado vale 0.' },
  { tipo: 'pct_venta_mes', grupo: 'Del mes en curso', etiqueta: '% de la venta según lo que va del mes', clase: 'escala', usaMeses: true,
    ayuda: 'Lo registrado ÷ la venta registrada en el mes × la venta proyectada. Sigue a la venta elegida (SIM o Mayor) sin mover el margen. En el Causado es lo registrado.' },
  { tipo: 'pct_venta', grupo: 'De la venta', etiqueta: 'Un % de la venta proyectada', clase: 'pct', usaMeses: false,
    ayuda: 'La venta va en negativo (es crédito): para un gasto que sale de la venta, réstala.' },
  { tipo: 'ratio_venta', grupo: 'De la venta', etiqueta: 'Proporción histórica de la venta', clase: 'escala', usaMeses: true,
    ayuda: 'Lo que pesó la cuenta sobre la venta en los últimos N meses × la venta proyectada.' },
  { tipo: 'promedio', grupo: 'De la historia', etiqueta: 'Promedio de N meses', clase: 'escala', usaMeses: true, ayuda: 'Promedio de los últimos N meses cerrados.' },
  { tipo: 'tipico_cuentas', grupo: 'De la historia', etiqueta: 'Lo típico (mediana de N meses)', clase: 'escala', usaMeses: true,
    ayuda: 'Mediana de los últimos N meses: un mes raro no la mueve.' },
  { tipo: 'ultimo', grupo: 'De la historia', etiqueta: 'Último mes cerrado', clase: 'escala', usaMeses: false, ayuda: 'El último mes cerrado con registro.' },
  { tipo: 'monto_fijo', grupo: 'Otras', etiqueta: 'Un monto fijo', clase: 'monto', usaMeses: false, ayuda: 'Un monto en USD.' },
  { tipo: 'presupuesto', grupo: 'Otras', etiqueta: 'El presupuesto del mes', clase: 'escala', usaMeses: false, ayuda: 'El presupuesto del concepto en el mes.' },
  { tipo: 'pct_reglas', grupo: 'Otras', etiqueta: 'Un % de lo que calcula otro concepto', clase: 'pct', usaMeses: false,
    ayuda: 'Toma lo que calculan las reglas de ese concepto en la misma empresa.' },
  { tipo: 'pct_grupo', grupo: 'Otras', etiqueta: 'Un % de un total del P&L', clase: 'pct', usaMeses: false,
    ayuda: 'Ventas, Gastos Operativos, Otros/Intereses/Depreciación o el Semi Neto.' },
  { tipo: 'cargo_fijo_demas', grupo: 'Otras', etiqueta: 'Cargo Fijo de las demás empresas', clase: 'ninguno', usaMeses: false,
    ayuda: 'Menos la suma del Cargo Fijo de las demás empresas (la Colocación de Prisma).' },
];

export const INFO_PIEZA: Record<TipoPieza, InfoPieza> = Object.fromEntries(
  CATALOGO_PIEZAS.map((i) => [i.tipo, i]),
) as Record<TipoPieza, InfoPieza>;

export const TOTALES_PL: Record<TotalPL, string> = {
  'g:VENTAS': 'el total de Ventas',
  'g:GOP': 'los Gastos Operativos',
  'g:GANOP': 'Otros / Intereses / Depreciación',
  semineto: 'el Semi Neto',
};

let _uid = 0;
export const nuevoIdPieza = () => `p${Date.now().toString(36)}${(_uid++).toString(36)}`;

export function piezaVacia(tipo: TipoPieza): Pieza {
  return {
    id: nuevoIdPieza(),
    tipo,
    signo: 1,
    valor: tipo === 'monto_fijo' ? 0 : tipo === 'pct_venta' || tipo === 'pct_reglas' || tipo === 'pct_grupo' ? 0.05 : 0,
    escala: 1,
    meses: null,
    dias: 'restantes',
    cierre: 5,
    conFactor: false,
    respaldo: false,
    concepto: '',
    total: 'g:GOP',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pieza ↔ paso del motor
// ─────────────────────────────────────────────────────────────────────────────

/** Un paso con la pieza de la que salió, para poder reabrirla en el armador. */
export type PasoConPieza = Paso & { pieza?: { tipo: TipoPieza; concepto?: string } };

const REAL = (ref: Base = 'ninguna') => ({ origen: 'real' as const, ref });

export function piezaAPaso(p: Pieza): PasoConPieza {
  const invertir = p.signo < 0;
  const base: PasoConPieza = { op: 'valor_fijo', base: REAL(), valor: null, n: null, invertir, pieza: { tipo: p.tipo } };
  const esc = p.escala === 1 ? {} : { escala: p.escala };
  switch (p.tipo) {
    case 'mes_registrado':
      return { ...base, op: 'acumulado_mes', n: p.meses, ...esc, ...(p.respaldo && { respaldo: true }) };
    case 'ritmo_dias':
      return { ...base, op: 'ritmo_mes', dias: p.dias, cierre: p.cierre, ...(p.conFactor && { conFactor: true }), ...esc };
    case 'pct_venta_mes':
      return { ...base, op: 'proporcion_venta_mes', base: REAL('venta'), n: p.meses, ...esc };
    case 'pct_venta':
      return { ...base, op: 'porcentaje', base: REAL('venta'), valor: p.valor };
    case 'ratio_venta':
      return { ...base, op: 'ratio_venta', base: REAL('venta'), n: p.meses, ...esc };
    case 'promedio':
      return { ...base, op: 'promedio', n: p.meses, ...esc };
    case 'tipico_cuentas':
      return { ...base, op: 'mediana', n: p.meses, ...esc };
    case 'ultimo':
      return { ...base, op: 'ultimo', ...esc };
    case 'monto_fijo':
      return { ...base, op: 'valor_fijo', valor: p.valor };
    case 'presupuesto':
      return { ...base, op: 'presupuesto', ...esc };
    case 'pct_reglas':
      return {
        ...base,
        op: 'porcentaje',
        base: { origen: 'otra_regla', ref: `c:${p.concepto}` as Base },
        valor: p.valor,
        pieza: { tipo: p.tipo, concepto: p.concepto },
      };
    case 'pct_grupo':
      return { ...base, op: 'porcentaje', base: REAL(p.total), valor: p.valor };
    case 'cargo_fijo_demas':
      return { ...base, op: 'derivada' };
  }
}

export const piezasAPasos = (piezas: Pieza[]): PasoConPieza[] => piezas.map(piezaAPaso);

/**
 * Inversa de `piezaAPaso`. Lee también las fórmulas guardadas con el armador
 * anterior (piezas «mes al cierre», «de otros conceptos», presupuesto con %).
 */
export function pasoAPieza(paso: PasoConPieza): Pieza {
  const signo: 1 | -1 = paso.invertir ? -1 : 1;
  const p: Pieza = {
    ...piezaVacia('monto_fijo'),
    signo,
    meses: paso.n ?? null,
    escala: paso.escala ?? 1,
    dias: paso.dias ?? 'restantes',
    cierre: paso.cierre ?? 5,
    conFactor: !!paso.conFactor,
    respaldo: !!paso.respaldo,
  };
  const ref = paso.base?.ref ?? 'ninguna';
  switch (paso.op as OpPaso) {
    case 'acumulado_mes':
    case 'componentes': // «lo que va del mes, al cierre» del armador anterior
      return { ...p, tipo: 'mes_registrado' };
    case 'ritmo_mes':
      return { ...p, tipo: 'ritmo_dias' };
    case 'proporcion_venta_mes':
      return { ...p, tipo: 'pct_venta_mes' };
    case 'ratio_venta':
      return { ...p, tipo: 'ratio_venta' };
    case 'promedio':
      return { ...p, tipo: 'promedio' };
    case 'mediana':
      return { ...p, tipo: 'tipico_cuentas' };
    case 'ultimo':
      return { ...p, tipo: 'ultimo' };
    case 'presupuesto':
      return { ...p, tipo: 'presupuesto' };
    case 'derivada':
      return { ...p, tipo: 'cargo_fijo_demas' };
    case 'valor_fijo':
      return { ...p, tipo: 'monto_fijo', valor: paso.valor ?? 0 };
    case 'porcentaje': {
      const v = paso.valor ?? 0;
      if (ref === 'venta') return { ...p, tipo: 'pct_venta', valor: v };
      if (ref === 'semineto' || ref.startsWith('g:')) return { ...p, tipo: 'pct_grupo', valor: v, total: ref as TotalPL };
      const concepto = ref.startsWith('c:') ? ref.slice(2) : (paso.pieza?.concepto ?? '');
      return { ...p, tipo: 'pct_reglas', valor: v, concepto };
    }
    default:
      return { ...p, tipo: 'monto_fijo', valor: paso.valor ?? 0 };
  }
}

export const pasosAPiezas = (pasos: PasoConPieza[]): Pieza[] => pasos.map(pasoAPieza);

// ─────────────────────────────────────────────────────────────────────────────
// Métodos del sistema como piezas
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Las piezas que dan el MISMO número que un método. Si el método ya fue
 * editado (trae `pasos`), son sus piezas; si es el de fábrica, su equivalente.
 * Devuelve null si el método no se puede expresar con piezas (multiplicar,
 * sumar o restar sobre una base).
 *
 * La «Fórmula de venta» es: lo registrado (con el promedio de respaldo si el
 * mes no tiene movimiento) + ritmo × días sin los 5 de cierre + ritmo × los 5
 * días de cierre × factor.
 */
export function piezasDeMetodo(m: Metodo): Pieza[] | null {
  if (m.pasos && m.pasos.length) return pasosAPiezas(m.pasos as PasoConPieza[]);
  const signo: 1 | -1 = m.invertir ? -1 : 1;
  const una = (tipo: TipoPieza, extra: Partial<Pieza> = {}): Pieza[] => [{ ...piezaVacia(tipo), signo, ...extra }];
  switch (m.op) {
    case 'formula_venta':
      return [
        { ...piezaVacia('mes_registrado'), signo, respaldo: true },
        { ...piezaVacia('ritmo_dias'), signo, dias: 'normales', cierre: 5 },
        { ...piezaVacia('ritmo_dias'), signo, dias: 'cierre', cierre: 5, conFactor: true },
      ];
    case 'proporcion_venta_mes':
      return una('pct_venta_mes');
    case 'promedio':
      return una('promedio');
    case 'mediana':
      return una('tipico_cuentas');
    case 'ultimo':
      return una('ultimo');
    case 'presupuesto':
      return una('presupuesto');
    case 'ratio_venta':
      return una('ratio_venta');
    case 'derivada':
      return una('cargo_fijo_demas');
    case 'valor_fijo':
      return una('monto_fijo', { valor: m.valor ?? 0 });
    case 'porcentaje': {
      const b = m.base;
      if (b === 'venta') return una('pct_venta', { valor: m.valor ?? 0 });
      if (b === 'semineto' || b.startsWith('g:')) return una('pct_grupo', { valor: m.valor ?? 0, total: b as TotalPL });
      if (b.startsWith('c:')) return una('pct_reglas', { valor: m.valor ?? 0, concepto: b.slice(2) });
      return null;
    }
    default:
      return null;
  }
}

/**
 * Un método armado por piezas, listo para el motor: suma sus piezas y su turno
 * sale de ellas (§C). Conserva id, nombre y operación del método original.
 */
export function metodoConPiezas(m: Metodo, piezas: Pieza[]): Metodo {
  const pasos = piezasAPasos(piezas);
  return { ...m, pasos, combinar: 'suma', orden: turnoDePasos(pasos) };
}

/** El método de fábrica otra vez (sin piezas), con su turno de siempre. */
export function metodoDeFabrica(m: Metodo, ordenFabrica: number): Metodo {
  const { pasos: _p, combinar: _c, ...resto } = m;
  void _p;
  void _c;
  return { ...resto, orden: ordenFabrica };
}

// ─────────────────────────────────────────────────────────────────────────────
// Filas de la base → métodos (pantalla y corrida programada usan lo mismo)
// ─────────────────────────────────────────────────────────────────────────────

export interface FilaMetodo {
  id: string;
  nombre: string;
  operacion: string;
  base: string;
  valor: number | string | null;
  invertir: boolean;
  turno: number;
  de_fabrica: boolean;
  /** Piezas del método si Control lo editó (migración 20261211205615). */
  pasos?: unknown;
}

/** Fila de `proyeccion_metodo` → método. Con `pasos`, suma sus piezas. */
export function metodoDeFila(row: FilaMetodo): Metodo {
  const m: Metodo = {
    id: row.id,
    nombre: row.nombre,
    op: row.operacion as Metodo['op'],
    base: row.base as Base,
    valor: row.valor == null ? null : Number(row.valor),
    invertir: !!row.invertir,
    orden: row.turno,
    fijo: !!row.de_fabrica,
  };
  const pasos = Array.isArray(row.pasos) ? (row.pasos as Paso[]) : [];
  return pasos.length ? { ...m, pasos, combinar: 'suma', orden: turnoDePasos(pasos) } : m;
}

export interface FilaFormula {
  id: number;
  nombre: string;
  pasos: unknown;
  eliminada?: boolean | null;
}

/** Identificador de método de una fórmula propia (`proyeccion_regla.metodo`). */
export const idMetodoDeFormula = (idFormula: number): string => 'f' + idFormula;

/** Fila de `proyeccion_formula` → método (null si no tiene piezas o está borrada). */
export function metodoDeFormula(row: FilaFormula): Metodo | null {
  const pasos = Array.isArray(row.pasos) ? (row.pasos as Paso[]) : [];
  if (!pasos.length || row.eliminada) return null;
  const id = idMetodoDeFormula(row.id);
  return {
    id,
    nombre: row.nombre,
    // `op`, `base` y `valor` no se usan cuando hay `pasos`.
    op: 'sumar',
    base: 'ninguna',
    valor: null,
    invertir: false,
    orden: turnoDePasos(pasos),
    fijo: false,
    pasos,
    combinar: 'suma',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Frase en palabras y validación
// ─────────────────────────────────────────────────────────────────────────────

const pctStr = (v: number) => `${(v * 100).toLocaleString('es-VE', { maximumFractionDigits: 2 })} %`;
const montoStr = (v: number) => v.toLocaleString('es-VE', { maximumFractionDigits: 2 });
const mesesStr = (n: number | null) => (n == null ? 'N meses (los de la regla)' : `${n} meses`);
const escalaStr = (e: number) => (e === 1 ? '' : `${pctStr(e)} de `);

export function piezaEnPalabras(p: Pieza): string {
  switch (p.tipo) {
    case 'mes_registrado':
      return `${escalaStr(p.escala)}lo registrado en el mes${p.respaldo ? ` (sin movimiento: promedio de ${mesesStr(p.meses)})` : ''}`;
    case 'ritmo_dias': {
      const d =
        p.dias === 'normales'
          ? `los días que faltan sin los ${p.cierre} de cierre`
          : p.dias === 'cierre'
            ? `los ${p.cierre} días de cierre`
            : 'todos los días que faltan';
      return `${escalaStr(p.escala)}el ritmo diario × ${d}${p.conFactor ? ' × el factor del mes' : ''}`;
    }
    case 'pct_venta_mes':
      return `${escalaStr(p.escala)}la venta proyectada × (lo registrado ÷ la venta registrada en el mes)`;
    case 'pct_venta':
      return `${pctStr(p.valor)} de la venta proyectada`;
    case 'ratio_venta':
      return `${escalaStr(p.escala)}la venta proyectada × lo que pesó la cuenta sobre la venta en ${mesesStr(p.meses)}`;
    case 'promedio':
      return `${escalaStr(p.escala)}el promedio de ${mesesStr(p.meses)}`;
    case 'tipico_cuentas':
      return `${escalaStr(p.escala)}lo típico (mediana) de ${mesesStr(p.meses)}`;
    case 'ultimo':
      return `${escalaStr(p.escala)}el último mes cerrado`;
    case 'monto_fijo':
      return `un monto fijo de ${montoStr(p.valor)}`;
    case 'presupuesto':
      return `${escalaStr(p.escala)}el presupuesto del mes`;
    case 'pct_reglas':
      return `${pctStr(p.valor)} de lo que calcula ${p.concepto ? `«${p.concepto}»` : '(elige un concepto)'}`;
    case 'pct_grupo':
      return `${pctStr(p.valor)} de ${TOTALES_PL[p.total]}`;
    case 'cargo_fijo_demas':
      return 'el Cargo Fijo de las demás empresas';
  }
}

export function formulaEnPalabras(piezas: Pieza[]): string {
  if (piezas.length === 0) return 'Sin piezas todavía.';
  return piezas
    .map((p, i) => {
      const txt = piezaEnPalabras(p);
      if (i === 0) return p.signo < 0 ? `menos ${txt}` : txt;
      return `${p.signo < 0 ? 'menos' : 'más'} ${txt}`;
    })
    .join(', ');
}

/**
 * Lo que impide guardar una fórmula. `reglasQueLaUsan` son las reglas que la
 * tienen asignada: si alguna es de Ventas, la fórmula no puede depender de la
 * venta, de otras reglas ni del Semi Neto (la venta se calcula antes que todo
 * eso; leerla desde la propia venta sería circular).
 */
export function erroresDeFormula(piezas: Pieza[], reglasQueLaUsan: Pick<Regla, 'concepto'>[] = []): string[] {
  const errores: string[] = [];
  if (piezas.length === 0) errores.push('Agrega al menos una pieza.');
  for (const p of piezas) {
    if (p.tipo === 'pct_reglas' && !p.concepto.trim()) errores.push('Elige el concepto de «un % de lo que calcula otro concepto».');
    if (p.tipo === 'ritmo_dias' && p.dias !== 'restantes' && !(p.cierre >= 0)) errores.push('Los días de cierre deben ser 0 o más.');
    if (p.meses != null && !(p.meses >= 1)) errores.push('Los meses deben ser 1 o más.');
  }
  if (piezas.length && reglasQueLaUsan.some((r) => r.concepto === 'Ventas') && turnoDePasos(piezasAPasos(piezas)) >= 3) {
    errores.push(
      'La usa una regla de Ventas: no puede llevar piezas que dependen de la venta, de otros conceptos, de un total del P&L ni del Semi Neto.',
    );
  }
  return [...new Set(errores)];
}
