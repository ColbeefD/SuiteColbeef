<?php

namespace Tests\Feature;

use App\Http\Controllers\UsageStatsController;
use App\Models\User;
use App\Services\PortalTokenService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Tests\TestCase;

class UsageStatsByUserTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'portal_auth.secret' => str_repeat('p', 64),
            'portal_auth.cookie_name' => 'portal_test_token',
        ]);
    }

    public function test_module_click_persists_logged_in_user_and_summary_groups_by_user(): void
    {
        $ana = User::factory()->create(['username' => 'ana.lopez', 'is_active' => true]);
        $beto = User::factory()->create(['username' => 'beto.ruiz', 'is_active' => true]);
        $tokens = app(PortalTokenService::class);

        $click = function (User $user, string $appId) use ($tokens) {
            $this->withCredentials()
                ->withUnencryptedCookie('portal_test_token', $tokens->issue($user))
                ->postJson('/api/stats/event', ['event' => 'module_click', 'app_id' => $appId])
                ->assertOk();
        };

        // Ana abre 2 módulos, Beto 1.
        $click($ana, 'gestion-humana');
        $click($ana, 'logistica');
        $click($beto, 'logistica');

        // El usuario se resuelve en el servidor desde la cookie, no desde el cliente.
        $this->assertDatabaseHas('usage_events', [
            'event' => 'module_click',
            'app_id' => 'gestion-humana',
            'user_label' => 'ana.lopez',
        ]);

        // summary() desglosa por usuario, ordenado desc por aperturas.
        $data = (new UsageStatsController())
            ->summary(Request::create('/api/admin/stats', 'GET', ['days' => 7]))
            ->getData(true);

        $this->assertSame([
            ['user' => 'ana.lopez', 'clicks' => 2],
            ['user' => 'beto.ruiz', 'clicks' => 1],
        ], $data['by_user']);
    }
}
