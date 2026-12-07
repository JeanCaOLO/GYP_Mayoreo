/**
 * Reglas condicionales (24-nov-2026): «si pasa X, regla 1; si no, regla 2».
 *
 * Se prueban contra el motor real y la foto del 7-oct, no contra sí mismas:
 * Gastos Varios de Beval con «El promedio» da 74.413,80 en el proyectado
 * (ver causado.test.ts), y con eso se arman condiciones que se cumplen y que no.
 */
import { describe, it, expect } from 'vitest';
import { calcularEscenarios } from './engine';
import type { Regla, Metodo, Parametro } from './engine';
import { REGLAS_SEED, METODOS_BASE, PARAMS_SEED, EMPRESAS } from './seed';
import { SERIE_ORACULO_7OCT } from './series';
import {
  cumpleCondicion,
  describirCondicion,
  elegirRama,
  normalizarCondicion,
  numeroDeRamas,
  validarCondicion,
  montoDeSujeto,
  ventaAcumuladaPorEmpresa,
  fraseCondicion,
  sujetosUsados,
  MESES_DEFECTO,
  MISMA_FORMA,
  aplicarRama,
  esSoloCausado,
  ramaEnEscenario,
  type CondicionRegla,
} from './condicion';
import { prom } from './serie';

/** Mismo ensamblado que `ensamblarReglas` de data.ts (ver engine.test.ts). */
function armarReglas(): Regla[] {
  return REGLAS_SEED.map((r, i) => {
    const sc = SERIE_ORACULO_7OCT[r.empresa + '|' + r.concepto] || { a: 0, s: [] };
    return {
      key: 'r' + i, empresa: r.empresa, concepto: r.concepto, grupo: r.grupo,
      metodo: r.metodo, valor: r.valor, n: null, combinada: r.combinada, cc: r.cc,
      cuenta: r.cuenta, pais: r.empresa, tasaMensual: r.tasaMensual,
      serie: (sc.s || []).map((x) => (x == null ? NaN : x)),
      acum: sc.a || 0, nueva: false,
    } as Regla;
  });
}

const metodos: Record<string, Metodo> = {};
Object.values(METODOS_BASE).forEach((m) => (metodos[m.id] = { ...m }));
const params: Record<string, Parametro> = {};
PARAMS_SEED.forEach((p) => {
  params[p.empresa] = { empresa: p.empresa, dias: p.dias, trans: p.trans, factor: p.factor, tasa: p.tasa };
});

const reglas = armarReglas();
const base = { reglas, metodos, params, empresas: EMPRESAS, gn: 9 };
const iGV = reglas.findIndex((r) => r.empresa === 'Beval' && r.concepto === 'Gastos Varios');
const iVenta = reglas.findIndex((r) => r.empresa === 'Beval' && r.concepto === 'Ventas');
const sinCondicion = calcularEscenarios(base);

/** Regla 2 de prueba: un monto fijo de 5.000. */
const FIJO_5000 = { metodo: 'm_fijo', valor: 5000, n: null };

const conCondicion = (i: number, c: CondicionRegla): Regla[] =>
  reglas.map((r, j) => (j === i ? { ...r, condicion: c } : r));

