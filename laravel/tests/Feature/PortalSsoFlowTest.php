<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\SsoClient;
use App\Models\User;
use App\Services\PortalTokenService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PortalSsoFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'portal_auth.secret' => str_repeat('p', 64),
            'portal_auth.cookie_name' => 'portal_test_token',
            'portal_auth.sso_code_ttl_seconds' => 60,
        ]);
    }

    public function test_user_sees_global_and_allowed_applications(): void
    {
        $user = User::factory()->create([
            'username' => 'persona',
            'password' => 'ClaveSegura2026*',
            'role' => 'user',
            'is_active' => true,
        ]);
        $juricom = Application::query()->where('slug', 'juricom')->firstOrFail();
        $user->applications()->attach($juricom);

        $response = $this->postJson('/api/auth/login', [
            'username' => 'persona',
            'password' => 'ClaveSegura2026*',
        ]);

        $response->assertOk()
            ->assertJsonPath('authenticated', true)
            ->assertJsonCount(1, 'applications')
            ->assertJsonPath('applications.0.slug', 'juricom');
        $this->assertNotNull($response->getCookie('portal_test_token', false));
    }

    public function test_temporary_password_must_be_changed_before_accessing_applications(): void
    {
        $user = User::factory()->create([
            'username' => 'persona.temporal',
            'password' => 'Colbeef2026*',
            'role' => 'user',
            'is_active' => true,
            'must_change_password' => true,
        ]);
        $user->applications()->attach(
            Application::query()->where('slug', 'juricom')->firstOrFail()
        );

        $login = $this->postJson('/api/auth/login', [
            'username' => 'persona.temporal',
            'password' => 'Colbeef2026*',
        ])->assertOk()
            ->assertJsonPath('user.must_change_password', true)
            ->assertJsonCount(0, 'applications');

        $token = $login->getCookie('portal_test_token', false)?->getValue();
        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/auth/change-password', [
                'current_password' => 'Colbeef2026*',
                'password' => 'NuevaClave2026*',
                'password_confirmation' => 'NuevaClave2026*',
            ])->assertOk()
            ->assertJsonPath('user.must_change_password', false)
            ->assertJsonPath('applications.0.slug', 'juricom');

        $this->assertFalse($user->fresh()->must_change_password);
        $this->assertTrue(Hash::check('NuevaClave2026*', $user->fresh()->password));
    }

    public function test_admin_only_sees_assigned_applications(): void
    {
        $admin = User::factory()->create([
            'username' => 'admin.vista',
            'password' => 'ClaveSegura2026*',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $juricom = Application::query()->where('slug', 'juricom')->firstOrFail();
        $admin->applications()->attach($juricom);

        $slugs = $this->postJson('/api/auth/login', [
            'username' => 'admin.vista',
            'password' => 'ClaveSegura2026*',
        ])->assertOk()
            ->json('applications');

        $this->assertSame(
            ['juricom'],
            collect($slugs)->pluck('slug')->values()->all()
        );
    }

    public function test_ready_sso_without_local_user_is_hidden(): void
    {
        $user = User::factory()->create([
            'username' => 'admin.sin.local',
            'password' => 'ClaveSegura2026*',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $juricom = Application::query()->where('slug', 'juricom')->firstOrFail();
        $user->applications()->attach($juricom, [
            'local_role' => 'admin',
            'provisioning_status' => 'ready',
            'local_user_id' => null,
        ]);

        $slugs = $this->postJson('/api/auth/login', [
            'username' => 'admin.sin.local',
            'password' => 'ClaveSegura2026*',
        ])->assertOk()
            ->json('applications');

        $this->assertSame([], collect($slugs)->pluck('slug')->values()->all());
    }

    public function test_admin_cannot_open_unassigned_sso_application(): void
    {
        $admin = User::factory()->create([
            'username' => 'admin.sin.juricom',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $token = app(PortalTokenService::class)->issue($admin);

        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/sso/authorize/juricom')
            ->assertForbidden()
            ->assertJsonPath('error', 'No tienes acceso a esta aplicación.');
    }

    public function test_sso_code_is_single_use_and_returns_expected_identity(): void
    {
        $user = User::factory()->create([
            'username' => 'juan.perez',
            'name' => 'Juan Pérez',
            'email' => 'juan.perez@colbeef.com',
            'role' => 'user',
            'is_active' => true,
        ]);
        $juricom = Application::query()->where('slug', 'juricom')->firstOrFail();
        $user->applications()->attach($juricom);
        SsoClient::query()->create([
            'client_id' => 'juricom',
            'name' => 'Juricom',
            'audience' => 'juricom',
            'secret_hash' => Hash::make('cliente-super-seguro'),
            'redirect_base_url' => 'http://192.168.20.205:8010',
            'is_active' => true,
        ]);

        $token = app(PortalTokenService::class)->issue($user);
        $authorize = $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/sso/authorize/juricom', ['next' => '/app/dashboard.html'])
            ->assertOk();

        parse_str((string) parse_url($authorize->json('url'), PHP_URL_QUERY), $query);
        $this->assertArrayHasKey('sso_code', $query);

        $headers = [
            'X-SSO-Client-Id' => 'juricom',
            'X-SSO-Client-Secret' => 'cliente-super-seguro',
        ];
        $payload = ['code' => $query['sso_code'], 'audience' => 'juricom'];

        $this->withHeaders($headers)->postJson('/api/sso/exchange', $payload)
            ->assertOk()
            ->assertJson([
                'active' => true,
                'sub' => (string) $user->id,
                'username' => 'juan.perez',
                'email' => 'juan.perez@colbeef.com',
            ]);

        $this->withHeaders($headers)->postJson('/api/sso/exchange', $payload)
            ->assertUnauthorized();
    }

    public function test_user_without_permission_cannot_request_juricom_code(): void
    {
        $user = User::factory()->create([
            'username' => 'sin.permiso',
            'role' => 'user',
            'is_active' => true,
        ]);
        $token = app(PortalTokenService::class)->issue($user);

        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/sso/authorize/juricom')
            ->assertForbidden();
    }

    public function test_inv_controller_is_registered_without_premature_sso_activation(): void
    {
        $application = Application::query()
            ->where('slug', 'inv-controller')
            ->firstOrFail();

        $this->assertSame('Control operativo', $application->module_name);
        $this->assertSame(
            'http://192.168.20.205:5175/ingresar',
            $application->base_url
        );
        $this->assertSame('none', $application->sso_type);
        $this->assertNull($application->sso_audience);
    }

    public function test_colbeef_ops_is_registered_without_premature_sso_activation(): void
    {
        $application = Application::query()
            ->where('slug', 'colbeef-ops')
            ->firstOrFail();

        $this->assertSame('Calidad', $application->module_name);
        $this->assertSame('http://192.168.20.205:8081', $application->base_url);
        $this->assertSame('none', $application->sso_type);
        $this->assertNull($application->sso_audience);
    }

    public function test_pago_proveedores_is_registered_without_premature_sso_activation(): void
    {
        $application = Application::query()
            ->where('slug', 'pago-proveedores')
            ->firstOrFail();

        $this->assertSame('Tesorería y cartera', $application->module_name);
        $this->assertSame('http://192.168.20.205:8100/', $application->base_url);
        $this->assertSame('none', $application->sso_type);
        $this->assertNull($application->sso_audience);
    }

    public function test_sso_client_command_activates_existing_client_without_rotating_secret(): void
    {
        $secretHash = Hash::make('secreto-existente');
        SsoClient::query()->create([
            'client_id' => 'control-contratista',
            'name' => 'Control de Contratistas',
            'audience' => 'control-contratista',
            'secret_hash' => $secretHash,
            'redirect_base_url' => 'http://192.168.20.205:8009',
            'is_active' => true,
        ]);

        $exitCode = Artisan::call('portal:sso-client', [
            'client_id' => 'control-contratista',
            '--application' => 'contratista',
            '--activate-only' => true,
        ]);

        $this->assertSame(0, $exitCode);
        $client = SsoClient::query()->where('client_id', 'control-contratista')->firstOrFail();
        $this->assertTrue($client->is_active);
        $this->assertSame('control-contratista', $client->audience);
        $this->assertSame($secretHash, $client->secret_hash);

        $application = Application::query()->where('slug', 'contratista')->firstOrFail();
        $this->assertSame(
            'http://192.168.20.205:8009/auth/sso/workcolbeef',
            $application->base_url
        );
        $this->assertSame('workcolbeef_code', $application->sso_type);
        $this->assertSame('control-contratista', $application->sso_audience);
    }

    public function test_admin_can_create_user_with_application_permissions(): void
    {
        $admin = User::factory()->create([
            'username' => 'admin.ti',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $juricom = Application::query()->where('slug', 'juricom')->firstOrFail();
        $token = app(PortalTokenService::class)->issue($admin);

        $response = $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/portal-admin/users', [
                'username' => 'nueva.persona',
                'name' => 'Nueva Persona',
                'email' => 'nueva.persona@colbeef.com',
                'password' => 'ClaveTemporal2026*',
                'role' => 'user',
                'is_active' => true,
                'department' => 'Administrativo',
                'job_title' => 'Analista',
                'application_ids' => [$juricom->id],
            ]);

        $response->assertCreated()
            ->assertJsonPath('user.username', 'nueva.persona@colbeef.com')
            ->assertJsonPath('user.applications.0.slug', 'juricom');
        $this->assertTrue(Hash::check(
            'ClaveTemporal2026*',
            User::query()->where('username', 'nueva.persona@colbeef.com')->firstOrFail()->password
        ));
    }

    public function test_admin_can_create_and_user_can_login_without_email(): void
    {
        $admin = User::factory()->create([
            'username' => 'admin.sin.correo',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $canales = Application::query()->where('slug', 'canales')->firstOrFail();
        $token = app(PortalTokenService::class)->issue($admin);

        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/portal-admin/users', [
                'username' => 'inspector.calidad1',
                'name' => 'Pedro Estupiñan',
                'password' => 'ClaveTemporal2026*',
                'role' => 'user',
                'is_active' => true,
                'application_ids' => [$canales->id],
            ])
            ->assertCreated()
            ->assertJsonPath('user.email', null)
            ->assertJsonPath('user.applications.0.slug', 'canales');

        $created = User::query()->where('username', 'inspector.calidad1')->firstOrFail();
        $this->assertNull($created->email);
        $this->postJson('/api/auth/login', [
            'username' => 'inspector.calidad1',
            'password' => 'ClaveTemporal2026*',
        ])->assertOk()->assertJsonPath('authenticated', true);
    }

    public function test_corporate_username_normalization_preserves_accounts_without_email(): void
    {
        $corporate = User::factory()->create([
            'username' => 'almacen',
            'email' => 'almacen@colbeef.com',
        ]);
        $withoutEmail = User::factory()->create([
            'username' => 'inspector.calidad1',
            'email' => null,
        ]);

        $this->assertSame(0, Artisan::call('portal:normalize-corporate-usernames', [
            '--apply' => true,
        ]));
        $this->assertSame('almacen@colbeef.com', $corporate->fresh()->username);
        $this->assertSame('inspector.calidad1', $withoutEmail->fresh()->username);
    }

    public function test_bulk_import_accepts_identity_without_email(): void
    {
        $input = storage_path('framework/testing/canales-import.json');
        $mapping = storage_path('framework/testing/canales-links.json');
        if (! is_dir(dirname($input))) {
            mkdir(dirname($input), 0777, true);
        }
        file_put_contents($input, json_encode([
            'version' => 1,
            'users' => [[
                'email' => null,
                'username' => 'analista.calidad1',
                'name' => 'Brayan López',
                'applications' => ['canales'],
                'accounts' => [[
                    'application' => 'canales',
                    'local_id' => '5',
                    'role' => 'CALIDAD',
                    'permissions' => ['puede_verificar_titulacion' => true],
                ]],
            ], [
                'email' => 'nueva.persona@colbeef.com',
                'username' => 'usuario.legacy',
                'name' => 'Nueva Persona',
                'applications' => ['canales'],
                'accounts' => [[
                    'application' => 'canales',
                    'local_id' => '6',
                    'role' => 'OPERACIONES',
                    'permissions' => [],
                ]],
            ]],
            'unmatched' => [],
        ], JSON_THROW_ON_ERROR));
        putenv('WORKCOLBEEF_IMPORT_PASSWORD=ClaveTemporal2026*');

        try {
            $exitCode = Artisan::call('portal:import-users', [
                'file' => $input,
                '--apply' => true,
                '--mapping' => $mapping,
            ]);
        } finally {
            putenv('WORKCOLBEEF_IMPORT_PASSWORD');
        }

        $this->assertSame(0, $exitCode);
        $user = User::query()->where('username', 'analista.calidad1')->firstOrFail();
        $this->assertNull($user->email);
        $this->assertTrue($user->applications()->where('slug', 'canales')->exists());
        $canales = $user->applications()->where('slug', 'canales')->firstOrFail();
        $this->assertSame('5', $canales->pivot->local_user_id);
        $this->assertSame('CALIDAD', $canales->pivot->local_role);
        $this->assertSame(
            ['puede_verificar_titulacion' => true],
            json_decode($canales->pivot->local_permissions, true, flags: JSON_THROW_ON_ERROR)
        );
        $this->assertSame('ready', $canales->pivot->provisioning_status);
        $this->assertDatabaseHas('users', [
            'email' => 'nueva.persona@colbeef.com',
            'username' => 'nueva.persona@colbeef.com',
        ]);
        $this->assertSame('5', json_decode(
            (string) file_get_contents($mapping),
            true,
            flags: JSON_THROW_ON_ERROR
        )['links'][0]['local_id']);

        @unlink($input);
        @unlink($mapping);
    }

    public function test_admin_can_provision_a_local_application_role(): void
    {
        $secret = str_repeat('s', 64);
        config([
            'workcolbeef_provisioning.applications.juricom' => [
                'url' => 'http://juricom.test/api/internal/workcolbeef/users/sync',
                'secret' => $secret,
                'roles' => ['ABOGADO', 'ADMIN'],
            ],
        ]);
        Http::fake([
            'juricom.test/*' => Http::response([
                'ok' => true,
                'local_user_id' => '77',
                'role' => 'ABOGADO',
                'active' => true,
            ]),
        ]);

        $admin = User::factory()->create([
            'username' => 'admin.provisionador',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $juricom = Application::query()->where('slug', 'juricom')->firstOrFail();
        $token = app(PortalTokenService::class)->issue($admin);

        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/portal-admin/users', [
                'username' => 'abogada.nueva',
                'name' => 'Abogada Nueva',
                'email' => 'abogada.nueva@colbeef.com',
                'password' => 'ClaveTemporal2026*',
                'role' => 'user',
                'is_active' => true,
                'application_accesses' => [[
                    'application_id' => $juricom->id,
                    'role' => 'ABOGADO',
                    'permissions' => [],
                ]],
            ])
            ->assertCreated()
            ->assertJsonPath('user.applications.0.local_role', 'ABOGADO')
            ->assertJsonPath('user.applications.0.local_user_id', '77')
            ->assertJsonPath('user.applications.0.provisioning_status', 'ready');

        Http::assertSent(function ($request) use ($secret) {
            $timestamp = $request->header('X-WorkColbeef-Timestamp')[0] ?? '';
            $signature = $request->header('X-WorkColbeef-Signature')[0] ?? '';

            return hash_equals(
                hash_hmac('sha256', "{$timestamp}.{$request->body()}", $secret),
                $signature
            ) && $request['permissions'] === [];
        });
    }

    public function test_reprovision_command_syncs_only_local_application_users(): void
    {
        $secret = str_repeat('r', 64);
        config([
            'workcolbeef_provisioning.applications.desposte' => [
                'url' => 'http://127.0.0.1:8004/api/internal/workcolbeef/users/sync',
                'secret' => $secret,
                'roles' => ['admin', 'user'],
            ],
        ]);
        Http::fake([
            '127.0.0.1:8004/*' => Http::response([
                'ok' => true,
                'local_user_id' => 'local-9',
                'role' => 'user',
                'active' => true,
            ]),
        ]);
        $application = Application::query()->where('slug', 'desposte')->firstOrFail();
        $user = User::factory()->create([
            'username' => 'persona.desposte',
            'is_active' => true,
        ]);
        $user->applications()->attach($application->id, [
            'local_role' => 'user',
            'local_permissions' => '[]',
            'provisioning_status' => 'pending',
        ]);

        $this->assertSame(0, Artisan::call('portal:reprovision', [
            'application' => 'desposte',
            '--apply' => true,
        ]));
        $pivot = $user->fresh()->applications()->whereKey($application->id)->firstOrFail()->pivot;
        $this->assertSame('ready', $pivot->provisioning_status);
        $this->assertSame('local-9', $pivot->local_user_id);
    }

    public function test_colbeef_ops_exposes_its_live_format_catalog_to_administration(): void
    {
        config([
            'workcolbeef_provisioning.applications.colbeef-ops' => [
                'url' => 'http://colbeef-ops.test/api/internal/workcolbeef/users/sync',
                'secret' => str_repeat('o', 64),
                'roles' => ['ADMIN', 'OPERARIO'],
                'permission_fields' => [[
                    'key' => 'format_ids',
                    'label' => 'Formularios permitidos',
                    'type' => 'multiselect',
                    'options_url' => 'http://colbeef-ops.test/api/internal/workcolbeef/formats',
                    'roles' => ['OPERARIO'],
                ]],
            ],
        ]);
        Http::fake([
            'colbeef-ops.test/*' => Http::response([
                'formats' => [[
                    'id' => 'format-1',
                    'code' => 'FO-001',
                    'name' => 'Control diario',
                ]],
            ]),
        ]);

        $application = Application::query()->where('slug', 'colbeef-ops')->firstOrFail();
        $fields = app(\App\Services\ApplicationProvisioner::class)->permissionFields($application);

        $this->assertSame('format-1', $fields[0]['options'][0]['value']);
        $this->assertSame('FO-001 · Control diario', $fields[0]['options'][0]['label']);
        Http::assertSent(fn ($request) => $request->hasHeader('X-WorkColbeef-Signature'));
    }

    public function test_colbeef_ops_operario_requires_at_least_one_format(): void
    {
        config([
            'workcolbeef_provisioning.applications.colbeef-ops' => [
                'url' => 'http://colbeef-ops.test/api/internal/workcolbeef/users/sync',
                'secret' => str_repeat('o', 64),
                'roles' => ['ADMIN', 'OPERARIO'],
                'permission_fields' => [[
                    'key' => 'format_ids',
                    'label' => 'Formularios permitidos',
                    'type' => 'multiselect',
                    'required' => true,
                    'options_url' => 'http://colbeef-ops.test/api/internal/workcolbeef/formats',
                    'roles' => ['OPERARIO'],
                ]],
            ],
        ]);
        Http::fake([
            'colbeef-ops.test/api/internal/workcolbeef/formats' => Http::response([
                'formats' => [['id' => 'format-1', 'code' => 'FO-001', 'name' => 'Control diario']],
            ]),
        ]);
        $admin = User::factory()->create([
            'username' => 'admin.formatos',
            'role' => 'admin',
            'is_active' => true,
        ]);
        $token = app(PortalTokenService::class)->issue($admin);
        $application = Application::query()->where('slug', 'colbeef-ops')->firstOrFail();

        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->postJson('/api/portal-admin/users', [
                'username' => 'operario.sin.formato',
                'name' => 'Operario Sin Formato',
                'password' => 'ClaveTemporal2026*',
                'role' => 'user',
                'is_active' => true,
                'application_accesses' => [[
                    'application_id' => $application->id,
                    'role' => 'OPERARIO',
                    'permissions' => ['format_ids' => []],
                ]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('application_accesses.0.permissions.format_ids');
    }

    public function test_facecol_is_registered_for_sso_and_local_roles(): void
    {
        $application = Application::query()
            ->where('slug', 'administracion-gh')
            ->firstOrFail();

        $this->assertSame('workcolbeef_code', $application->sso_type);
        $this->assertSame('facecol', $application->sso_audience);
        $this->assertSame(
            ['ADMINISTRADOR', 'CONTABLE'],
            app(\App\Services\ApplicationProvisioner::class)->roles($application)
        );
    }

    public function test_focales_bienestar_is_registered_for_sso_and_local_roles(): void
    {
        $application = Application::query()
            ->where('slug', 'focales-bienestar')
            ->firstOrFail();

        $this->assertSame('workcolbeef_code', $application->sso_type);
        $this->assertSame('focales-bienestar', $application->sso_audience);
        $this->assertSame(
            ['ADMIN', 'EDITOR', 'VIEWER'],
            app(\App\Services\ApplicationProvisioner::class)->roles($application)
        );
    }

    public function test_lenguas_is_registered_for_sso_and_local_roles(): void
    {
        $application = Application::query()
            ->where('slug', 'lenguas')
            ->firstOrFail();

        $this->assertSame('Despacho de lenguas', $application->name);
        $this->assertSame('workcolbeef_code', $application->sso_type);
        $this->assertSame('lenguas', $application->sso_audience);
        $this->assertSame(
            ['admin', 'supervisor', 'gerencia', 'logistico', 'auxiliar', 'planillaje', 'calidad', 'operador', 'user'],
            app(\App\Services\ApplicationProvisioner::class)->roles($application)
        );
    }

    public function test_gestion_cartera_is_registered_for_sso_and_local_roles(): void
    {
        $application = Application::query()
            ->where('slug', 'gestion-cartera')
            ->firstOrFail();

        $this->assertSame('Tesorería y cartera', $application->module_name);
        $this->assertSame(
            'http://192.168.20.205:8765/auth/sso/workcolbeef',
            $application->base_url
        );
        $this->assertSame('workcolbeef_code', $application->sso_type);
        $this->assertSame('gestion-cartera', $application->sso_audience);
        $this->assertSame(
            ['admin', 'usuario'],
            app(\App\Services\ApplicationProvisioner::class)->roles($application)
        );
    }

    public function test_normal_user_cannot_access_administration_api(): void
    {
        $user = User::factory()->create([
            'username' => 'persona.normal',
            'role' => 'user',
            'is_active' => true,
        ]);
        $token = app(PortalTokenService::class)->issue($user);

        $this->withCredentials()
            ->withUnencryptedCookie('portal_test_token', $token)
            ->getJson('/api/portal-admin/users')
            ->assertForbidden();
    }
}
