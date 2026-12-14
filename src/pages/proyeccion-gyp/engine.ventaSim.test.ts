/**
 * Venta proyectada del SIM (4-dic-2026, TASK-2026-12-04-013).
 *
 * La venta del escenario PROYECCION puede venir del SIM
 * (`proyeccion_parametro.venta_proyectada_sim`, USD positivo). Cuando viene:
 *  - la suma de las reglas de Ventas de la empresa es exactamente −ventaSim;
 *  - todo lo que lee la venta (los % sobre venta, Semi Neto…) se recalcula;
 *  - el CAUSADO no cambia: sigue con el acumulado real;
 *  - si el SIM vino vacío (null), la venta y lo que depende de ella van en 0;
 *  - sin las columnas del SIM (ausente) el motor es idéntico al de antes
 *    (oráculo de 190 intacto).
 *
 * Usa la misma foto del 7-oct que el oráculo (engine.test.ts).
 */
import { describe, it, expect } from 'vitest';
import {
  calcular,
  calcularEscenarios,
  ventaSimDeFila,
  ventaSimDeParametro,
  type Regla,
  type Metodo,
  type Parametro,
} from './engine';
import { REGLAS_SEED, METODOS_BASE, PARAMS_SEED, EMPRESAS } from './seed';
import { resumenVentaSim, aplicarFuenteVenta, fuenteVentaDeConfig } from './ventaSim';
import { SERIE_ORACULO_7OCT, type SerieCuenta } from './series';

const GN = 9;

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
    };
  });
}

function armarParams(extra: Record<string, Partial<Parametro>> = {}): Record<string, Parametro> {
  const params: Record<string, Parametro> = {};
  PARAMS_SEED.forEach((p) => {
    params[p.empresa] = {
      empresa: p.empresa,
      dias: p.dias,
      trans: p.trans,
      factor: p.factor,
      tasa: p.tasa,
      ...(extra[p.empresa] || {}),
    };
  });
  return params;
}

function armarMetodos(): Record<string, Metodo> {
  const metodos: Record<string, Metodo> = {};
  Object.values(METODOS_BASE).forEach((m) => (metodos[m.id] = { ...m }));
  return metodos;
}

const reglas = armarReglas();
const metodos = armarMetodos();
const base = (params = armarParams(), rs = reglas) =>
  calcular({ reglas: rs, metodos, params, empresas: EMPRESAS, gn: GN });

const idx = (rs: Regla[], empresa: string, concepto: string) =>
  rs.map((r, i) => (r.empresa === empresa && r.concepto === concepto ? i : -1)).filter((i) => i >= 0);
const sumaDe = (val: number[], is: number[]) => is.reduce((s, i) => s + val[i], 0);

const SIM_BEVAL = 2_000_000;

describe('Venta del SIM — sin columnas del SIM, el motor no cambia', () => {
  const antes = base();

  it('ventaSim ausente (migración sin aplicar): mismos montos y todas las fuentes "aplicativo"', () => {
    const r = base(armarParams());
    expect(r.val).toEqual(antes.val);
    for (const e of EMPRESAS) expect(r.fuenteVenta?.[e]).toBe('aplicativo');
  });
});

