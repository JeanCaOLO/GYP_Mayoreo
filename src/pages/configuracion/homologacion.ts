/**
 * Homologación de centros de costo: departamento y descripción de cada centro
 * POR compañía (tabla `centro_costo_homologacion`).
 *
 * Lógica pura, sin Supabase ni React, para poder probarla. La regla de formato
 * es la MISMA que generó la carga inicial (Agent GYP Fabric/herramientas/
 * homologacion_cc.py): si cambia aquí, cambia allá, o lo que se escriba desde
 * Configuración volverá a mezclar mayúsculas.
 *
 * Nada de esto toca `centros_costos.nombre`: ese campo forma la llave
 * Combinada (cuenta-nombre-Empresa) que cruza mayor, catálogo y presupuesto.
 */
import type { CentroCosto, Compania, HomologacionCC } from '@/types';

/** Departamento que se muestra cuando una cuenta no tiene homologación. */
export const NO_DEFINIDO = 'No definido';

const MENORES = new Set([
  'de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'o', 'u', 'a', 'al', 'en', 'por', 'para', 'con',
]);
const SIGLAS = new Set(['cr', 'iccsa', 'c.a.d.i.']);

/** Diccionario FIJO de ortografía (revisado por negocio el 2026-12-11). */
export const CORRECCIONES: Record<string, string> = {
  administraccion: 'administración', administracin: 'administración',
  administracion: 'administración', almacen: 'almacén', atencion: 'atención',
  bogota: 'bogotá', captacion: 'captación', compensacion: 'compensación',
  credito: 'crédito', distribicion: 'distribución', distribucion: 'distribución',
  evolucion: 'evolución', exportacion: 'exportación', ferreteria: 'ferretería',
  gestion: 'gestión', importacion: 'importación', informacion: 'información',
  instalacion: 'instalación', liquidacion: 'liquidación', logistica: 'logística',
  medellin: 'medellín', mercancia: 'mercancía', nomina: 'nómina',
  planificacion: 'planificación', pronostico: 'pronóstico',
  proveeduria: 'proveeduría', region: 'región', reposicion: 'reposición',
  revisoria: 'revisoría', tecnologia: 'tecnología', tecnologicas: 'tecnológicas',
  tesoreria: 'tesorería', roberth: 'robert',
};

/** Quita el código del inicio de la descripción ("01.01.080.01 Administración"). */
export function quitarCodigo(desc: string, codigo: string): string {
  let d = (desc ?? '').trim();
  const c = (codigo ?? '').trim();
  if (c && d.toUpperCase().startsWith(c.toUpperCase())) d = d.slice(c.length);
  return d.trim();
}

