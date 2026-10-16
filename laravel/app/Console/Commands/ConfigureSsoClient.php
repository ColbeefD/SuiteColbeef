<?php

namespace App\Console\Commands;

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
        {--name=Juricom}';

    protected $description = 'Crea o rota de forma segura un cliente SSO';

    public function handle(): int
    {
        $clientId = trim((string) $this->argument('client_id'));
        $audience = trim((string) $this->argument('audience'));
        $redirectBaseUrl = rtrim(trim((string) $this->argument('redirect_base_url')), '/');
        if (! preg_match('/^[a-z0-9-]{2,100}$/', $clientId)
            || ! preg_match('/^[a-z0-9-]{2,100}$/', $audience)
            || ! filter_var($redirectBaseUrl, FILTER_VALIDATE_URL)) {
            $this->error('Cliente, audience o URL inválidos.');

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
        $this->info('Configúralo como WORKCOLBEEF_SSO_CLIENT_SECRET en Juricom.');

        return self::SUCCESS;
    }
}