describe('Venta del SIM — el SIM vino vacío (null): se refleja el fallo', () => {
  const antes = base();
  const r = base(armarParams({ Beval: { ventaSim: null } }));
  const iVentas = idx(reglas, 'Beval', 'Ventas');
  const [iMerma] = idx(reglas, 'Beval', 'Merma');

  it('la Ventas de Beval va en 0 y la fuente es SIM_SIN_DATO', () => {
    expect(sumaDe(r.val, iVentas)).toBe(0);
    expect(r.venta.Beval).toBe(0);
    expect(r.fuenteVenta?.Beval).toBe('SIM_SIN_DATO');
  });

  it('lo que depende de la venta (Merma %) también va en 0', () => {
    expect(antes.val[iMerma]).not.toBe(0);
    expect(Math.abs(r.val[iMerma])).toBe(0); // puede ser −0 (−pct × 0): en JSON/BD es 0
  });

  it('las demás empresas no se mueven (salvo Prisma, que deriva del Cargo Fijo)', () => {
    for (const e of EMPRESAS) {
      if (e === 'Beval' || e === 'Prisma') continue;
      expect(r.agg[e].sn).toBeCloseTo(antes.agg[e].sn, 6);
    }
  });

  it('el causado no cambia', () => {
    const a = calcularEscenarios({ reglas, metodos, params: armarParams(), empresas: EMPRESAS, gn: GN });
    const b = calcularEscenarios({
      reglas, metodos, params: armarParams({ Beval: { ventaSim: null } }), empresas: EMPRESAS, gn: GN,
    });
    expect(b.causado.val).toEqual(a.causado.val);
  });
});

describe('Venta del SIM — reemplaza la venta proyectada y arrastra lo que depende de ella', () => {
  const antes = base();
  const conSim = base(armarParams({ Beval: { ventaSim: SIM_BEVAL } }));
  const iVentas = idx(reglas, 'Beval', 'Ventas');

  it('la Ventas de Beval suma exactamente −ventaSim', () => {
    expect(iVentas.length).toBeGreaterThan(0);
    expect(sumaDe(conSim.val, iVentas)).toBeCloseTo(-SIM_BEVAL, 6);
    expect(conSim.venta.Beval).toBeCloseTo(-SIM_BEVAL, 6);
    expect(conSim.fuenteVenta?.Beval).toBe('SIM');
  });

  it('la Merma (% sobre venta, turno 3) se calcula sobre la venta del SIM', () => {
    const [iMerma] = idx(reglas, 'Beval', 'Merma');
    // m_pct_venta invierte el signo: −pct × venta (venta negativa) → gasto positivo.
    const pct = reglas[iMerma].valor ?? metodos.m_pct_venta.valor ?? 0;
    expect(conSim.val[iMerma]).toBeCloseTo(pct * SIM_BEVAL, 6);
    expect(conSim.val[iMerma]).not.toBeCloseTo(antes.val[iMerma], 2);
  });

  it('el Semi Neto de Beval cambia y el de las otras empresas no (salvo Prisma, que deriva del Cargo Fijo)', () => {
    expect(conSim.agg.Beval.sn).not.toBeCloseTo(antes.agg.Beval.sn, 0);
    for (const e of EMPRESAS) {
      if (e === 'Beval' || e === 'Prisma') continue;
      expect(conSim.agg[e].sn).toBeCloseTo(antes.agg[e].sn, 6);
      expect(conSim.fuenteVenta?.[e]).toBe('aplicativo');
    }
  });
});

describe('Venta del SIM — el causado no se toca', () => {
  it('calcularEscenarios: el causado es idéntico con o sin venta del SIM', () => {
    const p0 = armarParams();
    const p1 = armarParams({ Beval: { ventaSim: SIM_BEVAL }, Febeca: { ventaSim: 5_000_000 } });
    const a = calcularEscenarios({ reglas, metodos, params: p0, empresas: EMPRESAS, gn: GN });
    const b = calcularEscenarios({ reglas, metodos, params: p1, empresas: EMPRESAS, gn: GN });
    expect(b.causado.val).toEqual(a.causado.val);
    expect(b.causado.fuenteVenta?.Beval).toBe('aplicativo');
    expect(b.proyeccion.venta.Beval).toBeCloseTo(-SIM_BEVAL, 6);
    expect(b.proyeccion.venta.Febeca).toBeCloseTo(-5_000_000, 6);
  });
});

