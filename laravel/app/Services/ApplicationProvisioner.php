<?php

namespace App\Services;

use App\Models\Application;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

class ApplicationProvisioner
{
    public function isConfigured(Application $application): bool
    {
        $config = $this->applicationConfig($application);

        return filter_var($config['url'] ?? null, FILTER_VALIDATE_URL)
            && is_string($config['secret'] ?? null)
            && strlen($config['secret']) >= 32;
    }

    public function roles(Application $application): array
    {
        return array_values($this->applicationConfig($application)['roles'] ?? []);
    }

    public function permissionFields(Application $application): array
    {
        $config = $this->applicationConfig($application);
        $fields = array_values($config['permission_fields'] ?? []);
        foreach ($fields as &$field) {
            if (! isset($field['options_url'])) {
                continue;
            }
            $field['options'] = [];
            if (! $this->isConfigured($application)) {
                continue;
            }
            $timestamp = (string) time();
            $signature = hash_hmac('sha256', "{$timestamp}.", $config['secret']);
            try {
                $response = Http::timeout(max(1, (int) config('workcolbeef_provisioning.timeout_seconds', 5)))
                    ->acceptJson()
                    ->withHeaders([
                        'X-WorkColbeef-Timestamp' => $timestamp,
                        'X-WorkColbeef-Signature' => $signature,
                    ])
                    ->get($field['options_url']);
                if ($response->successful()) {
                    $field['options'] = collect($response->json('formats', []))
                        ->filter(fn ($format) => is_array($format)
                            && is_string($format['id'] ?? null)
                            && is_string($format['name'] ?? null))
                        ->map(fn ($format) => [
                            'value' => $format['id'],
                            'label' => trim(($format['code'] ?? '').' · '.$format['name'], ' ·'),
                        ])
                        ->values()
                        ->all();
                }
            } catch (Throwable) {
                // The form remains usable; provisioning will reject unknown IDs.
            }
        }
        unset($field);

        return $fields;
    }

    /**
     * @return array{local_user_id:string, role:?string, active:bool}
     */
    public function sync(
        User $user,
        Application $application,
        ?string $role,
        array $permissions,
        bool $active
    ): array
    {
        $config = $this->applicationConfig($application);
        if (! $this->isConfigured($application)) {
            throw new RuntimeException("El aprovisionamiento de {$application->name} no está configurado.");
        }

        $payload = json_encode([
            'workcolbeef_user_id' => (string) $user->id,
            'username' => $user->username,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $role,
            'permissions' => (object) $permissions,
            'active' => $active,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $timestamp = (string) time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$payload}", $config['secret']);

        try {
            $response = Http::timeout(max(1, (int) config('workcolbeef_provisioning.timeout_seconds', 5)))
                ->acceptJson()
                ->withHeaders([
                    'X-WorkColbeef-Timestamp' => $timestamp,
                    'X-WorkColbeef-Signature' => $signature,
                ])
                ->withBody($payload, 'application/json')
                ->post($config['url']);
        } catch (ConnectionException $exception) {
            throw new RuntimeException("No fue posible conectar con {$application->name}.", 0, $exception);
        }

        if (! $response->successful()) {
            $message = $response->json('error');
            throw new RuntimeException(
                is_string($message) && $message !== ''
                    ? $message
                    : "{$application->name} respondió HTTP {$response->status()}."
            );
        }

        $localUserId = $response->json('local_user_id');
        if (! is_string($localUserId) && ! is_int($localUserId)) {
            throw new RuntimeException("{$application->name} no devolvió un usuario local válido.");
        }

        return [
            'local_user_id' => (string) $localUserId,
            'role' => is_string($response->json('role')) ? $response->json('role') : $role,
            'active' => (bool) $response->json('active', $active),
        ];
    }

    private function applicationConfig(Application $application): array
    {
        return (array) config("workcolbeef_provisioning.applications.{$application->slug}", []);
    }
}
