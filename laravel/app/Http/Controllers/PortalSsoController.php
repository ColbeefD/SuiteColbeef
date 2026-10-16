<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\SsoAuthorizationCode;
use App\Models\SsoClient;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class PortalSsoController extends Controller
{
    public function authorize(
        Request $request,
        Application $application,
        AuditLogger $audit
    ): JsonResponse {
        $user = $request->attributes->get('portal_user');
        if (! $user->canAccessApplication($application)) {
            return response()->json(['ok' => false, 'error' => 'No tienes acceso a esta aplicación.'], 403);
        }
        if ($application->sso_type !== 'workcolbeef_code' || ! $application->sso_audience) {
            return response()->json(['ok' => false, 'error' => 'La aplicación no tiene SSO configurado.'], 422);
        }

        $client = SsoClient::query()
            ->where('audience', $application->sso_audience)
            ->where('is_active', true)
            ->first();
        if (! $client) {
            return response()->json(['ok' => false, 'error' => 'El cliente SSO no está configurado.'], 503);
        }
        if (! str_starts_with(
            rtrim($application->base_url, '/'),
            rtrim($client->redirect_base_url, '/')
        )) {
            return response()->json(['ok' => false, 'error' => 'La URL SSO no coincide con el cliente registrado.'], 503);
        }

        $next = $this->safeNext($request->input('next'));
        $plainCode = Str::random(64);
        SsoAuthorizationCode::query()
            ->where('expires_at', '<', now()->subDay())
            ->delete();
        SsoAuthorizationCode::query()->create([
            'code_hash' => hash('sha256', $plainCode),
            'user_id' => $user->id,
            'sso_client_id' => $client->id,
            'next_path' => $next,
            'expires_at' => now()->addSeconds(max(15, min(
                (int) config('portal_auth.sso_code_ttl_seconds', 60),
                120
            ))),
        ]);

        $query = ['sso_code' => $plainCode];
        if ($next) {
            $query['next'] = $next;
        }
        $separator = str_contains($application->base_url, '?') ? '&' : '?';
        $audit->write($request, 'sso.code_issued', $user, 'application', $application->id);

        return response()->json([
            'ok' => true,
            'url' => $application->base_url.$separator.http_build_query($query),
        ]);
    }

    public function exchange(Request $request, AuditLogger $audit): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'code' => 'required|string|min:32|max:200',
            'audience' => 'required|string|max:100',
        ]);
        if ($validator->fails()) {
            return response()->json(['ok' => false, 'error' => 'Cliente o código SSO inválido.'], 401);
        }
        $validated = $validator->validated();

        $clientId = trim((string) $request->header('X-SSO-Client-Id'));
        $clientSecret = (string) $request->header('X-SSO-Client-Secret');
        $client = SsoClient::query()
            ->where('client_id', $clientId)
            ->where('audience', $validated['audience'])
            ->where('is_active', true)
            ->first();

        if (! $client || ! Hash::check($clientSecret, $client->secret_hash)) {
            return response()->json(['ok' => false, 'error' => 'Cliente o código SSO inválido.'], 401);
        }

        $codeHash = hash('sha256', $validated['code']);
        $user = DB::transaction(function () use ($codeHash, $client) {
            $code = SsoAuthorizationCode::query()
                ->where('code_hash', $codeHash)
                ->where('sso_client_id', $client->id)
                ->lockForUpdate()
                ->first();

            if (! $code || $code->consumed_at || $code->expires_at->isPast()) {
                return null;
            }

            $user = $code->user()->first();
            if (! $user || ! $user->is_active) {
                return null;
            }

            $code->consumed_at = now();
            $code->save();

            return $user;
        });

        if (! $user) {
            return response()->json(['ok' => false, 'error' => 'Cliente o código SSO inválido.'], 401);
        }

        $audit->write($request, 'sso.code_exchanged', $user, 'sso_client', $client->id);

        return response()->json([
            'active' => true,
            'sub' => (string) $user->id,
            'username' => $user->username,
            'name' => $user->name,
            'email' => $user->email,
        ]);
    }

    private function safeNext(mixed $value): ?string
    {
        if (! is_string($value) || ! str_starts_with($value, '/app/') || str_contains($value, '\\')) {
            return null;
        }
        if (str_starts_with($value, '//') || parse_url($value, PHP_URL_HOST) !== null) {
            return null;
        }

        return mb_substr($value, 0, 500);
    }
}