describe('Venta del SIM — varias reglas de Ventas en la empresa', () => {
  it('mismo signo: reparte en proporción y la suma da −ventaSim', () => {
    const [i0] = idx(reglas, 'Beval', 'Ventas');
    const ajuste: Regla = { ...reglas[i0], key: 'ajuste', metodo: 'm_fijo', valor: -50_000 };
    const rs = [...reglas, ajuste];
    const sin = base(armarParams(), rs);
    const con = base(armarParams({ Beval: { ventaSim: SIM_BEVAL } }), rs);
    const is = idx(rs, 'Beval', 'Ventas');
    expect(is.length).toBe(2);
    expect(sumaDe(con.val, is)).toBeCloseTo(-SIM_BEVAL, 6);
    // Con el mismo signo, repartir por |val| conserva la proporción.
    const pSin = sin.val[is[1]] / sumaDe(sin.val, is);
    const pCon = con.val[is[1]] / sumaDe(con.val, is);
    expect(pCon).toBeCloseTo(pSin, 9);
  });

  it('signos mezclados: un ajuste positivo queda intacto, aun con un SIM muy grande', () => {
    const [i0] = idx(reglas, 'Beval', 'Ventas');
    const ajuste: Regla = { ...reglas[i0], key: 'ajuste', metodo: 'm_fijo', valor: 50_000 };
    const rs = [...reglas, ajuste];
    const is = idx(rs, 'Beval', 'Ventas');
    for (const sim of [SIM_BEVAL, 50_000_000]) {
      const con = base(armarParams({ Beval: { ventaSim: sim } }), rs);
      expect(sumaDe(con.val, is)).toBeCloseTo(-sim, 6);
      expect(con.val[is[1]]).toBe(50_000);
      expect(con.val[is[0]]).toBeLessThan(0);
    }
  });

  it('reglas de Ventas en cero: el SIM entero va a la primera', () => {
    const rs = reglas.map((r) =>
      r.empresa === 'Beval' && r.concepto === 'Ventas' ? { ...r, metodo: 'm_fijo', valor: 0 } : r,
    );
    const con = base(armarParams({ Beval: { ventaSim: SIM_BEVAL } }), rs);
    const is = idx(rs, 'Beval', 'Ventas');
    expect(sumaDe(con.val, is)).toBeCloseTo(-SIM_BEVAL, 6);
    expect(con.val[is[0]]).toBeCloseTo(-SIM_BEVAL, 6);
  });
});

describe('resumenVentaSim — avisos para la publicación', () => {
  it('sin columnas del SIM avisa qué empresas usaron la fórmula del aplicativo (Prisma no cuenta)', () => {
    const r = base(armarParams());
    const s = resumenVentaSim(r.fuenteVenta, armarParams(), EMPRESAS, '2026-12-03');
    expect(s.conSim).toEqual([]);
    expect(s.aplicativo).not.toContain('Prisma');
    expect(s.aplicativo.length).toBe(EMPRESAS.length - 1);
    expect(s.avisos.length).toBe(1);
  });

  it('SIM vacío: lo lista como "en 0" y avisa', () => {
    const p = armarParams({ Beval: { ventaSim: null }, Febeca: { ventaSim: 3_000_000 } });
    const r = base(p);
    const s = resumenVentaSim(r.fuenteVenta, p, EMPRESAS, '2026-12-03');
    expect(s.sinDatoSim).toEqual(['Beval']);
    expect(s.conSim).toEqual(['Febeca']);
    expect(s.avisos.some((a) => a.includes('Beval') && a.includes('en 0'))).toBe(true);
  });

  it('con venta del SIM al día no avisa; si el SIM viene atrasado, lo dice', () => {
    const extra: Record<string, Partial<Parametro>> = {};
    for (const e of EMPRESAS) if (e !== 'Prisma') extra[e] = { ventaSim: 1_000_000, ventaSimCorte: '2026-12-03' };
    const p = armarParams(extra);
    const r = base(p);
    expect(resumenVentaSim(r.fuenteVenta, p, EMPRESAS, '2026-12-03').avisos).toEqual([]);
    p.Beval = { ...p.Beval, ventaSimCorte: '2026-12-01' };
    const s = resumenVentaSim(r.fuenteVenta, p, EMPRESAS, '2026-12-03');
    expect(s.atrasadas).toEqual([{ empresa: 'Beval', corteSim: '2026-12-01' }]);
    expect(s.avisos.length).toBe(1);
  });
});

