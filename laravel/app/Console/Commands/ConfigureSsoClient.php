<?php

namespace App\Console\Commands;

use App\Models\Application;
use App\Models\SsoClient;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class ConfigureSsoClient extends Command
{
    protected $signature = 'portal:sso-client
        {client_id=juricom}
        {audience=juricom}
        {redirect_base_url=http://192.168.20.205:8010}
        {--name=Juricom}
        {--application= : Slug de la aplicación que se activará}
        {--callback-path=/auth/sso/workcolbeef : Ruta callback en la aplicación}
        {--activate-only : Activa la aplicación sin rotar el secreto del cliente}';

    protected $description = 'Crea o rota de forma segura un cliente SSO';

    public function handle(): int
    {
        $clientId = trim((string) $this->argument('client_id'));
        $audience = trim((string) $this->argument('audience'));
        $redirectBaseUrl = rtrim(trim((string) $this->argument('redirect_base_url')), '/');
        $applicationSlug = trim((string) $this->option('application'));
        $callbackPath = trim((string) $this->option('callback-path'));
        $activateOnly = (bool) $this->option('activate-only');
        if (! preg_match('/^[a-z0-9-]{2,100}$/', $clientId)
            || ! preg_match('/^[a-z0-9-]{2,100}$/', $audience)
            || ! filter_var($redirectBaseUrl, FILTER_VALIDATE_URL)
            || ($applicationSlug !== '' && ! preg_match('/^[a-z0-9-]{2,100}$/', $applicationSlug))
            || ! preg_match('#^/(?!/)[^\s?\#]*$#', $callbackPath)) {
            $this->error('Cliente, audience, aplicación, URL o callback inválidos.');

            return self::FAILURE;
        }

        if ($activateOnly) {
            return $this->activateApplication($clientId, $applicationSlug, $callbackPath);
        }
        if ($applicationSlug !== '') {
            $this->error('Usa --activate-only para activar una aplicación sin exponer ni rotar su secreto.');

            return self::FAILURE;
        }

        $secret = Str::random(64);
        SsoClient::query()->updateOrCreate(
            ['client_id' => $clientId],
            [
                'name' => trim((string) $this->option('name')),
                'audience' => $audience,
                'secret_hash' => Hash::make($secret),
                'redirect_base_url' => $redirectBaseUrl,
                'is_active' => true,
            ]
        );

        $this->warn('Guarda este secreto ahora: no se volverá a mostrar.');
        $this->line($secret);
        $this->newLine();
        $this->info("Configúralo como WORKCOLBEEF_SSO_CLIENT_SECRET en {$clientId}.");

        return self::SUCCESS;
    }

    private function activateApplication(string $clientId, string $applicationSlug, string $callbackPath): int
    {
        if ($applicationSlug === '') {
            $this->error('--application es obligatorio al usar --activate-only.');

            return self::FAILURE;
        }

        $application = $applicationSlug === ''
            ? null
            : Application::query()->where('slug', $applicationSlug)->first();
        $client = SsoClient::query()
            ->where('client_id', $clientId)
            ->where('is_active', true)
            ->first();
        if (! $application) {
            $this->error("No existe la aplicación {$applicationSlug}.");

            return self::FAILURE;
        }
        if (! $client) {
            $this->error("No existe un cliente SSO activo con ID {$clientId}.");

            return self::FAILURE;
        }

        $application->update([
            'base_url' => rtrim($client->redirect_base_url, '/').$callbackPath,
            'sso_type' => 'workcolbeef_code',
            'sso_audience' => $client->audience,
        ]);

        $this->info("La aplicación {$application->slug} quedó configurada para SSO.");

        return self::SUCCESS;
    }
}
