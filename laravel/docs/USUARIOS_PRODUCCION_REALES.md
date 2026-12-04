# Usuarios encontrados en las bases reales

**Fecha:** 30 de octubre de 2026  
**Modo de extracción:** solo lectura  
**Objetivo:** inventariar las cuentas reales que deben copiarse y vincularse en WorkColbeef local.

> No se copiaron contraseñas ni hashes. Durante esta auditoría no se modificaron
> las bases productivas.

## Resumen

| Aplicación | Base real | Cuentas encontradas | Estado |
|---|---|---:|---|
| Juricom | `Juridica` | 36 | Accesible |
| Contabilidad | `contabilidad` | 40 | Accesible |
| Desposte | `orion` | 6 | Accesible |
| Inventarios | `inventario_subproductos` | 13 | Accesible |
| App Logística | `db_logimeat` | 7 | Accesible |
| Inv Controller | `inventarios_bodegas` | 19 | Accesible |
| Colbeef-Ops | `colbeef_ops` | 20 | Accesible; 1 inactiva |
| Pago Proveedores | `pago_proveedores` | 2 | Accesible |
| Liberación de canales | `liberacion_canales` | 12 | Validada y actualizada el 28 de octubre |
| Control de contratistas | Configuración efectiva desconocida | Desconocido | Base real no accesible |

Se tienen identificadas **155 cuentas** en nueve aplicaciones reales. Control de
contratistas permanece pendiente porque su base productiva no puede consultarse
desde este equipo.

## Resultado de la copia local

- 83 identidades únicas se consolidaron desde las cuentas productivas activas.
- 49 identidades ya existían en WorkColbeef.
- 34 usuarios nuevos fueron creados localmente.
- WorkColbeef local quedó con **88 usuarios** y **184 vinculaciones**.
- 160 vinculaciones tienen un rol local recuperado.
- Los 12 usuarios reales de Canales quedaron vinculados con su ID y rol local.
- Los 34 usuarios nuevos tienen contraseña temporal y cambio obligatorio al ingresar.
- Cinco cuentas genéricas quedaron fuera de la importación automática: `controller`,
  `contabilidad`, `consulta` y dos cuentas llamadas `panel`.
- No se escribió ningún dato en las bases productivas.

## Juricom — 36 cuentas

