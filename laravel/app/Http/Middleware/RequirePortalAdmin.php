<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequirePortalAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->attributes->get('portal_user');
        if (! $user || ! $user->isAdmin()) {
            return response()->json(['ok' => false, 'error' => 'Acceso administrativo requerido.'], 403);
        }

        return $next($request);
    }
}
