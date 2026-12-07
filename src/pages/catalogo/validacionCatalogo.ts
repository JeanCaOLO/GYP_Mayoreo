/**
 * Validación del catálogo contra lo que ve el REPORTE (Fabric / Power BI).
 *
 * Dos filas del catálogo con la misma `Combinada` rompen el reporte sin dar
 * error: el modelo relaciona el mayor con el catálogo por esa llave (uno a
 * muchos); repetida, la relación se rompe y el refresco falla (21-nov-2026: 18
 * filas de Prisma).
 *
 * (Que toda Combinada con movimiento en el mayor esté en el catálogo NO se valida
 * aquí: lo hace un notebook de Fabric, que es donde está el mayor —decisión del
 * 2-dic-2026, para no crear tablas nuevas en Supabase.)
 *
 * ── La Combinada, IGUAL que Silver/Gold (Silver_catalogo_gyp + Gold_catalogo_gyp) ──
 *   cuenta  = trim(quitar caracteres de control(cuenta))
 *   cc      = trim(initcap(nombre del centro de costo)); vacío → código del país
 *   empresa = initcap(nombre de la compañía); 'Mundial De Partes' → 'Mundial'
 *   Combinada = cuenta-cc-empresa
 * No se usan los ids: Fabric no los usa. Dos centros de costo con ids distintos y
 * el MISMO nombre dan la misma Combinada en Gold, y una validación por ids no lo
 * ve. Las filas INACTIVAS cuentan: Silver no filtra `activa`, llegan a Gold.
 *
 * ── Mayúsculas ──
 * Power BI relaciona llaves de texto SIN distinguir mayúsculas: «A-1-Beval» y
 * «a-1-beval» son la misma llave para el modelo. Por eso las comparaciones usan
 * `claveModelo` (en mayúsculas), aunque se muestre la Combinada tal cual.
 *
 * ── Categorías ──
 * El catálogo pasa a tener cuentas de GyP y de Balance (dic-2026): el resultado
 * se da por categoría. Regla en {@link categoriaDeCuenta}.
 *
 * Módulo PURO: sin React ni Supabase.
 */

export type Categoria = 'gyp' | 'balance';

/** Lo mínimo de una fila del catálogo que hace falta para validar. */
export interface FilaCatalogo {
  id: string;
  cuenta: string | null;
  compania_id: string | null;
  centro_costo_id: string | null;
  balance_gyp?: string | null;
  activa?: boolean | null;
}

