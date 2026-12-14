/**
 * Pestaña 7 · Mis fórmulas (CP-28, Requirement 19.1–19.4; piezas 11-dic-2026).
 *
 * Dos cosas se arman aquí con PIEZAS (ver ../piezas.ts):
 *  - las fórmulas propias de la biblioteca (`proyeccion_formula`), que se
 *    asignan a las reglas como un método más;
 *  - los MÉTODOS DEL SISTEMA (`proyeccion_metodo`): cada uno se abre con las
 *    piezas que dan su mismo número (la «Fórmula de venta» = lo registrado +
 *    ritmo × días sin los de cierre + ritmo × días de cierre × factor) y Control
 *    lo puede cambiar. Guardarlo recalcula todas las reglas que lo usan, en la
 *    pantalla, al publicar y en la corrida programada. «Volver a la de fábrica»
 *    quita las piezas.
 *
 * La prueba «sobre una regla» corre el motor completo (onProbar, de la página):
 * muestra lo que daría la regla en el Proyectado y en el Causado.
 *
 * Persistencia: `crearFormula` / `actualizarFormula` / `eliminarFormula` y
 * `guardarMetodo` de data.ts, de forma optimista. Sin base (modo demo), el
 * estado local manda.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Causado, Metodo, Paso, Regla } from '../engine';
import { turnoDePasos, TURNO_CORTO } from '../engine';
import {
  actualizarFormula as persistirActualizar,
  cargarFormulas,
  crearFormula as persistirCrear,
  eliminarFormula as persistirEliminar,
} from '../data';
import {
  CATALOGO_PIEZAS,
  INFO_PIEZA,
  TOTALES_PL,
  erroresDeFormula,
  formulaEnPalabras,
  idMetodoDeFormula,
  metodoConPiezas,
  metodoDeFabrica,
  nuevoIdPieza,
  pasosAPiezas,
  piezaVacia,
  piezasAPasos,
  piezasDeMetodo,
  type DiasRitmo,
  type PasoConPieza,
  type Pieza,
  type TipoPieza,
  type TotalPL,
} from '../piezas';
import { METODOS_BASE } from '../seed';
import { fmt } from './formato';
import { Modal } from '@/components/base/Modal';
import { ConfirmModal } from '@/components/base/ConfirmModal';

// ─────────────────────────────────────────────────────────────────────────────
// Modelo local
// ─────────────────────────────────────────────────────────────────────────────

/** Una fórmula de la biblioteca. */
interface Formula {
  /** id de `proyeccion_formula` cuando está persistida; negativo si es nueva. */
  id: number;
  rev: number;
  nombre: string;
  piezas: Pieza[];
  causado: Causado;
}

/** Lo que está abierto en el armador: una fórmula o un método del sistema. */
type EnEdicion =
  | { modo: 'formula'; formula: Formula; nueva: boolean }
  | { modo: 'metodo'; metodo: Metodo; formula: Formula };

export interface ResultadoPrueba {
  proy: number;
  caus: number;
}

