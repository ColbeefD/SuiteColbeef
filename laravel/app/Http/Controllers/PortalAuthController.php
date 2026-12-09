<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\PortalTokenService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

class PortalAuthController extends Controller
{
    public function login(
        Request $request,
        PortalTokenService $tokens,
        AuditLogger $audit
    ): JsonResponse {
        $validated = $request->validate([
            'username' => 'required|string|max:190',
            'password' => 'required|string|max:200',
        ]);

        $login = Str::lower(trim($validated['username']));
        $key = 'portal-login:'.$request->ip().'|'.$login;
        if (RateLimiter::tooManyAttempts($key, 8)) {
            return response()->json([
                'ok' => false,
                'error' => 'Demasiados intentos. Espera antes de volver a intentar.',
            ], 429);
        }

        $user = User::query()
            ->whereRaw('LOWER(username) = ?', [$login])
            ->orWhereRaw('LOWER(email) = ?', [$login])
            ->first();

        if (! $user || ! $user->is_active || ! Hash::check($validated['password'], $user->password)) {
            RateLimiter::hit($key, 300);
            $audit->write($request, 'auth.login_failed', $user);

            return response()->json([
                'ok' => false,
                'error' => 'Usuario o contraseña incorrectos.',
            ], 401);
        }

        RateLimiter::clear($key);
        $audit->write($request, 'auth.login', $user);

        return response()
            ->json(['ok' => true, 'authenticated' => true, ...$this->sessionPayload($user)])
            ->withCookie($tokens->cookie($tokens->issue($user)));
    }

    public function session(Request $request, PortalTokenService $tokens): JsonResponse
    {
        $user = $tokens->userFromRequest($request);

        return response()->json($user
            ? ['ok' => true, 'authenticated' => true, ...$this->sessionPayload($user)]
            : [
                'ok' => true,
                'authenticated' => false,
                'setup_required' => ! User::query()->exists(),
            ]);
    }

    public function logout(
        Request $request,
        PortalTokenService $tokens,
        AuditLogger $audit
    ): JsonResponse {
        $user = $tokens->userFromRequest($request);
        if ($user) {
            $audit->write($request, 'auth.logout', $user);
        }

        return response()
            ->json(['ok' => true])
            ->withCookie($tokens->forgetCookie());
    }

    public function changePassword(
        Request $request,
        PortalTokenService $tokens,
        AuditLogger $audit
    ): JsonResponse {
        /** @var User $user */
        $user = $request->attributes->get('portal_user');
        $validated = $request->validate([
            'current_password' => 'required|string|max:200',
            'password' => 'required|string|min:8|max:200|confirmed',
        ]);

        if (! Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'ok' => false,
                'error' => 'La contraseña temporal no es correcta.',
            ], 422);
        }
        if (Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'ok' => false,
                'error' => 'La nueva contraseña debe ser diferente.',
            ], 422);
        }

        $user->password = $validated['password'];
        $user->must_change_password = false;
        $user->token_version++;
        $user->save();
        $audit->write($request, 'auth.password_changed', $user);

        return response()
            ->json(['ok' => true, 'authenticated' => true, ...$this->sessionPayload($user)])
            ->withCookie($tokens->cookie($tokens->issue($user)));
    }

    private function sessionPayload(User $user): array
    {
        $query = Application::query()->where('is_active', true)->orderBy('sort_order');
        $query->whereHas('users', function ($users) use ($user) {
            $users->whereKey($user->id)
                ->where(function ($pivot) {
                    $pivot
                        ->whereNull('application_user.provisioning_status')
                        ->orWhere('application_user.provisioning_status', 'not_required')
                        ->orWhere(function ($ready) {
                            $ready
                                ->where('application_user.provisioning_status', 'ready')
                                ->where(function ($local) {
                                    $local
                                        ->where('applications.sso_type', '!=', 'workcolbeef_code')
                                        ->orWhere(function ($sso) {
                                            $sso
                                                ->whereNotNull('application_user.local_user_id')
                                                ->where('application_user.local_user_id', '!=', '');
                                        });
                                });
                        });
                });
        });

        return [
            'user' => [
                'id' => $user->id,
                'username' => $user->username,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'department' => $user->department,
                'job_title' => $user->job_title,
                'is_admin' => $user->isAdmin(),
                'must_change_password' => $user->must_change_password,
            ],
            'applications' => $user->must_change_password ? [] : $query->get([
                'slug',
                'name',
                'module_slug',
                'module_name',
                'base_url',
                'sso_type',
            ]),
        ];
    }
}
