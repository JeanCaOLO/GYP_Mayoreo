import { supabase } from '@/lib/supabase';

/** Filas por página de PostgREST: su tope por defecto, que corta EN SILENCIO. */
export const TAM_PAGINA_BD = 1000;

/**
 * Lee una tabla completa paginando con `.range()`. El catálogo ya pasa de
 * 8.800 filas: un `.limit()` fijo o el tope de filas de la API lo cortan en
 * silencio. Siempre ordena también por `id` para que las páginas no se
 * solapen (la cuenta se repite por compañía y centro de costo).
 *
 * Movida sin cambios desde `pages/catalogo/page.tsx` para reutilizarla (la usan
 * la página del catálogo y su validación de Combinadas).
 */
export async function traerTodo<T>(tabla: string, columnas: string, orden: string[] = []): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA_BD) {
    let q = supabase.from(tabla).select(columnas);
    for (const o of [...orden, 'id']) q = q.order(o, { ascending: true });
    const { data, error } = await q.range(desde, desde + TAM_PAGINA_BD - 1);
    if (error) throw error;
    const pagina = (data ?? []) as T[];
    out.push(...pagina);
    if (pagina.length < TAM_PAGINA_BD) break;
  }
  return out;
}
