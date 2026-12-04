<?php

namespace App\Http\Middleware;

use App\Services\PortalTokenService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class VerifyPortalUser
{
    public function __construct(private readonly PortalTokenService $tokens)
    {
    }

    public function handle(Request $request, Closure $next): Response
    {
        $user = $this->tokens->userFromRequest($request);
        if (! $user) {
            return response()->json(['ok' => false, 'error' => 'No autenticado.'], 401);
        }

        Auth::setUser($user);
        $request->attributes->set('portal_user', $user);

        return $next($request);
    }
}
