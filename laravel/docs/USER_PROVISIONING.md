# Aprovisionamiento de usuarios desde WorkColbeef

WorkColbeef administra la identidad central, las aplicaciones visibles y el rol
local de cada persona. Cada aplicación continúa siendo responsable de aplicar
su propio modelo de autorización.

## Flujo

1. Un administrador crea o edita una persona en WorkColbeef.
2. Selecciona las aplicaciones y el rol local para cada una.
3. WorkColbeef guarda el acceso con estado `pending`.
4. Envía una solicitud firmada al endpoint interno de la aplicación.
5. La aplicación crea, vincula o actualiza su cuenta local.
6. El acceso pasa a `ready`. Si falla, queda en `error` y no se autoriza SSO.

Quitar una aplicación envía `active: false` antes de retirar el permiso central.
Desactivar una persona sincroniza `active: false` en todas sus aplicaciones.

## Contrato interno

`POST /api/internal/workcolbeef/users/sync`

```json
{
  "workcolbeef_user_id": "42",
  "username": "persona",
  "name": "Persona Ejemplo",
  "email": "persona@colbeef.com",
  "role": "operador",
  "permissions": {},
  "active": true
}
```

Respuesta:

```json
{
  "ok": true,
  "local_user_id": "17",
  "role": "operador",
  "active": true
}
```

La operación debe ser idempotente. Primero busca `workcolbeef_user_id`; solo
cuando no existe puede vincular por correo o usuario si la coincidencia es
única. Un conflicto de identidad responde HTTP `409`.

La contraseña central nunca se copia. Las altas locales reciben una contraseña
aleatoria no comunicada al usuario.

## Firma y protección contra repetición

Cada aplicación tiene un secreto independiente de al menos 32 caracteres:

```text
WORKCOLBEEF_PROVISIONING_SECRET
```

WorkColbeef envía:

- `X-WorkColbeef-Timestamp`: época Unix en segundos.
- `X-WorkColbeef-Signature`: HMAC-SHA256 hexadecimal.

El mensaje firmado es:

```text
<timestamp>.<cuerpo JSON exacto>
```

La aplicación rechaza firmas inválidas, secretos ausentes y solicitudes con más
de 300 segundos. La comparación debe ejecutarse en tiempo constante.

## Configuración

WorkColbeef define por aplicación:

- `*_PROVISIONING_URL`
- `*_PROVISIONING_SECRET`
- opcionalmente `*_PROVISIONING_ROLES`

El secreto central debe coincidir con el de la aplicación correspondiente. Los
secretos no se guardan en Git ni se incluyen en registros.

## Despliegue

1. Desplegar primero el endpoint en la aplicación, manteniendo el secreto.
2. Probar firma, alta, actualización, bloqueo y conflictos.
3. Configurar URL y secreto en WorkColbeef.
4. Ejecutar las migraciones centrales.
5. Editar un usuario piloto y comprobar estado `ready`.
6. Repetir por aplicación.

No se debe activar la configuración central antes de que el endpoint destino
esté desplegado: hacerlo dejará los accesos nuevos en estado `error`.
