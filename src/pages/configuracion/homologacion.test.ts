import { describe, expect, it } from 'vitest';
import type { HomologacionCC } from '@/types';
import casos from './homologacion.casos.json';
import {
  NO_DEFINIDO,
  buscarCompania,
  departamentoDe,
  descripcionDe,
  etiquetaCentro,
  formatoTitulo,
  leerFilasHomologacion,
  limpiarEspacios,
  mapaHomologacion,
  normalizarDescripcion,
  quitarCodigo,
} from './homologacion';

describe('normalizarDescripcion: misma salida que la carga inicial (homologacion_cc.py)', () => {
  // Casos reales del Excel de negocio con la salida EXACTA del generador Python.
  // Si este test falla, lo que se edite en Configuración quedará con otro formato
  // que lo cargado: hay que cambiar los dos lados a la vez.
  it.each(casos as [string, string, string][])('%s', (original, codigo, esperado) => {
    expect(normalizarDescripcion(original, codigo)).toBe(esperado);
  });
});

describe('piezas del formato', () => {
  it('quita el código solo si está al inicio', () => {
    expect(quitarCodigo('1-02-01 GERENCIA', '1-02-01')).toBe('GERENCIA');
    expect(quitarCodigo('Gerencia 1-02-01', '1-02-01')).toBe('Gerencia 1-02-01');
    expect(quitarCodigo('  Ventas ', '')).toBe('Ventas');
  });

  it('uniforma espacios de paréntesis y guiones entre letras, no entre números', () => {
    expect(limpiarEspacios('Administracion( Logistica )')).toBe('Administracion (Logistica)');
    expect(limpiarEspacios('Sistemas-Soluciones')).toBe('Sistemas - Soluciones');
    expect(limpiarEspacios('Zona 1-2')).toBe('Zona 1-2');
  });

  it('palabras menores en minúscula salvo al inicio o tras guion/paréntesis', () => {
    expect(formatoTitulo('DEPARTAMENTO DE VENTAS Y COBRANZA')).toBe('Departamento de Ventas y Cobranza');
    expect(formatoTitulo('de la casa')).toBe('De la Casa');
    expect(formatoTitulo('ventas - de campo')).toBe('Ventas - De Campo');
  });

  it('siglas en mayúscula y ortografía por diccionario fijo', () => {
    expect(formatoTitulo('operaciones iccsa cr')).toBe('Operaciones ICCSA CR');
    expect(formatoTitulo('ADMINISTRACCION')).toBe('Administración');
    expect(formatoTitulo('palabra desconocida')).toBe('Palabra Desconocida');
  });
});

const H = (centro: string, cia: string, departamento: string, descripcion: string | null): HomologacionCC => ({
  id: `${centro}-${cia}`, centro_costo_id: centro, compania_id: cia, departamento, descripcion,
});

describe('consulta por (centro, compañía)', () => {
  const mapa = mapaHomologacion([
    H('cc1', 'beval', '080 — Administración', 'Administración'),
    H('cc1', 'prisma', '080 — Administración', 'Administración General - Administración'),
  ]);

  it('el mismo centro tiene descripción distinta en cada compañía', () => {
    expect(descripcionDe(mapa, 'cc1', 'beval')).toBe('Administración');
    expect(descripcionDe(mapa, 'cc1', 'prisma')).toBe('Administración General - Administración');
  });

  it('sin homologación para esa compañía: "No definido" y sin descripción', () => {
    expect(departamentoDe(mapa, 'cc1', 'febeca')).toBe(NO_DEFINIDO);
    expect(descripcionDe(mapa, 'cc1', 'febeca')).toBe('');
  });

  it('cuenta sin centro o sin compañía: vacío, no "No definido"', () => {
    expect(departamentoDe(mapa, null, 'beval')).toBe('');
    expect(departamentoDe(mapa, 'cc1', null)).toBe('');
  });

  it('etiqueta del selector', () => {
    expect(etiquetaCentro({ codigo: '01.01.080.01', nombre: '01.01.080.01' }, mapa.get('cc1|beval')))
      .toBe('01.01.080.01 — Administración · 080 — Administración');
    expect(etiquetaCentro({ codigo: '1-02-01', nombre: '1-02-01' }, null)).toBe('1-02-01');
    expect(etiquetaCentro({ codigo: '02.INGRESOS MERCANTILES', nombre: '02.Ingresos Mercantiles' }, null))
      .toBe('02.INGRESOS MERCANTILES — 02.Ingresos Mercantiles');
  });
});

