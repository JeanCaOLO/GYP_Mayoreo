import { etiquetaConcepto } from '../seed';
import type { Metodo, Regla } from '../engine';
import { BLOQUES_PL, bloqueDeRegla, comoSeEstima } from './reglasHelpers';
import { describirCondicion, type DecisionCondicion } from '../condicion';

/**
 * Exportación a Excel de las reglas ya creadas (pestaña Reglas).
 *
 * La decisión de QUÉ sale y en qué orden vive acá, fuera de React, para poder
 * probarla. El componente sólo arma el `.xlsx` y lo descarga.
 *
 * Dos cosas que importan y no se ven:
 *
 * 1. **Los montos van por índice.** `val` y `valCausado` están indexados contra
 *    el arreglo COMPLETO de `reglas`, no contra el filtrado. Por eso se empareja
 *    cada regla con su índice ORIGINAL antes de filtrar por empresa. Si se
 *    filtrara primero, cada fila exportada mostraría el monto de otra regla —
 *    sin error y sin aviso.
 *
 * 2. **Los números salen como números**, no formateados. Así Excel los suma y
 *    los filtra. El formato es del lector, no del archivo. `Valor` sale en tanto
 *    por uno (0,01 = 1 %), igual que lo guarda el motor; la columna «Cómo se
 *    estima» lo dice en lenguaje humano.
 */

export const COLUMNAS_REGLAS = [
  'Empresa',
  'Bloque P&L',
  'Concepto',
  'Nombre',
  'Detalle',
  'Nivel',
  'Escenarios',
  'Causado',
  'Metodo',
  'Como se estima',
  'Operacion',
  'Base',
  'Valor',
  'N meses',
  'Combinada',
  'Cuenta',
  'Centro de costo',
  'Pais',
  'Monto proyectado USD',
  'Monto causado USD',
  'Acumulado del mes USD',
  'Nueva',
  'Condicion',
  'Regla aplicada',
] as const;

export type CeldaRegla = string | number;

export interface EntradaExportacionReglas {
  reglas: Regla[];
  metodos: Record<string, Metodo>;
  /** Monto proyectado por regla, en el orden de `reglas`. */
  val: number[];
  /** Monto causado por regla, en el orden de `reglas`. */
  valCausado: number[];
  /** Rama de cada regla condicional, en el orden de `reglas` (null = no es condicional). */
  condiciones?: (DecisionCondicion | null)[];
  /** Empresa seleccionada en la barra; '*' exporta todas. */
  filtroEmpresa?: string;
}

const LABEL_BLOQUE = new Map(BLOQUES_PL.map((b) => [b.id, b.label]));

/** Una fila por regla, en el orden de `COLUMNAS_REGLAS`. */
export function filasDeReglas(e: EntradaExportacionReglas): CeldaRegla[][] {
  const filtro = e.filtroEmpresa ?? '*';

  return e.reglas
    .map((regla, i) => ({ regla, i }))
    .filter(({ regla }) => filtro === '*' || regla.empresa === filtro)
    .map(({ regla, i }) => {
      const metodo = e.metodos[regla.metodo];
      return [
        regla.empresa,
        LABEL_BLOQUE.get(bloqueDeRegla(regla)) ?? '',
        etiquetaConcepto(regla.concepto),
        regla.nombre ?? '',
        regla.detalle ?? '',
        regla.nivel ?? 'concepto',
        regla.escenarios ?? 'AMBOS',
        regla.causado ?? 'igual',
        metodo?.nombre ?? regla.metodo,
        comoSeEstima(regla, metodo),
        metodo?.op ?? '',
        metodo?.base ?? '',
        regla.valor ?? metodo?.valor ?? '',
        regla.n ?? '',
        regla.combinada,
        regla.cuenta,
        regla.cc,
        regla.pais,
        e.val[i] ?? 0,
        e.valCausado[i] ?? 0,
        regla.acum ?? 0,
        regla.nueva ? 'SI' : 'NO',
        // Regla condicional: la frase completa y qué rama salió. Las columnas de
        // método/valor de arriba son las de la regla 1.
        regla.condicion ? describirCondicion(regla.condicion, regla.metodo, e.metodos) : '',
        // «Solo en el causado»: el proyectado va siempre con la regla 1; se dicen las dos.
        regla.condicion
          ? e.condiciones?.[i]?.soloCausado
            ? `Regla ${e.condiciones[i]!.rama} (causado) · Regla 1 (proyectado)`
            : `Regla ${e.condiciones?.[i]?.rama ?? 1}`
          : '',
      ];
    });
}

/** Nombre del archivo. Deja constancia de si salió filtrado. */
export function nombreArchivoReglas(filtroEmpresa: string, fecha = new Date()): string {
  const sufijo = filtroEmpresa === '*' ? 'todas' : filtroEmpresa.toLowerCase().replace(/\s+/g, '_');
  return `reglas_${sufijo}_${fecha.toISOString().slice(0, 10)}.xlsx`;
}
