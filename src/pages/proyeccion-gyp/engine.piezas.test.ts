/**
 * Fórmulas por piezas (11-dic-2026).
 *
 * Control puede editar los métodos del sistema y armar fórmulas propias con
 * piezas. Lo que estas pruebas garantizan:
 *  - cada método de fábrica, rearmado con sus piezas equivalentes, da el MISMO
 *    número al céntimo, regla por regla, en el Proyectado y en el Causado, con
 *    todos los modos de causado (así editar un método parte de lo que ya había);
 *  - las piezas del mes («lo registrado», «ritmo diario», «% de la venta según
 *    el mes») son su propio causado: el Causado es lo registrado en el Mayor;
 *  - «% de la venta según el mes» sigue a la venta del SIM sin mover el margen;
 *  - si Control cambia la fórmula de la venta, todo lo que depende de ella la sigue;
 *  - las filas de la base (proyeccion_metodo / proyeccion_formula) se leen igual
 *    en la pantalla y en la corrida programada.
 *
 * Usa la misma foto del 7-oct que el oráculo (engine.test.ts).
 */
import { describe, it, expect } from 'vitest';
import { calcular, calcularEscenarios, turnoDePasos, type Regla, type Metodo, type Parametro, type Causado } from './engine';
import { REGLAS_SEED, METODOS_BASE, PARAMS_SEED, EMPRESAS } from './seed';
import { SERIE_ORACULO_7OCT, type SerieCuenta } from './series';
import {
  piezasDeMetodo,
  metodoConPiezas,
  metodoDeFabrica,
  piezaVacia,
  piezasAPasos,
  pasosAPiezas,
  metodoDeFila,
  metodoDeFormula,
  erroresDeFormula,
  formulaEnPalabras,
  type Pieza,
} from './piezas';

const GN = 9;
const MODOS: Causado[] = ['igual', 'habiles', 'calendario', 'real'];

function armarReglas(): Regla[] {
  return REGLAS_SEED.map((r, i) => {
    const sc: SerieCuenta = SERIE_ORACULO_7OCT[r.empresa + '|' + r.concepto] || { a: 0, s: [] };
    return {
      key: 'r' + i,
      empresa: r.empresa,
      concepto: r.concepto,
      grupo: r.grupo,
      metodo: r.metodo,
      valor: r.valor,
      n: null,
      combinada: r.combinada,
      cc: r.cc,
      cuenta: r.cuenta,
      pais: r.empresa,
      tasaMensual: r.tasaMensual,
      serie: (sc.s || []).map((x) => (x == null ? NaN : x)),
      acum: sc.a || 0,
      nueva: false,
      // Todos los modos de causado repartidos entre las reglas.
      causado: MODOS[i % MODOS.length],
      presupuesto: 1000 + i,
    };
  });
}

function armarParams(extra: Record<string, Partial<Parametro>> = {}): Record<string, Parametro> {
  const params: Record<string, Parametro> = {};
  PARAMS_SEED.forEach((p) => {
    params[p.empresa] = { empresa: p.empresa, dias: p.dias, trans: p.trans, factor: p.factor, tasa: p.tasa, ...(extra[p.empresa] || {}) };
  });
  return params;
}

const metodosBase = (): Record<string, Metodo> => {
  const m: Record<string, Metodo> = {};
  Object.values(METODOS_BASE).forEach((x) => (m[x.id] = { ...x }));
  return m;
};

const reglas = armarReglas();
const esc = (metodos: Record<string, Metodo>, params = armarParams(), rs = reglas) =>
  calcularEscenarios({ reglas: rs, metodos, params, empresas: EMPRESAS, gn: GN, diaDelCorte: 7, diasDelMes: 31 });

const idx = (rs: Regla[], empresa: string, concepto: string) =>
  rs.map((r, i) => (r.empresa === empresa && r.concepto === concepto ? i : -1)).filter((i) => i >= 0);
const suma = (val: number[], is: number[]) => is.reduce((s, i) => s + val[i], 0);

