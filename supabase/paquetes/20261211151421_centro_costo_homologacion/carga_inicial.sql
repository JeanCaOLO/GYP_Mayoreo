-- Carga inicial de 20261211151421_centro_costo_homologacion
-- GENERADO por Agent GYP Fabric/herramientas/homologacion_cc.py (no editar a mano):
--   python herramientas/homologacion_cc.py sql
-- Fuente: Homologacion_Departamentos_Centros_Costo.xlsx (300 filas sin OLO), descripciones
-- normalizadas (tipo título, sin código, ortografía con diccionario fijo) y revisadas por negocio
-- en revision_descripciones.xlsx el 2026-12-11.
--
-- Va DESPUÉS de la migración. Cruza por NOMBRE de compañía y CÓDIGO de centro, nunca por id
-- (QA y productivo tienen ids distintos), así que el mismo archivo sirve para los dos.
-- Todo en UNA transacción con aserciones: si algo no cuadra, aborta y no queda nada a medias.
-- No modifica ninguna cuenta del catálogo ni el nombre de ningún centro (la llave Combinada
-- usa centros_costos.nombre): la aserción A5 lo comprueba antes del commit.
begin;

-- A0 · se corre una sola vez: si ya hay homologaciones, pisaría lo editado en Configuración.
do $$ begin
  if to_regclass('public.centro_costo_homologacion') is null then
    raise exception 'Falta la migración 20261211151421_centro_costo_homologacion';
  end if;
  if exists (select 1 from public.centro_costo_homologacion) then
    raise exception 'centro_costo_homologacion ya tiene filas: la carga inicial ya se corrió';
  end if;
end $$;

