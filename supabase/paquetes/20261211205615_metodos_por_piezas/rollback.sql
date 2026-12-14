-- Rollback de 20261211205615_metodos_por_piezas
-- Aborta si algún método usa la operación nueva o alguna regla usa ese método:
-- primero hay que cambiarles el método en la pantalla (Reglas) y borrar la fila.
-- Las piezas guardadas en `pasos` se pierden: los métodos vuelven a la de fábrica.
begin;

do $$
begin
  if exists (select 1 from public.proyeccion_regla r
             where coalesce(r.eliminada, false) = false
               and (r.metodo = 'm_venta_mes'
                    or r.metodo in (select id from public.proyeccion_metodo where operacion = 'proporcion_venta_mes'))) then
    raise exception 'Hay reglas con el método «Proporción de la venta en el mes». Cámbiales el método en la pantalla (Reglas) antes del rollback.';
  end if;
  if exists (select 1 from public.proyeccion_metodo where operacion = 'proporcion_venta_mes') then
    raise exception 'Hay métodos con operacion = proporcion_venta_mes (p. ej. m_venta_mes). Cambia el método de las reglas que lo usan y bórralo antes del rollback.';
  end if;
end $$;

alter table public.proyeccion_metodo
  drop constraint if exists proyeccion_metodo_operacion_check;
alter table public.proyeccion_metodo
  add constraint proyeccion_metodo_operacion_check check (operacion = any (array[
    'porcentaje', 'multiplicar', 'sumar', 'restar', 'valor_fijo', 'promedio', 'formula_venta',
    'derivada', 'mediana', 'ultimo', 'ratio_venta', 'presupuesto'
  ]));

alter table public.proyeccion_metodo
  drop column if exists pasos;

notify pgrst, 'reload schema';

commit;
