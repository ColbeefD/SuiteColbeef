<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\SsoClient;
use App\Models\User;
use App\Services\PortalTokenService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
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

    public function test_user_sees_only_allowed_applications(): void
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
            ->assertJsonPath('user.username', 'nueva.persona')
            ->assertJsonPath('user.applications.0.slug', 'juricom');
        $this->assertTrue(Hash::check(
            'ClaveTemporal2026*',
            User::query()->where('username', 'nueva.persona')->firstOrFail()->password
        ));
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
