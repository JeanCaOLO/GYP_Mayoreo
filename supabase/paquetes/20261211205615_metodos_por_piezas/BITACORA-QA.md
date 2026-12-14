# Bitácora QA · 20261211205615_metodos_por_piezas

Proyecto QA `lhswzvjeuegmnonbemza`. Productivo no se tocó. Horas en UTC.
Operaciones por la Management API con el token personal limitado a QA. Las pruebas de pantalla se hicieron con el front local de la rama `feature/venta-sim-y-homologacion-cc` contra QA.

| # | Hora (UTC) | Tipo | Qué | Resultado |
|---|---|---|---|---|
| 1 | 2026-12-11 21:04:15 | DDL | Migración `20261211205615_metodos_por_piezas.sql` completa, en transacción | `201 []` |
| 2 | 21:04:16 | lectura | `verificacion.sql` | 0 fórmulas y 0 reglas con fórmula; columna `pasos jsonb`; restricción con `proporcion_venta_mes`; 10 métodos, ninguno editado |
| 3 | 21:04:23 | despliegue | `corrida-programada` v11 → **v12** | ACTIVE, `verify_jwt=true` |
| 4 | 21:04:37 | corrida | Sin cambios de datos (cálculo 139, publicación 140) | **0 filas distintas** de la foto |
| 5 | 21:05:00 aprox. | dato (pantalla) | Parámetros → Venta Proyectada → **Mayor**; Mis fórmulas → «Fórmula de venta» → Editar → sin el factor en los días de cierre → Guardar | `m_venta.pasos` con 3 piezas |
| 6 | 21:05:33 | corrida | Fórmula editada, modo Mayor (141/142) | Proyectado: 45 filas distintas; Causado: 0 |
| 7 | 21:05:50 aprox. | dato (SQL) | Prueba del método nuevo: alta de `m_venta_mes` y regla 557 (Sillaca · Costo de Ventas) a `m_venta_mes` | 1 fila cada uno |
| 8 | 21:06:05 | corrida | Modo Mayor (143/144) | 0 filas distintas de la corrida 6 (en Mayor da lo mismo que la fórmula) |
| 9 | 21:06:15 aprox. | dato (SQL) | `proyeccion_config.fuente_venta = 'sim'` | ok |
| 10 | 21:06:28 | corrida | Modo SIM (145/146) | Sillaca · Costo de Ventas = 969.254,99 (lo esperado) |
| 11 | 21:06:45 aprox. | dato | Reversión: regla 557 a `m_venta`, baja de `m_venta_mes`; en pantalla «Volver a la de fábrica» | `m_venta.pasos = NULL` |
| 12 | 21:07:10 | corrida | Estado original, modo SIM (147/148) | **0 filas distintas** de la foto |

## 1 · Antes
- Foto de `v_proyeccion_final` (2026-12, modo SIM, métodos de fábrica): 190 llaves (escenario, empresa, Combinada).
- `proyeccion_metodo` y `proyeccion_formula` sin RLS. `proyeccion_formula`: 0 filas. Reglas con fórmula: 0.

## 2 · Migración, verificación y despliegue
- SQL: `supabase/migrations/20261211205615_metodos_por_piezas.sql`, el archivo completo, sin cambios.
- Respaldo de la función antes del despliegue: la v11 como eszip de 522.568 bytes, fuera del repo.
- Archivo desplegado: `supabase/dashboard/corrida-programada.ts`, 71.876 bytes, SHA-256 `5a2c44c600cb95f92709296585c845bd7ab8cb86a7d93fe7b7fb8b6361cc092b` (finales LF).
- Comando: `POST /v1/projects/lhswzvjeuegmnonbemza/functions/deploy?slug=corrida-programada`, metadata `{"name":"corrida-programada","entrypoint_path":"index.ts","verify_jwt":true}`.
- Rollback de la función: volver a desplegar la v11 desde el respaldo, o pegar el bundle del commit anterior.

## 3 · Fórmula de venta editada en la pantalla (modo Mayor, sin factor)
`proyeccion_metodo.pasos` de `m_venta` quedó con 3 piezas: `acumulado_mes` (respaldo), `ritmo_mes` días `normales` cierre 5, `ritmo_mes` días `cierre` cierre 5 (sin `conFactor`).

| Empresa | Venta con factor (Mayor) | Venta sin factor: pantalla | Venta sin factor: publicada |
|---|---|---|---|
| Beval | −1.475.725 | −1.362.207 | −1.362.207,39 |
| Febeca | −8.024.199 | −7.522.686 | −7.522.686,45 |
| Sillaca | −1.468.081 | −1.337.151 | −1.337.151,49 |
| Cofersa (factor 1) | −5.725.313 | −5.725.313 | −5.725.313,06 |
| Mundial | −959.909 | −918.364 | −918.363,87 |

- Merma = % de la regla × la venta nueva (Beval 0,005 × 1.362.207,39 = 6.811,04).
- Causado: 0 filas distintas de la foto.
- Mensaje de la corrida: `venta proyectada: Mayor (elegida en Parámetros) en Beval, Febeca, Sillaca, Cofersa, Mundial.`

## 4 · Método nuevo «Proporción de la venta en el mes» (prueba por SQL, revertida)
SQL de alta (es lo que hace la pantalla al asignar el método por primera vez):
```sql
insert into public.proyeccion_metodo (id, nombre, operacion, base, valor, invertir, turno, de_fabrica, activo, pasos)
values ('m_venta_mes','Proporción de la venta en el mes','proporcion_venta_mes','venta',null,false,3,true,true,null)
on conflict (id) do nothing;
update public.proyeccion_regla set metodo='m_venta_mes' where id=557 and metodo='m_venta';
```
- Sillaca: Costo de Ventas registrado 344.102,80; venta registrada −501.431,81.
- Modo Mayor: 917.607,47, igual que con la «Fórmula de venta» (las dos extrapolan en la misma proporción).
- Modo SIM: **969.254,99** = 344.102,80 ÷ 501.431,81 × 1.412.413,05. El margen del Proyectado queda en el del mes (31,4 %). Causado: 344.102,80.

Reversión:
```sql
update public.proyeccion_regla set metodo='m_venta' where id=557 and metodo='m_venta_mes';
delete from public.proyeccion_metodo where id='m_venta_mes' and not exists (select 1 from public.proyeccion_regla where metodo='m_venta_mes');
```
`rev` y `actualizado` de la regla 557 no cambiaron (0 y 2026-12-03 17:12:49).

## 5 · Vuelta a la de fábrica
En la pantalla, «Volver a la de fábrica» dejó `m_venta.pasos = NULL` y turno 1. Con la venta en SIM, la corrida 147/148 publicó **exactamente la foto inicial** (0 filas distintas en los dos escenarios). QA quedó como estaba.