| ID | Nombre | Usuario/correo | Rol | Estado WorkColbeef |
|---:|---|---|---|---|
| 1 | Administrador | `gerencia2026*` | `admin` | Revisión manual |
| 20 | Carlos Andrés Rincón Sarmiento | `director.surtidores@colbeef.com` | `lider_aprobador` | Pendiente |
| 21 | Roberto Carlos Hernández Urzola | `gerencia.comercial@colbeef.com` | `lider_aprobador` | Pendiente |
| 22 | Nidia Rocío Gómez Martínez | `gerencia.juridica@colbeef.com` | `lider_aprobador` + `juridica` | Pendiente |
| 23 | María Filomena Segura Barrera | `director.planta@colbeef.com` | `lider_aprobador` | Pendiente |
| 24 | Wilhelm Arley Quesada Zorrilla | `director.controller@colbeef.com` | `lider_aprobador` | Pendiente |
| 25 | Diego Fernando Serrano Ardila | `gerencia.financiera@colbeef.com` | `lider_aprobador` | Pendiente |
| 26 | Hans Sebastián Toro González | `gerencia.general@colbeef.com` | `lider_aprobador` | Pendiente |
| 27 | Fausto Andrés Arenas Sarmiento | `coordinacion.corrales@colbeef.com` | `solicitante` | Pendiente |
| 30 | Said Julián Fernández Gómez | `coordinacion.juridica@colbeef.com` | `solicitante` + `juridica` | Pendiente |
| 31 | Paula Andrea Isidro Arcila | `coordinacion.lyd@colbeef.com` | `solicitante` | Pendiente |
| 32 | Leonardo Luis Lara Luna | `coordinacion.tecnologia@colbeef.com` | `solicitante` | Pendiente |
| 33 | Paola Andrea Muñoz Bernal | `jefe.mercadeo@colbeef.com` | `solicitante` | Pendiente |
| 34 | Liliana María Osorio Estrada | `contador@colbeef.com` | `solicitante` + `contabilidad` | Pendiente |
| 35 | Viviana Andrea Pineda Triana | `coordinacion.tesoreria@colbeef.com` | `solicitante` + `tesoreria` | Pendiente |
| 36 | Kevin Andrés Rey Rodríguez | `coordinacion.ambiental@colbeef.com` | `solicitante` | Pendiente |
| 37 | Bairon Reyes Noreña | `coordinacion.compras@colbeef.com` | `solicitante` + `compras` | Pendiente |
| 40 | Sergio Omar Romero Pedraza | `coordinacion.linea@colbeef.com` | `solicitante` | Pendiente |
| 41 | Yudy Andrea Rubiano Lemus | `coordinacion.calidad@colbeef.com` | `solicitante` | Pendiente |
| 42 | Jefferson Alexander Suárez Quiñones | `siso@colbeef.com` | `solicitante` | Pendiente |
| 44 | Jhon | `info@colbeef.com` | `compras` | Pendiente |
| 45 | Luis | `almacen@colbeef.com` | `compras` | Pendiente |
| 46 | Sarai | `gestor.compras@colbeef.com` | `compras` | Pendiente |
| 47 | Auxiliar Contable 1 | `aux.contable1@colbeef.com` | `contabilidad` | Pendiente |
| 57 | Edgar | `mantenimiento@colbeef.com` | `solicitante` | Pendiente |
| 66 | Miguel | `planeador.colbeef@soatsas.com` | `solicitante` | Autorizado por el usuario |
| 67 | Diego | `lider.proyectos@colbeef.com` | `proyectos` + `solicitante` | Pendiente |
| 68 | Wilmar | `analista.compras2@colbeef.com` | `compras` | Pendiente |
| 69 | Gerente | `gerencia` | `admin` | Revisión manual |
| 70 | Cindy | `coordinacion.gestionhumana@colbeef.com` | `solicitante` | Pendiente |
| 71 | Sin nombre | `aux.mantenimiento@colbeef.com` | `solicitante` | Autorizado por el usuario |
| 72 | Desarrollo Tecnología | `desarrollo.tecnologia@colbeef.com` | `proyectos` | Pendiente |
| 73 | Laura | `control.interno@colbeef.com` | `solicitante` | Pendiente |
| 74 | Carlos | `gestor.contable2@colbeef.com` | `contabilidad` | Autorizado por el usuario |
| 75 | Marlon Orduz | `coordinacion.subproductos@colbeef.com` | `solicitante` | Pendiente |
| 76 | Diego | `planillaje1@colbeef.com` | `solicitante` | Pendiente |

## Contabilidad — 40 cuentas

