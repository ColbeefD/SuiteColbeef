# Auditoría de usuarios, roles y vinculaciones WorkColbeef

**Fecha de auditoría:** 30 de octubre de 2026  
**Alcance:** diez aplicaciones integradas  
**Modo:** consultas de solo lectura; no se modificaron roles, usuarios ni permisos.

> **Actualización:** las anotaciones de este documento permitieron detectar que varias
> secciones usaban bases locales de prueba. El inventario corregido de las bases reales
> está en [`USUARIOS_PRODUCCION_REALES.md`](USUARIOS_PRODUCCION_REALES.md).

## Estados

- **Vinculado:** la cuenta local ya contiene su identificador de WorkColbeef.
- **Candidato:** existe una coincidencia exacta por correo corporativo, pero falta vincularla.
- **Revisión:** cuenta genérica, sin correo, con nombres contradictorios o con una coincidencia ambigua.

## Resumen

- WorkColbeef contiene 54 usuarios y 134 accesos a aplicaciones.
- Se recuperaron los roles reales almacenados en las diez aplicaciones.
- Juricom conserva 36 cuentas activas sin identificador de WorkColbeef.
- No se asignaron roles automáticamente durante la auditoría.
- Las cuentas genéricas `admin`, `panel`, `operario`, `controller` y `gerencia` no deben vincularse automáticamente.

## Juricom

| Nombre | Usuario corporativo | Rol local | Estado |
|---|---|---|---|
| Carlos Andrés Rincón Sarmiento | `director.surtidores@colbeef.com` | `lider_aprobador` | Candidato |
| Roberto Carlos Hernández Urzola | `gerencia.comercial@colbeef.com` | `lider_aprobador` | Revisión: el nombre central agrupa dos personas |
| Nidia Rocío Gómez Martínez | `gerencia.juridica@colbeef.com` | `lider_aprobador` + `juridica` | Candidato |
| María Filomena Segura Barrera | `director.planta@colbeef.com` | `lider_aprobador` | Candidato |
| Wilhelm Arley Quesada Zorrilla | `director.controller@colbeef.com` | `lider_aprobador` | Candidato |
| Diego Fernando Serrano Ardila | `gerencia.financiera@colbeef.com` | `lider_aprobador` | Candidato |
| Hans Sebastián Toro González | `gerencia.general@colbeef.com` | `lider_aprobador` | Candidato |
| Fausto Andrés Arenas Sarmiento | `coordinacion.corrales@colbeef.com` | `solicitante` | Candidato |
| Said Julián Fernández Gómez | `coordinacion.juridica@colbeef.com` | `solicitante` + `juridica` | Candidato |
| Paula Andrea Isidro Arcila | `coordinacion.lyd@colbeef.com` | `solicitante` | Candidato |
| Leonardo Luis Lara Luna | `coordinacion.tecnologia@colbeef.com` | `solicitante` | Candidato |
| Paola Andrea Muñoz Bernal | `jefe.mercadeo@colbeef.com` | `solicitante` | Candidato |
| Liliana María Osorio Estrada | `contador@colbeef.com` | `solicitante` + `contabilidad` | Candidato |
| Viviana Andrea Pineda Triana | `coordinacion.tesoreria@colbeef.com` | `solicitante` + `tesoreria` | Candidato |
| Kevin Andrés Rey Rodríguez | `coordinacion.ambiental@colbeef.com` | `solicitante` | Candidato |
| Bairon Reyes Noreña | `coordinacion.compras@colbeef.com` | `solicitante` + `compras` | Candidato |
| Sergio Omar Romero Pedraza | `coordinacion.linea@colbeef.com` | `solicitante` | Candidato |
| Yudy Andrea Rubiano Lemus | `coordinacion.calidad@colbeef.com` | `solicitante` | Candidato |
| Jefferson Alexander Suárez Quiñones | `siso@colbeef.com` | `solicitante` | Candidato |
| Jhon | `info@colbeef.com` | `compras` | Candidato |
| Almacén | `almacen@colbeef.com` | `compras` | Candidato |
| Gestor de compras | `gestor.compras@colbeef.com` | `compras` | Candidato |
| Auxiliar Contable 1 | `aux.contable1@colbeef.com` | `contabilidad` | Candidato |
| Edgar | `mantenimiento@colbeef.com` | `solicitante` | Candidato |
| Diego | `lider.proyectos@colbeef.com` | `proyectos` + `solicitante` | Candidato |
| Wilmar | `analista.compras2@colbeef.com` | `compras` | Candidato |
| Cindy | `coordinacion.gestionhumana@colbeef.com` | `solicitante` | Candidato |
| Auxiliar de mantenimiento | `aux.mantenimiento@colbeef.com` | `solicitante` | candidato para vinculacion
| Desarrollo Tecnología | `desarrollo.tecnologia@colbeef.com` | `proyectos` | Candidato |
| Laura | `control.interno@colbeef.com` | `solicitante` | Candidato |
| Gestor contable 2 | `gestor.contable2@colbeef.com` | `contabilidad` | si esta bien  
| Marlon Orduz | `coordinacion.subproductos@colbeef.com` | `solicitante` | Candidato |
| Diego | `planillaje1@colbeef.com` | `solicitante` | Candidato |

