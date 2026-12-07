/**
 * Operaciones sobre la serie mensual de una cuenta (solo meses CON registro).
 *
 * Viven aqui, y no en engine.ts, para que condicion.ts las use SIN importar el
 * motor (engine.ts importa condicion.ts: seria una dependencia circular). Asi la
 * condicion «promedio de N meses» calcula EXACTAMENTE lo mismo que el metodo
 * «promedio». engine.ts las reexporta: quien las importaba de alli no cambia.
 */

/** Deja en la serie solo los meses CON registro (ni null ni NaN). Trampa 2. */
export function conRegistro(serie: number[]): number[] {
  return serie.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
}

/**
 * Promedio de los últimos n meses de una serie, contando SOLO los meses con
 * registro. Un mes sin movimiento (null) no cuenta como cero (trampa 2).
 */
export function prom(serie: number[], n: number): number {
  const a = conRegistro(serie.slice(-n));
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}

/**
 * Mediana de los últimos n meses de una serie, solo meses con registro (§D).
 * Con cantidad par promedia los dos centrales. Sin registros → 0.
 */
export function mediana(serie: number[], n: number): number {
  const a = conRegistro(serie.slice(-n)).sort((x, y) => x - y);
  if (!a.length) return 0;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Último mes CON registro de la serie (§D: `m_ultimo`). Sin registros → 0. */
export function ultimo(serie: number[]): number {
  const a = conRegistro(serie);
  return a.length ? a[a.length - 1] : 0;
}

/** Suma de los últimos n meses con registro (base para `ratio_venta`). */
export function sumaN(serie: number[], n: number): number {
  return conRegistro(serie.slice(-n)).reduce((x, y) => x + y, 0);
}