describe('Reglas condicionales · en el motor', () => {
  it('sin ninguna condición, el resultado es el de siempre', () => {
    expect(sinCondicion.proyeccion.val[iGV]).toBeCloseTo(74413.8, 2);
    expect(sinCondicion.condiciones?.every((d) => d === null)).toBe(true);
  });

  it('si la condición se cumple, queda la regla 1 tal cual', () => {
    const rs = conCondicion(iGV, { sujeto: 'proyectado', operador: '>', valor: 1000, sino: FIJO_5000 });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.proyeccion.val).toEqual(sinCondicion.proyeccion.val);
    expect(res.causado.val).toEqual(sinCondicion.causado.val);
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 1, cumple: true });
    expect(res.condiciones?.[iGV]?.monto).toBeCloseTo(74413.8, 2);
  });

  it('si NO se cumple, se aplica la regla 2', () => {
    const rs = conCondicion(iGV, { sujeto: 'proyectado', operador: '>', valor: 1_000_000, sino: FIJO_5000 });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.proyeccion.val[iGV]).toBe(5000);
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 2, cumple: false });
  });

  it('la regla 2 arrastra: el Semi Neto de la empresa cambia en la diferencia', () => {
    const rs = conCondicion(iGV, { sujeto: 'proyectado', operador: '>', valor: 1_000_000, sino: FIJO_5000 });
    const res = calcularEscenarios({ ...base, reglas: rs });
    const delta = 74413.8 - 5000; // menos gasto → más Semi Neto
    expect(res.proyeccion.agg.Beval.sn - sinCondicion.proyeccion.agg.Beval.sn).toBeCloseTo(delta, 1);
    // Las demás empresas no se enteran.
    expect(res.proyeccion.agg.Febeca.sn).toBeCloseTo(sinCondicion.proyeccion.agg.Febeca.sn, 6);
  });

  it('la rama elegida vale para los DOS escenarios, aunque mire solo el causado', () => {
    // El causado de la regla 1 es el proyectado ('igual'): 74.413,80 < 1.000.000 → regla 2.
    const rs = conCondicion(iGV, { sujeto: 'causado', operador: '>', valor: 1_000_000, sino: FIJO_5000 });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.proyeccion.val[iGV]).toBe(5000);
    expect(res.causado.val[iGV]).toBe(5000);
  });

  it('la regla 2 trae su propio causado: por calendario prorratea × 7 ÷ 31', () => {
    const rs = conCondicion(iGV, {
      sujeto: 'proyectado', operador: '<', valor: 0,
      sino: { ...FIJO_5000, causado: 'calendario' },
    });
    const res = calcularEscenarios({ ...base, reglas: rs, diaDelCorte: 7, diasDelMes: 31 });
    expect(res.proyeccion.val[iGV]).toBe(5000);
    expect(res.causado.val[iGV]).toBeCloseTo((5000 * 7) / 31, 6);
  });

  it('puede mirar el acumulado real de la cuenta', () => {
    const acum = reglas[iGV].acum;
    const siSupera = conCondicion(iGV, { sujeto: 'acumulado', operador: '>=', valor: acum, sino: FIJO_5000 });
    const noSupera = conCondicion(iGV, { sujeto: 'acumulado', operador: '>', valor: acum + 1, sino: FIJO_5000 });
    expect(calcularEscenarios({ ...base, reglas: siSupera }).condiciones?.[iGV]?.rama).toBe(1);
    expect(calcularEscenarios({ ...base, reglas: noSupera }).condiciones?.[iGV]?.rama).toBe(2);
  });

  it('una condición en Ventas mueve los «% de la venta» de la empresa', () => {
    // La venta de Beval es negativa (crédito). |venta| > 1.000 millones no se cumple → regla 2.
    const rs = conCondicion(iVenta, {
      sujeto: 'proyectado', operador: '>', valor: 1e9, absoluto: true,
      sino: { metodo: 'm_fijo', valor: -100_000, n: null },
    });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.proyeccion.venta.Beval).toBe(-100_000);
    const iPct = reglas.findIndex((r) => r.empresa === 'Beval' && r.metodo === 'm_pct_venta');
    expect(iPct).toBeGreaterThanOrEqual(0);
    expect(res.proyeccion.val[iPct]).not.toBeCloseTo(sinCondicion.proyeccion.val[iPct], 2);
  });
});

describe('Reglas condicionales · la comparación', () => {
  const m = { acumulado: -1500, proyectado: 2000, causado: 500 };
  const c = (x: Partial<CondicionRegla>): CondicionRegla =>
    ({ sujeto: 'proyectado', operador: '>', valor: 0, sino: FIJO_5000, ...x }) as CondicionRegla;

  it('los operadores simples', () => {
    expect(cumpleCondicion(c({ operador: '>', valor: 1999 }), m)).toBe(true);
    expect(cumpleCondicion(c({ operador: '>', valor: 2000 }), m)).toBe(false);
    expect(cumpleCondicion(c({ operador: '>=', valor: 2000 }), m)).toBe(true);
    expect(cumpleCondicion(c({ operador: '<', valor: 2000 }), m)).toBe(false);
    expect(cumpleCondicion(c({ operador: '<=', valor: 2000 }), m)).toBe(true);
    expect(cumpleCondicion(c({ operador: '=', valor: 2000.001 }), m)).toBe(true);
    expect(cumpleCondicion(c({ operador: '!=', valor: 2000 }), m)).toBe(false);
  });

  it('«entre» y «fuera de» aceptan los límites en cualquier orden', () => {
    expect(cumpleCondicion(c({ operador: 'entre', valor: 5000, valor2: 1000 }), m)).toBe(true);
    expect(cumpleCondicion(c({ operador: 'entre', valor: 1000, valor2: 5000 }), m)).toBe(true);
    expect(cumpleCondicion(c({ operador: 'fuera', valor: 1000, valor2: 5000 }), m)).toBe(false);
    expect(cumpleCondicion(c({ sujeto: 'causado', operador: 'fuera', valor: 1000, valor2: 5000 }), m)).toBe(true);
  });

  it('con signo crudo un ingreso negativo no supera a un positivo; sin signo, sí', () => {
    expect(cumpleCondicion(c({ sujeto: 'acumulado', operador: '>', valor: 1000 }), m)).toBe(false);
    expect(cumpleCondicion(c({ sujeto: 'acumulado', operador: '>', valor: 1000, absoluto: true }), m)).toBe(true);
  });
});

