import { describe, expect, it } from 'vitest';
import {
  categoriaDeCuenta,
  categoriaIncoherente,
  claveModelo,
  combinadaFabric,
  combinadasDuplicadas,
  cuentaFabric,
  empresaFabric,
  initcapSpark,
  trimSpark,
  validarCatalogo,
  validarFilas,
  type FilaCatalogo,
  type Nombres,
} from './validacionCatalogo';

// Nombres tal como están en Supabase (Bronze.supabase.brz_companias / centros, 2-dic-2026).
const nombres: Nombres = {
  companias: new Map([
    ['beval', 'BEVAL'],
    ['cofersa', 'COFERSA'],
    ['mundial', 'MUNDIAL DE PARTES'],
    ['olo', 'OLO'],
  ]),
  centros: new Map([
    ['cc091', '01.01.091.01'],
    ['cc091bis', '01.01.091.01'], // OTRO id, MISMO nombre
    ['margen', '01.Margen'],
    ['vacio', '   '],
  ]),
};

const fila = (p: Partial<FilaCatalogo>): FilaCatalogo => ({
  id: p.id ?? 'x',
  cuenta: '4.1.1.02.2.001',
  compania_id: 'beval',
  centro_costo_id: 'cc091',
  balance_gyp: 'GYP',
  activa: true,
  ...p,
});

describe('réplica de Spark', () => {
  it('initcap: minúscula todo, mayúscula tras espacio; solo el espacio separa', () => {
    expect(initcapSpark('MUNDIAL DE PARTES')).toBe('Mundial De Partes');
    expect(initcapSpark('01.Margen')).toBe('01.margen');
    expect(initcapSpark('ab-cd ef')).toBe('Ab-cd Ef');
  });
  it('trim solo quita espacios; la cuenta pierde los caracteres de control', () => {
    expect(trimSpark('  a b  ')).toBe('a b');
    expect(trimSpark('\ta ')).toBe('\ta ');
    expect(cuentaFabric(' 4.1.1\t.01\u0007 ')).toBe('4.1.1.01');
  });
  it('la empresa: initcap y «Mundial De Partes» → Mundial', () => {
    expect(empresaFabric('BEVAL')).toBe('Beval');
    expect(empresaFabric('MUNDIAL DE PARTES')).toBe('Mundial');
    expect(empresaFabric(null)).toBeNull();
  });
});

describe('combinadaFabric (igual que Gold)', () => {
  it('caso real de Gold: 4.1.1.02.2.001-01.01.091.01-Beval', () => {
    expect(combinadaFabric(fila({}), nombres)).toBe('4.1.1.02.2.001-01.01.091.01-Beval');
  });
  it('sin centro de costo (o en blanco) → el código del país de la empresa', () => {
    expect(combinadaFabric(fila({ centro_costo_id: null }), nombres)).toBe('4.1.1.02.2.001-00.00.000.00-Beval');
    expect(combinadaFabric(fila({ centro_costo_id: 'vacio', compania_id: 'cofersa' }), nombres)).toBe(
      '4.1.1.02.2.001-0-00-00-Cofersa',
    );
    expect(combinadaFabric(fila({ centro_costo_id: null, compania_id: 'mundial' }), nombres)).toBe(
      '4.1.1.02.2.001-00-00-00-Mundial',
    );
  });
  it('el nombre del centro pasa por initcap', () => {
    expect(combinadaFabric(fila({ centro_costo_id: 'margen' }), nombres)).toBe('4.1.1.02.2.001-01.margen-Beval');
  });
  it('sin compañía resoluble → null (Silver la descarta: no llega al reporte)', () => {
    expect(combinadaFabric(fila({ compania_id: null }), nombres)).toBeNull();
    expect(combinadaFabric(fila({ compania_id: 'no-existe' }), nombres)).toBeNull();
  });
});