/** Espacios uniformes: " (" antes de paréntesis y " - " como guion entre letras. */
export function limpiarEspacios(s: string): string {
  return s
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .replace(/(?<=\p{L})\s*-\s*(?=\p{L})/gu, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

function palabra(tok: string, inicio: boolean): string {
  let low = tok.toLowerCase();
  if (SIGLAS.has(low)) return tok.toUpperCase();
  low = CORRECCIONES[low] ?? low;
  if (!inicio && MENORES.has(low)) return low;
  return low.slice(0, 1).toUpperCase() + low.slice(1);
}

/** Tipo título con palabras menores y siglas; aplica CORRECCIONES. */
export function formatoTitulo(s: string): string {
  const out: string[] = [];
  let inicio = true;
  for (const p of s.split(/(\s+|\(|\)|-)/)) {
    if (!p) continue;
    if (/^(\s+|\(|\)|-)$/.test(p)) {
      out.push(p);
      if (p === '(' || p === '-') inicio = true;
      continue;
    }
    out.push(palabra(p, inicio));
    inicio = false;
  }
  return out.join('');
}

/** La descripción tal como se guarda: sin código, espacios limpios y tipo título. */
export function normalizarDescripcion(desc: string, codigo = ''): string {
  return formatoTitulo(limpiarEspacios(quitarCodigo(desc, codigo)));
}

/** Llave de la homologación: un centro PARA una compañía. */
export const llaveHomologacion = (centroId: string | null | undefined, companiaId: string | null | undefined) =>
  `${centroId ?? ''}|${companiaId ?? ''}`;

export function mapaHomologacion(filas: HomologacionCC[]): Map<string, HomologacionCC> {
  const m = new Map<string, HomologacionCC>();
  for (const h of filas) m.set(llaveHomologacion(h.centro_costo_id, h.compania_id), h);
  return m;
}

/** Departamento de una cuenta; "No definido" si su (centro, compañía) no está homologado. */
export function departamentoDe(
  mapa: Map<string, HomologacionCC>,
  centroId: string | null | undefined,
  companiaId: string | null | undefined,
): string {
  if (!centroId || !companiaId) return '';
  return mapa.get(llaveHomologacion(centroId, companiaId))?.departamento ?? NO_DEFINIDO;
}

/** Descripción del centro para esa compañía ('' si no hay). */
export function descripcionDe(
  mapa: Map<string, HomologacionCC>,
  centroId: string | null | undefined,
  companiaId: string | null | undefined,
): string {
  if (!centroId || !companiaId) return '';
  return mapa.get(llaveHomologacion(centroId, companiaId))?.descripcion ?? '';
}

/**
 * Texto de un centro en un selector: "código — descripción · departamento".
 * Sin homologación para esa compañía, solo el código (y el nombre si difiere).
 */
export function etiquetaCentro(centro: Pick<CentroCosto, 'codigo' | 'nombre'>, h?: HomologacionCC | null): string {
  const base = centro.codigo || centro.nombre;
  if (!h) return centro.nombre && centro.nombre !== centro.codigo ? `${base} — ${centro.nombre}` : base;
  const desc = h.descripcion ? ` — ${h.descripcion}` : '';
  return `${base}${desc} · ${h.departamento}`;
}

const norm = (v: unknown) =>
  String(v ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Compañía por nombre o código ("Mundial de Partes" = "MUNDIAL DE PARTES"). */
export function buscarCompania(term: string, companias: Pick<Compania, 'id' | 'nombre' | 'codigo'>[]) {
  const t = norm(term);
  if (!t) return null;
  return companias.find((c) => norm(c.nombre) === t) ?? companias.find((c) => norm(c.codigo) === t) ?? null;
}

export interface FilaHomologacion {
  centro_costo_id: string;
  compania_id: string;
  departamento: string;
  descripcion: string | null;
}

export interface ResultadoLectura {
  filas: FilaHomologacion[];
  errores: string[];
  omitidas: number;
}

/**
 * Lee las filas de un Excel de homologación (matriz, primera fila = encabezados).
 *
 * Acepta dos formatos:
 *  - la plantilla de Configuración: Departamento | Empresa | Código | Descripción
 *  - el Excel original de negocio: Departamento | Empresa | Centro de Costo
 *    ("código descripción") | Centro de Costo (código) — dos columnas con el
 *    MISMO encabezado, por eso se lee por posición y no por nombre.
 *
 * OLO se omite (no pertenece al GyP). Un código que no existe en Centros de
 * Costo es un error: los centros se crean en su pestaña, no aquí, porque su
 * nombre forma la llave Combinada.
 */
export function leerFilasHomologacion(
  matriz: unknown[][],
  companias: Pick<Compania, 'id' | 'nombre' | 'codigo'>[],
  centros: Pick<CentroCosto, 'id' | 'codigo'>[],
): ResultadoLectura {
  const filas: FilaHomologacion[] = [];
  const errores: string[] = [];
  let omitidas = 0;
  if (matriz.length === 0) return { filas, errores: ['El archivo está vacío.'], omitidas };

  const enc = (matriz[0] ?? []).map(norm);
  const idx = (...nombres: string[]) => enc.findIndex((h) => nombres.includes(h));
  let iDep = idx('departamento');
  let iEmp = idx('empresa', 'compania', 'compañia');
  let iCod = idx('codigo', 'codigo cc', 'codigo centro');
  let iDesc = idx('descripcion', 'descripcion cc');
  const original = iCod < 0;
  if (original) {
    // Formato original: Departamento, Empresa, "código descripción", código.
    [iDep, iEmp, iDesc, iCod] = [0, 1, 2, 3];
  }
  if (iDep < 0 || iEmp < 0 || iCod < 0) {
    return { filas, errores: ['Faltan columnas: se esperan Departamento, Empresa, Código y Descripción.'], omitidas };
  }

  const idsPorCodigo = new Map<string, string[]>();
  for (const c of centros) {
    const k = String(c.codigo ?? '').trim().toUpperCase();
    idsPorCodigo.set(k, [...(idsPorCodigo.get(k) ?? []), c.id]);
  }

  const vistos = new Set<string>();
  matriz.slice(1).forEach((r, i) => {
    const fila = i + 2;
    const celda = (j: number) => (j >= 0 && r ? String(r[j] ?? '').trim() : '');
    const departamento = celda(iDep);
    const empresa = celda(iEmp);
    const codigo = celda(iCod).toUpperCase();
    if (!departamento && !empresa && !codigo) return; // fila vacía
    if (norm(empresa).startsWith('olo')) { omitidas++; return; }
    if (!departamento || !empresa || !codigo) {
      errores.push(`Fila ${fila}: faltan departamento, empresa o código`);
      return;
    }
    const cia = buscarCompania(empresa, companias);
    if (!cia) { errores.push(`Fila ${fila}: la empresa «${empresa}» no existe en Compañías`); return; }
    const ids = idsPorCodigo.get(codigo);
    if (!ids) {
      errores.push(`Fila ${fila}: el código ${codigo} no existe en Centros de Costo (créalo primero en su pestaña)`);
      return;
    }
    const k = `${cia.id}|${codigo}`;
    if (vistos.has(k)) { errores.push(`Fila ${fila}: ${empresa} ${codigo} está repetido en el archivo`); return; }
    vistos.add(k);
    const desc = celda(iDesc);
    const descripcion = desc ? normalizarDescripcion(desc, codigo) : null;
    // Un código repetido en Centros de Costo: ambos ids reciben la homologación,
    // igual que en la carga inicial.
    for (const id of ids) filas.push({ centro_costo_id: id, compania_id: cia.id, departamento, descripcion: descripcion || null });
  });
  return { filas, errores, omitidas };
}
