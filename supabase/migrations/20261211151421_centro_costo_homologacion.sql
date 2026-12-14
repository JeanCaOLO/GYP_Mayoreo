-- Migración 20261211151421_centro_costo_homologacion
-- Tabla de homologación: departamento y descripción de cada centro de costo POR compañía
-- (Excel Homologacion_Departamentos_Centros_Costo). No toca centros_costos ni catalogo_gyp,
-- y no forma parte de la llave Combinada.
-- Paquete completo (carga inicial, rollback, verificación, nota para Jean):
--   supabase/paquetes/20261211151421_centro_costo_homologacion/
begin;

create table if not exists public.centro_costo_homologacion (
  id              uuid primary key default gen_random_uuid(),
  centro_costo_id uuid not null references public.centros_costos(id) on delete cascade,
  compania_id     uuid not null references public.companias(id)      on delete cascade,
  departamento    text not null,
  descripcion     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint centro_costo_homologacion_centro_compania_uk unique (centro_costo_id, compania_id)
);
create index if not exists centro_costo_homologacion_compania_idx
  on public.centro_costo_homologacion (compania_id);

comment on table public.centro_costo_homologacion is
  'Departamento y descripción del centro de costo por compañía (Excel Homologacion_Departamentos_Centros_Costo). No forma parte de la llave Combinada.';
comment on column public.centro_costo_homologacion.departamento is
  'Ej.: 080 — Administración. "No definido" si no se ha homologado.';
comment on column public.centro_costo_homologacion.descripcion is
  'Descripción del centro para esa compañía, en tipo título y sin el código.';

-- Auditoría de la carga inicial: centros que creó (para que el rollback borre solo esos).
create table if not exists public.centros_costos_carga_homologacion (
  centro_costo_id uuid primary key,
  creado_en       timestamptz not null default now()
);
alter table public.centros_costos_carga_homologacion enable row level security;  -- sin políticas: no se expone por la API

-- RLS: las mismas reglas que catalogo_gyp (lectura pública, todo para el usuario con sesión).
-- No las de centros_costos: allá no hay UPDATE ni DELETE y no se podría editar una descripción.
alter table public.centro_costo_homologacion enable row level security;
drop policy if exists "Lectura para todos" on public.centro_costo_homologacion;
create policy "Lectura para todos" on public.centro_costo_homologacion
  for select using (true);
drop policy if exists "Escritura para usuarios con sesion" on public.centro_costo_homologacion;
create policy "Escritura para usuarios con sesion" on public.centro_costo_homologacion
  for all using (auth.uid() is not null) with check (auth.uid() is not null);

notify pgrst, 'reload schema';

commit;