describe('duplicadas', () => {
  it('ids DISTINTOS de centro con el MISMO nombre → misma Combinada → duplicada', () => {
    const { ok } = validarFilas([fila({ id: 'a' }), fila({ id: 'b', centro_costo_id: 'cc091bis' })], nombres);
    const d = combinadasDuplicadas(ok);
    expect(d).toHaveLength(1);
    expect(d[0].filas.map((f) => f.id)).toEqual(['a', 'b']);
  });
  it('una fila INACTIVA cuenta (llega a Gold igual)', () => {
    const { ok } = validarFilas([fila({ id: 'a' }), fila({ id: 'b', activa: false })], nombres);
    const d = combinadasDuplicadas(ok);
    expect(d).toHaveLength(1);
    expect(d[0].filas.find((f) => f.id === 'b')?.activa).toBe(false);
  });
  it('como el modelo: sin distinguir mayúsculas', () => {
    const { ok } = validarFilas([fila({ id: 'a', cuenta: 'A.1' }), fila({ id: 'b', cuenta: 'a.1' })], nombres);
    expect(combinadasDuplicadas(ok)).toHaveLength(1);
    expect(claveModelo('a-1-Beval')).toBe(claveModelo('A-1-BEVAL'));
  });
  it('la misma cuenta en otra empresa o centro no es duplicada; Olo queda fuera', () => {
    const { ok } = validarFilas(
      [
        fila({ id: 'a' }),
        fila({ id: 'b', compania_id: 'cofersa' }),
        fila({ id: 'c', centro_costo_id: 'margen' }),
        fila({ id: 'o1', compania_id: 'olo' }),
        fila({ id: 'o2', compania_id: 'olo' }),
      ],
      nombres,
    );
    expect(combinadasDuplicadas(ok)).toHaveLength(0);
    expect(ok.map((f) => f.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('categoría GyP / Balance', () => {
  it('el campo Balance/GyP manda; vacío → primer dígito (1–3 Balance, 4–9 GyP)', () => {
    expect(categoriaDeCuenta('7.1.3', 'GYP')).toBe('gyp');
    expect(categoriaDeCuenta('1.1.1', 'Balance')).toBe('balance');
    expect(categoriaDeCuenta('2.1.3', '')).toBe('balance');
    expect(categoriaDeCuenta('5.1.1', null)).toBe('gyp');
    expect(categoriaDeCuenta('1.1.1', 'GYP')).toBe('gyp'); // manda el campo…
  });
  it('…y la contradicción sale como aviso', () => {
    const a = categoriaIncoherente([fila({ id: 'z', cuenta: '1.1.1', balance_gyp: 'GYP' }), fila({ id: 'ok' })]);
    expect(a).toHaveLength(1);
    expect(a[0].id).toBe('z');
  });
});

describe('validarCatalogo · resumen por categoría', () => {
  it('sin duplicadas: GyP y Balance en verde, cada uno con sus Combinadas', () => {
    const r = validarCatalogo([fila({ id: 'a' }), fila({ id: 'b', cuenta: '2.1.3.05', balance_gyp: 'Balance' })], nombres);
    expect(r.porCategoria.gyp).toEqual({ unicas: 1, duplicadas: 0, estado: 'verde' });
    expect(r.porCategoria.balance).toEqual({ unicas: 1, duplicadas: 0, estado: 'verde' });
  });
  it('una duplicada pone SU categoría en rojo; la otra sigue en verde', () => {
    const r = validarCatalogo([fila({ id: 'a' }), fila({ id: 'b', centro_costo_id: 'cc091bis' })], nombres);
    expect(r.porCategoria.gyp).toMatchObject({ duplicadas: 1, estado: 'rojo' });
    expect(r.porCategoria.balance.estado).toBe('verde');
  });
  it('las filas sin compañía salen como aviso y no cuentan', () => {
    const r = validarCatalogo([fila({ id: 'a' }), fila({ id: 'sin', compania_id: null })], nombres);
    expect(r.sinLlave.map((s) => s.id)).toEqual(['sin']);
    expect(r.porCategoria.gyp.unicas).toBe(1);
  });
});
