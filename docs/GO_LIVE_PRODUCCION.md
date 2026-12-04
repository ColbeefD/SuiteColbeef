# Go-live producción SSO — WorkColbeef

Servidor: `192.168.20.205`  
Portal: `http://192.168.20.205:8000`  
Rama WorkColbeef: `master` (`bb6848e` o posterior)

## Estado previo (ya cumplido)

- SSO publicado en las ramas principales de las 15 aplicaciones.
- WorkColbeef `master` con login central, permisos, aprovisionamiento y login sin PIN.
- Script de despliegue: `scripts/windows/deploy-sso-production.ps1`
- Reinicio controlado: `scripts/windows/restart-sso-production.ps1`

## Orden exacto el día del corte

### 1. Ventana y respaldo externo

1. Avisa a usuarios de la ventana de corte.
2. Respalda manualmente las bases de las aplicaciones críticas.
3. Confirma que el servidor tiene Git, PHP, Composer, Node, npm, Python y mysqldump.

### 2. Secretos (solo en el servidor, nunca en Git)

```powershell
cd C:\Users\USUARIO\Documents\Suite
powershell -NoProfile -ExecutionPolicy Bypass `
  -File scripts\windows\prepare-production-secrets.ps1
```

Ese script genera secretos aleatorios en:

```text
C:\Users\USUARIO\Documents\.workcolbeef-production\secrets\
```

Copia:

- el bloque de `laravel.env.snippet` dentro de `Suite\laravel\.env`
- cada `WORKCOLBEEF_SSO_CLIENT_SECRET` y `WORKCOLBEEF_PROVISIONING_SECRET` al `.env` de su aplicación
- deja `WORKCOLBEEF_SSO_ENABLED=true` y `WORKCOLBEEF_BASE_URL=http://192.168.20.205:8000`

### 3. Registrar clientes SSO una sola vez

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File scripts\windows\register-sso-clients.ps1 -Apply
```

Guarda los secretos mostrados en cada `.env` de aplicación.  
Si un cliente ya existe y no quieres rotarlo, usa `-ActivateOnly`.

### 4. Simulación obligatoria

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File scripts\windows\deploy-sso-production.ps1
```

No continúes si falla.

### 5. Detener procesos viejos no administrados

Antes de la primera ejecución con `-Apply`, detén a mano los servicios antiguos que ocupen estos puertos:

`8000 8010 8004 8501 8502 8088 7000 8009 8016 4000 5175 8081 8100 8765 5005 3020 8007 4173`

El reiniciador solo mata procesos con PID propio.

### 6. Despliegue real

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File scripts\windows\deploy-sso-production.ps1 -Apply
```

Eso:

1. respalda WorkColbeef;
2. actualiza los 16 repos por avance rápido;
3. instala dependencias y compila;
4. migra;
5. activa clientes SSO;
6. reinicia servicios;
7. reprovisiona usuarios y roles.

### 7. Contraseñas (obligatorio en producción)

En producción **todos** los usuarios con contraseña temporal deben quedar con
`must_change_password = true`. Hasta que cambien la clave:

- el portal no entrega aplicaciones;
- el SSO no abre ningún módulo.

Al crear o resetear usuario desde admin, el portal ya lo marca. Si importas o
reprovisionas cuentas reales, verifica el flag antes de comunicar accesos.
La demo local puede desactivarlo; **producción no**.

### 8. Prueba de humo (15 minutos)

| Usuario | Qué validar |
|---|---|
| admin TI | entra al portal, ve administración y crea/edita un acceso |
| usuario nuevo / reset | login pide cambio de contraseña; sin SSO hasta completarlo |
| `director.controller@colbeef.com` | cambia clave si aplica, luego abre Planner sin login secundario |
| `control.interno@colbeef.com` | entra a Planner como member |
| `lider.proyectos@colbeef.com` | entra a Planner como member |
| un usuario Juricom real | abre Juricom por SSO |
| un usuario Contabilidad | abre Contabilidad por SSO |
| un usuario sin permiso | no ve el módulo restringido |

### 9. Si algo falla

1. No sigas reprovisionando.
2. Lee `C:\Users\USUARIO\Documents\.workcolbeef-production\logs\*.err.log`
3. Restaura el SQL/SQLite del respaldo fechado de WorkColbeef
4. Haz `git revert` del commit problemático; no uses `reset --hard`
5. Reinicia:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File scripts\windows\restart-sso-production.ps1 -Apply
```

## Mapa de aplicaciones SSO

| App | Puerto | Callback | Audience |
|---|---:|---|---|
| Juricom | 8010 | `/auth/sso/workcolbeef` | `juricom` |
| Desposte / Orion | 8004 | `/auth/sso/workcolbeef` | `orion-desposte` |
| Inventarios | 8501 | `/` | `inventarios` |
| App Logística | 8088 | `/login.php` | `app-logistica` |
| Contabilidad | 7000 | `/auth/sso/workcolbeef` | `contabilidad` |
| Contratistas | 8009 | `/auth/sso/workcolbeef` | `contratista` |
| Canales | 8016 | `/auth/sso/workcolbeef` | `canales` |
| Inv Controller | 5175 | `/auth/sso/workcolbeef` | `inv-controller` |
| Colbeef-Ops | 8081 | `/auth/sso/workcolbeef` | `colbeef-ops` |
| Pago proveedores | 8100 | `/auth/sso/workcolbeef` | `pago-proveedores` |
| Gestión cartera | 8765 | `/auth/sso/workcolbeef` | `gestion-cartera` |
| FaceCOL / Admin GH | 5005 | `/auth/sso/workcolbeef` | `facecol` |
| Focales Bienestar | 3020 | `/auth/sso/workcolbeef` | `focales-bienestar` |
| Inventario lenguas | 8007 | `/auth/sso/workcolbeef` | `lenguas` |
| Planner Controller | 4173 | `/auth/sso/workcolbeef` | `planner-controller` |

Apps sin SSO (solo permiso de portal): Gestión humana, Control operativo, Validador OD, Rendimientos, Analyzer, Agent Bull, Power BI, Despacho de lenguas `8005`, Simulador Logístico.

## Checklist final

- [ ] Respaldos externos listos
- [ ] Secretos generados y pegados en cada `.env`
- [ ] Clientes SSO registrados
- [ ] Simulación del deploy en verde
- [ ] Puertos viejos liberados
- [ ] `deploy-sso-production.ps1 -Apply` completado
- [ ] Usuarios reales con `must_change_password = true` (salvo los que ya cambiaron)
- [ ] Pruebas de humo OK (incluye flujo de cambio de contraseña)
- [ ] Comunicación a usuarios enviada (primera vez: entrar y cambiar clave)
