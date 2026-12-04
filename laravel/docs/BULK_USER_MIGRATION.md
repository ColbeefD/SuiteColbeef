# Migración masiva de usuarios a WorkColbeef

Este procedimiento consolida cuentas por correo corporativo, crea una identidad
central y conserva el rol almacenado en cada aplicación. No importa contraseñas
locales ni modifica roles operativos.

## Reglas

- Solo se importan automáticamente correos `@colbeef.com` o
  `@colbeef.com.co`.
- Una persona obtiene la unión de las aplicaciones donde tiene una cuenta
  activa.
- Las cuentas sin correo o con coincidencias ambiguas quedan en `unmatched`;
  nunca se enlazan por aproximación.
- Los usuarios nuevos reciben una contraseña temporal y deben cambiarla antes
  de abrir aplicaciones o emitir códigos SSO.
- `workcolbeef_user_id` se aplica únicamente después de desplegar las
  migraciones SSO en todas las aplicaciones.

## Ejecución local

Desde la raíz de `Suite`:

```powershell
$env:WORKCOLBEEF_EXPORT_MYSQL_USER='usuario_solo_lectura'
$env:WORKCOLBEEF_EXPORT_MYSQL_PASSWORD='...'
python tools\export_workcolbeef_users.py
```

Desde `Suite/laravel`:

```powershell
php artisan migrate --force
php artisan portal:import-users storage/app/private/workcolbeef-users.json
$env:WORKCOLBEEF_IMPORT_PASSWORD='contraseña-temporal'
php artisan portal:import-users storage/app/private/workcolbeef-users.json --apply
```

El primer comando del importador es una simulación. `--apply` genera
`storage/app/private/workcolbeef-links.json`.

## Despliegue definitivo

1. Respaldar la base central y las tablas de usuarios de cada aplicación.
2. Desplegar las migraciones que agregan `workcolbeef_user_id`.
3. Ejecutar nuevamente el exportador contra producción.
4. Ejecutar el importador en la base central de producción. Esto genera IDs
   definitivos; no reutilizar el mapa producido localmente.
5. Validar todos los vínculos sin escribir:

```powershell
python ..\tools\apply_workcolbeef_links.py storage\app\private\workcolbeef-links.json
```

6. Solo si el preflight no presenta errores:

```powershell
python ..\tools\apply_workcolbeef_links.py storage\app\private\workcolbeef-links.json --apply
```

7. Verificar una cuenta por aplicación y mantener temporalmente disponible el
   login local durante la transición.

## Reversión

- Desactivar los clientes SSO centrales.
- Definir `WORKCOLBEEF_SSO_ENABLED=false` en las aplicaciones.
- Conservar `workcolbeef_user_id`; no es necesario eliminarlo para volver al
  login local.
