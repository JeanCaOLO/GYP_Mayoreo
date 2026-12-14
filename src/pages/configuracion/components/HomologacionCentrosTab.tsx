import { useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';
import { useUbicaciones } from '@/contexts/UbicacionesContext';
import { usePermissions } from '@/hooks/usePermissions';
import { Modal } from '@/components/base/Modal';
import { ConfirmModal } from '@/components/base/ConfirmModal';
import { ProgressModal } from '@/components/base/ProgressModal';
import type { HomologacionCC } from '@/types';
import {
  NO_DEFINIDO,
  leerFilasHomologacion,
  llaveHomologacion,
  normalizarDescripcion,
  type FilaHomologacion,
} from '@/pages/configuracion/homologacion';

/**
 * Departamento y descripción de cada centro de costo POR compañía.
 *
 * Se edita aquí y el Catálogo lo muestra al instante (lo lee por
 * centro_costo_id + compania_id). Nunca toca `centros_costos.nombre`, que
 * forma la llave Combinada.
 */

interface Form {
  compania_id: string;
  /** Código del centro (no el id): un código repetido se homologa en todos sus ids. */
  codigo: string;
  departamento: string;
  descripcion: string;
}

const formVacio: Form = { compania_id: '', codigo: '', departamento: '', descripcion: '' };
const LOTE = 200;

export default function HomologacionCentrosTab() {
  const { addToast } = useToast();
  const { companias, centrosCostos, homologaciones, homologacionMap, homologacionDisponible, loading, setHomologaciones, refetch } = useUbicaciones();
  // La política de la base solo exige sesión: el permiso de edición lo pone la pantalla,
  // igual que en el Catálogo.
  const { canEdit } = usePermissions();

  const [filtroCompania, setFiltroCompania] = useState('');
  const [filtroDepto, setFiltroDepto] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [soloNoDefinido, setSoloNoDefinido] = useState(false);

  const [modalAbierto, setModalAbierto] = useState(false);
  const [editando, setEditando] = useState<HomologacionCC | null>(null);
  const [form, setForm] = useState<Form>(formVacio);
  const [guardando, setGuardando] = useState(false);

  const [progreso, setProgreso] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<{ filas: FilaHomologacion[]; errores: string[]; omitidas: number } | null>(null);
  const archivoRef = useRef<HTMLInputElement>(null);

  const ciaNombre = useMemo(() => new Map(companias.map((c) => [c.id, c.nombre])), [companias]);
  const centroPorId = useMemo(() => new Map(centrosCostos.map((c) => [c.id, c])), [centrosCostos]);
  // Un código puede estar repetido en centros_costos (QA: 99.01.094.86). Como en la
  // carga inicial y en la importación, la homologación se da a TODOS los ids de ese código.
  const idsPorCodigo = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const c of centrosCostos) {
      const k = c.codigo.trim().toUpperCase();
      m.set(k, [...(m.get(k) ?? []), c.id]);
    }
    return m;
  }, [centrosCostos]);
  const codigos = useMemo(() => [...idsPorCodigo.keys()].sort((a, b) => a.localeCompare(b)), [idsPorCodigo]);
  const codigoDe = (centroId: string) => centroPorId.get(centroId)?.codigo.trim().toUpperCase() ?? '';
  const departamentos = useMemo(
    () => [...new Set(homologaciones.map((h) => h.departamento))].sort((a, b) => a.localeCompare(b, 'es')),
    [homologaciones],
  );

  const filas = useMemo(() => {
    const t = busqueda.trim().toLowerCase();
    return homologaciones
      .filter((h) => !filtroCompania || h.compania_id === filtroCompania)
      .filter((h) => !filtroDepto || h.departamento === filtroDepto)
      .filter((h) => !soloNoDefinido || h.departamento === NO_DEFINIDO)
      .filter((h) => {
        if (!t) return true;
        const cc = centroPorId.get(h.centro_costo_id);
        return [cc?.codigo, h.descripcion, h.departamento].some((v) => (v ?? '').toLowerCase().includes(t));
      })
      .sort((a, b) =>
        (ciaNombre.get(a.compania_id) ?? '').localeCompare(ciaNombre.get(b.compania_id) ?? '')
        || (centroPorId.get(a.centro_costo_id)?.codigo ?? '').localeCompare(centroPorId.get(b.centro_costo_id)?.codigo ?? ''));
  }, [homologaciones, filtroCompania, filtroDepto, soloNoDefinido, busqueda, centroPorId, ciaNombre]);

  const noDefinidos = useMemo(() => homologaciones.filter((h) => h.departamento === NO_DEFINIDO).length, [homologaciones]);

  // --- Alta / edición ---
  const abrirNueva = () => { setEditando(null); setForm({ ...formVacio, compania_id: filtroCompania }); setModalAbierto(true); };
  const abrirEditar = (h: HomologacionCC) => {
    setEditando(h);
    setForm({ compania_id: h.compania_id, codigo: codigoDe(h.centro_costo_id), departamento: h.departamento, descripcion: h.descripcion ?? '' });
    setModalAbierto(true);
  };

  // El código se quita también aquí (como al importar): si alguien pega
  // "01.01.080.01 Administración", se guarda "Administración".
  const descripcionFinal = normalizarDescripcion(form.descripcion, form.codigo);

  const guardar = async () => {
    const departamento = form.departamento.trim();
    if (!form.compania_id || !form.codigo || !departamento) {
      addToast('error', 'Compañía, centro de costo y departamento son obligatorios');
      return;
    }
    const ids = editando ? [editando.centro_costo_id] : (idsPorCodigo.get(form.codigo) ?? []);
    if (!editando && ids.some((id) => homologacionMap.has(llaveHomologacion(id, form.compania_id)))) {
      addToast('error', 'Ese centro ya tiene homologación para esa compañía: edítala en la lista.');
      return;
    }
    setGuardando(true);
    const payload = { departamento, descripcion: descripcionFinal || null, updated_at: new Date().toISOString() };
    // `.select()` para saber si la fila se escribió de verdad: si una política
    // de la base lo impide, Supabase no devuelve error, solo cero filas.
    // Al editar se actualizan todas las filas de ese código y compañía (código repetido).
    const res = editando
      ? await supabase.from('centro_costo_homologacion').update(payload)
        .eq('compania_id', editando.compania_id)
        .in('centro_costo_id', idsPorCodigo.get(codigoDe(editando.centro_costo_id)) ?? [editando.centro_costo_id])
        .select('*')
      : await supabase.from('centro_costo_homologacion')
        .insert(ids.map((id) => ({ ...payload, compania_id: form.compania_id, centro_costo_id: id }))).select('*');
    setGuardando(false);
    if (res.error || !res.data || res.data.length === 0) {
      addToast('error', res.error
        ? (res.error.code === '23505' ? 'Ese centro ya tiene homologación para esa compañía.' : `Error al guardar: ${res.error.message}`)
        : 'La base no guardó el cambio (revisá permisos).');
      return;
    }
    const nuevas = new Map((res.data as HomologacionCC[]).map((f) => [f.id, f]));
    setHomologaciones((prev) => (editando
      ? prev.map((h) => nuevas.get(h.id) ?? h)
      : [...prev, ...nuevas.values()]));
    addToast('success', editando ? 'Homologación actualizada: el catálogo ya la muestra' : 'Homologación creada');
    setModalAbierto(false);
  };

  // --- Plantilla / exportación (el mismo archivo sirve para volver a importar) ---
  const exportar = async () => {
    try {
      const xlsx = await import('xlsx');
      const filasXls = filas.map((h) => [
        h.departamento,
        ciaNombre.get(h.compania_id) ?? '',
        centroPorId.get(h.centro_costo_id)?.codigo ?? '',
        h.descripcion ?? '',
      ]);
      const ws = xlsx.utils.aoa_to_sheet([['Departamento', 'Empresa', 'Código', 'Descripción'], ...filasXls]);
      ws['!cols'] = [{ wch: 30 }, { wch: 22 }, { wch: 18 }, { wch: 48 }];
      const instrucciones = xlsx.utils.aoa_to_sheet([
        ['Columna', 'Cómo llenarla'],
        ['Departamento', 'Obligatoria. Ej.: 080 — Administración. Use «No definido» si aún no se sabe.'],
        ['Empresa', 'Obligatoria. Nombre o código de la compañía, como aparece en Configuración.'],
        ['Código', 'Obligatoria. Código del centro de costo; debe existir en la pestaña Centros de Costo.'],
        ['Descripción', 'Opcional. Se guarda en tipo título y sin el código del inicio.'],
        ['Importar', 'Crea o reemplaza la homologación de cada (empresa, código). No modifica el centro de costo ni el catálogo.'],
      ]);
      instrucciones['!cols'] = [{ wch: 16 }, { wch: 100 }];
      const wb = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(wb, ws, 'Homologacion');
      xlsx.utils.book_append_sheet(wb, instrucciones, 'Instrucciones');
      const wbout = xlsx.write(wb, { bookType: 'xlsx', type: 'array' });
      const url = URL.createObjectURL(new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `Homologacion_Centros_Costo_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      addToast('error', 'Error al exportar: ' + (err as Error).message);
    }
  };

  // --- Importación: lee, muestra el resumen y solo escribe si se confirma ---
  const leerArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setProgreso('Leyendo archivo...');
    try {
      const xlsx = await import('xlsx');
      const wb = xlsx.read(await file.arrayBuffer(), { type: 'array' });
      const matriz = xlsx.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }) as unknown[][];
      const r = leerFilasHomologacion(matriz, companias, centrosCostos);
      if (r.filas.length === 0) {
        addToast('error', r.errores.slice(0, 3).join(' · ') || 'No hay filas para importar.');
      } else {
        setPendiente(r);
      }
    } catch (err) {
      addToast('error', 'Error al leer el archivo: ' + (err as Error).message);
    } finally {
      setProgreso(null);
      input.value = '';
    }
  };

  const aplicarImportacion = async () => {
    if (!pendiente) return;
    const { filas: aEscribir } = pendiente;
    setPendiente(null);
    const ahora = new Date().toISOString();
    let escritas = 0;
    const fallos: string[] = [];
    for (let i = 0; i < aEscribir.length; i += LOTE) {
      const lote = aEscribir.slice(i, i + LOTE).map((f) => ({ ...f, updated_at: ahora }));
      setProgreso(`Guardando ${Math.min(i + lote.length, aEscribir.length)} de ${aEscribir.length}...`);
      const { data, error } = await supabase
        .from('centro_costo_homologacion')
        .upsert(lote, { onConflict: 'centro_costo_id,compania_id' })
        .select('id');
      if (error) fallos.push(error.message);
      else escritas += data?.length ?? 0;
    }
    setProgreso(null);
    await refetch();
    if (fallos.length > 0) addToast('error', `${escritas} guardadas; falló: ${fallos[0]}`);
    else if (escritas < aEscribir.length) addToast('warning', `Solo se guardaron ${escritas} de ${aEscribir.length} (revisá permisos).`);
    else addToast('success', `${escritas} homologaciones guardadas`);
  };

  const sel = 'rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-emerald-500';

  return (
    <div className="rounded-xl bg-white border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Homologación por empresa</h3>
          <p className="text-xs text-slate-500">
            {homologaciones.length} registros · {noDefinidos} «{NO_DEFINIDO}». Departamento y descripción de cada centro para cada compañía; el catálogo los muestra por cuenta.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input ref={archivoRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={leerArchivo} />
          <button onClick={exportar} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap">
            <i className="ri-download-line text-sm"></i> Exportar / Plantilla
          </button>
          {canEdit && homologacionDisponible && (
            <>
              <button onClick={() => archivoRef.current?.click()} disabled={progreso !== null} className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap">
                <i className="ri-upload-line text-sm"></i> Importar
              </button>
              <button onClick={abrirNueva} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 whitespace-nowrap">
                <i className="ri-add-line text-sm"></i> Agregar
              </button>
            </>
          )}
        </div>
      </div>

      {!loading && !homologacionDisponible && (
        <div className="mx-4 mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-700">
          No se pudo leer la homologación (la tabla aún no existe en esta base o no hay conexión). El catálogo sigue funcionando, sin departamento.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-100">
        <select value={filtroCompania} onChange={(e) => setFiltroCompania(e.target.value)} className={sel}>
          <option value="">Todas las compañías</option>
          {companias.map((c) => (<option key={c.id} value={c.id}>{c.nombre}</option>))}
        </select>
        <select value={filtroDepto} onChange={(e) => setFiltroDepto(e.target.value)} className={sel}>
          <option value="">Todos los departamentos</option>
          {departamentos.map((d) => (<option key={d} value={d}>{d}</option>))}
        </select>
        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar código o descripción..." className={`${sel} min-w-[220px]`} />
        <label className="flex items-center gap-1.5 text-xs text-slate-600 select-none">
          <input type="checkbox" checked={soloNoDefinido} onChange={(e) => setSoloNoDefinido(e.target.checked)} className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600" />
          Solo «{NO_DEFINIDO}»
        </label>
        <span className="text-xs text-slate-400 ml-auto">{filas.length} mostrados</span>
      </div>

      <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-slate-100 text-left text-slate-500">
              <th className="py-2.5 px-4 font-medium text-xs">Compañía</th>
              <th className="py-2.5 px-4 font-medium text-xs">Código</th>
              <th className="py-2.5 px-4 font-medium text-xs">Departamento</th>
              <th className="py-2.5 px-4 font-medium text-xs">Descripción</th>
              <th className="py-2.5 px-2 font-medium text-xs text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="py-6 text-center text-slate-400 text-xs">Cargando...</td></tr>
            ) : filas.length === 0 ? (
              <tr><td colSpan={5} className="py-6 text-center text-slate-400 text-xs">
                {homologaciones.length === 0 ? 'No hay homologaciones cargadas.' : 'Ningún registro coincide con los filtros.'}
              </td></tr>
            ) : (
              filas.map((h) => (
                <tr key={h.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                  <td className="py-2 px-4 text-xs text-slate-600">{ciaNombre.get(h.compania_id) ?? '—'}</td>
                  <td className="py-2 px-4"><span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700 font-mono">{centroPorId.get(h.centro_costo_id)?.codigo ?? '—'}</span></td>
                  <td className={`py-2 px-4 text-xs ${h.departamento === NO_DEFINIDO ? 'text-slate-400 italic' : 'text-slate-700'}`}>{h.departamento}</td>
                  <td className="py-2 px-4 text-xs font-medium text-slate-900">{h.descripcion ?? <span className="text-slate-400">—</span>}</td>
                  <td className="py-2 px-2 text-right">
                    {canEdit && (
                      <button onClick={() => abrirEditar(h)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" title="Editar"><i className="ri-pencil-line text-sm"></i></button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ProgressModal isOpen={progreso !== null} title="Homologación de centros de costo" message={progreso || ''} />

      <ConfirmModal
        isOpen={!!pendiente}
        onClose={() => setPendiente(null)}
        onConfirm={aplicarImportacion}
        title="Importar homologación"
        message={pendiente
          ? `Se crearán o reemplazarán ${pendiente.filas.length} homologaciones.`
            + (pendiente.omitidas ? ` ${pendiente.omitidas} filas de OLO se omiten.` : '')
            + (pendiente.errores.length
              ? ` ${pendiente.errores.length} filas no se cargarán: ${pendiente.errores.slice(0, 5).join(' · ')}${pendiente.errores.length > 5 ? ' …' : ''}`
              : '')
          : ''}
        confirmText="Importar"
        variant="warning"
      />

      <Modal isOpen={modalAbierto} onClose={() => setModalAbierto(false)} title={editando ? 'Editar homologación' : 'Nueva homologación'} size="sm">
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-slate-500 mb-1">Compañía</label>
            <select value={form.compania_id} disabled={!!editando} onChange={(e) => setForm((f) => ({ ...f, compania_id: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:opacity-60">
              <option value="" disabled>Seleccionar compañía...</option>
              {companias.map((c) => (<option key={c.id} value={c.id}>{c.nombre}</option>))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-slate-500 mb-1">Centro de costo</label>
            <select value={form.codigo} disabled={!!editando} onChange={(e) => setForm((f) => ({ ...f, codigo: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-emerald-500 disabled:opacity-60">
              <option value="" disabled>Seleccionar centro...</option>
              {codigos.map((codigo) => {
                const ya = !!form.compania_id && (idsPorCodigo.get(codigo) ?? []).some((id) => homologacionMap.has(llaveHomologacion(id, form.compania_id)));
                return (<option key={codigo} value={codigo} disabled={!editando && ya}>{codigo}{!editando && ya ? ' (ya homologado)' : ''}</option>);
              })}
            </select>
          </div>
          <div>
            <label className="block text-sm text-slate-500 mb-1">Departamento</label>
            <input list="homologacion-departamentos" value={form.departamento} onChange={(e) => setForm((f) => ({ ...f, departamento: e.target.value }))} placeholder="080 — Administración" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-emerald-500" />
            <datalist id="homologacion-departamentos">
              {departamentos.map((d) => (<option key={d} value={d} />))}
            </datalist>
          </div>
          <div>
            <label className="block text-sm text-slate-500 mb-1">Descripción</label>
            <input value={form.descripcion} onChange={(e) => setForm((f) => ({ ...f, descripcion: e.target.value }))} placeholder="Administración General" className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-emerald-500" />
            {form.descripcion.trim() && descripcionFinal !== form.descripcion.trim() && (
              <p className="text-xs text-slate-500 mt-1">Se guardará como: <strong className="text-slate-700">{descripcionFinal}</strong></p>
            )}
          </div>
          <p className="text-xs text-slate-400">No cambia el código ni el nombre del centro de costo, así que no afecta la llave del catálogo.</p>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setModalAbierto(false)} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 whitespace-nowrap">Cancelar</button>
            <button onClick={guardar} disabled={guardando} className="rounded-lg px-4 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap">{guardando ? 'Guardando...' : editando ? 'Actualizar' : 'Crear'}</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
