<?php

namespace App\Services;

use App\Models\User;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PortalTokenService
{
    public function issue(User $user): string
    {
        $now = time();
        $payload = [
            'iss' => (string) config('app.url'),
            'aud' => 'workcolbeef-portal',
            'sub' => (string) $user->id,
            'role' => $user->role,
            'ver' => $user->token_version,
            'iat' => $now,
            'nbf' => $now,
            'exp' => $now + ((int) config('portal_auth.ttl_minutes', 480) * 60),
            'jti' => (string) Str::uuid(),
        ];

        return JWT::encode($payload, $this->secret(), 'HS256');
    }

    public function userFromRequest(Request $request): ?User
    {
        $token = (string) $request->cookie((string) config('portal_auth.cookie_name'));
        if ($token === '') {
            return null;
        }

        try {
            $payload = (array) JWT::decode($token, new Key($this->secret(), 'HS256'));
        } catch (\Throwable) {
            return null;
        }

        if (($payload['aud'] ?? null) !== 'workcolbeef-portal') {
            return null;
        }

        $user = User::query()->find((int) ($payload['sub'] ?? 0));
        if (! $user || ! $user->is_active) {
            return null;
        }

        if ((int) ($payload['ver'] ?? 0) !== $user->token_version) {
            return null;
        }

        return $user;
    }

    public function cookie(string $token)
    {
        return cookie(
            (string) config('portal_auth.cookie_name'),
            $token,
            (int) config('portal_auth.ttl_minutes', 480),
            '/',
            null,
            request()->secure(),
            true,
            false,
            'lax'
        );
    }

    public function forgetCookie()
    {
        return cookie()->forget((string) config('portal_auth.cookie_name'), '/', null);
    }

    private function secret(): string
    {
        $secret = (string) config('portal_auth.secret');
        if (strlen($secret) < 32) {
            throw new \RuntimeException('PORTAL_AUTH_SECRET debe tener al menos 32 caracteres.');
        }

        return $secret;
    }
}