describe('Métodos del sistema rearmados con piezas: mismo número al céntimo', () => {
  const antes = esc(metodosBase());

  for (const m of Object.values(METODOS_BASE)) {
    it(`${m.id} (${m.nombre})`, () => {
      const piezas = piezasDeMetodo(m);
      expect(piezas).not.toBeNull();
      const editado = metodoConPiezas(m, piezas!);
      expect(editado.orden).toBe(m.orden); // el turno que sale de las piezas es el de fábrica
      const metodos = { ...metodosBase(), [m.id]: editado };
      const despues = esc(metodos);
      expect(despues.proyeccion.val).toEqual(antes.proyeccion.val);
      expect(despues.causado.val).toEqual(antes.causado.val);
    });
  }

  it('todos los métodos editados a la vez', () => {
    const metodos: Record<string, Metodo> = {};
    for (const m of Object.values(METODOS_BASE)) metodos[m.id] = metodoConPiezas(m, piezasDeMetodo(m)!);
    const despues = esc(metodos);
    expect(despues.proyeccion.val).toEqual(antes.proyeccion.val);
    expect(despues.causado.val).toEqual(antes.causado.val);
  });

  it('con la venta del SIM también da lo mismo', () => {
    const p = armarParams({ Beval: { ventaSim: 2_000_000 }, Febeca: { ventaSim: null } });
    const metodos = { ...metodosBase(), m_venta: metodoConPiezas(METODOS_BASE.m_venta, piezasDeMetodo(METODOS_BASE.m_venta)!) };
    const a = esc(metodosBase(), p);
    const b = esc(metodos, p);
    expect(b.proyeccion.val).toEqual(a.proyeccion.val);
    expect(b.causado.val).toEqual(a.causado.val);
  });

  it('volver a la de fábrica quita las piezas y deja el turno de siempre', () => {
    const editado = metodoConPiezas(METODOS_BASE.m_pct_venta, [{ ...piezaVacia('promedio') }]);
    expect(editado.orden).toBe(2);
    const fabrica = metodoDeFabrica(editado, 3);
    expect(fabrica.pasos).toBeUndefined();
    expect(fabrica.combinar).toBeUndefined();
    expect(fabrica.orden).toBe(3);
  });
});

describe('Control cambia la fórmula de venta y todo lo que depende de ella la sigue', () => {
  const antes = esc(metodosBase());
  // Sin el factor en los días de cierre.
  const sinFactor: Pieza[] = piezasDeMetodo(METODOS_BASE.m_venta)!.map((p) => ({ ...p, conFactor: false }));
  const r = esc({ ...metodosBase(), m_venta: metodoConPiezas(METODOS_BASE.m_venta, sinFactor) });

  it('la venta cambia y la Merma (% sobre venta) sale de la venta nueva', () => {
    const iV = idx(reglas, 'Beval', 'Ventas');
    const [iM] = idx(reglas, 'Beval', 'Merma');
    expect(suma(r.proyeccion.val, iV)).not.toBeCloseTo(suma(antes.proyeccion.val, iV), 0);
    const pct = reglas[iM].valor ?? METODOS_BASE.m_pct_venta.valor ?? 0;
    expect(r.proyeccion.val[iM]).toBeCloseTo(-pct * r.proyeccion.venta.Beval, 6);
  });

  it('el Causado no cambia: lo registrado en el mes es su propio causado', () => {
    expect(r.causado.val).toEqual(antes.causado.val);
  });

  it('venta armada solo con «lo registrado» + «ritmo × todos los días»: el Causado de Ventas es lo registrado', () => {
    const piezas: Pieza[] = [{ ...piezaVacia('mes_registrado') }, { ...piezaVacia('ritmo_dias'), dias: 'restantes' }];
    const x = esc({ ...metodosBase(), m_venta: metodoConPiezas(METODOS_BASE.m_venta, piezas) });
    for (const i of idx(reglas, 'Febeca', 'Ventas')) expect(x.causado.val[i]).toBe(reglas[i].acum);
  });
});

describe('«% de la venta según lo que va del mes»', () => {
  const costoMes = { ...metodosBase(), m_costo: { ...METODOS_BASE.m_venta_mes, id: 'm_costo' } };
  const rs = reglas.map((r) => (r.concepto === 'Costo de Ventas' ? { ...r, metodo: 'm_costo' } : r));
  const iC = idx(rs, 'Beval', 'Costo de Ventas');
  const iV = idx(rs, 'Beval', 'Ventas');

  it('con el SIM, el costo se mueve con la venta y el margen del mes se conserva', () => {
    if (!iC.length) return;
    const sim = esc(costoMes, armarParams({ Beval: { ventaSim: 2_000_000 } }), rs);
    const ventaAcum = suma(rs.map((r) => r.acum), iV);
    const costoAcum = suma(rs.map((r) => r.acum), iC);
    expect(suma(sim.proyeccion.val, iC)).toBeCloseTo((costoAcum / ventaAcum) * -2_000_000, 4);
    const margenMes = 1 - costoAcum / -ventaAcum;
    const margenProy = 1 - suma(sim.proyeccion.val, iC) / -suma(sim.proyeccion.val, iV);
    expect(margenProy).toBeCloseTo(margenMes, 9);
  });

  it('en el Causado es lo registrado', () => {
    if (!iC.length) return;
    const x = esc(costoMes, armarParams({ Beval: { ventaSim: 2_000_000 } }), rs);
    for (const i of iC) expect(x.causado.val[i]).toBe(rs[i].acum);
  });

  it('sin movimiento en el mes usa la proporción histórica', () => {
    if (!iC.length) return;
    const rs0 = rs.map((r, i) => (iC.includes(i) ? { ...r, acum: 0 } : r));
    const x = calcular({ reglas: rs0, metodos: costoMes, params: armarParams(), empresas: EMPRESAS, gn: GN });
    expect(Number.isFinite(x.val[iC[0]])).toBe(true);
    expect(x.val[iC[0]]).not.toBe(0);
  });
});

