-- ============================================================================
-- Reglas condicionales: «si pasa X, regla 1; si no, regla 2»
-- ----------------------------------------------------------------------------
-- Una regla puede decidir entre dos formas de estimar según un monto: lo que
-- trae la cuenta al corte (acumulado), o lo que da la regla 1 en el proyectado
-- o en el causado. La regla 1 es la regla tal cual (metodo, valor, n, causado);
-- la regla 2 viaja dentro de `condicion.sino`.
--
-- Forma del jsonb (la valida `normalizarCondicion` en condicion.ts):
--   {
--     "sujeto":   "acumulado" | "proyectado" | "causado",
--     "operador": ">" | ">=" | "<" | "<=" | "=" | "!=" | "entre" | "fuera",
--     "valor":    1000,
--     "valor2":   null,            -- solo entre / fuera
--     "absoluto": false,           -- compara sin signo
--     "ademas": [                  -- opcional (26-nov): reglas 2…N−1, en orden
--       { "sujeto": "acumulado", "operador": "<", "valor": 500, "valor2": null,
--         "absoluto": false, "regla": { "metodo": "m_promedio", "valor": null, "n": 6 } }
--     ],
--     "sino": { "metodo": "m_fijo", "valor": 5000, "n": null, "causado": "calendario" }
--   }
--
-- Cascada: si se cumple la condición de la raíz, regla 1 (la regla tal cual);
-- si no, la primera de `ademas` que se cumpla; si no se cumple ninguna, `sino`.
-- Sin `ademas` es la forma original de dos ramas; las dos se leen igual.
--
-- NULL = la regla no es condicional, que es lo que quedan las reglas existentes.
--
-- Por qué jsonb y no columnas sueltas: la condición y su regla 2 se leen y se
-- escriben siempre juntas, y así la regla 2 puede ganar campos sin otra
-- migración. La validez la garantiza el aplicativo; el `check` de abajo solo
-- impide lo grosero (un texto o un número suelto en vez de un objeto).
--
-- `sino.metodo` NO lleva clave foránea (jsonb no la admite). El aplicativo sube
-- el método a `proyeccion_metodo` antes de guardar la regla, igual que con
-- `metodo`.
--
-- IDEMPOTENTE: se puede correr dos veces.
-- ============================================================================

alter table public.proyeccion_regla
  add column if not exists condicion jsonb;

alter table public.proyeccion_regla
  drop constraint if exists proyeccion_regla_condicion_objeto;
alter table public.proyeccion_regla
  add constraint proyeccion_regla_condicion_objeto
  check (condicion is null or (jsonb_typeof(condicion) = 'object' and condicion ? 'sino'));

comment on column public.proyeccion_regla.condicion is
  'Regla condicional en cascada: si se cumple, la regla tal cual (1); si no, la primera de condicion.ademas que se cumpla (2…N-1); si no, condicion.sino (N). NULL = no es condicional.';

-- ----------------------------------------------------------------------------
-- clonar_reglas: que el mes nuevo arrastre también la condición.
-- Es la misma función de 20261030150000_clonar_reglas.sql con UNA columna más
-- (`condicion`) en el insert y en el select. Sin esto, al preparar un mes nuevo
-- las reglas condicionales volverían a ser simples sin ningún aviso.
-- ----------------------------------------------------------------------------
create or replace function clonar_reglas(
  p_origen  text,
  p_destino text,
  p_autor   text default 'clonar_reglas'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origen_total   integer;
  v_destino_antes  integer;
  v_copiadas       integer;
begin
  if p_origen is null or p_destino is null then
    raise exception 'clonar_reglas: hacen falta el periodo origen y el destino';
  end if;
  if p_origen = p_destino then
    raise exception 'clonar_reglas: origen y destino son el mismo periodo (%)', p_origen;
  end if;

  select count(*) into v_origen_total
    from proyeccion_regla
   where periodo = p_origen and not coalesce(eliminada, false);

  if v_origen_total = 0 then
    raise exception 'clonar_reglas: el periodo origen % no tiene ninguna regla viva', p_origen;
  end if;

  select count(*) into v_destino_antes
    from proyeccion_regla where periodo = p_destino;

  insert into proyeccion_regla (
    periodo, empresa, concepto, grupo_pl, combinada, centro_costo,
    cuenta_contable, pais, metodo, valor, meses_promedio, activa,
    nombre, detalle, causado, escenarios, nivel, n, destino, formula_id,
    condicion,
    eliminada, rev, actualizado, actualizado_por
  )
  select
    p_destino, empresa, concepto, grupo_pl, combinada, centro_costo,
    cuenta_contable, pais, metodo, valor, meses_promedio, activa,
    nombre, detalle, causado, escenarios, nivel, n, destino, formula_id,
    condicion,
    false, 0, now(), p_autor
  from proyeccion_regla
  where periodo = p_origen and not coalesce(eliminada, false)
  on conflict (periodo, empresa, combinada) do nothing;

  get diagnostics v_copiadas = row_count;

  return jsonb_build_object(
    'origen',          p_origen,
    'destino',         p_destino,
    'origen_total',    v_origen_total,
    'destino_antes',   v_destino_antes,
    'copiadas',        v_copiadas,
    'ya_existian',     v_origen_total - v_copiadas
  );
end;
$$;

-- Comprobación:
--   select column_name, data_type from information_schema.columns
--    where table_name = 'proyeccion_regla' and column_name = 'condicion';
--   -- una fila, jsonb
--
--   select count(*) filter (where condicion is not null) as condicionales,
--          count(*) as total
--     from proyeccion_regla;
--   -- 0 condicionales hasta que alguien arme una en el aplicativo
