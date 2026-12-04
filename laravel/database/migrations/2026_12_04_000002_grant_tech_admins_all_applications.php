<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

return new class extends Migration
{
    /** @var list<string> */
    private array $techEmails = [
        'desarrollo.tecnologia@colbeef.com',
        'desarrollo2.tecnologia@colbeef.com',
        'coordinacion.tecnologia@colbeef.com',
        'analista.tic@colbeef.com',
        'apoyo.tecnologia@colbeef.com',
    ];

    /** @var array<string, string|null> */
    private array $adminRoles = [
        'juricom' => 'admin',
        'desposte' => 'admin',
        'inventarios' => 'Super Admin',
        'app-logistica' => 'Super Admin',
        'contabilidad' => 'admin',
        'contratista' => 'superadministrador',
        'canales' => 'ADMINISTRADOR',
        'inv-controller' => 'admin',
        'colbeef-ops' => 'ADMIN',
        'pago-proveedores' => 'admin',
        'gestion-cartera' => 'admin',
        'administracion-gh' => 'ADMINISTRADOR',
        'focales-bienestar' => 'ADMIN',
        'lenguas' => 'admin',
        'planner-controller' => 'admin',
        'control-operativo' => null,
        'validador-od' => null,
        'gestion-humana' => null,
        'rendimientos' => null,
        'datos-cifras' => null,
        'control-pqrs' => null,
        'analyzer' => null,
        'agent-bull' => null,
    ];

    public function up(): void
    {
        $now = now();

        foreach (['admin@colbeef.com', 'administrador.portal@colbeef.com'] as $testEmail) {
            DB::table('users')->where('email', $testEmail)->orWhere('username', $testEmail)->update([
                'role' => 'user',
                'updated_at' => $now,
            ]);
        }

        foreach ($this->techEmails as $email) {
            $userId = DB::table('users')->where('email', $email)->orWhere('username', $email)->value('id');
            if (! $userId && $email === 'apoyo.tecnologia@colbeef.com') {
                $userId = DB::table('users')->insertGetId([
                    'username' => $email,
                    'name' => 'Apoyo Tecnología',
                    'email' => $email,
                    'password' => Hash::make(env('WORKCOLBEEF_IMPORT_PASSWORD', 'Colbeef2026*')),
                    'role' => 'admin',
                    'is_active' => true,
                    'must_change_password' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
            if (! $userId) {
                continue;
            }

            DB::table('users')->where('id', $userId)->update([
                'role' => 'admin',
                'is_active' => true,
                'updated_at' => $now,
            ]);

            foreach ($this->adminRoles as $slug => $role) {
                $applicationId = DB::table('applications')->where('slug', $slug)->value('id');
                if (! $applicationId) {
                    continue;
                }
                $access = ['application_id' => $applicationId, 'user_id' => $userId];
                $values = [
                    'local_role' => $role,
                    'local_permissions' => $slug === 'canales'
                        ? json_encode(['puede_verificar_titulacion' => true], JSON_THROW_ON_ERROR)
                        : '[]',
                    'provisioning_status' => $role === null ? 'not_required' : 'pending',
                    'provisioning_error' => null,
                    'provisioned_at' => $role === null ? $now : null,
                    'updated_at' => $now,
                ];
                if (DB::table('application_user')->where($access)->exists()) {
                    DB::table('application_user')->where($access)->update($values);
                } else {
                    DB::table('application_user')->insert([
                        ...$access,
                        ...$values,
                        'local_user_id' => null,
                        'created_at' => $now,
                    ]);
                }
            }
        }
    }

    public function down(): void
    {
        // Intentionally left blank: rolling back admin grants would wipe
        // intentional production access.
    }
};
