import { describe, expect, it } from 'vitest';
import type { Metodo, Regla } from '../engine';
import {
  COLUMNAS_REGLAS,
  filasDeReglas,
  nombreArchivoReglas,
} from './exportarReglas';

function regla(p: Partial<Regla> & Pick<Regla, 'empresa' | 'concepto'>): Regla {
  return {
    key: `${p.empresa}|${p.concepto}`,
    grupo: 'GOP',
    metodo: 'prom9',
    valor: null,
    n: null,
    combinada: '7.1.1.01.1.001-01.01.080.01-' + p.empresa,
    cc: '01.01.080.01',
    cuenta: '7.1.1.01.1.001',
    pais: 'Venezuela',
    tasaMensual: null,
    serie: [1, 2, 3],
    acum: 0,
    nueva: false,
    ...p,
  };
}

const metodos: Record<string, Metodo> = {
  prom9: {
    id: 'prom9',
    nombre: 'Promedio 9 meses',
    op: 'promedio',
    base: 'ninguna',
    valor: null,
    invertir: false,
    orden: 1,
    fijo: true,
  },
};

const reglas: Regla[] = [
  regla({ empresa: 'Beval', concepto: 'Nomina', n: 9 }),
  regla({ empresa: 'Febeca', concepto: 'Alquileres' }),
  regla({ empresa: 'Beval', concepto: 'Fletes', nueva: true, acum: -1500 }),
];
const val = [100, 200, 300];
const valCausado = [10, 20, 30];

describe('exportación de reglas a Excel', () => {
  it('cada fila tiene exactamente una celda por columna declarada', () => {
    const filas = filasDeReglas({ reglas, metodos, val, valCausado });
    expect(filas).toHaveLength(3);
    for (const f of filas) expect(f).toHaveLength(COLUMNAS_REGLAS.length);
  });

  it('respeta el filtro de empresa de la barra', () => {
    const filas = filasDeReglas({ reglas, metodos, val, valCausado, filtroEmpresa: 'Beval' });
    expect(filas).toHaveLength(2);
    expect(filas.every((f) => f[0] === 'Beval')).toBe(true);
  });

  /**
   * La trampa de esta exportación. `val` está indexado contra el arreglo
   * completo; si se filtrara antes de emparejar, la regla de Fletes mostraría
   * el monto de Febeca (200) en vez del suyo (300), sin error ni aviso.
   */
  it('al filtrar, cada regla conserva SU monto y no el de su nueva posición', () => {
    const filas = filasDeReglas({ reglas, metodos, val, valCausado, filtroEmpresa: 'Beval' });
    const iProy = COLUMNAS_REGLAS.indexOf('Monto proyectado USD');
    const iCaus = COLUMNAS_REGLAS.indexOf('Monto causado USD');
    const iConcepto = COLUMNAS_REGLAS.indexOf('Concepto');

    const fletes = filas.find((f) => f[iConcepto] === 'Fletes');
    expect(fletes?.[iProy]).toBe(300);
    expect(fletes?.[iCaus]).toBe(30);
  });

  it('los montos salen como número, no como texto formateado', () => {
    const filas = filasDeReglas({ reglas, metodos, val, valCausado });
    const iProy = COLUMNAS_REGLAS.indexOf('Monto proyectado USD');
    for (const f of filas) expect(typeof f[iProy]).toBe('number');
  });

  it('rellena los valores por omisión en vez de dejar huecos', () => {
    const [primera] = filasDeReglas({ reglas, metodos, val, valCausado });
    expect(primera[COLUMNAS_REGLAS.indexOf('Nivel')]).toBe('concepto');
    expect(primera[COLUMNAS_REGLAS.indexOf('Escenarios')]).toBe('AMBOS');
    expect(primera[COLUMNAS_REGLAS.indexOf('Causado')]).toBe('igual');
    expect(primera[COLUMNAS_REGLAS.indexOf('Metodo')]).toBe('Promedio 9 meses');
    expect(primera[COLUMNAS_REGLAS.indexOf('Como se estima')]).toBe('El promedio de 9 meses');
  });

  it('marca las reglas nuevas y traslada el acumulado', () => {
    const filas = filasDeReglas({ reglas, metodos, val, valCausado, filtroEmpresa: 'Beval' });
    const iConcepto = COLUMNAS_REGLAS.indexOf('Concepto');
    const fletes = filas.find((f) => f[iConcepto] === 'Fletes');
    expect(fletes?.[COLUMNAS_REGLAS.indexOf('Nueva')]).toBe('SI');
    expect(fletes?.[COLUMNAS_REGLAS.indexOf('Acumulado del mes USD')]).toBe(-1500);
  });

  it('un método que ya no existe no rompe la exportación', () => {
    const huerfana = [regla({ empresa: 'Beval', concepto: 'Nomina', metodo: 'borrado' })];
    const filas = filasDeReglas({ reglas: huerfana, metodos, val: [5], valCausado: [1] });
    expect(filas[0][COLUMNAS_REGLAS.indexOf('Metodo')]).toBe('borrado');
    expect(filas[0]).toHaveLength(COLUMNAS_REGLAS.length);
  });

  it('una regla condicional exporta su frase y la rama que salió; las demás, vacío', () => {
    const cond = regla({
      empresa: 'Beval',
      concepto: 'Nomina',
      condicion: { sujeto: 'acumulado', operador: '<', valor: 0, sino: { metodo: 'prom9', valor: null, n: 3 } },
    });
    const filas = filasDeReglas({
      reglas: [cond, reglas[1]],
      metodos,
      val: [1, 2],
      valCausado: [1, 2],
      condiciones: [{ rama: 2, cumple: false, monto: 50 }, null],
    });
    const iC = COLUMNAS_REGLAS.indexOf('Condicion');
    const iR = COLUMNAS_REGLAS.indexOf('Regla aplicada');
    expect(filas[0][iC]).toBe('Si el real al corte es menor que 0: Promedio 9 meses; si no: Promedio 9 meses');
    expect(filas[0][iR]).toBe('Regla 2');
    expect(filas[1][iC]).toBe('');
    expect(filas[1][iR]).toBe('');
  });

  it('el nombre del archivo deja constancia de si salió filtrado', () => {
    const f = new Date('2026-11-24T12:00:00Z');
    expect(nombreArchivoReglas('*', f)).toBe('reglas_todas_2026-11-24.xlsx');
    expect(nombreArchivoReglas('Mundial', f)).toBe('reglas_mundial_2026-11-24.xlsx');
  });
});