describe('leerFilasHomologacion', () => {
  const companias = [
    { id: 'beval', nombre: 'BEVAL', codigo: 'BEV' },
    { id: 'mundial', nombre: 'MUNDIAL DE PARTES', codigo: 'MUN' },
  ];
  // 99.01.094.86 está repetido en centros_costos de QA: los dos ids reciben la fila.
  const centros = [
    { id: 'a', codigo: '01.01.080.01' },
    { id: 'b1', codigo: '99.01.094.86' },
    { id: 'b2', codigo: '99.01.094.86 ' },
  ];

  it('formato original de negocio (dos columnas "Centro de Costo"), por posición', () => {
    const r = leerFilasHomologacion([
      ['Departamento', 'Empresa', 'Centro de Costo', 'Centro de Costo'],
      ['080 — Administración', 'Beval', '01.01.080.01 ADMINISTRACION', '01.01.080.01'],
      ['094 — Control', 'Beval', '99.01.094.86 control', '99.01.094.86'],
      ['080 — Administración', 'OLO', '01.01.080.01 X', '01.01.080.01'],
    ], companias, centros);
    expect(r.errores).toEqual([]);
    expect(r.omitidas).toBe(1);
    expect(r.filas).toEqual([
      { centro_costo_id: 'a', compania_id: 'beval', departamento: '080 — Administración', descripcion: 'Administración' },
      { centro_costo_id: 'b1', compania_id: 'beval', departamento: '094 — Control', descripcion: 'Control' },
      { centro_costo_id: 'b2', compania_id: 'beval', departamento: '094 — Control', descripcion: 'Control' },
    ]);
  });

  it('plantilla de Configuración, con columnas en otro orden', () => {
    const r = leerFilasHomologacion([
      ['Código', 'Descripción', 'Empresa', 'Departamento'],
      ['01.01.080.01', 'ventas de campo', 'Mundial de Partes', '091 — Ventas'],
    ], companias, centros);
    expect(r.errores).toEqual([]);
    expect(r.filas).toEqual([
      { centro_costo_id: 'a', compania_id: 'mundial', departamento: '091 — Ventas', descripcion: 'Ventas de Campo' },
    ]);
  });

  it('errores por fila: empresa o código inexistente, repetidos y datos faltantes', () => {
    const r = leerFilasHomologacion([
      ['Departamento', 'Empresa', 'Código', 'Descripción'],
      ['080', 'Inexistente', '01.01.080.01', 'x'],
      ['080', 'Beval', '00.00.999.99', 'x'],
      ['080', 'Beval', '01.01.080.01', 'x'],
      ['080', 'Beval', '01.01.080.01', 'y'],
      ['', 'Beval', '01.01.080.01', 'z'],
      ['', '', '', ''],
    ], companias, centros);
    expect(r.filas).toHaveLength(1);
    expect(r.errores).toEqual([
      'Fila 2: la empresa «Inexistente» no existe en Compañías',
      'Fila 3: el código 00.00.999.99 no existe en Centros de Costo (créalo primero en su pestaña)',
      'Fila 5: Beval 01.01.080.01 está repetido en el archivo',
      'Fila 6: faltan departamento, empresa o código',
    ]);
  });

  it('descripción vacía se guarda como null', () => {
    const r = leerFilasHomologacion([
      ['Departamento', 'Empresa', 'Código', 'Descripción'],
      ['080', 'BEV', '01.01.080.01', ''],
    ], companias, centros);
    expect(r.filas[0].descripcion).toBeNull();
  });

  it('busca la compañía por nombre (sin tildes ni mayúsculas) o por código', () => {
    expect(buscarCompania('mundial de partes', companias)?.id).toBe('mundial');
    expect(buscarCompania('BEV', companias)?.id).toBe('beval');
    expect(buscarCompania('', companias)).toBeNull();
  });
});
