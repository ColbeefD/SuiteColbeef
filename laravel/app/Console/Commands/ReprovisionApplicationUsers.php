<?php

namespace App\Console\Commands;

use App\Models\Application;
use App\Services\ApplicationProvisioner;
use Illuminate\Console\Command;
use Throwable;

class ReprovisionApplicationUsers extends Command
{
    protected $signature = 'portal:reprovision
        {application? : Slug de la aplicación}
        {--all : Procesa todas las aplicaciones configuradas}
        {--apply : Ejecuta el aprovisionamiento; sin esta opción solo informa}
        {--allow-production : Confirma el uso de endpoints no locales}';

    protected $description = 'Sincroniza nuevamente los accesos centrales con una aplicación local';

    public function handle(ApplicationProvisioner $provisioner): int
    {
        $slug = trim((string) $this->argument('application'));
        $all = (bool) $this->option('all');
        if (($all && $slug !== '') || (! $all && $slug === '')) {
            $this->error('Indica una aplicación o usa --all, pero no ambos.');

            return self::FAILURE;
        }

        $applications = $all
            ? Application::query()
                ->whereIn(
                    'slug',
                    array_keys((array) config('workcolbeef_provisioning.applications', []))
                )
                ->orderBy('slug')
                ->get()
            : Application::query()->where('slug', $slug)->get();
        if ($applications->isEmpty()) {
            $this->error('No se encontraron aplicaciones para reprovisionar.');

            return self::FAILURE;
        }

        $ready = 0;
        $errors = 0;
        foreach ($applications as $application) {
            [$applicationReady, $applicationErrors] = $this->reprovision(
                $application,
                $provisioner
            );
            $ready += $applicationReady;
            $errors += $applicationErrors;
        }

        $this->info("RESULTADO TOTAL: {$ready} listos, {$errors} errores.");

        return $errors === 0 ? self::SUCCESS : self::FAILURE;
    }

    /**
     * @return array{int, int}
     */
    private function reprovision(
        Application $application,
        ApplicationProvisioner $provisioner
    ): array {
        $config = (array) config(
            "workcolbeef_provisioning.applications.{$application->slug}",
            []
        );
        $host = strtolower((string) parse_url((string) ($config['url'] ?? ''), PHP_URL_HOST));
        $isLocal = in_array($host, ['127.0.0.1', 'localhost'], true);
        $productionAllowed = (bool) config(
            'workcolbeef_provisioning.allow_production_reprovision',
            false
        );
        if ($this->option('apply')
            && ! $isLocal
            && (! $this->option('allow-production') || ! $productionAllowed)) {
            $this->warn(
                "{$application->name}: endpoint no local bloqueado. "
                .'Configura WORKCOLBEEF_ALLOW_PRODUCTION_REPROVISION=true '
                .'y usa --allow-production.'
            );

            return [0, 1];
        }
        if (! $provisioner->isConfigured($application)) {
            $this->warn("{$application->name}: aprovisionamiento no configurado.");

            return [0, 1];
        }

        $users = $application->users()
            ->wherePivotNotNull('local_role')
            ->orderBy('users.username')
            ->get();
        $this->line("Aplicación: {$application->name}; usuarios con rol: {$users->count()}.");
        if (! $this->option('apply')) {
            $this->info('SIMULACIÓN: no se modificó ninguna base de datos.');

            return [0, 0];
        }

        $ready = 0;
        $errors = 0;
        foreach ($users as $user) {
            $permissions = (array) json_decode(
                $user->pivot->local_permissions ?: '{}',
                true
            );
            try {
                $result = $provisioner->sync(
                    $user,
                    $application,
                    $user->pivot->local_role,
                    $permissions,
                    $user->is_active
                );
                $application->users()->updateExistingPivot($user->id, [
                    'local_user_id' => $result['local_user_id'],
                    'local_role' => $result['role'],
                    'provisioning_status' => 'ready',
                    'provisioning_error' => null,
                    'provisioned_at' => now(),
                ]);
                $ready++;
            } catch (Throwable $exception) {
                $application->users()->updateExistingPivot($user->id, [
                    'provisioning_status' => 'error',
                    'provisioning_error' => mb_substr($exception->getMessage(), 0, 1000),
                    'provisioned_at' => null,
                ]);
                $this->warn("{$user->username}: {$exception->getMessage()}");
                $errors++;
            }
        }

        $this->info("{$application->name}: {$ready} listos, {$errors} errores.");

        return [$ready, $errors];
    }
}