describe('Reglas condicionales · lectura, validación y frase', () => {
  it('normalizar acepta lo que guarda la base y rechaza lo roto', () => {
    const ok = normalizarCondicion({ sujeto: 'causado', operador: 'entre', valor: '10', valor2: 20, sino: { metodo: 'm_fijo', valor: 3 } });
    expect(ok).toMatchObject({ sujeto: 'causado', operador: 'entre', valor: 10, valor2: 20, absoluto: false });
    expect(ok?.sino).toEqual({ metodo: 'm_fijo', valor: 3, n: null });
    expect(normalizarCondicion(null)).toBeNull();
    expect(normalizarCondicion({ sujeto: 'otro', operador: '>', valor: 1, sino: { metodo: 'm_fijo' } })).toBeNull();
    expect(normalizarCondicion({ sujeto: 'causado', operador: '>', valor: 1, sino: {} })).toBeNull();
    expect(normalizarCondicion({ sujeto: 'causado', operador: '>', valor: 'x', sino: { metodo: 'm_fijo' } })).toBeNull();
  });

  it('validar pide los dos límites y una regla 2 que exista', () => {
    expect(validarCondicion({ sujeto: 'proyectado', operador: '>', valor: 1, sino: FIJO_5000 }, metodos)).toEqual([]);
    expect(validarCondicion({ sujeto: 'proyectado', operador: 'entre', valor: 1, sino: FIJO_5000 }, metodos)).toHaveLength(1);
    expect(validarCondicion({ sujeto: 'proyectado', operador: '>', valor: 1, sino: { metodo: 'm_nope', valor: null, n: null } }, metodos)).toHaveLength(1);
    // Una fórmula propia no: la corrida programada no las lee y daría 0 en silencio.
    const conFormula = { ...metodos, f7: { ...metodos.m_fijo, id: 'f7' } };
    expect(validarCondicion({ sujeto: 'proyectado', operador: '>', valor: 1, sino: { metodo: 'f7', valor: null, n: null } }, conFormula)).toHaveLength(1);
  });

  it('la frase se entiende sin abrir el aplicativo', () => {
    const txt = describirCondicion(
      { sujeto: 'proyectado', operador: '>', valor: 1000, sino: FIJO_5000 },
      'm_promedio',
      metodos,
    );
    expect(txt).toBe(`Si el proyectado es mayor que 1.000: ${metodos.m_promedio.nombre}; si no: ${metodos.m_fijo.nombre}`);
  });
});

/**
 * Cascada (26-nov-2026): «si A, regla 1; si no, si B, regla 2; … si no, la
 * última». Gastos Varios de Beval con su regla 1 da 74.413,80 en el proyectado.
 */
