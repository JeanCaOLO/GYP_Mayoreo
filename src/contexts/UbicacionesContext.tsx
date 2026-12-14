import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { supabase } from '@/lib/supabase';
import { traerTodo } from '@/lib/traerTodo';
import { mapaHomologacion } from '@/pages/configuracion/homologacion';
import type { Pais, CentroCosto, Organizacion, Compania, HomologacionCC } from '@/types';

interface UbicacionesData {
  organizaciones: Organizacion[];
  paises: Pais[];
  companias: Compania[];
  centrosCostos: CentroCosto[];
  /** Departamento y descripción de cada centro POR compañía. Vacío si la tabla aún no existe. */
  homologaciones: HomologacionCC[];
  organizacionesMap: Map<string, string>;
  paisesMap: Map<string, string>;
  companiasMap: Map<string, string>;
  centrosCostosMap: Map<string, string>;
  /** Llave `centro_costo_id|compania_id` → homologación (ver llaveHomologacion). */
  homologacionMap: Map<string, HomologacionCC>;
  /**
   * false si la tabla no se pudo leer (no existe aún, red, permisos). Entonces
   * las pantallas NO deben decir "No definido": no lo saben.
   */
  homologacionDisponible: boolean;
  loading: boolean;
  refetch: () => Promise<void>;
  setOrganizaciones: Dispatch<SetStateAction<Organizacion[]>>;
  setPaises: Dispatch<SetStateAction<Pais[]>>;
  setCompanias: Dispatch<SetStateAction<Compania[]>>;
  setCentrosCostos: Dispatch<SetStateAction<CentroCosto[]>>;
  setHomologaciones: Dispatch<SetStateAction<HomologacionCC[]>>;
}

/**
 * Homologaciones, tolerando que la tabla todavía no exista (productivo entre la
 * publicación del front y la migración): el aplicativo sigue funcionando y el
 * catálogo simplemente no muestra departamento.
 *
 * null = no se pudo leer. Es distinto de [] (tabla vacía): con null se
 * conserva lo que ya estaba en pantalla y no se inventa "No definido".
 */
async function traerHomologaciones(): Promise<HomologacionCC[] | null> {
  try {
    return await traerTodo<HomologacionCC>(
      'centro_costo_homologacion',
      'id,centro_costo_id,compania_id,departamento,descripcion,updated_at',
    );
  } catch (err) {
    console.warn('centro_costo_homologacion no disponible:', (err as Error).message);
    return null;
  }
}

const UbicacionesContext = createContext<UbicacionesData | null>(null);

export function UbicacionesProvider({ children }: { children: ReactNode }) {
  const [organizaciones, setOrganizaciones] = useState<Organizacion[]>([]);
  const [paises, setPaises] = useState<Pais[]>([]);
  const [companias, setCompanias] = useState<Compania[]>([]);
  const [centrosCostos, setCentrosCostos] = useState<CentroCosto[]>([]);
  const [homologaciones, setHomologaciones] = useState<HomologacionCC[]>([]);
  const [homologacionDisponible, setHomologacionDisponible] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      // Centros y homologaciones paginados: PostgREST corta en 1.000 filas EN SILENCIO.
      const [orgRes, paisesRes, compRes, centrosRes, homs] = await Promise.all([
        supabase.from('organizaciones').select('*').order('nombre'),
        supabase.from('paises').select('*').order('nombre'),
        supabase.from('companias').select('*').order('nombre'),
        traerTodo<CentroCosto>('centros_costos', '*', ['nombre'])
          .then((data) => ({ data, error: null as Error | null }))
          .catch((error: Error) => ({ data: null, error })),
        traerHomologaciones(),
      ]);

      if (orgRes.error) console.error('organizaciones error:', orgRes.error.message);
      if (paisesRes.error) console.error('paises error:', paisesRes.error.message);
      if (compRes.error) console.error('companias error:', compRes.error.message);
      if (centrosRes.error) console.error('centros_costos error:', centrosRes.error.message);

      if (orgRes.data) setOrganizaciones(orgRes.data as Organizacion[]);
      if (paisesRes.data) setPaises(paisesRes.data as Pais[]);
      if (compRes.data) setCompanias(compRes.data as Compania[]);
      if (centrosRes.data) setCentrosCostos(centrosRes.data);
      // Un fallo NO borra lo que ya se había leído (p. ej. un refetch al renovar
      // la sesión); solo la primera lectura fallida deja la homologación "no disponible".
      if (homs) {
        setHomologaciones(homs);
        setHomologacionDisponible(true);
      }

      console.log('Ubicaciones cargadas:', {
        organizaciones: orgRes.data?.length ?? 0,
        paises: paisesRes.data?.length ?? 0,
        companias: compRes.data?.length ?? 0,
        centros_costos: centrosRes.data?.length ?? 0,
        homologaciones: homs ? homs.length : 'no disponible',
      });
    } catch (err) {
      console.error('Error fetching ubicaciones:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch inicial — espera a que haya sesión activa
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      // Esperar sesión activa antes de cargar
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || cancelled) return;
      fetchData();
    };

    init();

    // También refetch cuando cambie el estado de auth (login/logout)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && !cancelled) {
        fetchData();
      } else if (!session) {
        setOrganizaciones([]);
        setPaises([]);
        setCompanias([]);
        setCentrosCostos([]);
        setHomologaciones([]);
        setHomologacionDisponible(false);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [fetchData]);

  const organizacionesMap = useMemo(() => {
    const map = new Map<string, string>();
    organizaciones.forEach((o) => map.set(o.id, o.nombre));
    return map;
  }, [organizaciones]);

  const paisesMap = useMemo(() => {
    const map = new Map<string, string>();
    paises.forEach((p) => map.set(p.id, p.nombre));
    return map;
  }, [paises]);

  const companiasMap = useMemo(() => {
    const map = new Map<string, string>();
    companias.forEach((c) => map.set(c.id, c.nombre));
    return map;
  }, [companias]);

  const centrosCostosMap = useMemo(() => {
    const map = new Map<string, string>();
    centrosCostos.forEach((c) => map.set(c.id, c.nombre));
    return map;
  }, [centrosCostos]);

  const homologacionMap = useMemo(() => mapaHomologacion(homologaciones), [homologaciones]);

  const value = useMemo<UbicacionesData>(() => ({
    organizaciones,
    paises,
    companias,
    centrosCostos,
    homologaciones,
    organizacionesMap,
    paisesMap,
    companiasMap,
    centrosCostosMap,
    homologacionMap,
    homologacionDisponible,
    loading,
    refetch: fetchData,
    setOrganizaciones,
    setPaises,
    setCompanias,
    setCentrosCostos,
    setHomologaciones,
  }), [organizaciones, paises, companias, centrosCostos, homologaciones, organizacionesMap, paisesMap, companiasMap, centrosCostosMap, homologacionMap, homologacionDisponible, loading, fetchData]);

  return (
    <UbicacionesContext.Provider value={value}>
      {children}
    </UbicacionesContext.Provider>
  );
}

export function useUbicaciones(): UbicacionesData {
  const ctx = useContext(UbicacionesContext);
  if (!ctx) throw new Error('useUbicaciones must be used within UbicacionesProvider');
  return ctx;
}