| ID | Nombre | Usuario | Rol | Permiso especial |
|---:|---|---|---|---|
| 1 | Administrador | `gerencia` | `admin` | Administración total |
| 2 | Auxiliar contable 1 | `aux.contable1@colbeef.com` | `contabilidad` | — |
| 3 | Gestor contable | `gestor.contable@colbeef.com` | `contabilidad` | — |
| 4 | Gestor contable 2 | `gestor.contable2@colbeef.com` | `contabilidad` | — |
| 5 | Liliana M. Osorio | `contador@colbeef.com` | `contabilidad` | — |
| 8 | Hans Sebastián Toro González | `gerencia.general@colbeef.com` | `lider` | — |
| 9 | Diego Fernando Serrano Ardila | `gerencia.financiera@colbeef.com` | `lider` | — |
| 10 | Roberto Carlos Hernández Urzola | `gerencia.comercial@colbeef.com` | `lider` | Precio oficial |
| 11 | Wilhelm Arley Quesada Zorrilla | `director.controller@colbeef.com` | `lider` | — |
| 12 | Nidia Rocío Gómez Martínez | `gerencia.juridica@colbeef.com` | `lider` | — |
| 13 | María Filomena Segura Barrera | `director.planta@colbeef.com` | `lider` | — |
| 14 | Yudy Andrea Rubiano Lemus | `coordinacion.calidad@colbeef.com` | `lider` | — |
| 15 | Bairon Reyes Noreña | `coordinacion.compras@colbeef.com` | `lider` | — |
| 16 | Paola Andrea Muñoz Bernal | `jefe.mercadeo@colbeef.com` | `lider` | — |
| 17 | Alexander Rodríguez Ruiz | `direccion.proyectos@colbeef.com` | `lider` | Costo PyF |
| 18 | Sergio Omar Romero Pedraza | `coordinacion.linea@colbeef.com` | `lider` | — |
| 19 | Viviana Andrea Pineda Triana | `coordinacion.tesoreria@colbeef.com` | `lider` | — |
| 20 | Leonardo Luis Lara Luna | `coordinacion.tecnologia@colbeef.com` | `lider` | — |
| 21 | Said Julián Fernández Gómez | `coordinacion.juridica@colbeef.com` | `lider` | — |
| 22 | Fausto Andrés Arenas Sarmiento | `coordinacion.corrales@colbeef.com` | `lider` | — |
| 23 | Marlon Alexis Orduz Solano | `coordinacion.subproductos@colbeef.com` | `lider` | — |
| 24 | Robinson Vargas Durán | `desposte@colbeef.com` | `lider` | — |
| 25 | Mauricio León Díaz | `coordinacion.logistico@colbeef.com` | `lider` | — |
| 26 | Auxiliar de cartera | `aux.cartera@colbeef.com` | `lider` | — |
| 27 | Bienestar social | `bienestarsocial@colbeef.com` | `lider` | — |
| 28 | Magaly Sandoval Alquichire | `gestor.contratacion@colbeef.com` | `lider` | — |
| 29 | Almacén | `almacen@colbeef.com` | `lider` | — |
| 30 | Gestor de compras | `gestor.compras@colbeef.com` | `lider` | — |
| 31 | Wilmar | `analista.compras2@colbeef.com` | `lider` | — |
| 32 | Diego | `lider.proyectos@colbeef.com` | `lider` | — |
| 33 | Cindy | `coordinacion.gestionhumana@colbeef.com` | `lider` | — |
| 34 | Edgar | `mantenimiento@colbeef.com` | `lider` | — |
| 35 | Paula Andrea Isidro Arcila | `coordinacion.lyd@colbeef.com` | `lider` | — |
| 36 | Miguel | `planeador.colbeef@soatsas.com` | `lider` | Autorizado por el usuario |
| 37 | Kevin Andrés Rey Rodríguez | `coordinacion.ambiental@colbeef.com` | `lider` | — |
| 38 | Jefferson Alexander Suárez Quiñones | `siso@colbeef.com` | `lider` | — |
| 39 | Facturas electrónicas | `facturas.electronicas@colbeef.com` | `contabilidad` | — |
| 40 | Sergio Andrés Mancera | `aux.operaciones@colbeef.com` | `lider` | — |
| 41 | Camilo Andrés Rojas | `aux.servicioalcliente@colbeef.com` | `lider` | — |
| 42 | Fabio Andrés Pereira | `cartera@colbeef.com` | `lider` | — |

## Desposte — 6 cuentas

| ID | Nombre | Usuario | Rol |
|---:|---|---|---|
| 1 | Coordinación Desposte | `coordinacion.desposte@colbeef.com` | `admin` |
| 2 | Desarrollo | `desarrollo.tecnologia@colbeef.com` | `admin` |
| 4 | Laura | `control.interno@colbeef.com` | `user` |
| 5 | Gerencia | `gerencia@colbeef.com` | `admin` |
| 6 | Gerencia | `gerencia` | `admin` |
| 8 | Director Controller | `director.controller@colbeef.com` | `admin` |

## Inventarios — 13 cuentas

La base real no tiene columnas `activo` ni `workcolbeef_user_id`.

| ID | Nombre/usuario | Correo | Rol |
|---:|---|---|---|
| 1 | `daniel almeida` | `admin@colbeef.com` | `Super Admin` |
| 8 | `marlon orduz` | — | `Operador` |
| 10 | `Hector anton` | — | `Operador` |
| 11 | `Michel Rodriguez` | — | `Super Admin` |
| 12 | `gerencia` | — | `Consulta` |
| 14 | `Sergio romero` | — | `Administrador` |
| 15 | `control` | — | `Consulta` |
| 16 | `calidad` | — | `Medico Veterinario` |
| 17 | `Jahir espitia` | — | `Consulta` |
| 19 | `sharol quiñonez` | — | `Consulta` |
| 20 | `mauricio leon` | — | `Administrador` |
| 21 | `director.controller@colbeef.com` | `director.controller@colbeef.com` | `Consulta` |
| 22 | `george rondon` | — | `Consulta` |

Estas cuentas sin correo requieren un mapeo manual hacia sus usuarios corporativos antes de copiarlas.

## App Logística — 7 cuentas

