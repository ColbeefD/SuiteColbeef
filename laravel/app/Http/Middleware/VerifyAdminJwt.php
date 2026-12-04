<?php

namespace App\Http\Middleware;

use App\Services\PortalTokenService;
use Closure;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Middleware que protege las rutas admin (alias "admin.jwt").
 *
 * Lee la cookie HttpOnly emitida por AdminAuthController, decodifica el JWT con
 * el secreto compartido y exige que el claim scope sea "admin". Ante fallo,
 * responde 401 JSON para peticiones de API o redirige a "/" para vistas HTML.
 *
 * @see \App\Http\Controllers\AdminAuthController
 */
class VerifyAdminJwt
{
    public function __construct(private readonly PortalTokenService $portalTokens)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        $portalCookie = $request->cookie((string) config('portal_auth.cookie_name'));
        if ($portalCookie) {
            $user = $this->portalTokens->userFromRequest($request);
            if (! $user) {
                return $this->unauthorized($request);
            }
            if (! $user->isAdmin()) {
                return response()->json(['ok' => false, 'error' => 'Acceso administrativo requerido.'], 403);
            }
            $request->attributes->set('portal_user', $user);

            return $next($request);
        }

        $cookieName = (string) config('admin.cookie_name', 'WorkColbeef_admin_token');
        $jwt = $request->cookie($cookieName);

        if (!$jwt) {
            return $this->unauthorized($request);
        }

        try {
            $payload = (array) JWT::decode(
                $jwt,
                new Key((string) config('admin.jwt_secret'), 'HS256')
            );

            if (($payload['scope'] ?? null) !== 'admin') {
                return $this->unauthorized($request);
            }
        } catch (\Throwable $e) {
            return $this->unauthorized($request);
        }

        return $next($request);
    }

    private function unauthorized(Request $request): Response
    {
        if ($request->expectsJson() || str_starts_with($request->path(), 'api/')) {
            return response()->json(['ok' => false, 'error' => 'No autorizado'], 401);
        }

        return redirect('/');
    }
}

