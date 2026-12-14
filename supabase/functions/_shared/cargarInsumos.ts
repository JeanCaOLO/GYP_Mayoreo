// supabase/functions/_shared/cargarInsumos.ts
//
// Lectura SERVER-SIDE de los insumos del motor (equivale a `cargarDesdeSupabase`
// + `ensamblarReglas` de `src/pages/proyeccion-gyp/data.ts`, pero con el cliente
// de SERVICIO y SIN la semilla embebida).
//
// Diferencia deliberada con el navegador: aquí NO se usa la foto embebida como
// respaldo de reglas/series/parámetros. En una corrida desatendida publicar la
// semilla equivaldría a publicar cifras de prueba; por eso, si faltan reglas o
// parámetros, esta función LANZA y la corrida se marca en error sin publicar.
// Los métodos de fábrica (`METODOS_BASE`) sí sirven de respaldo: son
// configuración estable del §D, no datos del periodo.

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  EMPRESAS,
  METODOS_BASE,
  PAIS,
  datosDelCorte,
  type InsumosMotor,
  type Regla,
  type Metodo,
  type Parametro,
  normalizarCondicion,
  ventaSimDeParametro,
  aplicarFuenteVenta,
  fuenteVentaDeConfig,
  type FuenteVentaProyectada,
  metodoDeFila,
  metodoDeFormula,
  idMetodoDeFormula,
  type FilaMetodo,
  type FilaFormula,
} from './motor.ts';

// Filas crudas de las tablas (igual contrato que data.ts).
interface RowParametro {
  periodo: string; empresa: string; dias_habiles_mes: number; dias_transcurridos: number;
  factor_correccion: number; tasa_local: number | null; corte: string | null;
  /** Venta proyectada del SIM (4-dic-2026). Ausente si la columna no existe. */
  venta_proyectada_sim?: number | string | null;
  venta_sim_corte?: string | null;
}
interface RowMetodo extends FilaMetodo {
  activo: boolean;
}
interface RowRegla {
  periodo: string; empresa: string; concepto: string; grupo_pl: string; combinada: string;
  centro_costo: string; cuenta_contable: string; metodo: string; valor: number | null; activa: boolean;
  n?: number | null; nombre?: string | null; detalle?: string | null; causado?: Regla['causado'];
  escenarios?: Regla['escenarios']; nivel?: Regla['nivel']; eliminada?: boolean;
  /** Fórmula propia asignada a la regla (`proyeccion_formula.id`). */
  formula_id?: number | null;
  /** Regla condicional (jsonb, 24-nov-2026). Ausente si la columna no existe. */
  condicion?: unknown;
}
interface RowHistorico {
  periodo: string; empresa: string; concepto: string; monto_usd: number; es_venta: boolean;
}

/** Serie por cuenta: acumulado del mes (`a`) y serie de meses previos (`s`). */
interface SerieCuenta { a: number; s: (number | null)[]; }

export interface InsumosLeidos extends InsumosMotor {
  /** Corte más avanzado de la extracción del periodo (para la bitácora). */
  corte: string | null;
  /** Venta del Proyectado elegida en Parámetros (`proyeccion_config.fuente_venta`). */
  fuenteVentaProyectada: FuenteVentaProyectada;
}

/**
 * Lee de Supabase los insumos del motor para un periodo y los ensambla igual que
 * el navegador. Lanza si faltan reglas o parámetros (no se publica con datos
 * incompletos).
 */