create temp table tmp_hom (compania text, codigo text, departamento text, descripcion text) on commit drop;
insert into tmp_hom (compania, codigo, departamento, descripcion) values
  ('BEVAL', '01.01.001.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('BEVAL', '01.01.002.01', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('BEVAL', '01.01.003.01', '104 — Reposición', 'Reposición'),
  ('BEVAL', '01.01.003.02', '103 — Servicios Compartidos', 'Servicios Compartido'),
  ('BEVAL', '01.01.080.01', '080 — Administración', 'Administración'),
  ('BEVAL', '01.01.082.01', '082 — Sistemas', 'Sistemas'),
  ('BEVAL', '01.01.083.01', '083 — Finanzas', 'Finanzas'),
  ('BEVAL', '01.01.085.01', '085 — Logística', 'Logística'),
  ('BEVAL', '01.01.086.01', '086 — Personal', 'Personal'),
  ('BEVAL', '01.01.088.01', '088 — Operaciones y Logística', 'Operaciones y Logística'),
  ('BEVAL', '01.01.089.01', '089 — Centro de Distribución', 'Centro de Distribución'),
  ('BEVAL', '01.01.089.04', '089 — Centro de Distribución', 'Centro de Distribución (Almacén)'),
  ('BEVAL', '01.01.089.08', '089 — Centro de Distribución', 'Centro de Distribución (Distribución)'),
  ('BEVAL', '01.01.089.14', '089 — Centro de Distribución', 'Centro de Distribución'),
  ('BEVAL', '01.01.089.30', '089 — Centro de Distribución', 'Centro de Distribución (Liquidación de Viajes)'),
  ('BEVAL', '01.01.090.01', '090 — Compras', 'Compras'),
  ('BEVAL', '01.01.090.05', '090 — Compras', 'Compras'),
  ('BEVAL', '01.01.090.30', '090 — Compras', 'Compras - Importaciones'),
  ('BEVAL', '01.01.091.01', '091 — Ventas', 'Ventas'),
  ('BEVAL', '01.01.091.13', '091 — Ventas', 'Ventas (Región Centro)'),
  ('BEVAL', '01.01.091.14', '091 — Ventas', 'Ventas'),
  ('BEVAL', '01.01.091.15', '091 — Ventas', 'Ventas (Oriente)'),
  ('BEVAL', '01.01.091.16', '091 — Ventas', 'Ventas (Televentas)'),
  ('BEVAL', '01.01.091.20', '091 — Ventas', 'Ventas (Atención al Cliente)'),
  ('BEVAL', '01.01.091.21', '091 — Ventas', 'Ventas (Administración de Ventas)'),
  ('BEVAL', '01.01.091.30', '091 — Ventas', 'Ventas - Ventas'),
  ('BEVAL', '01.01.092.01', '092 — Gerencia General', 'Gerencia General'),
  ('BEVAL', '01.01.094.01', '094 — Control', 'Gerencia'),
  ('BEVAL', '01.01.094.18', '094 — Control', 'Riesgo'),
  ('BEVAL', '01.01.094.19', '094 — Control', 'Revisoría'),
  ('BEVAL', '01.01.094.37', '094 — Control', 'Crédito y Cobranza'),
  ('BEVAL', '01.01.094.81', '094 — Control', 'Contabilidad'),
  ('BEVAL', '01.01.094.83', '094 — Control', 'Tesorería'),
  ('BEVAL', '01.01.094.84', '094 — Control', 'Nómina'),
  ('BEVAL', '01.01.094.85', '094 — Control', 'Legal'),
  ('BEVAL', '01.01.094.86', '094 — Control', 'Cuentas por Pagar'),
  ('BEVAL', '01.01.094.99', '094 — Control', 'Impuestos'),
  ('BEVAL', '01.01.096.01', '096 — Mercadeo', 'Mercadeo'),
  ('BEVAL', '01.01.101.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('BEVAL', '01.01.102.01', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('BEVAL', '01.01.104.01', '104 — Reposición', 'Reposición'),
  ('BEVAL', '01.01.105.01', '105 — Operaciones de Ventas', 'Operaciones de Ventas'),
  ('BEVAL', '01.01.106.01', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('BEVAL', '99.01.080.01', '080 — Administración', 'Administración'),
  ('BEVAL', '99.01.088.01', '088 — Operaciones y Logística', 'Operaciones y Logística'),
  ('BEVAL', '99.01.089.01', '089 — Centro de Distribución', 'Centro de Distribución'),
  ('BEVAL', '99.01.090.01', '090 — Compras', 'Compras'),
  ('BEVAL', '99.01.091.01', '091 — Ventas', 'Ventas'),
  ('BEVAL', '99.01.094.01', '094 — Control', 'Gerencia'),
  ('BEVAL', '99.01.094.18', '094 — Control', 'Riesgo'),
  ('BEVAL', '99.01.094.19', '094 — Control', 'Revisoría'),
  ('BEVAL', '99.01.094.37', '094 — Control', 'Crédito y Cobranza'),
  ('BEVAL', '99.01.094.81', '094 — Control', 'Contabilidad'),
  ('BEVAL', '99.01.094.83', '094 — Control', 'Tesorería'),
  ('BEVAL', '99.01.094.84', '094 — Control', 'Nómina'),
  ('BEVAL', '99.01.094.85', '094 — Control', 'Legal'),
  ('BEVAL', '99.01.094.86', '094 — Control', 'Cuentas por Pagar'),
  ('BEVAL', '99.01.094.99', '094 — Control', 'Impuestos'),
  ('BEVAL', '99.01.096.01', '096 — Mercadeo', 'Mercadeo'),
  ('COFERSA', '0-00-00', 'No definido', 'No Definido'),
  ('COFERSA', '1-01-00', '092 — Gerencia General', 'Gerencia General'),
  ('COFERSA', '1-02-01', '080 — Administración', 'Gerencia'),
  ('COFERSA', '1-02-02', '094 — Control', 'Contabilidad'),
  ('COFERSA', '1-02-03', '094 — Control', 'Tesorería'),
  ('COFERSA', '1-02-04', '086 — Personal', 'Recursos Humanos'),
  ('COFERSA', '1-02-05', '094 — Control', 'Crédito y Cobro'),
  ('COFERSA', '1-03-01', '088 — Operaciones y Logística', 'Gerencia'),
  ('COFERSA', '1-03-02', '082 — Sistemas', 'Tecnología de Información'),
  ('COFERSA', '1-03-03', '085 — Logística', 'Bodega'),
  ('COFERSA', '1-03-04', '085 — Logística', 'Logística'),
  ('COFERSA', '1-03-05', '090 — Compras', 'Proveeduría Nacional e Internacional'),
  ('COFERSA', '1-04-01', '089 — Centro de Distribución', 'C.A.D.I.'),
  ('COFERSA', '1-05-01', '088 — Operaciones y Logística', 'Instalación y Rep. a Domicilio'),
  ('COFERSA', '1-80-00', '092 — Gerencia General', 'Gerencia General'),
  ('COFERSA', '1-85-01', '085 — Logística', 'Gerencia de Logística'),
  ('COFERSA', '1-85-02', '085 — Logística', 'Almacén'),
  ('COFERSA', '1-85-03', '104 — Reposición', 'Reposición'),
  ('COFERSA', '1-85-04', '082 — Sistemas', 'Sistemas'),
  ('COFERSA', '1-85-05', '106 — Servicios Operacionales', 'Servicios Técnicos'),
  ('COFERSA', '1-85-06', '106 — Servicios Operacionales', 'Servicios Internos'),
  ('COFERSA', '1-86-01', '086 — Personal', 'Gerencia de Personal'),
  ('COFERSA', '1-86-02', '086 — Personal', 'Reclutamiento y Selección'),
  ('COFERSA', '1-86-03', '086 — Personal', 'Adiestramiento'),
  ('COFERSA', '1-86-04', '086 — Personal', 'Seguridad'),
  ('COFERSA', '1-86-05', '086 — Personal', 'Relaciones Laborales'),
  ('COFERSA', '1-90-01', '090 — Compras', 'Gerencia de Compras'),
  ('COFERSA', '1-90-02', '090 — Compras', 'Compras 1'),
  ('COFERSA', '1-90-03', '090 — Compras', 'Compras 2'),
  ('COFERSA', '1-90-04', '090 — Compras', 'Compras 3'),
  ('COFERSA', '1-90-05', '090 — Compras', 'Compras 4'),
  ('COFERSA', '1-90-06', '090 — Compras', 'Compras 5'),
  ('COFERSA', '1-91-01', '091 — Ventas', 'Ferretería (Gerencia de Ventas)'),
  ('COFERSA', '1-91-02', '091 — Ventas', 'Ferretería (Ventas)'),
  ('COFERSA', '1-91-03', '080 — Administración', 'Administración de Ventas'),
  ('COFERSA', '1-91-04', '096 — Mercadeo', 'Mercadeo'),
  ('COFERSA', '1-91-05', '091 — Ventas', 'Construcción (Gerencia de Ventas)'),
  ('COFERSA', '1-91-06', '091 — Ventas', 'Construcción (Ventas)'),
  ('COFERSA', '1-91-07', '091 — Ventas', 'Automotriz (Gerencia de Ventas)'),
  ('COFERSA', '1-91-08', '091 — Ventas', 'Automotriz (Ventas)'),
  ('COFERSA', '1-91-09', '091 — Ventas', 'Herramienta (Gerencia de Ventas)'),
  ('COFERSA', '1-91-10', '091 — Ventas', 'Herramienta (Ventas)'),
  ('COFERSA', '1-91-11', '091 — Ventas', 'Lorenzetti'),
  ('COFERSA', '1-91-12', '091 — Ventas', 'Descontinuados'),
  ('COFERSA', '1-91-13', '091 — Ventas', 'Febeca de CR'),
  ('COFERSA', '1-94-01', '094 — Control', 'Gerencia de Control'),
  ('COFERSA', '1-94-02', '094 — Control', 'Contabilidad'),
  ('COFERSA', '1-94-03', '083 — Finanzas', 'Finanzas'),
  ('COFERSA', '1-94-04', '094 — Control', 'Revisoría'),
  ('COFERSA', '2-01-01', '091 — Ventas', 'Gerencia de Ventas'),
  ('COFERSA', '2-01-02', '091 — Ventas', 'Taller de Servicios'),
  ('COFERSA', '2-01-03', '091 — Ventas', 'Robert Bosch'),
  ('COFERSA', '4-01-00', '091 — Ventas', 'Departamento de Ventas'),
  ('COFERSA', '4-02-00', '080 — Administración', 'Departamento de Administración'),
  ('COFERSA', '4-03-00', '085 — Logística', 'Departamento de Logística'),
  ('COFERSA', '4-04-00', '085 — Logística', 'Departamento de Transporte'),
  ('COFERSA', '4-05-00', '090 — Compras', 'Departamento de Compras'),
  ('COFERSA', '4-06-00', 'Administración Global', 'Administración Global'),
  ('COFERSA', '4-07-00', 'Prisma', 'Mayoreo 0'),
  ('COFERSA', '4-08-00', 'Taller', 'Taller'),
  ('COFERSA', '4-09-00', '082 — Sistemas', 'Sistemas'),
  ('FEBECA', '01.01.001.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('FEBECA', '01.01.080.01', '080 — Administración', 'Administración'),
  ('FEBECA', '01.01.080.02', '080 — Administración', 'Administración (Logística e Importación)'),
  ('FEBECA', '01.01.080.10', '080 — Administración', 'Administración (Servicios Generales)'),
  ('FEBECA', '01.01.080.40', '080 — Administración', 'Administración (Control de Inventario)'),
  ('FEBECA', '01.01.080.41', '080 — Administración', 'Administración (Control de Presupuesto)'),
  ('FEBECA', '01.01.080.86', '080 — Administración', 'Administración Comercial - Personal'),
  ('FEBECA', '01.01.082.01', '082 — Sistemas', 'Sistemas'),
  ('FEBECA', '01.01.083.01', '083 — Finanzas', 'Finanzas'),
  ('FEBECA', '01.01.085.01', '085 — Logística', 'Logística'),
  ('FEBECA', '01.01.086.01', '086 — Personal', 'Personal'),
  ('FEBECA', '01.01.088.01', '088 — Operaciones y Logística', 'Operaciones y Logística'),
  ('FEBECA', '01.01.089.01', '089 — Centro de Distribución', 'Centro de Distribución'),
  ('FEBECA', '01.01.089.05', '089 — Centro de Distribución', 'Centro de Distribución - Gerencia'),
  ('FEBECA', '01.01.089.12', '089 — Centro de Distribución', 'Centro de Distribución (Almacén)'),
  ('FEBECA', '01.01.089.30', '089 — Centro de Distribución', 'Centro de Distribución (Liquidación de Viajes)'),
  ('FEBECA', '01.01.089.43', '089 — Centro de Distribución', 'Centro de Distribución (Distribución)'),
  ('FEBECA', '01.01.089.46', '089 — Centro de Distribución', 'Centro de Distribución - Almacén'),
  ('FEBECA', '01.01.089.82', '089 — Centro de Distribución', 'Centro de Distribución - Sistemas'),
  ('FEBECA', '01.01.089.86', '089 — Centro de Distribución', 'Centro de Distribución - Personal'),
  ('FEBECA', '01.01.090.01', '090 — Compras', 'Compras'),
  ('FEBECA', '01.01.090.02', '090 — Compras', 'Compras (Logística e Importación)'),
  ('FEBECA', '01.01.090.09', '090 — Compras', 'Compras'),
  ('FEBECA', '01.01.090.30', '090 — Compras', 'Compras - Importaciones'),
  ('FEBECA', '01.01.090.31', '090 — Compras', 'Compras'),
  ('FEBECA', '01.01.091.01', '091 — Ventas', 'Ventas'),
  ('FEBECA', '01.01.091.03', '091 — Ventas', 'Ventas'),
  ('FEBECA', '01.01.091.12', '091 — Ventas', 'Ventas - Administración de Ventas'),
  ('FEBECA', '01.01.091.15', '091 — Ventas', 'Ventas (Televentas)'),
  ('FEBECA', '01.01.091.21', '091 — Ventas', 'Administración de Ventas'),
  ('FEBECA', '01.01.091.30', '091 — Ventas', 'Ventas'),
  ('FEBECA', '01.01.091.46', '091 — Ventas', 'Ventas (Región Centro)'),
  ('FEBECA', '01.01.091.47', '091 — Ventas', 'Ventas'),
  ('FEBECA', '01.01.091.48', '091 — Ventas', 'Ventas (Región Oriente)'),
  ('FEBECA', '01.01.094.01', '094 — Control', 'Gerencia'),
  ('FEBECA', '01.01.094.85', '094 — Control', 'Legal'),
  ('FEBECA', '01.01.096.01', '096 — Mercadeo', 'Mercadeo'),
  ('FEBECA', '01.01.096.09', '096 — Mercadeo', 'Mercadeo'),
  ('FEBECA', '01.01.096.30', '096 — Mercadeo', 'Mercadeo'),
  ('FEBECA', '01.01.102.01', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('FEBECA', '01.01.104.01', '104 — Reposición', 'Reposición'),
  ('FEBECA', '01.01.106.01', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('FEBECA', '01.01.188.01', '088 — Operaciones y Logística', 'Operaciones (ICCSA)'),
  ('FEBECA', '07.01.080.01', '080 — Administración', 'Administración'),
  ('FEBECA', '07.01.089.01', '089 — Centro de Distribución', 'Centro de Distribución'),
  ('FEBECA', '07.01.090.01', '090 — Compras', 'Compras'),
  ('FEBECA', '07.01.091.01', '091 — Ventas', 'Ventas'),
  ('MUNDIAL DE PARTES', '11-00-00', '085 — Logística', 'Logística Medellín'),
  ('MUNDIAL DE PARTES', '12-00-00', '085 — Logística', 'Logística Bogotá'),
  ('MUNDIAL DE PARTES', '21-10-00', '091 — Ventas', 'Ventas Colombia'),
  ('MUNDIAL DE PARTES', '21-20-00', '091 — Ventas', 'Laboratorio Zona Centro Bogotá'),
  ('MUNDIAL DE PARTES', '22-10-00', '091 — Ventas', 'Barrio Triste'),
  ('MUNDIAL DE PARTES', '22-20-00', '091 — Ventas', 'Laboratorio Medellín'),
  ('MUNDIAL DE PARTES', '23-10-00', '091 — Ventas', 'Televentas'),
  ('MUNDIAL DE PARTES', '24-00-00', '091 — Ventas', 'Ventas Exportación'),
  ('MUNDIAL DE PARTES', '31-00-00', '094 — Control', 'Control'),
  ('MUNDIAL DE PARTES', '32-00-00', '090 — Compras', 'Compras'),
  ('MUNDIAL DE PARTES', '33-00-00', '106 — Servicios Operacionales', 'Servicios Generales'),
  ('MUNDIAL DE PARTES', '34-00-00', '092 — Gerencia General', 'Gerencia General'),
  ('MUNDIAL DE PARTES', '35-00-00', '086 — Personal', 'Gestión Humana'),
  ('MUNDIAL DE PARTES', '36-00-00', '082 — Sistemas', 'Sistemas'),
  ('MUNDIAL DE PARTES', '37-00-00', '088 — Operaciones y Logística', 'Transporte Mercancía'),
  ('MUNDIAL DE PARTES', '38-00-00', '080 — Administración', 'Administración General'),
  ('PRISMA', '01.01.080.01', '080 — Administración', 'Administración General - Administración'),
  ('PRISMA', '01.01.080.02', '080 — Administración', 'Administración General - Servicios Generales'),
  ('PRISMA', '01.01.080.20', '080 — Administración', 'Administración (Servicios Generales)'),
  ('PRISMA', '01.01.082.01', '082 — Sistemas', 'Cargador de Activos Fijos'),
  ('PRISMA', '01.01.082.05', '082 — Sistemas', 'Sistemas - Gerencia'),
  ('PRISMA', '01.01.083.01', '083 — Finanzas', 'Finanzas'),
  ('PRISMA', '01.01.083.03', '083 — Finanzas', 'Finanzas - Gerencia'),
  ('PRISMA', '01.01.083.05', '083 — Finanzas', 'Finanzas - Gerencia'),
  ('PRISMA', '01.01.083.18', '083 — Finanzas', 'Finanzas - Riesgo'),
  ('PRISMA', '01.01.083.83', '083 — Finanzas', 'Finanzas - Tesorería'),
  ('PRISMA', '01.01.083.85', '083 — Finanzas', 'Finanzas - Legal'),
  ('PRISMA', '01.01.086.01', '086 — Personal', 'Personal - Desarrollo Humano'),
  ('PRISMA', '01.01.086.02', '086 — Personal', 'Personal'),
  ('PRISMA', '01.01.086.03', '086 — Personal', 'Personal - Captación y Desarrollo'),
  ('PRISMA', '01.01.086.04', '086 — Personal', 'Personal - Compensación y Beneficios'),
  ('PRISMA', '01.01.086.05', '086 — Personal', 'Personal - Gerencia'),
  ('PRISMA', '01.01.086.06', '086 — Personal', 'Personal - Seguridad y Salud Laboral'),
  ('PRISMA', '01.01.086.14', '086 — Personal', 'Personal'),
  ('PRISMA', '01.01.088.01', '088 — Operaciones y Logística', 'Operaciones'),
  ('PRISMA', '01.01.090.01', '090 — Compras', 'Compras'),
  ('PRISMA', '01.01.094.01', '094 — Control', 'Control - Gerencia'),
  ('PRISMA', '01.01.094.05', '094 — Control', 'Control (Gerencia)'),
  ('PRISMA', '01.01.094.07', '094 — Control', 'Control - Riesgos'),
  ('PRISMA', '01.01.094.18', '094 — Control', 'Control - Riesgos'),
  ('PRISMA', '01.01.094.19', '094 — Control', 'Control - Revisoría'),
  ('PRISMA', '01.01.094.37', '094 — Control', 'Control - Crédito y Cobranza'),
  ('PRISMA', '01.01.094.81', '094 — Control', 'Control - Contabilidad'),
  ('PRISMA', '01.01.094.83', '094 — Control', 'Control - Tesorería'),
  ('PRISMA', '01.01.094.84', '094 — Control', 'Control - Nómina'),
  ('PRISMA', '01.01.094.85', '094 — Control', 'Control - Legal'),
  ('PRISMA', '01.01.094.86', '094 — Control', 'Control - Cuentas por Pagar'),
  ('PRISMA', '01.01.094.99', '094 — Control', 'Control Impuestos'),
  ('PRISMA', '01.01.096.01', '096 — Mercadeo', 'Mercadeo'),
  ('PRISMA', '01.01.101.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('PRISMA', '01.01.102.01', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('PRISMA', '01.01.102.03', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('PRISMA', '01.01.103.01', '103 — Servicios Compartidos', 'Servicios Compartidos - Reposición'),
  ('PRISMA', '01.01.103.02', '103 — Servicios Compartidos', 'Servicios Compartidos'),
  ('PRISMA', '01.01.103.03', '103 — Servicios Compartidos', 'Servicios Compartidos - Gerencia'),
  ('PRISMA', '01.01.104.01', '104 — Reposición', 'Reposición'),
  ('PRISMA', '01.01.104.13', '104 — Reposición', 'Reposición'),
  ('PRISMA', '01.01.104.50', '104 — Reposición', 'Reposición - Pronóstico'),
  ('PRISMA', '01.01.105.01', '105 — Operaciones de Ventas', 'Operaciones de Ventas'),
  ('PRISMA', '01.01.106.01', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '01.01.106.02', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '01.01.106.21', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '01.01.106.30', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '99.01.080.01', '080 — Administración', 'Administración General - Administración'),
  ('PRISMA', '99.01.082.01', '082 — Sistemas', 'Sistemas - Procesos'),
  ('PRISMA', '99.01.082.02', '082 — Sistemas', 'Sistemas - Aplicaciones'),
  ('PRISMA', '99.01.082.03', '082 — Sistemas', 'Sistemas - Infraestructura'),
  ('PRISMA', '99.01.082.04', '082 — Sistemas', 'Sistemas - Evolución'),
  ('PRISMA', '99.01.082.05', '082 — Sistemas', 'Sistemas - Gerencia'),
  ('PRISMA', '99.01.082.12', '082 — Sistemas', 'Sistemas (Procesos)'),
  ('PRISMA', '99.01.082.30', '082 — Sistemas', 'Sistemas'),
  ('PRISMA', '99.01.082.49', '082 — Sistemas', 'Sistemas - Soluciones Tecnológicas'),
  ('PRISMA', '99.01.083.01', '083 — Finanzas', 'Finanzas'),
  ('PRISMA', '99.01.083.02', '083 — Finanzas', 'Finanzas - Planificación Financiera'),
  ('PRISMA', '99.01.083.03', '083 — Finanzas', 'Finanzas - Gerencia'),
  ('PRISMA', '99.01.083.05', '083 — Finanzas', 'Finanzas (Gerencia)'),
  ('PRISMA', '99.01.083.15', '083 — Finanzas', 'Finanzas (Planificación Financiera)'),
  ('PRISMA', '99.01.083.18', '083 — Finanzas', 'Finanzas - Riesgo'),
  ('PRISMA', '99.01.083.19', '083 — Finanzas', 'Finanzas (Riesgos)'),
  ('PRISMA', '99.01.083.83', '083 — Finanzas', 'Finanzas - Tesorería'),
  ('PRISMA', '99.01.083.85', '083 — Finanzas', 'Finanzas - Legal'),
  ('PRISMA', '99.01.094.01', '094 — Control', 'Control'),
  ('PRISMA', '99.01.094.37', '094 — Control', 'Control - Crédito y Cobranza'),
  ('PRISMA', '99.01.094.81', '094 — Control', 'Control - Contabilidad'),
  ('PRISMA', '99.01.094.83', '094 — Control', 'Control - Tesorería'),
  ('PRISMA', '99.01.094.85', '094 — Control', 'Control - Legal'),
  ('PRISMA', '99.01.096.01', '096 — Mercadeo', 'Mercadeo'),
  ('PRISMA', '99.01.096.30', '096 — Mercadeo', 'Mercadeo'),
  ('PRISMA', '99.01.101.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial Gerencia'),
  ('PRISMA', '99.01.101.03', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('PRISMA', '99.01.101.12', '101 — Inteligencia Comercial', 'Inteligencia Comercial - Procesos'),
  ('PRISMA', '99.01.101.23', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('PRISMA', '99.01.102.01', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('PRISMA', '99.01.102.02', '102 — Desarrollo Humano', 'Desarrollo Humano - Gerencia'),
  ('PRISMA', '99.01.102.05', '102 — Desarrollo Humano', 'Desarrollo Humano (Gerencia)'),
  ('PRISMA', '99.01.102.08', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('PRISMA', '99.01.103.01', '103 — Servicios Compartidos', 'Servicios Compartidos - Reposición'),
  ('PRISMA', '99.01.103.02', '103 — Servicios Compartidos', 'Servicios Compartidos - Servicios Compartidos'),
  ('PRISMA', '99.01.103.03', '103 — Servicios Compartidos', 'Servicios Compartidos - Gerencia'),
  ('PRISMA', '99.01.104.01', '104 — Reposición', 'Reposición'),
  ('PRISMA', '99.01.104.13', '104 — Reposición', 'Reposición'),
  ('PRISMA', '99.01.104.50', '104 — Reposición', 'Reposición - Pronóstico'),
  ('PRISMA', '99.01.106.01', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '99.01.106.02', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '99.01.106.13', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '99.01.106.21', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('PRISMA', '99.01.106.30', '106 — Servicios Operacionales', 'Servicios Operacionales (Mercadeo)'),
  ('PRISMA', '99.01.106.37', '106 — Servicios Operacionales', 'Servicios Operacionales (Crédito y Cobranza)'),
  ('PRISMA', '99.01.106.81', '106 — Servicios Operacionales', 'Servicios Operacionales (Contabilidad)'),
  ('PRISMA', '99.01.106.83', '106 — Servicios Operacionales', 'Servicios Operacionales (Tesorería)'),
  ('SILLACA', '01.01.001.01', '101 — Inteligencia Comercial', 'Inteligencia Comercial'),
  ('SILLACA', '01.01.080.01', '080 — Administración', 'Administración'),
  ('SILLACA', '01.01.082.01', '082 — Sistemas', 'Sistemas'),
  ('SILLACA', '01.01.083.01', '083 — Finanzas', 'Finanzas'),
  ('SILLACA', '01.01.086.01', '086 — Personal', 'Personal'),
  ('SILLACA', '01.01.088.01', '088 — Operaciones y Logística', 'Operaciones y Logística'),
  ('SILLACA', '01.01.089.01', '089 — Centro de Distribución', 'Centro de Distribución'),
  ('SILLACA', '01.01.089.12', '089 — Centro de Distribución', 'Centro de Distribución (Almacén)'),
  ('SILLACA', '01.01.090.01', '090 — Compras', 'Compras'),
  ('SILLACA', '01.01.090.09', '090 — Compras', 'Compras'),
  ('SILLACA', '01.01.091.01', '091 — Ventas', 'Ventas'),
  ('SILLACA', '01.01.091.15', '091 — Ventas', 'Ventas - Ventas'),
  ('SILLACA', '01.01.091.21', '091 — Ventas', 'Ventas (Administración de Ventas)'),
  ('SILLACA', '01.01.091.46', '091 — Ventas', 'Ventas'),
  ('SILLACA', '01.01.091.47', '091 — Ventas', 'Ventas'),
  ('SILLACA', '01.01.091.48', '091 — Ventas', 'Ventas (Región Oriente)'),
  ('SILLACA', '01.01.094.01', '094 — Control', 'Gerencia'),
  ('SILLACA', '01.01.096.01', '096 — Mercadeo', 'Mercadeo'),
  ('SILLACA', '01.01.102.01', '102 — Desarrollo Humano', 'Desarrollo Humano'),
  ('SILLACA', '01.01.103.01', '103 — Servicios Compartidos', 'Servicios Compartidos'),
  ('SILLACA', '01.01.104.01', '104 — Reposición', 'Reposición'),
  ('SILLACA', '01.01.106.01', '106 — Servicios Operacionales', 'Servicios Operacionales'),
  ('SILLACA', '99.01.090.01', '090 — Compras', 'Compras');

-- A1 · llegaron las 300 filas y cada una cruza con su compañía
do $$ begin
  if (select count(*) from tmp_hom) <> 300 then
    raise exception 'tmp_hom no tiene 300 filas';
  end if;
  if exists (select 1 from tmp_hom h
             left join public.companias c on upper(trim(c.nombre)) = h.compania
             where c.id is null) then
    raise exception 'Hay compañías del Excel que no existen en companias';
  end if;
end $$;

-- foto del catálogo y de los centros antes de cargar
create temp table tmp_cat_antes on commit drop as
  select id, cuenta, centro_costo_id, compania_id from public.catalogo_gyp;
create temp table tmp_cc_antes on commit drop as
  select id, codigo, nombre, pais_id, compania_id from public.centros_costos;

-- A2 · un código que hay que crear no puede venir de dos países (no sabríamos su pais_id)
do $$ begin
  if exists (select h.codigo from tmp_hom h
             join public.companias c on upper(trim(c.nombre)) = h.compania
             where not exists (select 1 from public.centros_costos cc where upper(trim(cc.codigo)) = h.codigo)
             group by h.codigo having count(distinct c.pais_id) > 1) then
    raise exception 'Un código nuevo viene de compañías de países distintos';
  end if;
end $$;

-- 1 · centros que no existen (nombre = código: es lo que usa la llave Combinada y lo que trae el mayor)
with nuevos as (
  insert into public.centros_costos (pais_id, compania_id, codigo, nombre)
  select distinct on (h.codigo) c.pais_id, c.id, h.codigo, h.codigo
  from tmp_hom h join public.companias c on upper(trim(c.nombre)) = h.compania
  where not exists (select 1 from public.centros_costos cc where upper(trim(cc.codigo)) = h.codigo)
  order by h.codigo, c.nombre
  returning id
)
insert into public.centros_costos_carga_homologacion (centro_costo_id) select id from nuevos;

-- A3 · ahora cada fila del Excel tiene al menos un centro con su código
do $$ begin
  if exists (select 1 from tmp_hom h
             where not exists (select 1 from public.centros_costos cc where upper(trim(cc.codigo)) = h.codigo)) then
    raise exception 'Quedaron filas del Excel sin centro de costo';
  end if;
end $$;

-- 2 · homologación del Excel: cada centro con ese código × la compañía de la fila
--     (si un código está repetido en centros_costos, ambos ids reciben la homologación)
insert into public.centro_costo_homologacion (centro_costo_id, compania_id, departamento, descripcion)
select cc.id, c.id, h.departamento, h.descripcion
from tmp_hom h
join public.companias c       on upper(trim(c.nombre)) = h.compania
join public.centros_costos cc on upper(trim(cc.codigo)) = h.codigo;

-- 3 · "No definido" para las cuentas cuyo (centro, compañía) no está en el Excel
insert into public.centro_costo_homologacion (centro_costo_id, compania_id, departamento, descripcion)
select distinct cat.centro_costo_id, cat.compania_id, 'No definido', null
from public.catalogo_gyp cat
where cat.centro_costo_id is not null and cat.compania_id is not null
on conflict (centro_costo_id, compania_id) do nothing;

-- A4 · toda cuenta con centro y compañía tiene homologación
do $$ begin
  if exists (select 1 from public.catalogo_gyp cat
             left join public.centro_costo_homologacion h
               on h.centro_costo_id = cat.centro_costo_id and h.compania_id = cat.compania_id
             where cat.centro_costo_id is not null and cat.compania_id is not null and h.id is null) then
    raise exception 'Quedaron cuentas sin homologación';
  end if;
end $$;

-- A5 · el catálogo NO cambió y los centros que ya existían tampoco (código, nombre, país, compañía)
do $$ begin
  if (select count(*) from tmp_cat_antes) <> (select count(*) from public.catalogo_gyp)
     or exists (select * from tmp_cat_antes
                except select id, cuenta, centro_costo_id, compania_id from public.catalogo_gyp) then
    raise exception 'El catálogo cambió durante la carga';
  end if;
  if exists (select * from tmp_cc_antes
             except select id, codigo, nombre, pais_id, compania_id from public.centros_costos) then
    raise exception 'Un centro de costo existente cambió durante la carga';
  end if;
  if (select count(*) from public.centros_costos)
     <> (select count(*) from tmp_cc_antes) + (select count(*) from public.centros_costos_carga_homologacion) then
    raise exception 'El número de centros no cuadra con los creados por la carga';
  end if;
end $$;

commit;
