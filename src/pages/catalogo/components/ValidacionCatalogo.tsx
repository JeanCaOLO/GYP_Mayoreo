import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CatalogoItem } from '@/types';
import { Modal } from '@/components/base/Modal';
import { traerTodo } from '@/lib/traerTodo';
import {
  validarCatalogo,
  type Categoria,
  type Nombres,
  type ResultadoValidacion,
  type ResumenCategoria,
} from '@/pages/catalogo/validacionCatalogo';

/**
 * Validación de Combinadas DUPLICADAS del catálogo, por categoría (GyP y Balance).
 * Una Combinada repetida rompe la relación uno-a-muchos del modelo de Power BI.
 *
 * La Combinada se arma IGUAL que en Fabric (nombres, no ids; ver
 * `validacionCatalogo.ts`, con paridad exacta contra Gold). Este componente solo
 * carga los nombres y muestra.
 *
 * `items` es el catálogo COMPLETO que ya carga la página (paginado): la
 * validación se recalcula sola cada vez que cambia (alta, edición, importación).
 *
 * Que toda Combinada del mayor esté en el catálogo lo valida un notebook de
 * Fabric, no esta pantalla.
 */

interface Entidad {
  id: string;
  nombre: string;
}

const NOMBRE_CAT: Record<Categoria, string> = { gyp: 'GyP', balance: 'Balance' };

const ESTILO: Record<ResumenCategoria['estado'], string> = {
  verde: 'border-emerald-200 bg-emerald-50',
  rojo: 'border-red-200 bg-red-50',
};
const ICONO: Record<ResumenCategoria['estado'], string> = {
  verde: 'ri-checkbox-circle-line text-emerald-600',
  rojo: 'ri-close-circle-line text-red-600',
};

const n = (v: number) => v.toLocaleString('es-VE');