describe('Reglas condicionales · en cascada (regla 1, 2, 3…)', () => {
  const FIJO = (valor: number) => ({ metodo: 'm_fijo', valor, n: null });
  /** Regla 1 si proyectado > 1.000.000 (no se cumple: 74.413,80). */
  const cascada = (ademas: CondicionRegla['ademas']): CondicionRegla => ({
    sujeto: 'proyectado', operador: '>', valor: 1_000_000, ademas, sino: FIJO_5000,
  });

  it('si la primera no se cumple y la segunda sí, va la regla 2', () => {
    const c = cascada([{ sujeto: 'proyectado', operador: '>', valor: 50_000, regla: FIJO(7000) }]);
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c) });
    expect(res.proyeccion.val[iGV]).toBe(7000);
    expect(res.causado.val[iGV]).toBe(7000);
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 2, cumple: true });
    expect(res.condiciones?.[iGV]?.monto).toBeCloseTo(74413.8, 2);
  });

  it('si no se cumple ninguna, va la última (3 de 3)', () => {
    const c = cascada([{ sujeto: 'proyectado', operador: '>', valor: 500_000, regla: FIJO(7000) }]);
    expect(numeroDeRamas(c)).toBe(3);
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c) });
    expect(res.proyeccion.val[iGV]).toBe(5000);
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 3, cumple: false });
  });

  it('gana la PRIMERA que se cumple, aunque las de abajo también se cumplan', () => {
    const c = cascada([
      { sujeto: 'proyectado', operador: '>', valor: 1000, regla: FIJO(7000) },
      { sujeto: 'proyectado', operador: '>', valor: 50_000, regla: FIJO(9000) },
    ]);
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c) });
    expect(res.condiciones?.[iGV]?.rama).toBe(2);
    expect(res.proyeccion.val[iGV]).toBe(7000);
  });

  it('llega a la regla 3 de 4 cuando solo se cumple la tercera condición', () => {
    const c = cascada([
      { sujeto: 'proyectado', operador: '>', valor: 500_000, regla: FIJO(7000) },
      { sujeto: 'proyectado', operador: 'entre', valor: 70_000, valor2: 80_000, regla: FIJO(9000) },
    ]);
    expect(numeroDeRamas(c)).toBe(4);
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c) });
    expect(res.condiciones?.[iGV]?.rama).toBe(3);
    expect(res.proyeccion.val[iGV]).toBe(9000);
  });

  it('cada escalón puede mirar un monto distinto y traer su propio causado', () => {
    const acum = reglas[iGV].acum;
    const c = cascada([
      { sujeto: 'acumulado', operador: '>=', valor: acum, regla: { ...FIJO(7000), causado: 'calendario' } },
    ]);
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c), diaDelCorte: 7, diasDelMes: 31 });
    expect(res.condiciones?.[iGV]?.rama).toBe(2);
    expect(res.proyeccion.val[iGV]).toBe(7000);
    expect(res.causado.val[iGV]).toBeCloseTo((7000 * 7) / 31, 6);
  });

  it('la regla del medio arrastra al Semi Neto de la empresa', () => {
    const c = cascada([{ sujeto: 'proyectado', operador: '>', valor: 50_000, regla: FIJO(7000) }]);
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c) });
    expect(res.proyeccion.agg.Beval.sn - sinCondicion.proyeccion.agg.Beval.sn).toBeCloseTo(74413.8 - 7000, 1);
  });

  it('elegirRama, a mano', () => {
    const m = { acumulado: -1500, proyectado: 2000, causado: 500 };
    const c: CondicionRegla = {
      sujeto: 'proyectado', operador: '>', valor: 3000,
      ademas: [
        { sujeto: 'causado', operador: '<', valor: 100, regla: FIJO(1) },
        { sujeto: 'acumulado', operador: '>', valor: 1000, absoluto: true, regla: FIJO(2) },
      ],
      sino: FIJO_5000,
    };
    expect(elegirRama(c, m)).toEqual({ rama: 3, cumple: true, monto: 1500 });
    expect(elegirRama(c, { ...m, proyectado: 4000 })).toEqual({ rama: 1, cumple: true, monto: 4000 });
    expect(elegirRama(c, { ...m, acumulado: 0 })).toEqual({ rama: 4, cumple: false, monto: 2000 });
  });

  it('normalizar lee la cascada; un escalón roto invalida la condición entera', () => {
    const ok = normalizarCondicion({
      sujeto: 'proyectado', operador: '>', valor: 1,
      ademas: [{ sujeto: 'acumulado', operador: '<', valor: '5', regla: { metodo: 'm_fijo', valor: 7 } }],
      sino: { metodo: 'm_fijo', valor: 3 },
    });
    expect(ok?.ademas).toEqual([
      { sujeto: 'acumulado', operador: '<', valor: 5, valor2: null, absoluto: false, regla: { metodo: 'm_fijo', valor: 7, n: null } },
    ]);
    // Una condición de antes del 26-nov se lee igual, sin `ademas`.
    expect(normalizarCondicion({ sujeto: 'proyectado', operador: '>', valor: 1, sino: { metodo: 'm_fijo' } })).not.toHaveProperty('ademas');
    expect(normalizarCondicion({
      sujeto: 'proyectado', operador: '>', valor: 1,
      ademas: [{ sujeto: 'acumulado', operador: '<', valor: 5, regla: {} }],
      sino: { metodo: 'm_fijo' },
    })).toBeNull();
    expect(normalizarCondicion({ sujeto: 'proyectado', operador: '>', valor: 1, ademas: 'x', sino: { metodo: 'm_fijo' } })).toBeNull();
  });

  it('validar nombra la regla que tiene el problema', () => {
    const errores = validarCondicion(
      cascada([
        { sujeto: 'proyectado', operador: 'entre', valor: 1, regla: FIJO(7000) },
        { sujeto: 'proyectado', operador: '>', valor: 1, regla: { metodo: 'm_nope', valor: null, n: null } },
      ]),
      metodos,
    );
    expect(errores).toHaveLength(2);
    expect(errores[0]).toMatch(/^Regla 2:/);
    expect(errores[1]).toMatch(/^Regla 3:/);
  });

  it('la frase recorre la cascada entera', () => {
    const txt = describirCondicion(
      cascada([{ sujeto: 'acumulado', operador: '<', valor: 500, regla: { metodo: 'm_promedio', valor: null, n: 6 } }]),
      'm_mediana',
      metodos,
    );
    expect(txt).toBe(
      `Si el proyectado es mayor que 1.000.000: ${metodos.m_mediana.nombre}; ` +
        `si no, si el real al corte es menor que 500: ${metodos.m_promedio.nombre}; si no: ${metodos.m_fijo.nombre}`,
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2-dic-2026 · Más montos para mirar y comparar contra OTRO monto
// ─────────────────────────────────────────────────────────────────────────────

describe('Reglas condicionales · montos nuevos (2-dic)', () => {
  const sino = FIJO_5000;

  it('«promedio de N meses» calcula lo MISMO que el método «promedio»', () => {
    // Gastos Varios de Beval usa «El promedio» con N = gn (9): su proyectado es
    // ese promedio. La condición sobre el promedio de 9 meses tiene que verlo igual.
    const p9 = prom(reglas[iGV].serie, 9);
    expect(p9).toBeCloseTo(sinCondicion.proyeccion.val[iGV], 2);
    const rs = conCondicion(iGV, { sujeto: 'promedio', meses: 9, operador: '>', valor: p9 - 1, sino });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 1, cumple: true });
    expect(res.condiciones?.[iGV]?.monto).toBeCloseTo(p9, 2);
    const rs2 = conCondicion(iGV, { sujeto: 'promedio', meses: 9, operador: '>', valor: p9 + 1, sino });
    expect(calcularEscenarios({ ...base, reglas: rs2 }).proyeccion.val[iGV]).toBe(5000);
  });

  it('los meses del promedio importan (3 no es 9)', () => {
    const m = { acumulado: 0, proyectado: 0, causado: 0, serie: reglas[iGV].serie };
    expect(montoDeSujeto('promedio', 3, m)).toBeCloseTo(prom(reglas[iGV].serie, 3), 6);
    expect(montoDeSujeto('promedio', null, m)).toBeCloseTo(prom(reglas[iGV].serie, MESES_DEFECTO), 6);
  });

  it('«el mes pasado» es el último mes CON registro, y el presupuesto el del mes', () => {
    const m = { acumulado: 0, proyectado: 0, causado: 0, serie: [10, NaN, 30, NaN], presupuesto: 100 };
    expect(montoDeSujeto('ultimo', null, m)).toBe(30);
    const c: CondicionRegla = { sujeto: 'presupuesto', operador: '>=', valor: 100, sino };
    expect(elegirRama(c, m).rama).toBe(1);
    expect(elegirRama({ ...c, valor: 101 }, m).rama).toBe(2);
  });

  it('la venta de la empresa al corte suma TODAS sus reglas de Ventas', () => {
    const dos = [
      { ...reglas[iVenta], key: 'v1', acum: -1000 },
      { ...reglas[iVenta], key: 'v2', acum: -250 },
      { ...reglas[iGV], acum: 999 },
    ];
    expect(ventaAcumuladaPorEmpresa(dos)).toEqual({ Beval: -1250 });
  });

  it('una regla puede mirar la venta de su empresa al corte', () => {
    const vAcum = ventaAcumuladaPorEmpresa(reglas).Beval;
    expect(vAcum).toBeLessThan(0); // los ingresos vienen negativos
    const rs = conCondicion(iGV, { sujeto: 'venta_acumulada', operador: '>', valor: 1, absoluto: true, sino });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 1, cumple: true });
    expect(res.condiciones?.[iGV]?.monto).toBeCloseTo(Math.abs(vAcum), 2);
  });

  it('…y la venta PROYECTADA de su empresa: la misma de los «% de la venta»', () => {
    const rs = conCondicion(iGV, { sujeto: 'venta_proyectada', operador: '<', valor: 0, sino });
    const res = calcularEscenarios({ ...base, reglas: rs });
    expect(res.condiciones?.[iGV]?.monto).toBeCloseTo(sinCondicion.proyeccion.venta.Beval, 2);
    expect(res.condiciones?.[iGV]).toMatchObject({ rama: 1, cumple: true });
  });

  it('compara contra OTRO monto por un factor', () => {
    // proyectado (= promedio de 9) ≥ 1 × promedio de 9 → se cumple; × 1,5 → no.
    const p9 = prom(reglas[iGV].serie, 9);
    const c = (factor: number): CondicionRegla => ({
      sujeto: 'proyectado',
      operador: '>=',
      valor: 0,
      contra: { sujeto: 'promedio', meses: 9, factor },
      sino,
    });
    const r1 = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c(1)) });
    expect(r1.condiciones?.[iGV]).toMatchObject({ rama: 1, cumple: true });
    expect(r1.condiciones?.[iGV]?.umbral).toBeCloseTo(p9, 2);
    const r2 = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c(1.5)) });
    expect(r2.condiciones?.[iGV]).toMatchObject({ rama: 2, cumple: false });
    expect(r2.proyeccion.val[iGV]).toBe(5000);
  });

  it('«sin signo» se aplica a los DOS lados', () => {
    const m = { acumulado: -100, proyectado: 0, causado: 0, serie: [-50] };
    const c: CondicionRegla = {
      sujeto: 'acumulado',
      operador: '>=',
      valor: 0,
      contra: { sujeto: 'ultimo', factor: 1 },
      sino,
    };
    expect(cumpleCondicion(c, m)).toBe(false); // −100 ≥ −50: no
    expect(cumpleCondicion({ ...c, absoluto: true }, m)).toBe(true); // 100 ≥ 50: sí
  });

  it('una condición guardada ANTES del 2-dic se lee igual', () => {
    const vieja = {
      sujeto: 'acumulado',
      operador: '>',
      valor: 5,
      valor2: null,
      absoluto: false,
      sino: { metodo: 'm_fijo', valor: 1, n: null },
    };
    const n = normalizarCondicion(vieja);
    expect(n).toEqual(vieja);
    expect(n?.contra).toBeUndefined();
    expect(n?.meses).toBeUndefined();
  });

  it('lee y conserva `meses` y `contra`; un sujeto desconocido invalida todo', () => {
    const n = normalizarCondicion({
      sujeto: 'promedio',
      meses: '6',
      operador: '>=',
      contra: { sujeto: 'presupuesto', factor: '1.2' },
      sino: { metodo: 'm_fijo', valor: 1, n: null },
    });
    expect(n).toMatchObject({ sujeto: 'promedio', meses: 6, valor: 0, contra: { sujeto: 'presupuesto', factor: 1.2 } });
    expect(normalizarCondicion({ sujeto: 'inventado', operador: '>', valor: 1, sino: { metodo: 'm_fijo' } })).toBeNull();
  });

  it('validar: Ventas no puede mirar su venta proyectada; «entre» no admite otro monto', () => {
    const circular: CondicionRegla = { sujeto: 'venta_proyectada', operador: '<', valor: 0, sino: FIJO_5000 };
    expect(validarCondicion(circular, metodos, 'Ventas').join(' ')).toMatch(/Ventas no puede mirar/);
    expect(validarCondicion(circular, metodos, 'Gastos Varios')).toEqual([]);
    const entre: CondicionRegla = {
      sujeto: 'acumulado',
      operador: 'entre',
      valor: 1,
      valor2: 2,
      contra: { sujeto: 'promedio', meses: 3, factor: 1 },
      sino: FIJO_5000,
    };
    expect(validarCondicion(entre, metodos).join(' ')).toMatch(/solo se comparan contra números/);
    const sinMeses: CondicionRegla = { sujeto: 'promedio', meses: null, operador: '>', valor: 1, sino: FIJO_5000 };
    expect(validarCondicion(sinMeses, metodos).join(' ')).toMatch(/necesita los meses/);
  });

  it('la frase dice el otro monto y su factor', () => {
    const c: CondicionRegla = {
      sujeto: 'acumulado',
      operador: '>=',
      valor: 0,
      contra: { sujeto: 'promedio', meses: 3, factor: 1.2 },
      sino: FIJO_5000,
    };
    expect(fraseCondicion(c)).toBe('el real al corte es mayor o igual que 1,2 × el promedio de 3 meses');
    expect(fraseCondicion({ ...c, contra: { sujeto: 'ultimo', factor: 1 } })).toBe(
      'el real al corte es mayor o igual que el mes pasado',
    );
  });

  it('sujetosUsados junta lo que mira la cascada, sin repetir', () => {
    const c: CondicionRegla = {
      sujeto: 'acumulado',
      operador: '>=',
      valor: 0,
      contra: { sujeto: 'promedio', meses: 3, factor: 1 },
      ademas: [{ sujeto: 'acumulado', operador: '>', valor: 5, regla: FIJO_5000 }],
      sino: FIJO_5000,
    };
    expect(sujetosUsados(c)).toEqual([
      { sujeto: 'acumulado', meses: null },
      { sujeto: 'promedio', meses: 3 },
    ]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Solo en el causado y «la misma forma de arriba» (3-dic-2026). Pedido de
// Control: «si el real al corte ya supera el causado, el causado es el real;
// el proyectado no se toca».
// ─────────────────────────────────────────────────────────────────────────────

describe('Reglas condicionales · solo en el causado (3-dic)', () => {
  const corte = { diaDelCorte: 7, diasDelMes: 31 };
  // Gastos Varios causado por calendario: el causado es 7/31 del proyectado.
  const gvCalendario = reglas.map((r, j) => (j === iGV ? { ...r, causado: 'calendario' as const } : r));
  const sinCond = calcularEscenarios({ ...base, ...corte, reglas: gvCalendario });
  const acum = reglas[iGV].acum;
  /** «El causado nunca por debajo del real», con un factor para forzar la rama. */
  const causadoMinimoReal = (factor: number): CondicionRegla => ({
    sujeto: 'acumulado', operador: '<', valor: 0,
    contra: { sujeto: 'causado', factor },
    sino: { metodo: MISMA_FORMA, valor: null, n: null, causado: 'real' },
    aplica: 'causado',
  });
  const correr = (c: CondicionRegla) =>
    calcularEscenarios({
      ...base, ...corte,
      reglas: gvCalendario.map((r, j) => (j === iGV ? { ...r, condicion: c } : r)),
    });

  it('precondición: la cuenta tiene real al corte y su causado por calendario es menor que el proyectado', () => {
    expect(acum).toBeGreaterThan(0);
    expect(sinCond.causado.val[iGV]).toBeLessThan(sinCond.proyeccion.val[iGV]);
  });

  it('si el real NO es menor que el causado → regla 2: causado = real, proyectado intacto', () => {
    // factor 0: «real < 0 × causado» no se cumple con real positivo.
    const res = correr(causadoMinimoReal(0));
    expect(res.condiciones?.[iGV]?.rama).toBe(2);
    expect(res.condiciones?.[iGV]?.soloCausado).toBe(true);
    expect(res.causado.val[iGV]).toBe(acum);
    expect(res.proyeccion.val[iGV]).toBe(sinCond.proyeccion.val[iGV]);
  });

  it('si el real es menor que el causado → regla 1: todo igual que sin condición', () => {
    // factor 1000: el real seguro es menor que 1000 × causado.
    const res = correr(causadoMinimoReal(1000));
    expect(res.condiciones?.[iGV]?.rama).toBe(1);
    expect(res.causado.val[iGV]).toBe(sinCond.causado.val[iGV]);
    expect(res.proyeccion.val[iGV]).toBe(sinCond.proyeccion.val[iGV]);
  });

  it('el resto de las reglas no se mueve en ninguno de los dos escenarios', () => {
    const res = correr(causadoMinimoReal(0));
    reglas.forEach((_, j) => {
      if (j === iGV) return;
      expect(res.proyeccion.val[j]).toBe(sinCond.proyeccion.val[j]);
    });
  });

  it('con «solo causado» y otra forma, el proyectado sigue con la regla 1 y el causado cambia', () => {
    const c: CondicionRegla = { sujeto: 'proyectado', operador: '<', valor: 0, sino: FIJO_5000, aplica: 'causado' };
    const res = correr(c);
    expect(res.condiciones?.[iGV]?.rama).toBe(2);
    expect(res.proyeccion.val[iGV]).toBe(sinCond.proyeccion.val[iGV]);
    expect(res.causado.val[iGV]).toBeCloseTo((5000 * 7) / 31, 6);
  });

  it('sin `aplica` sigue valiendo para los dos escenarios (lo guardado antes del 3-dic)', () => {
    const c: CondicionRegla = { sujeto: 'proyectado', operador: '<', valor: 0, sino: FIJO_5000 };
    const res = correr(c);
    expect(res.proyeccion.val[iGV]).toBe(5000);
    expect(res.condiciones?.[iGV]?.soloCausado).toBeUndefined();
  });

  it('ramaEnEscenario: el proyectado de una «solo causado» va con la regla 1', () => {
    expect(ramaEnEscenario(null, 'CAUSADO')).toBe(1);
    expect(ramaEnEscenario({ rama: 2, monto: 0, cumple: false, soloCausado: true }, 'PROYECCION')).toBe(1);
    expect(ramaEnEscenario({ rama: 2, monto: 0, cumple: false, soloCausado: true }, 'CAUSADO')).toBe(2);
    expect(ramaEnEscenario({ rama: 2, monto: 0, cumple: false }, 'PROYECCION')).toBe(2);
  });
});

describe('Reglas condicionales · la misma forma de arriba (3-dic)', () => {
  it('aplicarRama conserva método, meses y valor, y toma solo el causado', () => {
    const r: Regla = {
      ...reglas[iGV], metodo: 'm_mediana', n: 6, valor: null, causado: 'calendario',
      condicion: { sujeto: 'acumulado', operador: '>', valor: 0, sino: { metodo: MISMA_FORMA, valor: null, n: null, causado: 'real' } },
    };
    const r2 = aplicarRama(r, 2);
    expect(r2.metodo).toBe('m_mediana');
    expect(r2.n).toBe(6);
    expect(r2.causado).toBe('real');
    expect(r2.condicion).toBeUndefined();
  });

  it('en «los dos escenarios» también: el proyectado no cambia porque la forma es la misma', () => {
    const c: CondicionRegla = {
      sujeto: 'acumulado', operador: '<', valor: 0,
      sino: { metodo: MISMA_FORMA, valor: null, n: null, causado: 'real' },
    };
    const res = calcularEscenarios({ ...base, reglas: conCondicion(iGV, c) });
    expect(res.condiciones?.[iGV]?.rama).toBe(2);
    expect(res.proyeccion.val[iGV]).toBe(sinCondicion.proyeccion.val[iGV]);
    expect(res.causado.val[iGV]).toBe(reglas[iGV].acum);
  });

  it('se lee de la base y se valida: sin «cómo se causa» no cambia nada y no deja guardar', () => {
    const crudo = {
      sujeto: 'acumulado', operador: '<', valor: 0, contra: { sujeto: 'causado', factor: 1 },
      sino: { metodo: MISMA_FORMA, valor: null, n: null, causado: 'real' }, aplica: 'causado',
    };
    const c = normalizarCondicion(crudo)!;
    expect(c.sino.metodo).toBe(MISMA_FORMA);
    expect(esSoloCausado(c)).toBe(true);
    expect(validarCondicion(c, metodos)).toEqual([]);
    const sinCausa = { ...c, sino: { metodo: MISMA_FORMA, valor: null, n: null } };
    expect(validarCondicion(sinCausa, metodos)).toHaveLength(1);
  });

  it('un `aplica` desconocido se lee como «los dos escenarios»', () => {
    const c = normalizarCondicion({ sujeto: 'acumulado', operador: '>', valor: 0, sino: FIJO_5000, aplica: 'raro' })!;
    expect(c.aplica).toBeUndefined();
    expect(esSoloCausado(c)).toBe(false);
  });

  it('la frase lo dice en palabras', () => {
    const c: CondicionRegla = {
      sujeto: 'acumulado', operador: '<', valor: 0, contra: { sujeto: 'causado', factor: 1 },
      sino: { metodo: MISMA_FORMA, valor: null, n: null, causado: 'real' }, aplica: 'causado',
    };
    expect(describirCondicion(c, 'm_mediana', metodos)).toBe(
      `Si el real al corte es menor que el causado: ${metodos.m_mediana.nombre}; ` +
        'si no: causado el real al corte (sin cálculo) (solo en el causado)',
    );
  });
});