export async function cargarInsumos(
  db: SupabaseClient,
  periodo: string,
  gn = 9,
): Promise<InsumosLeidos> {
  // ── Parámetros por empresa ──
  const { data: pr, error: eParam } = await db
    .from('proyeccion_parametro')
    // '*' a propósito: si la migración de la venta del SIM aún no está aplicada,
    // las columnas nuevas no vienen y la corrida sigue exactamente como antes.
    .select('*')
    .eq('periodo', periodo);
  if (eParam) throw new Error('No se pudieron leer los parámetros: ' + eParam.message);
  const params: Record<string, Parametro> = {};
  let corte: string | null = null;
  for (const row of (pr ?? []) as RowParametro[]) {
    if (!EMPRESAS.includes(row.empresa)) continue;
    params[row.empresa] = {
      empresa: row.empresa,
      dias: row.dias_habiles_mes,
      trans: row.dias_transcurridos,
      factor: row.factor_correccion,
      tasa: row.tasa_local ?? 0,
      ventaSim: ventaSimDeParametro(row),
      ventaSimCorte: row.venta_sim_corte ?? null,
    };
    if (row.corte && (!corte || row.corte > corte)) corte = row.corte;
  }
  if (Object.keys(params).length === 0) {
    throw new Error(`sin parámetros para ${periodo}: no se publica con datos incompletos.`);
  }

  // ── Venta del Proyectado: SIM o Mayor (elegida en Parámetros, 11-dic-2026) ──
  // '*' a propósito: sin la columna fuente_venta (migración sin aplicar) se usa
  // el SIM, que es lo de hoy. Un error de lectura tampoco detiene la corrida.
  const { data: cfg } = await db.from('proyeccion_config').select('*').eq('id', 1).maybeSingle();
  const fuenteVentaProyectada = fuenteVentaDeConfig(cfg);
  const paramsMotor = aplicarFuenteVenta(params, fuenteVentaProyectada);

  // ── Métodos: los de fábrica + los de la base encima (igual que data.ts) ──
  // La base puede no traer un método de fábrica nuevo (p. ej. m_venta_mes):
  // sin él, una regla que lo use saldría en 0 en la corrida y no en la pantalla.
  const metodos: Record<string, Metodo> = {};
  for (const m of Object.values(METODOS_BASE)) metodos[m.id] = { ...m };
  const { data: mr } = await db.from('proyeccion_metodo').select('*').eq('activo', true);
  // Con `pasos` (editado por piezas en «Mis fórmulas») suma sus piezas.
  for (const row of (mr ?? []) as RowMetodo[]) metodos[row.id] = metodoDeFila(row);

  // ── Fórmulas propias («Mis fórmulas») como métodos f<id> ──
  // 11-dic-2026: antes la corrida no las leía y una regla con fórmula salía en 0
  // a las 06:50 aunque la pantalla la mostrara bien. Sin la tabla, sigue.
  const { data: fr } = await db.from('proyeccion_formula').select('*').eq('de_fabrica', false);
  for (const row of (fr ?? []) as FilaFormula[]) {
    const m = metodoDeFormula(row);
    if (m) metodos[m.id] = m;
  }

  // ── Reglas base ──
  const { data: rr, error: eRegla } = await db
    .from('proyeccion_regla')
    .select('*')
    .eq('periodo', periodo)
    .eq('activa', true);
  if (eRegla) throw new Error('No se pudieron leer las reglas: ' + eRegla.message);
  // Las borradas (borrado lógico, CP-31) no entran, igual que en la pantalla.
  const reglasBase = ((rr ?? []) as RowRegla[]).filter((r) => !r.eliminada);
  if (reglasBase.length === 0) {
    throw new Error(`sin reglas activas para ${periodo}: no se publica con datos incompletos.`);
  }

  // ── Historia mensual → serie + acumulado por cuenta (igual que data.ts) ──
  //
  // D2: PAGINADO. Supabase corta en 1.000 filas y no avisa; esta tabla ya va por
  // ~1.300 y crece cada mes. Truncada, la corrida programada publicaria series
  // incompletas sin dar ningun error: cifras mal en Power BI y nadie sabria por que.
  const historico: RowHistorico[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data: pagina, error: eHist } = await db
      .from('gyp_historico_mensual')
      .select('periodo,empresa,concepto,monto_usd,es_venta')
      .range(desde, desde + 999);
    if (eHist) throw new Error('No se pudo leer la historia mensual: ' + eHist.message);
    if (!pagina || pagina.length === 0) break;
    historico.push(...(pagina as RowHistorico[]));
    if (pagina.length < 1000) break;
  }
  const series: Record<string, SerieCuenta> = {};
  if (historico.length) {
    const periodosOrden = [...new Set(historico.map((h) => h.periodo))].sort();
    const prevPeriodos = periodosOrden.filter((p) => p < periodo);
    for (const h of historico) {
      const key = h.empresa + '|' + h.concepto;
      if (!series[key]) series[key] = { a: 0, s: new Array(prevPeriodos.length).fill(null) };
      if (h.periodo === periodo) {
        series[key].a += h.monto_usd;
      } else {
        const idx = prevPeriodos.indexOf(h.periodo);
        if (idx >= 0) series[key].s[idx] = (series[key].s[idx] ?? 0) + h.monto_usd;
      }
    }
  }

  // ── Presupuesto del mes por empresa|concepto (método «presupuesto») ──
  // D2: PAGINADO. gyp_historico_cuenta va por ~1.900 filas en un solo periodo,
  // asi que sin paginar el metodo «presupuesto» trabajaba con la MITAD del
  // presupuesto y sin dar ningun error.
  type FilaPpto = { empresa: string; concepto: string; presupuesto: number | null };
  const pp: FilaPpto[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data: pagina, error: ePpto } = await db
      .from('gyp_historico_cuenta')
      .select('empresa,concepto,presupuesto')
      .eq('periodo', periodo)
      .range(desde, desde + 999);
    if (ePpto) throw new Error('No se pudo leer el presupuesto: ' + ePpto.message);
    if (!pagina || pagina.length === 0) break;
    pp.push(...(pagina as FilaPpto[]));
    if (pagina.length < 1000) break;
  }
  const ppto = new Map<string, number>();
  for (const f of pp) {
    const key = f.empresa + '|' + f.concepto;
    ppto.set(key, (ppto.get(key) ?? 0) + (Number(f.presupuesto) || 0));
  }

  // ── Ensamblado de reglas de trabajo (idéntico a `ensamblarReglas`) ──
  const reglas: Regla[] = reglasBase.map((r, i) => {
    const sc = series[r.empresa + '|' + r.concepto] || { a: 0, s: [] };
    return {
      key: 'r' + i,
      empresa: r.empresa,
      concepto: r.concepto,
      grupo: r.grupo_pl as Regla['grupo'],
      // Igual que data.ts: con fórmula asignada, su método ES esa fórmula.
      metodo: r.formula_id != null ? idMetodoDeFormula(r.formula_id) : r.metodo,
      valor: r.valor,
      n: r.n ?? null,
      nombre: r.nombre ?? null,
      detalle: r.detalle ?? null,
      causado: r.causado,
      escenarios: r.escenarios,
      nivel: r.nivel,
      // Igual que data.ts: sin esto la corrida programada calcularía la regla 1
      // siempre y publicaría otro número que la pantalla.
      condicion: normalizarCondicion(r.condicion),
      combinada: r.combinada,
      cc: r.centro_costo,
      cuenta: r.cuenta_contable,
      pais: PAIS[r.empresa] || r.empresa,
      tasaMensual: null,
      serie: (sc.s || []).map((x) => (x == null ? NaN : x)),
      acum: sc.a || 0,
      nueva: false,
      presupuesto: ppto.get(r.empresa + '|' + r.concepto) ?? null,
    };
  });

  // C3: la corrida programada tambien necesita los datos del corte, o publicaria
  // el causado sin prorratear. Mismo helper que usa la pantalla, para que la
  // publicacion manual y la programada no puedan divergir.
  const { diaDelCorte, diasDelMes } = datosDelCorte(periodo, corte);

  return {
    reglas, metodos, params: paramsMotor, empresas: EMPRESAS, gn, corte, diaDelCorte, diasDelMes,
    fuenteVentaProyectada,
  };
}