| ID | Nombre/login | Correo | Rol efectivo |
|---:|---|---|---|
| 2 | ANALISTA TIC | `analista.tic@colbeef.com` | `Super Admin` |
| 4 | AUXILIAR LOGÍSTICA | `aux.logistica@colbeef.com` | `Operativo` |
| 5 | GESTOR LOGÍSTICA | `logistica.desposte@colbeef.com` | `Administrador` |
| 6 | ANDREA RUBIANO | `coordinacion.calidad@colbeef.com` | `Operativo` |
| 7 | COORDINACIÓN LOGÍSTICA | `coordinacion.logistico@colbeef.com` | `Administrador` |
| 8 | consulta | — | `Operativo` |
| 9 | gerencia | `gerencia.general@colbeef.com` | `Administrador` |

Portal WorkColbeef: `coordinacion.logistico@colbeef.com` también ve **Rendimientos**
(permiso de enlace, sin SSO). Migración
`2026_12_04_000001_grant_rendimientos_to_coordinacion_logistica`.

## Inv Controller — 19 cuentas

| ID | Nombre | Usuario | Rol | Alcance |
|---:|---|---|---|---|
| 1 | Controller | `controller` | `controller` | General |
| 2 | Desarrollo | `desarrollo2.tecnologia@colbeef.com` | `admin` | Administración |
| 3 | Jefe de compras | `coordinacion.compras@colbeef.com` | `jefe` | Compras |
| 4 | Jefe de LYD | `coordinacion.lyd@colbeef.com` | `jefe` | LYD |
| 5 | Jefe de calidad | `coordinador.calidad@colbeef.com` | `jefe` | Calidad |
| 6 | Jefe ambiental | `coordinacion.ambiental@colbeef.com` | `jefe` | Ambiental |
| 7 | Jefe de desposte | `coordinacion.desposte@colbeef.com` | `jefe` | Desposte |
| 8 | Jefe de beneficios | `coordinacion.subproductos@colbeef.com` | `jefe` | Beneficios |
| 9 | Jefe de cajas | `coordinacion.logistico@colbeef.com` | `jefe` | Cajas |
| 10 | Director de planta | `coordinacion.linea@colbeef.com` | `director` | Planta |
| 11 | Director AYF | `gerencia.financiera@colbeef.com` | `director` | AYF |
| 12 | Contabilidad | `contabilidad` | `contabilidad` | General |
| 14 | Juan desarrollador | `juan.desarrollo` | `admin` | Administración |
| 15 | Laura Controller | `control.interno@colbeef.com` | `controller` | General |
| 16 | Ambiental | `encargado.ambiental` | `encargado` | Ambiental |
| 18 | Jefe Producción | `direccion.producion@colbeef.com` | `jefe` | LYD, desposte, beneficios y cajas |
| 19 | Contabilidad | `coordinacion.contabilidad@colbeef.com` | `contabilidad` | General |
| 20 | Sarai | `analista.compras1@colbeef.com` | `encargado` | Compras |
| 21 | Fabian | `analista.compras2@colbeef.com` | `encargado` | Compras |

> El rol real `encargado` todavía no está admitido por la configuración local de WorkColbeef. Debe agregarse antes de importarlo.

## Colbeef-Ops — 20 cuentas

| Nombre | Usuario/correo de referencia | Rol | Formularios/PCC | Activo |
|---|---|---|---|:---:|
| Administrador / Jefe de Área | `admin` | `ADMIN` | Todos | Sí |
| Adriana Buitrago | `inspector.calidad2` | `OPERARIO` | 24 | Sí |
| Adriana Higuera | `aux.calidad.desposte@colbeef.com` | `OPERARIO` | 24 | Sí |
| Arley Quesada | `director.controller@colbeef.com` | `ADMIN` | Todos | Sí |
| Bodega Desposte | `bodega.desposte` | `OPERARIO` | 24 | Sí |
| Brayan López | `analista.calidad1` | `OPERARIO` | 24 + PCC | Sí |
| Edinson Rodríguez | `edinsonrodriguez@colbeef.local` | `OPERARIO` | 24 | **No** |
| Eliana Portilla | `analista.sig@colbeef.com` | `OPERARIO` | 24 | Sí |
| Elver Pérez | `inspector.calidad6` | `OPERARIO` | 24 | Sí |
| Gerencia | `gerencia` | `OPERARIO` | 24 | Sí |
| Javer Hernández | `analista.calidad2` | `OPERARIO` | 24 | Sí |
| Jhonatan Arias | `inspector.calidad3` | `OPERARIO` | 24 | Sí |
| Karen Castañeda | `inspector.calidad4` | `OPERARIO` | 24 | Sí |
| Karen Miranda | `calidad.desposte@colbeef.com` | `OPERARIO` | 24 | Sí |
| Maggaly Oliveros | `inspector.calidad5` | `OPERARIO` | 24 | Sí |
| Michel Rodríguez | `Michelrodriguez@colbeef.local` | `OPERARIO` | 24 + PCC | Sí |
| Operario de Planta | `operario.auxiliar` | `OPERARIO` | 24 | Sí |
| Panel de Usabilidad | `panel` | `PANEL` | Solo analítica | Sí |
| Pedro Felipe Estupiñán | `inspector.calidad1` | `OPERARIO` | 24 | Sí |
| Yudy Andrea Rubiano Lemus | `coordinacion.calidad@colbeef.com` | `ADMIN` | Todos | Sí |

