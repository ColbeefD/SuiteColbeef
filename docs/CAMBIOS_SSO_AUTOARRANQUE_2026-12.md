# Cambios de SSO, permisos y autoarranque — diciembre de 2026

## Motivo

Después de migrar los usuarios al SSO de WorkColbeef se detectaron tres problemas:

1. Los administradores veían aplicaciones que no tenían asignadas y eran enviados a destinos donde el acceso fallaba.
2. Una aplicación SSO podía mostrarse aunque el usuario todavía no tuviera una cuenta local vinculada.
3. En equipos portátiles, el formulario obligatorio de cambio de contraseña podía quedar fuera del área visible.

También se encontraron conflictos de inicio en Windows: más de un lanzador intentaba abrir WorkColbeef en el puerto 8000 y FaceCOL aprovisionaba por un puerto distinto al usado en producción.

## Cambios realizados

### Autorización y visibilidad

- El portal solo devuelve aplicaciones asignadas explícitamente al usuario.
- El rol `admin` ya no concede acceso implícito a todos los programas.
- Las aplicaciones SSO con estado `ready` solo se muestran si existe `local_user_id`.
- Se retiró el acceso global especial a Gestión Humana.
- Tarjetas, menús y resultados de búsqueda sin autorización se ocultan antes de mostrar el panel.
- Si el usuario no tiene módulos asignados se presenta un mensaje vacío en vez de enlaces inválidos.
- Se añadieron pruebas para administradores sin asignación y cuentas SSO sin vínculo local.

### Interfaz

- El formulario de cambio de contraseña se centra y admite desplazamiento vertical.
- Se compactaron campos y encabezado para pantallas de poca altura.
- Se agregaron versiones a los recursos CSS/JS para evitar caché obsoleta.
- Inventario y despacho de lenguas quedaron unificados en el acceso del puerto 8007.

### Producción y Windows

- `run-laravel.ps1` comprueba si el puerto ya está escuchando antes de iniciar Laravel.
- El lanzador `iniciar-suite.bat --auto` evita duplicar WorkColbeef en el puerto 8000.
- Se agregó `ensure-laragon-php-fastcgi.ps1` para asegurar los procesos PHP FastCGI requeridos por nginx.
- El aprovisionamiento de FaceCOL usa el puerto de producción 4005; DeepFace no debe ocupar el 8000.

## Consideraciones de despliegue

- No se incluyen bases de datos, archivos `.env`, contraseñas ni secretos.
- Las modificaciones locales de Laragon, accesos directos de Inicio y tareas de Windows no pertenecen a este repositorio y deben configurarse en cada servidor.
- Antes de desplegar, revisar `.env` y confirmar que las URL de aprovisionamiento correspondan a los puertos reales.
- Para revertir, se puede regresar este commit sin eliminar ni recrear ninguna base de datos.

## Verificación aplicada

- Validación de sintaxis PHP y JavaScript.
- Validación de diferencias con `git diff --check`.
- Comprobación en producción de visibilidad por asignación, formulario de contraseña y puertos SSO.
- La suite instalada no incluye dependencias de desarrollo de PHPUnit; las pruebas se añadieron para ejecutarse en CI o en una instalación con `composer install` completo.