describe('ventaSimDeFila — lectura de la columna de Supabase', () => {
  it('convierte texto/numérico y descarta lo que no es una venta', () => {
    expect(ventaSimDeFila(1075559.33)).toBe(1075559.33);
    expect(ventaSimDeFila('1075559.33')).toBe(1075559.33);
    expect(ventaSimDeFila(-200)).toBe(200);
    expect(ventaSimDeFila(null)).toBeNull();
    expect(ventaSimDeFila(undefined)).toBeNull();
    expect(ventaSimDeFila('')).toBeNull();
    expect(ventaSimDeFila(0)).toBe(0);
    expect(ventaSimDeFila('abc')).toBeNull();
  });

  it('ventaSimDeParametro distingue columna ausente (undefined) de columna en NULL (null)', () => {
    expect(ventaSimDeParametro({ periodo: '2026-12', empresa: 'Beval' })).toBeUndefined();
    expect(ventaSimDeParametro({ venta_proyectada_sim: null })).toBeNull();
    expect(ventaSimDeParametro({ venta_proyectada_sim: '1075559.33' })).toBe(1075559.33);
  });
});

describe('Venta Proyectada: SIM o Mayor (elegida en Parámetros)', () => {
  const extra: Record<string, Partial<Parametro>> = {};
  for (const e of EMPRESAS) if (e !== 'Prisma') extra[e] = { ventaSim: 1_000_000 + e.length, ventaSimCorte: '2026-12-03' };
  const pSim = armarParams(extra);
  const pMayor = aplicarFuenteVenta(pSim, 'mayor');

  it('fuenteVentaDeConfig: solo "mayor" elige el Mayor; lo demás (sin columna, NULL, basura) es SIM', () => {
    expect(fuenteVentaDeConfig({ fuente_venta: 'mayor' })).toBe('mayor');
    expect(fuenteVentaDeConfig({ fuente_venta: 'sim' })).toBe('sim');
    expect(fuenteVentaDeConfig({ periodo_trabajo: '2026-12' })).toBe('sim');
    expect(fuenteVentaDeConfig({ fuente_venta: null })).toBe('sim');
    expect(fuenteVentaDeConfig({ fuente_venta: 'MAYOR ' })).toBe('sim');
    expect(fuenteVentaDeConfig(null)).toBe('sim');
  });

  it('aplicarFuenteVenta: "sim" devuelve los mismos parámetros; "mayor" quita la venta del SIM sin mutar la entrada', () => {
    expect(aplicarFuenteVenta(pSim, 'sim')).toBe(pSim);
    for (const e of EMPRESAS) {
      expect(pMayor[e].ventaSim).toBeUndefined();
      expect(pMayor[e].dias).toBe(pSim[e].dias);
      expect(pMayor[e].tasa).toBe(pSim[e].tasa);
    }
    expect(pSim.Beval.ventaSim).toBe(1_000_005);
  });

  it('Mayor: el proyectado es idéntico al de antes del SIM (fórmula del aplicativo), aun con SIM cargado', () => {
    const sinSim = base(armarParams());
    const mayor = base(pMayor);
    expect(mayor.val).toEqual(sinSim.val);
    for (const e of EMPRESAS) expect(mayor.fuenteVenta?.[e]).toBe('aplicativo');
  });

  it('SIM: la venta de cada empresa es −ventaSim y sus dependientes (Merma, Semi Neto) salen de ella', () => {
    const sim = base(pSim);
    const mayor = base(pMayor);
    for (const e of EMPRESAS) {
      if (e === 'Prisma') continue;
      expect(sim.venta[e]).toBeCloseTo(-(1_000_000 + e.length), 6);
      expect(sim.fuenteVenta?.[e]).toBe('SIM');
    }
    const [iMerma] = idx(reglas, 'Beval', 'Merma');
    const pct = reglas[iMerma].valor ?? metodos.m_pct_venta.valor ?? 0;
    expect(sim.val[iMerma]).toBeCloseTo(pct * 1_000_005, 6);
    expect(mayor.val[iMerma]).toBeCloseTo(-pct * mayor.venta.Beval, 6);
    expect(sim.agg.Beval.sn).not.toBeCloseTo(mayor.agg.Beval.sn, 0);
  });

  it('el causado es el mismo con SIM y con Mayor', () => {
    const a = calcularEscenarios({ reglas, metodos, params: pSim, empresas: EMPRESAS, gn: GN });
    const b = calcularEscenarios({ reglas, metodos, params: pMayor, empresas: EMPRESAS, gn: GN });
    expect(b.causado.val).toEqual(a.causado.val);
    expect(a.proyeccion.val).not.toEqual(b.proyeccion.val);
  });

  it('resumenVentaSim con Mayor: sin avisos del SIM y todas (menos Prisma) en la fórmula', () => {
    const r = base(pMayor);
    const s = resumenVentaSim(r.fuenteVenta, pSim, EMPRESAS, '2026-12-09', 'mayor');
    expect(s.elegida).toBe('mayor');
    expect(s.avisos).toEqual([]);
    expect(s.conSim).toEqual([]);
    expect(s.aplicativo).toEqual(EMPRESAS.filter((e) => e !== 'Prisma'));
    expect(resumenVentaSim(base(pSim).fuenteVenta, pSim, EMPRESAS, '2026-12-03').elegida).toBe('sim');
  });
});