/** Nombres por id, para armar la Combinada como Fabric (que usa nombres). */
export interface Nombres {
  companias: Map<string, string>;
  centros: Map<string, string>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Réplica exacta de las funciones de Spark que usa la Combinada
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `initcap` de Spark: TODO a minúscula y mayúscula la primera letra de cada
 * palabra; las palabras se separan SOLO por espacio. «01.Margen» → «01.margen»,
 * «MUNDIAL DE PARTES» → «Mundial De Partes».
 */
export function initcapSpark(s: string): string {
  const bajo = s.toLowerCase();
  let out = '';
  for (let i = 0; i < bajo.length; i++) {
    out += i === 0 || bajo[i - 1] === ' ' ? bajo[i].toUpperCase() : bajo[i];
  }
  return out;
}

/** `trim` de Spark: quita SOLO espacios (no tabuladores ni espacios duros). */
export function trimSpark(s: string): string {
  return s.replace(/^ +| +$/g, '');
}

/** `regexp_replace(x, '\\p{Cntrl}', '')`: caracteres de control ASCII. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F]/g;

/** La cuenta como la deja Silver. */
export const cuentaFabric = (cuenta: string | null | undefined): string =>
  trimSpark(String(cuenta ?? '').replace(CONTROL, ''));

/** La empresa como la deja Silver; `null` si la compañía no se resuelve. */
export function empresaFabric(nombreCompania: string | null | undefined): string | null {
  if (nombreCompania == null) return null;
  const e = initcapSpark(nombreCompania);
  return e === 'Mundial De Partes' ? 'Mundial' : e;
}

/** Código de «sin centro de costo» por empresa (Gold_catalogo_gyp). */
const CC_DEL_PAIS: Record<string, string> = {
  Febeca: '00.00.000.00',
  Sillaca: '00.00.000.00',
  Beval: '00.00.000.00',
  Prisma: '00.00.000.00',
  Cofersa: '0-00-00',
  Mundial: '00-00-00',
};

/**
 * La Combinada de una fila, exactamente como la arma Gold. `null` si la fila no
 * tiene compañía resoluble: Silver la descarta en silencio (su filtro
 * `Empresa <> 'Olo'` es NULL con Empresa nula) y la fila NO llega al reporte.
 */
export function combinadaFabric(fila: FilaCatalogo, nombres: Nombres): string | null {
  const empresa = empresaFabric(fila.compania_id ? nombres.companias.get(fila.compania_id) : null);
  if (!empresa) return null;
  const nombreCc = fila.centro_costo_id ? nombres.centros.get(fila.centro_costo_id) : undefined;
  const cc = nombreCc == null ? '' : trimSpark(initcapSpark(nombreCc));
  const ccFinal = cc === '' ? (CC_DEL_PAIS[empresa] ?? 'SIN_CC') : cc;
  return `${cuentaFabric(fila.cuenta)}-${ccFinal}-${empresa}`;
}

/** La llave como la compara Power BI (sin distinguir mayúsculas). */
export const claveModelo = (combinada: string): string => combinada.toUpperCase();

// ─────────────────────────────────────────────────────────────────────────────
// Categoría: GyP o Balance
// ─────────────────────────────────────────────────────────────────────────────

/** Por el primer dígito de la cuenta: 1–3 Balance, 4–9 GyP; otro → null. */
export function categoriaPorDigito(cuenta: string | null | undefined): Categoria | null {
  const d = cuentaFabric(cuenta).charAt(0);
  if (d >= '1' && d <= '3') return 'balance';
  if (d >= '4' && d <= '9') return 'gyp';
  return null;
}

/** Lo que dice el campo «Balance / GyP» del catálogo, si dice algo reconocible. */
export function categoriaPorCampo(balanceGyp: string | null | undefined): Categoria | null {
  const v = String(balanceGyp ?? '').trim().toLowerCase();
  if (v === 'gyp') return 'gyp';
  if (v === 'balance') return 'balance';
  return null;
}

/**
 * Categoría de una cuenta. MANDA el campo `balance_gyp`; si viene vacío o con
 * otro valor, el primer dígito.
 * Sin ninguna de las dos señales se toma GyP, que es lo que ya existe.
 * (La misma regla usa el notebook que valida el mayor contra el catálogo.)
 */
export function categoriaDeCuenta(cuenta: string | null | undefined, balanceGyp?: string | null): Categoria {
  return categoriaPorCampo(balanceGyp) ?? categoriaPorDigito(cuenta) ?? 'gyp';
}

// ─────────────────────────────────────────────────────────────────────────────
// Validaciones
// ─────────────────────────────────────────────────────────────────────────────

/** Una fila del catálogo, ya con su Combinada y categoría. */
export interface FilaValidada {
  id: string;
  cuenta: string;
  combinada: string;
  categoria: Categoria;
  activa: boolean;
}

export interface GrupoDuplicado {
  combinada: string;
  categoria: Categoria;
  filas: FilaValidada[];
}

export interface AvisoFila {
  id: string;
  cuenta: string;
  motivo: string;
}

export interface ResumenCategoria {
  /** Combinadas distintas del catálogo en esta categoría. */
  unicas: number;
  /** Combinadas repetidas (grupos). */
  duplicadas: number;
  estado: 'verde' | 'rojo';
}

export interface ResultadoValidacion {
  porCategoria: Record<Categoria, ResumenCategoria>;
  duplicadas: GrupoDuplicado[];
  /** Filas que no llegan al reporte (sin compañía). */
  sinLlave: AvisoFila[];
  /** Filas cuyo campo Balance/GyP no coincide con el primer dígito. */
  incoherentes: AvisoFila[];
}

/** Arma la Combinada y la categoría de cada fila; separa las que no llegan a Gold. */
export function validarFilas(filas: FilaCatalogo[], nombres: Nombres): { ok: FilaValidada[]; sinLlave: AvisoFila[] } {
  const ok: FilaValidada[] = [];
  const sinLlave: AvisoFila[] = [];
  for (const f of filas) {
    const combinada = combinadaFabric(f, nombres);
    const cuenta = cuentaFabric(f.cuenta);
    if (!combinada) {
      sinLlave.push({
        id: f.id,
        cuenta,
        motivo: f.compania_id
          ? 'La compañía no existe: la fila no llega al reporte.'
          : 'Sin compañía: la fila no llega al reporte.',
      });
      continue;
    }
    // Olo no pertenece a este reporte: Silver la saca por otra fuente.
    if (combinada.endsWith('-Olo')) continue;
    ok.push({ id: f.id, cuenta, combinada, categoria: categoriaDeCuenta(f.cuenta, f.balance_gyp), activa: f.activa !== false });
  }
  return { ok, sinLlave };
}

/** Combinadas repetidas (como las ve el modelo: sin distinguir mayúsculas). */
export function combinadasDuplicadas(filas: FilaValidada[]): GrupoDuplicado[] {
  const grupos = new Map<string, FilaValidada[]>();
  for (const f of filas) {
    const k = claveModelo(f.combinada);
    const g = grupos.get(k);
    if (g) g.push(f);
    else grupos.set(k, [f]);
  }
  return [...grupos.values()]
    .filter((g) => g.length > 1)
    .map((g) => ({ combinada: g[0].combinada, categoria: g[0].categoria, filas: g }))
    .sort((a, b) => a.combinada.localeCompare(b.combinada));
}

/** Filas cuyo campo Balance/GyP contradice el primer dígito de la cuenta (aviso). */
export function categoriaIncoherente(filas: FilaCatalogo[]): AvisoFila[] {
  const out: AvisoFila[] = [];
  for (const f of filas) {
    const campo = categoriaPorCampo(f.balance_gyp);
    const digito = categoriaPorDigito(f.cuenta);
    if (campo && digito && campo !== digito) {
      out.push({
        id: f.id,
        cuenta: cuentaFabric(f.cuenta),
        motivo: `Marcada «${f.balance_gyp}» pero la cuenta empieza por ${cuentaFabric(f.cuenta).charAt(0)} (${digito === 'gyp' ? 'GyP' : 'Balance'}).`,
      });
    }
  }
  return out;
}

/** La validación completa del catálogo, por categoría. */
export function validarCatalogo(filas: FilaCatalogo[], nombres: Nombres): ResultadoValidacion {
  const { ok, sinLlave } = validarFilas(filas, nombres);
  const duplicadas = combinadasDuplicadas(ok);

  const resumen = (cat: Categoria): ResumenCategoria => {
    const unicas = new Set(ok.filter((f) => f.categoria === cat).map((f) => claveModelo(f.combinada))).size;
    const dup = duplicadas.filter((d) => d.categoria === cat).length;
    return { unicas, duplicadas: dup, estado: dup > 0 ? 'rojo' : 'verde' };
  };

  return {
    porCategoria: { gyp: resumen('gyp'), balance: resumen('balance') },
    duplicadas,
    sinLlave,
    incoherentes: categoriaIncoherente(filas),
  };
}