describe('Piezas ↔ pasos, filas de la base y validación', () => {
  it('ida y vuelta conserva las piezas', () => {
    const piezas: Pieza[] = [
      { ...piezaVacia('mes_registrado'), respaldo: true, meses: 6 },
      { ...piezaVacia('ritmo_dias'), dias: 'cierre', cierre: 3, conFactor: true, escala: 0.9 },
      { ...piezaVacia('pct_reglas'), valor: 0.1, concepto: 'Personal', signo: -1 },
      { ...piezaVacia('pct_grupo'), valor: 0.02, total: 'g:GOP' },
      { ...piezaVacia('monto_fijo'), valor: 1500 },
    ];
    const vuelta = pasosAPiezas(piezasAPasos(piezas));
    const sinId = (ps: Pieza[]) => ps.map(({ id: _id, ...x }) => (void _id, x));
    expect(sinId(vuelta)).toEqual(sinId(piezas));
  });

  it('lee las piezas del armador anterior sin romperse', () => {
    const viejas = [
      { op: 'componentes', base: { origen: 'real', ref: 'ninguna' }, valor: 1, n: null, invertir: false, pieza: { tipo: 'mes_al_cierre' } },
      { op: 'presupuesto', base: { origen: 'presupuesto' }, valor: 0.05, n: null, invertir: false },
    ];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ps = pasosAPiezas(viejas as any);
    expect(ps.map((p) => p.tipo)).toEqual(['mes_registrado', 'presupuesto']);
  });

  it('el turno sale de las piezas', () => {
    expect(turnoDePasos(piezasAPasos([piezaVacia('mes_registrado'), piezaVacia('ritmo_dias')]))).toBe(1);
    expect(turnoDePasos(piezasAPasos([piezaVacia('mes_registrado'), piezaVacia('promedio')]))).toBe(2);
    expect(turnoDePasos(piezasAPasos([piezaVacia('monto_fijo'), piezaVacia('pct_venta')]))).toBe(3);
    expect(turnoDePasos(piezasAPasos([{ ...piezaVacia('pct_reglas'), concepto: 'Personal' }]))).toBe(4);
    expect(turnoDePasos(piezasAPasos([{ ...piezaVacia('pct_grupo'), total: 'semineto' }]))).toBe(5);
  });

  it('una fórmula de Ventas no puede depender de la venta (sería circular)', () => {
    const conVenta = [piezaVacia('mes_registrado'), piezaVacia('pct_venta')];
    expect(erroresDeFormula(conVenta, [{ concepto: 'Ventas' }]).length).toBe(1);
    expect(erroresDeFormula(conVenta, [{ concepto: 'Merma' }])).toEqual([]);
    expect(erroresDeFormula([], [])).toEqual(['Agrega al menos una pieza.']);
    expect(erroresDeFormula([piezaVacia('pct_reglas')]).length).toBe(1);
  });

  it('metodoDeFila: sin piezas es el método de siempre; con piezas suma y toma su turno', () => {
    const fila = { id: 'm_venta', nombre: 'Fórmula de venta', operacion: 'formula_venta', base: 'ninguna', valor: null, invertir: false, turno: 1, de_fabrica: true };
    expect(metodoDeFila(fila)).toEqual(METODOS_BASE.m_venta);
    const conPiezas = metodoDeFila({ ...fila, pasos: piezasAPasos([piezaVacia('mes_registrado'), piezaVacia('promedio')]) });
    expect(conPiezas.combinar).toBe('suma');
    expect(conPiezas.orden).toBe(2);
    expect(metodoDeFila({ ...fila, valor: '0.01' as unknown as number }).valor).toBe(0.01);
  });

  it('metodoDeFormula: f<id>, turno de sus piezas; sin piezas o borrada, nada', () => {
    const m = metodoDeFormula({ id: 12, nombre: 'Logística', pasos: piezasAPasos([piezaVacia('monto_fijo'), piezaVacia('pct_venta')]) });
    expect(m?.id).toBe('f12');
    expect(m?.orden).toBe(3);
    expect(metodoDeFormula({ id: 13, nombre: 'x', pasos: [] })).toBeNull();
    expect(metodoDeFormula({ id: 14, nombre: 'x', pasos: piezasAPasos([piezaVacia('monto_fijo')]), eliminada: true })).toBeNull();
  });

  it('la fórmula de venta en palabras', () => {
    expect(formulaEnPalabras(piezasDeMetodo(METODOS_BASE.m_venta)!)).toBe(
      'lo registrado en el mes (sin movimiento: promedio de N meses (los de la regla)), más el ritmo diario × los días que faltan sin los 5 de cierre, más el ritmo diario × los 5 días de cierre × el factor del mes',
    );
  });
});