> `PANEL` existe en producción, pero aún no está admitido en la configuración central. Las cuentas con usuarios no corporativos deben conservar esos mismos nombres.

### Validación local de formatos

- 17 operarios de WorkColbeef quedaron aprovisionados en Colbeef-Ops local.
- Los 17 tienen al menos un formato asignado; ninguno quedó con acceso vacío.
- `ADMIN` conserva acceso global y no requiere asignaciones individuales.
- El sistema rechaza desde ahora crear o editar un `OPERARIO` sin formatos.
- Los 22 formatos disponibles localmente se vincularon por su código equivalente.
- `SALA_EMERGENCIA` y `BODEGA_INSUMOS_DESPOSTE` existen en producción, pero
  todavía no están disponibles en el catálogo local.

## Pago Proveedores — 2 cuentas

| ID | Nombre | Usuario | Rol |
|---:|---|---|---|
| 1 | Viviana Andrea Pineda Triana | `coordinacion.tesoreria@colbeef.com` | `admin` |
| 2 | Panel | `panel` | `operador` |

La migración productiva de Viviana quedó preparada con preflight, respaldo,
confirmación explícita y reversión en el proyecto Pago Proveedores. Todavía no
se aplicó sobre la base real.

## Liberación de canales — 12 cuentas

Estas identidades fueron extraídas de Canales y actualizadas en producción el
28 de octubre de 2026. Se conservaron los IDs, contraseñas, roles, estado e
historial. En esta revisión únicamente se corrigió su vinculación central local.

| ID | Nombre | Usuario de ingreso | Rol |
|---:|---|---|---|
| 11 | María Filomena Segura Barrera | `director.planta@colbeef.com` | `GERENCIA` |
| 7 | Yudy Andrea Rubiano Lemus | `coordinacion.calidad@colbeef.com` | `COORD CALIDAD` |
| 5 | Brayan López | `analista.calidad1` | `CALIDAD` |
| 3 | Javer Hernández | `analista.calidad2` | `CALIDAD` |
| 13 | Pedro Estupiñán | `inspector.calidad1` | `CALIDAD` |
| 8 | Adriana Buitrago | `inspector.calidad2` | `CALIDAD` |
| 6 | Jhonatan Arias | `inspector.calidad3` | `CALIDAD` |
| 16 | Karen Castañeda | `inspector.calidad4` | `CALIDAD` |
| 15 | Maggaly Oliveros | `inspector.calidad5` | `CALIDAD` |
| 2 | Sergio Romero | `coordinacion.linea@colbeef.com` | `OPERACIONES` |
| 12 | Marlon Orduz | `coordinacion.subproductos@colbeef.com` | `VISTA` |
| 14 | Pasante Operaciones | `aux.operaciones@colbeef.com` | `VISTA` |

## Bases reales pendientes

### Control de contratistas

- La aplicación productiva está en `192.168.20.205:8009`.
- La configuración efectiva y su base no están disponibles desde este equipo.
- La base local `control_contratista_sso_test` contiene solamente dos cuentas de prueba.
- Se necesita una copia de la base real o acceso de solo lectura al servidor.

## Siguiente fase segura

1. Corregir la configuración central para admitir los roles reales `encargado` y `PANEL`.
2. Crear el archivo normalizado de importación únicamente con cuentas activas.
3. Usar el correo corporativo exacto como username cuando exista.
4. Conservar usernames como `inspector.calidad1` cuando no exista correo corporativo.
5. Importar en WorkColbeef local con contraseña temporal y cambio obligatorio.
6. Aprovisionar las aplicaciones locales de prueba; no escribir en producción.
7. Resolver manualmente cuentas genéricas, duplicadas o sin correo.