export interface PestanaMisFormulasProps {
  /** Reglas de trabajo (para «probar sobre una regla» y saber quién usa qué). */
  reglas?: Regla[];
  /** Métodos efectivos. */
  metodos?: Record<string, Metodo>;
  /** Venta proyectada por empresa (informativa). */
  ventaPorEmpresa?: Record<string, number>;
  /** Avisos (toast). */
  onAviso?: (tipo: 'success' | 'error' | 'info', texto: string) => void;
  /** Guarda un método del sistema editado (piezas, nombre) o vuelto a fábrica. */
  onGuardarMetodo?: (m: Metodo) => void;
  /** Corre el motor completo con estos pasos en la regla elegida. */
  onProbar?: (pasos: Paso[], reglaKey: string) => ResultadoPrueba | null;
  /** Avisa que cambió la biblioteca, para recalcular las reglas que la usan. */
  onFormulasCambiaron?: () => void;
  /**
   * La venta del Proyectado viene del SIM (Parámetros → Venta Proyectada). Una
   * fórmula en una regla de Ventas solo cuenta con «Mayor» y en el Causado.
   */
  ventaDelSim?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Plantillas
// ─────────────────────────────────────────────────────────────────────────────

const pz = (tipo: TipoPieza, extra: Partial<Pieza> = {}): Pieza => ({ ...piezaVacia(tipo), ...extra });

const PLANTILLAS: { nombre: string; piezas: () => Pieza[] }[] = [
  { nombre: 'Venta: lo registrado + ritmo, con factor en los días de cierre', piezas: () => piezasDeMetodo(METODOS_BASE.m_venta) ?? [] },
  { nombre: 'Venta: lo registrado + ritmo de todos los días, sin factor', piezas: () => [pz('mes_registrado', { respaldo: true }), pz('ritmo_dias')] },
  { nombre: 'Costo que sigue a la venta (margen del mes)', piezas: () => [pz('pct_venta_mes')] },
  { nombre: 'Monto fijo + % de la venta (gasto)', piezas: () => [pz('monto_fijo'), pz('pct_venta', { valor: 0.03, signo: -1 })] },
  { nombre: 'Presupuesto ajustado (+5 %)', piezas: () => [pz('presupuesto', { escala: 1.05 })] },
  { nombre: 'Lo típico + un extra', piezas: () => [pz('tipico_cuentas', { meses: 9 }), pz('monto_fijo')] },
  { nombre: '% de otro concepto', piezas: () => [pz('pct_reglas', { valor: 0.1 })] },
];

const conIdsNuevos = (ps: Pieza[]) => ps.map((x) => ({ ...x, id: nuevoIdPieza() }));
const idTemporal = () => Math.floor(-1e6 - Math.random() * 1e6);

// ─────────────────────────────────────────────────────────────────────────────
// Componente
// ─────────────────────────────────────────────────────────────────────────────

export default function PestanaMisFormulas({
  reglas = [],
  metodos = {},
  onAviso,
  onGuardarMetodo,
  onProbar,
  onFormulasCambiaron,
  ventaDelSim = false,
}: PestanaMisFormulasProps) {
  const [formulas, setFormulas] = useState<Formula[]>([]);
  const [mostrarPlantillas, setMostrarPlantillas] = useState(false);
  const [edicion, setEdicion] = useState<EnEdicion | null>(null);
  const [metodoSimple, setMetodoSimple] = useState<Metodo | null>(null);
  const [aBorrar, setABorrar] = useState<Formula | null>(null);
  const [preguntaTodas, setPreguntaTodas] = useState<Formula | null>(null);
  const [aRestaurar, setARestaurar] = useState<Metodo | null>(null);

  const aviso = (tipo: 'success' | 'error' | 'info', texto: string) => onAviso?.(tipo, texto);

  useEffect(() => {
    let vivo = true;
    cargarFormulas()
      .then((guardadas) => {
        if (!vivo) return;
        setFormulas(
          guardadas.map((g) => ({
            id: g.id,
            rev: g.rev,
            nombre: g.nombre,
            piezas: pasosAPiezas(g.pasos as PasoConPieza[]),
            causado: g.causado,
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  /** Reglas que usan un método (o una fórmula, por su id de método). */
  const reglasDe = (idMetodo: string) => reglas.filter((r) => r.metodo === idMetodo);
  const etiquetaRegla = (r: Regla) => `${r.empresa} · ${r.concepto}`;

  const conceptos = useMemo(() => [...new Set(reglas.map((r) => r.concepto))].sort(), [reglas]);

  const listaMetodos = useMemo(() => Object.values(metodos).filter((m) => !/^f\d+$/.test(m.id)), [metodos]);

  // ── Abrir el armador ──
  const abrirNueva = (piezas?: Pieza[], nombre = 'Nueva fórmula') =>
    setEdicion({
      modo: 'formula',
      nueva: true,
      formula: { id: idTemporal(), rev: 0, nombre, piezas: piezas ?? [piezaVacia('monto_fijo')], causado: 'igual' },
    });

  const abrirEditar = (f: Formula) =>
    setEdicion({ modo: 'formula', nueva: false, formula: { ...f, piezas: f.piezas.map((x) => ({ ...x })) } });

  const abrirMetodo = (m: Metodo) => {
    const piezas = piezasDeMetodo(m);
    if (!piezas) {
      setMetodoSimple({ ...m });
      return;
    }
    setEdicion({
      modo: 'metodo',
      metodo: m,
      formula: { id: idTemporal(), rev: 0, nombre: m.nombre, piezas: conIdsNuevos(piezas), causado: 'igual' },
    });
  };

  const usanEdicion = (e: EnEdicion): Regla[] =>
    e.modo === 'metodo' ? reglasDe(e.metodo.id) : e.formula.id > 0 ? reglasDe(idMetodoDeFormula(e.formula.id)) : [];

  // ── Guardar ──
  const guardar = async (e: EnEdicion) => {
    const f = e.formula;
    if (!f.nombre.trim()) {
      aviso('error', 'Ponle un nombre.');
      return;
    }
    const usan = usanEdicion(e);
    const errores = erroresDeFormula(f.piezas, usan);
    if (errores.length) {
      aviso('error', errores[0]);
      return;
    }
    if (e.modo === 'metodo') {
      onGuardarMetodo?.(metodoConPiezas({ ...e.metodo, nombre: f.nombre.trim() }, f.piezas));
      setEdicion(null);
      return;
    }
    if (!e.nueva && usan.length > 1) {
      setPreguntaTodas(f);
      return;
    }
    await confirmarGuardado(f, e.nueva);
  };

  const confirmarGuardado = async (f: Formula, nueva: boolean) => {
    const pasos = piezasAPasos(f.piezas);
    const cambios = { nombre: f.nombre.trim(), pasos, orden: turnoDePasos(pasos), causado: f.causado, de_fabrica: false };
    if (nueva) {
      const local: Formula = { ...f, nombre: cambios.nombre };
      setFormulas((prev) => [...prev, local]);
      try {
        const res = await persistirCrear(cambios);
        if (res.ok && res.id != null) {
          setFormulas((prev) => prev.map((x) => (x.id === local.id ? { ...x, id: res.id!, rev: res.rev ?? 0 } : x)));
          aviso('success', `Fórmula «${cambios.nombre}» creada. Ya la puedes elegir en una regla.`);
        } else aviso('error', `La fórmula «${cambios.nombre}» quedó solo en pantalla: no se pudo guardar en la base.`);
      } catch {
        /* modo demo */
      }
    } else {
      setFormulas((prev) => prev.map((x) => (x.id === f.id ? { ...f, nombre: cambios.nombre } : x)));
      if (f.id > 0) {
        try {
          const res = await persistirActualizar(f.id, f.rev, cambios);
          if (res.ok) {
            setFormulas((prev) => prev.map((x) => (x.id === f.id ? { ...x, rev: res.rev ?? x.rev + 1 } : x)));
            const n = reglasDe(idMetodoDeFormula(f.id)).length;
            aviso(
              'success',
              n
                ? `Fórmula «${cambios.nombre}» actualizada: se recalcularon las ${n} reglas que la usan.`
                : `Fórmula «${cambios.nombre}» actualizada.`,
            );
          } else if (res.motivo === 'conflicto') {
            aviso('error', 'Alguien guardó esta fórmula antes. Recarga para no pisar su cambio.');
          } else aviso('error', 'No se pudo guardar la fórmula en la base.');
        } catch {
          /* modo demo */
        }
      }
    }
    onFormulasCambiaron?.();
    setEdicion(null);
    setPreguntaTodas(null);
  };

  const eliminar = async (f: Formula) => {
    const usan = f.id > 0 ? reglasDe(idMetodoDeFormula(f.id)) : [];
    if (usan.length) {
      aviso('error', `No se puede eliminar: la usan ${usan.map(etiquetaRegla).join(', ')}. Cámbiales el método primero.`);
      setABorrar(null);
      return;
    }
    setFormulas((prev) => prev.filter((x) => x.id !== f.id));
    if (f.id > 0) {
      try {
        await persistirEliminar(f.id);
      } catch {
        /* modo demo */
      }
    }
    onFormulasCambiaron?.();
    aviso('success', `Fórmula «${f.nombre}» eliminada.`);
    setABorrar(null);
  };

  const restaurar = (m: Metodo) => {
    const ordenFabrica = METODOS_BASE[m.id]?.orden ?? m.orden;
    onGuardarMetodo?.(metodoDeFabrica(m, ordenFabrica));
    setARestaurar(null);
  };

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Mis fórmulas</h2>
          <p className="text-sm text-slate-500">
            Arma fórmulas sumando piezas. Los métodos del sistema también se editan con piezas: cambiarlos recalcula
            todas las reglas que los usan, aquí, al publicar y en la corrida programada.
          </p>
        </div>
        <button
          type="button"
          onClick={() => abrirNueva()}
          className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <i className="ri-add-line mr-1"></i>Nueva fórmula
        </button>
      </div>

      {/* Métodos del sistema */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Métodos del sistema</h3>
          <p className="text-xs text-slate-500">
            Los que eligen las reglas. «Editar» muestra sus piezas; si cambias una, se recalculan todas las reglas que
            usan el método.
          </p>
        </div>
        <ul className="divide-y divide-slate-100">
          {listaMetodos.map((m) => {
            const usan = reglasDe(m.id);
            const piezas = piezasDeMetodo(m);
            const editado = !!(m.pasos && m.pasos.length);
            return (
              <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    <span className="truncate">{m.nombre}</span>
                    <span className="font-mono text-[11px] text-slate-400">{m.id}</span>
                    {editado && (
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">editado</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    {piezas ? formulaEnPalabras(piezas) : `${m.op}${m.base !== 'ninguna' ? ` sobre ${m.base}` : ''}`}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {TURNO_CORTO[m.orden] ?? `turno ${m.orden}`} ·{' '}
                    {usan.length === 0 ? 'sin reglas' : `${usan.length} regla${usan.length === 1 ? '' : 's'}`}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {editado && METODOS_BASE[m.id] && (
                    <button
                      type="button"
                      onClick={() => setARestaurar(m)}
                      disabled={!onGuardarMetodo}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Volver a la de fábrica
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => abrirMetodo(m)}
                    disabled={!onGuardarMetodo}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Editar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Biblioteca propia */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Fórmulas propias</h3>
            <p className="text-xs text-slate-500">Se eligen en una regla como un método más.</p>
          </div>
          <button
            type="button"
            onClick={() => setMostrarPlantillas((v) => !v)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Partir de una plantilla
            <i className={`ri-arrow-down-s-line ml-1 inline-block ${mostrarPlantillas ? 'rotate-180' : ''}`}></i>
          </button>
        </div>
        {mostrarPlantillas && (
          <ul className="divide-y divide-slate-100 border-b border-slate-100 bg-slate-50/50">
            {PLANTILLAS.map((pl) => {
              const piezas = pl.piezas();
              return (
                <li key={pl.nombre} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{pl.nombre}</p>
                    <p className="text-xs text-slate-500">{formulaEnPalabras(piezas)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => abrirNueva(conIdsNuevos(piezas), pl.nombre)}
                    className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Usar
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {formulas.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-400">
            Aún no hay fórmulas propias. Crea una con «Nueva fórmula» o parte de una plantilla.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {formulas.map((f) => {
              const usan = f.id > 0 ? reglasDe(idMetodoDeFormula(f.id)) : [];
              return (
                <li key={f.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-semibold text-slate-900">{f.nombre}</h4>
                    <p className="mt-0.5 text-sm text-slate-600">{formulaEnPalabras(f.piezas)}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {usan.length === 0
                        ? 'No la usa ninguna regla todavía.'
                        : `La usan ${usan.length} regla${usan.length === 1 ? '' : 's'}: ${usan.map(etiquetaRegla).join(', ')}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => abrirEditar(f)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setABorrar(f)}
                      className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      Eliminar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {edicion && (
        <EditorPiezas
          edicion={edicion}
          reglas={reglas}
          conceptos={conceptos}
          usan={usanEdicion(edicion)}
          ventaDelSim={ventaDelSim}
          onProbar={onProbar}
          onChange={(formula) => setEdicion({ ...edicion, formula })}
          onGuardar={() => guardar(edicion)}
          onCerrar={() => setEdicion(null)}
        />
      )}

      {metodoSimple && (
        <EditorMetodoSimple
          metodo={metodoSimple}
          onChange={setMetodoSimple}
          onCerrar={() => setMetodoSimple(null)}
          onGuardar={(m) => {
            if (!m.nombre.trim()) {
              aviso('error', 'Ponle un nombre al método.');
              return;
            }
            onGuardarMetodo?.(m);
            setMetodoSimple(null);
          }}
        />
      )}

      {aBorrar && (
        <ConfirmModal
          isOpen
          title="Eliminar fórmula"
          message={`¿Eliminar la fórmula «${aBorrar.nombre}»?`}
          confirmText="Eliminar"
          variant="danger"
          onConfirm={() => eliminar(aBorrar)}
          onClose={() => setABorrar(null)}
        />
      )}

      {aRestaurar && (
        <ConfirmModal
          isOpen
          title="Volver a la de fábrica"
          message={`«${aRestaurar.nombre}» vuelve a calcularse como venía de fábrica y se recalculan las ${reglasDe(aRestaurar.id).length} reglas que lo usan.`}
          confirmText="Volver a la de fábrica"
          onConfirm={() => restaurar(aRestaurar)}
          onClose={() => setARestaurar(null)}
        />
      )}

      {preguntaTodas && (
        <ConfirmModal
          isOpen
          title="Cambiar en todas las reglas"
          message={`«${preguntaTodas.nombre}» la usan ${reglasDe(idMetodoDeFormula(preguntaTodas.id)).length} reglas: el cambio se aplica a todas. Para cambiar solo una, crea otra fórmula y asígnasela.`}
          confirmText="Cambiar en todas"
          onConfirm={() => confirmarGuardado(preguntaTodas, false)}
          onClose={() => setPreguntaTodas(null)}
        />
      )}
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Armador por piezas (fórmulas y métodos del sistema)
// ─────────────────────────────────────────────────────────────────────────────

const GRUPOS_PIEZA = [...new Set(CATALOGO_PIEZAS.map((i) => i.grupo))];
const DIAS: { v: DiasRitmo; t: string }[] = [
  { v: 'restantes', t: 'todos los días que faltan' },
  { v: 'normales', t: 'los que faltan, sin los de cierre' },
  { v: 'cierre', t: 'solo los días de cierre' },
];
const inputCls = 'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm';

interface EditorPiezasProps {
  edicion: EnEdicion;
  reglas: Regla[];
  conceptos: string[];
  usan: Regla[];
  ventaDelSim: boolean;
  onProbar?: (pasos: Paso[], reglaKey: string) => ResultadoPrueba | null;
  onChange: (f: Formula) => void;
  onGuardar: () => void;
  onCerrar: () => void;
}

function EditorPiezas({
  edicion,
  reglas,
  conceptos,
  usan,
  ventaDelSim,
  onProbar,
  onChange,
  onGuardar,
  onCerrar,
}: EditorPiezasProps) {
  const formula = edicion.formula;
  const metodo = edicion.modo === 'metodo' ? edicion.metodo : null;
  const [reglaPruebaKey, setReglaPruebaKey] = useState<string>((usan[0] ?? reglas[0])?.key ?? '');

  const pasos = useMemo(() => piezasAPasos(formula.piezas), [formula.piezas]);
  const turno = formula.piezas.length ? turnoDePasos(pasos) : null;
  const errores = useMemo(() => erroresDeFormula(formula.piezas, usan), [formula.piezas, usan]);
  const prueba = useMemo(
    () => (onProbar && reglaPruebaKey && formula.piezas.length && errores.length === 0 ? onProbar(pasos, reglaPruebaKey) : null),
    [onProbar, reglaPruebaKey, pasos, formula.piezas.length, errores.length],
  );
  // Lo que da hoy la regla elegida, si usa el método que se está editando.
  const hoy = useMemo(() => {
    if (!onProbar || !reglaPruebaKey || !metodo) return null;
    const r = reglas.find((x) => x.key === reglaPruebaKey);
    if (!r || r.metodo !== metodo.id) return null;
    const original = piezasDeMetodo(metodo);
    return original ? onProbar(piezasAPasos(original), reglaPruebaKey) : null;
  }, [onProbar, reglaPruebaKey, reglas, metodo]);

  const reglaPrueba = reglas.find((x) => x.key === reglaPruebaKey);
  const avisoSim = ventaDelSim && (reglaPrueba?.concepto === 'Ventas' || usan.some((r) => r.concepto === 'Ventas'));

  const setPieza = (id: string, cambio: Partial<Pieza>) =>
    onChange({ ...formula, piezas: formula.piezas.map((x) => (x.id === id ? { ...x, ...cambio } : x)) });
  const cambiarTipo = (x: Pieza, tipo: TipoPieza) => setPieza(x.id, { ...piezaVacia(tipo), id: x.id, signo: x.signo });
  const mover = (i: number, d: -1 | 1) => {
    const ps = [...formula.piezas];
    const j = i + d;
    if (j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j], ps[i]];
    onChange({ ...formula, piezas: ps });
  };

  const titulo = metodo
    ? `Editar método «${metodo.nombre}»`
    : edicion.modo === 'formula' && edicion.nueva
      ? 'Nueva fórmula'
      : 'Editar fórmula';

  return (
    <Modal isOpen onClose={onCerrar} title={titulo} size="xl">
      <div className="space-y-5">
        {metodo && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
            Estas piezas dan el mismo número que el método de hoy. Si cambias algo y guardas, se recalculan{' '}
            <b>
              {usan.length} regla{usan.length === 1 ? '' : 's'}
            </b>
            {usan.length ? ` (${[...new Set(usan.map((r) => r.concepto))].join(', ')})` : ''} en la pantalla, al publicar
            y en la corrida programada. Siempre puedes volver a la de fábrica.
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Nombre</label>
          <input
            type="text"
            value={formula.nombre}
            onChange={(e) => onChange({ ...formula, nombre: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            placeholder="p. ej. Logística: fijo + % de la venta"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-medium text-slate-600">
              Piezas (se suman)
              {turno ? <span className="ml-2 text-slate-400">· se calcula {TURNO_CORTO[turno]}</span> : null}
            </label>
            <button
              type="button"
              onClick={() => onChange({ ...formula, piezas: [...formula.piezas, piezaVacia('monto_fijo')] })}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <i className="ri-add-line mr-1"></i>Agregar pieza
            </button>
          </div>
          <div className="space-y-2">
            {formula.piezas.map((x, i) => (
              <FilaPieza
                key={x.id}
                pieza={x}
                conceptos={conceptos}
                primera={i === 0}
                ultima={i === formula.piezas.length - 1}
                onCambio={(c) => setPieza(x.id, c)}
                onTipo={(t) => cambiarTipo(x, t)}
                onSubir={() => mover(i, -1)}
                onBajar={() => mover(i, 1)}
                onQuitar={() => onChange({ ...formula, piezas: formula.piezas.filter((y) => y.id !== x.id) })}
              />
            ))}
          </div>
          <p className="mt-2 rounded-lg bg-slate-900/5 px-3 py-2 text-sm text-slate-700">
            <span className="font-medium text-slate-500">En palabras: </span>
            {formulaEnPalabras(formula.piezas)}
          </p>
          {errores.length > 0 && (
            <ul className="mt-2 space-y-1 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {errores.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>

        {!metodo && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Cómo se causa durante el mes (las piezas del mes ya son lo registrado)
            </label>
            <select
              value={formula.causado}
              onChange={(e) => onChange({ ...formula, causado: e.target.value as Causado })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="igual">Igual (sin prorrateo)</option>
              <option value="habiles">Por días hábiles</option>
              <option value="calendario">Por días de calendario</option>
              <option value="real">Lo realmente registrado</option>
            </select>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-600">Probar sobre una regla</label>
            <select
              value={reglaPruebaKey}
              onChange={(e) => setReglaPruebaKey(e.target.value)}
              className="max-w-[60%] truncate rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
              disabled={reglas.length === 0}
            >
              {reglas.length === 0 ? (
                <option value="">No hay reglas cargadas</option>
              ) : (
                reglas.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.empresa} · {r.concepto}
                    {usan.some((u) => u.key === r.key) ? ' (la usa)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>
          {avisoSim && (
            <p className="mb-2 rounded-md bg-emerald-50 px-2 py-1.5 text-xs text-emerald-800">
              En Parámetros está elegida la <b>venta del SIM</b>: la venta del Proyectado es la del SIM y esta fórmula de
              venta no la cambia. Se usa al elegir <b>Mayor</b>; el Causado es siempre lo registrado.
            </p>
          )}
          {prueba ? (
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">Proyectado al cierre</p>
                <p className="text-lg font-semibold text-slate-900">{fmt(prueba.proy)}</p>
                {hoy && <p className="text-xs text-slate-400">hoy: {fmt(hoy.proy)}</p>}
              </div>
              <div>
                <p className="text-xs text-slate-500">Causado al corte</p>
                <p className="text-lg font-semibold text-slate-900">{fmt(prueba.caus)}</p>
                {hoy && <p className="text-xs text-slate-400">hoy: {fmt(hoy.caus)}</p>}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              {errores.length ? 'Corrige la fórmula para probarla.' : 'Elige una regla para ver el resultado con el motor completo.'}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onGuardar}
            disabled={errores.length > 0}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40"
          >
            {metodo ? 'Guardar método' : 'Guardar fórmula'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

interface FilaPiezaProps {
  pieza: Pieza;
  conceptos: string[];
  primera: boolean;
  ultima: boolean;
  onCambio: (c: Partial<Pieza>) => void;
  onTipo: (t: TipoPieza) => void;
  onSubir: () => void;
  onBajar: () => void;
  onQuitar: () => void;
}

function FilaPieza({ pieza: x, conceptos, primera, ultima, onCambio, onTipo, onSubir, onBajar, onQuitar }: FilaPiezaProps) {
  const info = INFO_PIEZA[x.tipo];
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const valorMostrado =
    info.clase === 'monto' ? x.valor : info.clase === 'pct' ? +(x.valor * 100).toFixed(6) : +(x.escala * 100).toFixed(6);
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={x.signo}
          onChange={(e) => onCambio({ signo: Number(e.target.value) as 1 | -1 })}
          className={inputCls}
          aria-label="Signo"
        >
          <option value={1}>+ Suma</option>
          <option value={-1}>− Resta</option>
        </select>
        <select
          value={x.tipo}
          onChange={(e) => onTipo(e.target.value as TipoPieza)}
          className={`${inputCls} min-w-[16rem] flex-1`}
          aria-label="Pieza"
        >
          {GRUPOS_PIEZA.map((g) => (
            <optgroup key={g} label={g}>
              {CATALOGO_PIEZAS.filter((i) => i.grupo === g).map((i) => (
                <option key={i.tipo} value={i.tipo}>
                  {i.etiqueta}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {info.clase !== 'ninguno' && (
          <div className="flex items-center gap-1">
            <input
              type="number"
              step="any"
              value={valorMostrado}
              onChange={(e) => {
                const v = num(e.target.value);
                if (info.clase === 'monto') onCambio({ valor: v });
                else if (info.clase === 'pct') onCambio({ valor: v / 100 });
                else onCambio({ escala: v / 100 });
              }}
              className={`${inputCls} w-28`}
              aria-label={info.clase === 'monto' ? 'Monto' : 'Porcentaje'}
            />
            <span className="text-xs text-slate-400">{info.clase === 'monto' ? '$' : '%'}</span>
          </div>
        )}
        <div className="ml-auto flex items-center">
          <button
            type="button"
            onClick={onSubir}
            disabled={primera}
            className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
            aria-label="Subir"
          >
            <i className="ri-arrow-up-line"></i>
          </button>
          <button
            type="button"
            onClick={onBajar}
            disabled={ultima}
            className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
            aria-label="Bajar"
          >
            <i className="ri-arrow-down-line"></i>
          </button>
          <button
            type="button"
            onClick={onQuitar}
            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
            aria-label="Quitar pieza"
          >
            <i className="ri-delete-bin-line"></i>
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 pl-1 text-xs text-slate-600">
        {x.tipo === 'ritmo_dias' && (
          <>
            <label className="flex items-center gap-1">
              días:
              <select value={x.dias} onChange={(e) => onCambio({ dias: e.target.value as DiasRitmo })} className={inputCls}>
                {DIAS.map((d) => (
                  <option key={d.v} value={d.v}>
                    {d.t}
                  </option>
                ))}
              </select>
            </label>
            {x.dias !== 'restantes' && (
              <label className="flex items-center gap-1">
                días de cierre:
                <input
                  type="number"
                  min={0}
                  value={x.cierre}
                  onChange={(e) => onCambio({ cierre: num(e.target.value) })}
                  className={`${inputCls} w-16`}
                />
              </label>
            )}
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={x.conFactor} onChange={(e) => onCambio({ conFactor: e.target.checked })} />×
              el factor del mes
            </label>
          </>
        )}
        {x.tipo === 'mes_registrado' && (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={x.respaldo} onChange={(e) => onCambio({ respaldo: e.target.checked })} />
            sin movimiento en el mes, usar el promedio
          </label>
        )}
        {info.usaMeses && (x.tipo !== 'mes_registrado' || x.respaldo) && (
          <label className="flex items-center gap-1">
            meses:
            <input
              type="number"
              min={1}
              value={x.meses ?? ''}
              placeholder="los de la regla"
              onChange={(e) => onCambio({ meses: e.target.value === '' ? null : num(e.target.value) })}
              className={`${inputCls} w-32`}
            />
          </label>
        )}
        {x.tipo === 'pct_reglas' && (
          <label className="flex items-center gap-1">
            concepto:
            <select value={x.concepto} onChange={(e) => onCambio({ concepto: e.target.value })} className={inputCls}>
              <option value="">(elige)</option>
              {conceptos.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        )}
        {x.tipo === 'pct_grupo' && (
          <label className="flex items-center gap-1">
            de:
            <select value={x.total} onChange={(e) => onCambio({ total: e.target.value as TotalPL })} className={inputCls}>
              {(Object.keys(TOTALES_PL) as TotalPL[]).map((t) => (
                <option key={t} value={t}>
                  {TOTALES_PL[t]}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="text-slate-400">{info.ayuda}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Métodos que no se expresan con piezas (multiplicar, sumar o restar una base)
// ─────────────────────────────────────────────────────────────────────────────

const usaValor = (m: Metodo) => ['porcentaje', 'multiplicar', 'sumar', 'restar', 'valor_fijo'].includes(m.op);

interface EditorMetodoSimpleProps {
  metodo: Metodo;
  onChange: (m: Metodo) => void;
  onGuardar: (m: Metodo) => void;
  onCerrar: () => void;
}

function EditorMetodoSimple({ metodo, onChange, onGuardar, onCerrar }: EditorMetodoSimpleProps) {
  const pct = metodo.op === 'porcentaje';
  return (
    <Modal isOpen onClose={onCerrar} title="Editar método" size="md">
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Nombre</label>
          <input
            type="text"
            value={metodo.nombre}
            onChange={(e) => onChange({ ...metodo, nombre: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>
        <p className="text-xs text-slate-500">
          Operación <span className="font-mono">{metodo.op}</span>
          {metodo.base !== 'ninguna' ? ` sobre ${metodo.base}` : ''} · turno {metodo.orden}
        </p>
        {usaValor(metodo) && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Valor por defecto {pct ? '(%)' : '($)'}</label>
            <input
              type="number"
              step="any"
              value={metodo.valor == null ? '' : pct ? metodo.valor * 100 : metodo.valor}
              onChange={(e) => {
                const raw = e.target.value === '' ? null : Number(e.target.value);
                onChange({ ...metodo, valor: raw == null ? null : pct ? raw / 100 : raw });
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={metodo.invertir} onChange={(e) => onChange({ ...metodo, invertir: e.target.checked })} />
          Invertir el signo del resultado
        </label>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onCerrar}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onGuardar(metodo)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Guardar método
          </button>
        </div>
      </div>
    </Modal>
  );
}
