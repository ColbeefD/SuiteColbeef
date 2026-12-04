# Despliegue SSO en Windows

Este procedimiento actualiza la suite en `192.168.20.205`, aplica migraciones,
reinicia los procesos administrados y sincroniza los usuarios con sus roles
locales. No guarda contraseñas ni secretos en Git.

## Preparación única

1. Todos los repositorios deben existir bajo `C:\Users\USUARIO\Documents` y no
   tener cambios locales.
2. Cada aplicación debe conservar su `.env` de producción.
3. En `Suite\laravel\.env`, configurar un secreto aleatorio diferente para cada
   variable `*_PROVISIONING_SECRET`. El mismo valor debe estar como
   `WORKCOLBEEF_PROVISIONING_SECRET` en la aplicación correspondiente.
4. Configurar:

   ```dotenv
   WORKCOLBEEF_ALLOW_PRODUCTION_REPROVISION=true
   PLANNER_CONTROLLER_PROVISIONING_URL=http://127.0.0.1:4173/api/internal/workcolbeef/users/sync
   PLANNER_CONTROLLER_PROVISIONING_SECRET=secreto-aleatorio-de-64-caracteres
   ```

5. Registrar una sola vez el cliente de Planner y copiar el secreto mostrado a
   `planner_controller\.env` como `WORKCOLBEEF_SSO_CLIENT_SECRET`:

   ```powershell
   cd C:\Users\USUARIO\Documents\Suite\laravel
   php artisan portal:sso-client planner-controller planner-controller `
       http://192.168.20.205:4173 --name="Planner Controller"
   ```

6. Confirmar que existe un respaldo externo reciente de las bases de datos de
   las aplicaciones. El orquestador siempre crea además un respaldo fechado de
   la base central de WorkColbeef antes de migrar.

## Simulación obligatoria

La simulación valida herramientas, rutas, ramas, estado de Git, `.env` y
secretos. No descarga código ni modifica bases de datos:

```powershell
cd C:\Users\USUARIO\Documents\Suite
powershell -NoProfile -ExecutionPolicy Bypass `
    -File scripts\windows\deploy-sso-production.ps1
```

Solo para validar una copia de desarrollo, nunca en el servidor:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
    -File scripts\windows\deploy-sso-production.ps1 `
    -AllowDirty -SkipSecretValidation
```

## Primera ejecución

El reiniciador únicamente detiene procesos que él mismo haya iniciado mediante
sus archivos PID. Antes de la primera ejecución hay que detener manualmente los
procesos antiguos que ocupen los puertos de la suite. Esto evita terminar por
error un programa ajeno.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
    -File scripts\windows\deploy-sso-production.ps1 -Apply
```

El flujo:

1. valida los 16 repositorios y el host;
2. respalda WorkColbeef;
3. actualiza únicamente por avance rápido;
4. instala dependencias y compila frontends;
5. ejecuta migraciones idempotentes;
6. activa el cliente SSO de Planner;
7. reinicia y verifica los puertos;
8. reprovisiona todas las cuentas y permisos;
9. guarda un reporte JSON con los commits desplegados.

Respaldos, reportes y logs quedan en:

```text
C:\Users\USUARIO\Documents\.workcolbeef-production
```

## Planner Controller

La migración registra Planner en Power BI y prepara estos accesos:

- `director.controller@colbeef.com`: `admin`, perfil `arley`;
- `control.interno@colbeef.com`: `member`, perfil `laura`;
- `lider.proyectos@colbeef.com`: `member`, perfil `diego`.

El aprovisionamiento enlaza las cuentas por `workcolbeef_user_id` o por correo
corporativo inequívoco. Planner conserva sus roles, login local y datos.

## Rollback

1. No continuar si la simulación o un respaldo falla.
2. Revisar `logs\<servicio>.err.log` y el reporte de despliegue.
3. Volver cada repositorio al commit consignado en el reporte mediante un
   `git revert`; no usar `reset --hard`.
4. Restaurar la base central desde `backups\<fecha>` si la migración central
   debe revertirse.
5. Reiniciar los servicios:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass `
       -File scripts\windows\restart-sso-production.ps1 -Apply
   ```

La reprovisión masiva en endpoints no locales exige simultáneamente la variable
de entorno y la opción `--allow-production`; omitir cualquiera bloquea la
operación.
