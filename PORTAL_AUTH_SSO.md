# Identidad central y SSO de WorkColbeef

## Estado

La rama `WorkColbeef-union` incorpora autenticación individual, autorización
por aplicación y el piloto SSO con Juricom. La contraseña maestra anterior se
mantiene únicamente como respaldo transitorio para las rutas administrativas
existentes.

El backend soportado para este flujo es Laravel. `server.js` no implementa
usuarios, permisos ni SSO.

## Modelo

- `users`: identidad, rol global, estado y versión de sesión.
- `applications`: catálogo de programas y tipo de acceso.
- `application_user`: permisos explícitos de usuarios normales.
- `sso_clients`: clientes confiables y hash de su secreto.
- `sso_authorization_codes`: códigos con hash, vencimiento y consumo único.
- `audit_logs`: accesos y cambios administrativos relevantes.

Los administradores tienen acceso a todas las aplicaciones activas. Los demás
usuarios solo reciben las aplicaciones asignadas en `application_user`.

## Preparación inicial

```powershell
cd laravel
php artisan migrate --force
php artisan portal:create-admin usuario correo@colbeef.com --name="Nombre completo"
php artisan portal:sso-client juricom juricom http://192.168.20.205:8010 --name=Juricom
php artisan optimize:clear
```

Los dos comandos solicitan o generan secretos sin escribir contraseñas en el
código. El secreto mostrado por `portal:sso-client` debe copiarse una sola vez
al `.env` del backend de Juricom:

```dotenv
WORKCOLBEEF_SSO_ENABLED=false
WORKCOLBEEF_BASE_URL=http://192.168.20.205:8000
WORKCOLBEEF_SSO_EXCHANGE_PATH=/api/sso/exchange
WORKCOLBEEF_SSO_CLIENT_ID=juricom
WORKCOLBEEF_SSO_CLIENT_SECRET=valor-generado
WORKCOLBEEF_SSO_TIMEOUT_SECONDS=5
```

En WorkColbeef debe configurarse un secreto de firma de al menos 32 caracteres:

```dotenv
PORTAL_AUTH_SECRET=valor-aleatorio-largo
PORTAL_AUTH_COOKIE=workcolbeef_user_token
PORTAL_AUTH_TTL_MINUTES=480
SSO_CODE_TTL_SECONDS=60
```

## Flujo de usuario

1. La persona inicia sesión en WorkColbeef.
2. Laravel entrega una cookie JWT `HttpOnly` y devuelve sus aplicaciones.
3. El frontend oculta módulos no autorizados.
4. Al abrir Juricom, WorkColbeef comprueba nuevamente el permiso en el backend.
5. Se genera un código aleatorio de un solo uso y se guarda únicamente su
   SHA-256.
6. El navegador llega a Juricom con `sso_code`.
7. Juricom intercambia el código servidor-a-servidor.
8. WorkColbeef valida cliente, secreto, audience, vigencia, usuario y consumo
   atómico.
9. Juricom vincula al usuario local y emite su propio JWT.

Ocultar una tarjeta es solo experiencia de usuario. La autorización efectiva
se realiza en los endpoints de WorkColbeef y debe mantenerse también dentro de
cada aplicación.

## Contrato de intercambio

```http
POST /api/sso/exchange
X-SSO-Client-Id: juricom
X-SSO-Client-Secret: <secreto>
Content-Type: application/json

{"code":"...","audience":"juricom"}
```

Respuesta:

```json
{
  "active": true,
  "sub": "25",
  "username": "juan.perez",
  "name": "Juan Pérez",
  "email": "juan.perez@colbeef.com"
}
```

Un código vencido, reutilizado, asociado a otro cliente o presentado con
credenciales incorrectas responde `401` sin revelar cuál validación falló.

## Administración

La sección Administración solo aparece para `role=admin`. Permite:

- Crear y editar usuarios.
- Activar o bloquear cuentas.
- Asignar programas.
- Registrar o actualizar aplicaciones.
- Consultar estadísticas y gestionar PQR mediante las rutas existentes.

Editar un usuario incrementa `token_version`, lo que invalida inmediatamente
sus sesiones anteriores. Un administrador no puede desactivarse ni retirarse
su propio rol desde la interfaz.

## Despliegue piloto

1. Respaldar la base de datos.
2. Desplegar WorkColbeef y ejecutar la migración.
3. Crear las cuentas administrativas individuales.
4. Crear el cliente Juricom y guardar el secreto en su servidor.
5. Mantener `WORKCOLBEEF_SSO_ENABLED=false`.
6. Crear en WorkColbeef un usuario cuyo `username` coincida exactamente con un
   usuario activo de Juricom.
7. Asignarle la aplicación Juricom.
8. Activar SSO únicamente en Juricom y reiniciarlo.
9. Probar con una cuenta sin privilegios administrativos.

La red interna no sustituye el cifrado. Antes de producción, ambos servicios
deben publicarse por HTTPS para proteger contraseña, cookie, código y secreto
de cliente.

## Rollback

1. Desactivar `WORKCOLBEEF_SSO_ENABLED` en Juricom.
2. Reiniciar Juricom.
3. Los usuarios conservan su login local.
4. WorkColbeef puede mantener las tablas nuevas; no es necesario borrar
   vinculaciones ni datos para desactivar el piloto.