### Cuentas locales de Juricom sin vínculo seguro

| Nombre | Usuario | Rol | Motivo |
|---|---|---|---|
| Administrador | `gerencia2026*` | `admin` | No tiene correo corporativo |
| Gerente | `gerencia` | `admin` | Cuenta genérica sin correo |
| Miguel | `planeador.colbeef@soatsas.com` | `solicitante` | miguel puede entrar es permitido

## Contabilidad

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `admin` | Vinculado |
| Auxiliar Contable 1 | `aux.contable1@colbeef.com` | `contabilidad` | Vinculado |
| Gestor contable | `gestor.contable@colbeef.com` | `contabilidad` | Candidato |
| Gestor contable 2 | `gestor.contable2@colbeef.com` | `contabilidad` | Candidato |
| Liliana M. Osorio | `contador@colbeef.com` | `contabilidad` | Candidato |
| Almacén | `almacen@colbeef.com` | `lider` | Vinculado |
| Fausto Andrés Arenas Sarmiento | `coordinacion.corrales@colbeef.com` | `lider` | Vinculado |
| Auxiliar de cartera | `aux.cartera@colbeef.com` | `lider` | Vinculado |
| Bienestar social | `bienestarsocial@colbeef.com` | `lider` | Vinculado |

La cuenta local `gerencia`, con rol `admin`, requiere revisión manual porque no tiene correo corporativo.

## Control de contratistas

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `superadministrador` | Vinculado |
| Michel | `aux.tic2` | `superadministrador` | Vinculado |

## Desposte

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `admin` | Vinculado |
| Coordinación Desposte | `coordinacion.desposte@colbeef.com` | `admin` | Candidato | 
mirar si faltan mas usuarios  en la base de datos real

## Inventarios

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `Super Admin` | Vinculado |
| Michel | `aux.tic2` | `Consulta` | Vinculado |
mirar si faltan mas usuarios en la base de datos real

## App Logística

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `Super Admin` | Vinculado |
| Michel | `aux.tic2` | `Super Admin` | Vinculado |
| Auxiliar Logística | `aux.logistica@colbeef.com` | `Operativo` | Vinculado |
faltan mas usuarios tambien mirar en la base de datos real 
## Liberación de canales

| Nombre | Usuario | Rol local | Permiso adicional | Estado |
|---|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `ADMINISTRADOR` | Todos los módulos | Vinculado |
| Calidad, cuenta de prueba | `calidad.calidad` | `OPERACIONES` | Verificar titulación | Vinculado |
 lo mismo faltan muchos usuarios que estan las base de datos reales toca tenerlos listos y probarlos localmente
## Inv Controller

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `admin` | Vinculado |

lo mismo falta

## Colbeef-Ops

| Nombre | Usuario | Rol local | Formularios o alcance | Estado |
|---|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `ADMIN` | Todos los formularios | Vinculado |
| Michel | `aux.tic2` | `OPERARIO` | Cuatro formularios asignados | Vinculado |
| Calidad, cuenta de prueba | `calidad.calidad` | `OPERARIO` | `CONTROL_TEMP_PH_CANALES` | Vinculado |
| Administrador local | `admin` | `ADMIN` | Todos los formularios | Revisión |
| Operario de Planta | `operario` | `OPERARIO` | 22 formularios | Revisión |
| Panel de Usabilidad | `panel` | `PANEL` | Solo analítica | Revisión |
faltan bro muchos
## Pago Proveedores

| Nombre | Usuario | Rol local | Estado |
|---|---|---|---|
| TIC | `tecnologia@colbeef.com` | `admin` | Vinculado |
| Michel | `aux.tic2` | `operador` | Vinculado |
| Viviana Andrea | `viviana` | `admin` | Revisión: posible vínculo con Tesorería |
| Panel | `panel` | `operador` | Revisión: cuenta genérica |
igual
## Propuesta de aplicación

1. Vincular automáticamente únicamente las filas marcadas como **Candidato** mediante coincidencia exacta del correo.
2. Copiar a WorkColbeef el rol y los permisos recuperados de cada aplicación.
3. Mantener sin cambios las filas marcadas como **Revisión**.
4. No crear usuarios centrales para cuentas técnicas o genéricas.
5. Ejecutar primero la sincronización en las bases locales de prueba.
6. Verificar el acceso SSO de cada rol antes de preparar producción.