export function ValidacionCatalogo({ items, cargando }: { items: CatalogoItem[]; cargando: boolean }) {
  const [nombres, setNombres] = useState<Nombres | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [pestana, setPestana] = useState<Categoria | 'avisos'>('gyp');

  // Compañías y centros de costo con lectura PAGINADA: el contexto de
  // ubicaciones no pagina, y los centros ya son más de 400.
  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      const [companias, centros] = await Promise.all([
        traerTodo<Entidad>('companias', 'id,nombre'),
        traerTodo<Entidad>('centros_costos', 'id,nombre'),
      ]);
      setNombres({
        companias: new Map(companias.map((c) => [c.id, c.nombre])),
        centros: new Map(centros.map((c) => [c.id, c.nombre])),
      });
    } catch (e) {
      setErrorCarga(`No se pudo validar el catálogo (compañías y centros de costo): ${(e as Error).message}`);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const resultado: ResultadoValidacion | null = useMemo(() => {
    if (!nombres || cargando) return null;
    return validarCatalogo(items, nombres);
  }, [items, nombres, cargando]);

  const exportar = async () => {
    if (!resultado) return;
    const xlsx = await import('xlsx');
    const wb = xlsx.utils.book_new();
    const hoja = (nombre: string, filas: (string | number | null)[][], cabecera: string[]) => {
      const ws = xlsx.utils.aoa_to_sheet([cabecera, ...filas]);
      ws['!cols'] = cabecera.map(() => ({ wch: 24 }));
      xlsx.utils.book_append_sheet(wb, ws, nombre);
    };
    for (const cat of ['gyp', 'balance'] as Categoria[]) {
      hoja(
        `Duplicadas ${NOMBRE_CAT[cat]}`,
        resultado.duplicadas
          .filter((d) => d.categoria === cat)
          .flatMap((d) => d.filas.map((f) => [d.combinada, f.cuenta, f.id, f.activa ? 'SI' : 'NO'])),
        ['Combinada', 'Cuenta', 'Id', 'Activa'],
      );
    }
    hoja(
      'Avisos',
      [...resultado.sinLlave, ...resultado.incoherentes].map((a) => [a.cuenta, a.id, a.motivo]),
      ['Cuenta', 'Id', 'Motivo'],
    );
    const out = xlsx.write(wb, { bookType: 'xlsx', type: 'array' });
    const url = URL.createObjectURL(
      new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `Validacion_Catalogo_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (errorCarga) {
    return <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorCarga}</div>;
  }
  if (!resultado) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-500">
        <i className="ri-loader-4-line mr-1 animate-spin" /> Validando Combinadas del catálogo…
      </div>
    );
  }

  const avisos = resultado.sinLlave.length + resultado.incoherentes.length;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {(['gyp', 'balance'] as Categoria[]).map((cat) => {
          const r = resultado.porCategoria[cat];
          return (
            <div key={cat} className={`rounded-xl border p-3 ${ESTILO[r.estado]}`}>
              <div className="mb-1 flex items-center gap-2">
                <i className={`${ICONO[r.estado]} text-lg`} />
                <span className="font-semibold text-slate-900">{NOMBRE_CAT[cat]}</span>
              </div>
              <p className="text-sm text-slate-700">
                {r.duplicadas > 0 ? (
                  <b className="text-red-700">
                    {n(r.duplicadas)} Combinada(s) duplicada(s): rompen la relación del reporte
                  </b>
                ) : (
                  <>{n(r.unicas)} Combinadas en el catálogo, ninguna duplicada</>
                )}
              </p>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>
          Combinada armada igual que en Fabric (cuenta · centro de costo · empresa).
          {avisos > 0 && <b className="ml-1 text-amber-700">{n(avisos)} aviso(s).</b>}
        </span>
        <button type="button" onClick={() => setAbierto(true)} className="font-semibold text-sky-700 hover:underline">
          Ver detalle
        </button>
        <button type="button" onClick={exportar} className="font-semibold text-emerald-700 hover:underline">
          Exportar a Excel
        </button>
        <button type="button" onClick={cargar} className="font-semibold text-slate-600 hover:underline">
          Volver a validar
        </button>
      </div>

      <Modal isOpen={abierto} onClose={() => setAbierto(false)} title="Validación de Combinadas" size="xl">
        <div className="mb-3 flex gap-1 border-b border-slate-200">
          {(['gyp', 'balance', 'avisos'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPestana(p)}
              className={`px-3 py-1.5 text-sm font-semibold ${pestana === p ? 'border-b-2 border-sky-600 text-sky-700' : 'text-slate-500'}`}
            >
              {p === 'avisos' ? `Avisos (${avisos})` : NOMBRE_CAT[p]}
            </button>
          ))}
        </div>
        <div className="max-h-[60vh] space-y-4 overflow-auto text-sm">
          {pestana === 'avisos' ? (
            <Tabla
              titulo="Filas que no llegan al reporte o con categoría contradictoria"
              vacio="Sin avisos."
              cabecera={['Cuenta', 'Id', 'Motivo']}
              filas={[...resultado.sinLlave, ...resultado.incoherentes].map((a) => [a.cuenta, a.id, a.motivo])}
            />
          ) : (
            <Tabla
              titulo="Combinadas duplicadas (rompen la relación del modelo)"
              vacio="Ninguna duplicada."
              cabecera={['Combinada', 'Cuenta', 'Id', 'Activa']}
              filas={resultado.duplicadas
                .filter((d) => d.categoria === pestana)
                .flatMap((d) => d.filas.map((f) => [d.combinada, f.cuenta, f.id, f.activa ? 'Sí' : 'No']))}
            />
          )}
        </div>
      </Modal>
    </div>
  );
}

/** Tabla simple; muestra las primeras 500 filas (el Excel trae todas). */
function Tabla({ titulo, vacio, cabecera, filas }: { titulo: string; vacio: string; cabecera: string[]; filas: string[][] }) {
  const MAX = 500;
  return (
    <div>
      <h4 className="mb-1 font-semibold text-slate-800">
        {titulo} <span className="font-normal text-slate-500">({filas.length.toLocaleString('es-VE')})</span>
      </h4>
      {filas.length === 0 ? (
        <p className="text-slate-500">{vacio}</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 text-left text-slate-600">
              {cabecera.map((c) => (
                <th key={c} className="px-2 py-1 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.slice(0, MAX).map((f, i) => (
              <tr key={i} className="border-t border-slate-100">
                {f.map((v, j) => (
                  <td key={j} className="px-2 py-1 font-mono">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {filas.length > MAX && (
        <p className="mt-1 text-slate-500">Se muestran {MAX} de {filas.length.toLocaleString('es-VE')}; el Excel trae todas.</p>
      )}
    </div>
  );
}

export default ValidacionCatalogo;