describe('Si Control cambia el método de la regla de Ventas, todo lo que depende de la venta lo sigue', () => {
  it('Mayor: con «promedio» en la regla de Ventas, la venta y la Merma salen del nuevo método', () => {
    const rs = reglas.map((r) => (r.empresa === 'Beval' && r.concepto === 'Ventas' ? { ...r, metodo: 'm_promedio' } : r));
    const antes = base(armarParams());
    const r = base(armarParams(), rs);
    const iVentas = idx(rs, 'Beval', 'Ventas');
    const [iMerma] = idx(rs, 'Beval', 'Merma');
    expect(sumaDe(r.val, iVentas)).not.toBeCloseTo(sumaDe(antes.val, iVentas), 0);
    expect(r.venta.Beval).toBeCloseTo(sumaDe(r.val, iVentas), 6);
    const pct = rs[iMerma].valor ?? metodos.m_pct_venta.valor ?? 0;
    expect(r.val[iMerma]).toBeCloseTo(-pct * r.venta.Beval, 6);
  });

  it('SIM: aunque cambie el método, la venta total sigue siendo la del SIM', () => {
    const rs = reglas.map((r) => (r.empresa === 'Beval' && r.concepto === 'Ventas' ? { ...r, metodo: 'm_promedio' } : r));
    const r = base(armarParams({ Beval: { ventaSim: SIM_BEVAL } }), rs);
    expect(r.venta.Beval).toBeCloseTo(-SIM_BEVAL, 6);
  });

  it('Costo de Ventas con «Fórmula de venta» extrapola su propio acumulado: la venta del SIM no lo mueve', () => {
    const iCosto = idx(reglas, 'Beval', 'Costo de Ventas');
    if (iCosto.length === 0) return; // la foto del 7-oct no trae la regla
    const sin = base(armarParams());
    const con = base(armarParams({ Beval: { ventaSim: SIM_BEVAL } }));
    expect(sumaDe(con.val, iCosto)).toBeCloseTo(sumaDe(sin.val, iCosto), 6);
  });
});
