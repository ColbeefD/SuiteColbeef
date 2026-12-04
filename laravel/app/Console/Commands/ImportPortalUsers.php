<?php

namespace App\Console\Commands;

use App\Models\Application;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class ImportPortalUsers extends Command
{
    protected $signature = 'portal:import-users
        {file : JSON normalizado generado por tools/export_workcolbeef_users.py}
        {--apply : Persiste usuarios y permisos; sin esta opción solo valida}
        {--mapping= : Ruta del JSON de vínculos resultante}';

    protected $description = 'Importa usuarios corporativos y conserva un mapa para vincular cuentas locales';

    public function handle(): int
    {
        $path = $this->absolutePath((string) $this->argument('file'));
        $payload = json_decode((string) file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);
        $rows = $payload['users'] ?? null;
        if (! is_array($rows)) {
            throw new RuntimeException('El archivo no contiene una lista users válida.');
        }

        $password = (string) env('WORKCOLBEEF_IMPORT_PASSWORD', '');
        if ($this->option('apply') && strlen($password) < 8) {
            throw new RuntimeException('Define WORKCOLBEEF_IMPORT_PASSWORD con mínimo ocho caracteres.');
        }

        $created = 0;
        $updated = 0;
        $conflicts = [];
        $links = [];
        $applications = Application::query()->get()->keyBy('slug');

        DB::beginTransaction();
        try {
            foreach ($rows as $row) {
                $email = Str::lower(trim((string) ($row['email'] ?? '')));
                $username = Str::lower(trim((string) ($row['username'] ?? '')));
                if ($email !== '') {
                    $username = $email;
                }
                if (($email !== '' && ! filter_var($email, FILTER_VALIDATE_EMAIL))
                    || ! preg_match('/^[a-z0-9._@-]{3,100}$/', $username)) {
                    $conflicts[] = ['email' => $email, 'reason' => 'Identidad inválida'];
                    continue;
                }

                $byEmail = $email !== ''
                    ? User::query()->whereRaw('LOWER(email) = ?', [$email])->first()
                    : null;
                $byUsername = User::query()->whereRaw('LOWER(username) = ?', [$username])->first();
                if ($byEmail && $byUsername && ! $byEmail->is($byUsername)) {
                    $conflicts[] = ['email' => $email, 'reason' => 'Correo y usuario pertenecen a cuentas distintas'];
                    continue;
                }

                $user = $byEmail ?? $byUsername;
                if (! $user) {
                    $user = User::query()->create([
                        'email' => $email !== '' ? $email : null,
                        'username' => $username,
                        'name' => trim((string) ($row['name'] ?? $username)),
                        'password' => $password,
                        'role' => 'user',
                        'is_active' => true,
                        'must_change_password' => true,
                    ]);
                    $created++;
                } else {
                    $name = trim((string) ($row['name'] ?? ''));
                    if ($name !== '' && $user->name !== $name) {
                        $user->forceFill(['name' => $name])->save();
                    }
                    $updated++;
                }

                $applicationIds = collect($row['applications'] ?? [])
                    ->map(fn ($slug) => $applications->get((string) $slug)?->id)
                    ->filter()
                    ->values()
                    ->all();
                $user->applications()->syncWithoutDetaching($applicationIds);

                foreach ($row['accounts'] ?? [] as $account) {
                    $application = $applications->get((string) ($account['application'] ?? ''));
                    if ($application) {
                        $permissions = is_array($account['permissions'] ?? null)
                            ? $account['permissions']
                            : [];
                        $user->applications()->updateExistingPivot($application->id, [
                            'local_role' => $account['role'] ?? null,
                            'local_permissions' => json_encode($permissions, JSON_THROW_ON_ERROR),
                            'local_user_id' => (string) ($account['local_id'] ?? ''),
                            'provisioning_status' => 'ready',
                            'provisioning_error' => null,
                            'provisioned_at' => now(),
                        ]);
                    }
                    $links[] = [
                        'application' => $account['application'] ?? null,
                        'local_id' => (string) ($account['local_id'] ?? ''),
                        'local_role' => $account['role'] ?? null,
                        'local_permissions' => $account['permissions'] ?? [],
                        'email' => $email !== '' ? $email : null,
                        'workcolbeef_user_id' => (string) $user->id,
                    ];
                }
            }

            if ($this->option('apply')) {
                DB::commit();
            } else {
                DB::rollBack();
            }
        } catch (\Throwable $exception) {
            if (DB::transactionLevel() > 0) {
                DB::rollBack();
            }
            throw $exception;
        }

        $mappingPath = $this->absolutePath(
            (string) ($this->option('mapping') ?: storage_path('app/private/workcolbeef-links.json'))
        );
        if ($this->option('apply')) {
            if (! is_dir(dirname($mappingPath))) {
                mkdir(dirname($mappingPath), 0700, true);
            }
            file_put_contents($mappingPath, json_encode([
                'version' => 1,
                'links' => $links,
                'conflicts' => $conflicts,
                'unmatched' => $payload['unmatched'] ?? [],
            ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
        }

        $mode = $this->option('apply') ? 'APLICADO' : 'SIMULACIÓN';
        $this->info("{$mode}: {$created} nuevos, {$updated} existentes, ".count($conflicts).' conflictos.');
        $this->line('Cuentas activas sin coincidencia corporativa: '.count($payload['unmatched'] ?? []));
        if ($this->option('apply')) {
            $this->line("Mapa de vínculos: {$mappingPath}");
        }

        return $conflicts ? self::FAILURE : self::SUCCESS;
    }

    private function absolutePath(string $path): string
    {
        if (preg_match('/^[A-Za-z]:[\\\\\\/]/', $path) || str_starts_with($path, '/')) {
            return $path;
        }

        return base_path($path);
    }
}
