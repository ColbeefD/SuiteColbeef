<?php

namespace Tests\Feature;

use App\Models\Application;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ReprovisionApplicationUsersTest extends TestCase
{
    use RefreshDatabase;

    private Application $application;

    protected function setUp(): void
    {
        parent::setUp();
        $this->application = Application::query()->where('slug', 'juricom')->firstOrFail();
        config([
            'workcolbeef_provisioning.applications.juricom' => [
                'url' => 'http://192.168.20.205:8010/api/internal/workcolbeef/users/sync',
                'secret' => str_repeat('s', 64),
                'roles' => ['admin', 'juridica'],
            ],
            'workcolbeef_provisioning.allow_production_reprovision' => false,
        ]);
    }

    public function test_simulation_does_not_modify_accesses(): void
    {
        $user = $this->attachUser('pending');

        $exitCode = Artisan::call('portal:reprovision', [
            'application' => 'juricom',
        ]);

        $this->assertSame(0, $exitCode);
        $this->assertSame(
            'pending',
            $user->applications()->firstOrFail()->pivot->provisioning_status
        );
        Http::assertNothingSent();
    }

    public function test_non_local_endpoint_requires_double_confirmation(): void
    {
        $this->attachUser('pending');

        $exitCode = Artisan::call('portal:reprovision', [
            'application' => 'juricom',
            '--apply' => true,
            '--allow-production' => true,
        ]);

        $this->assertSame(1, $exitCode);
        Http::assertNothingSent();
    }

    public function test_partial_failure_is_persisted_and_returns_failure(): void
    {
        config(['workcolbeef_provisioning.allow_production_reprovision' => true]);
        $first = $this->attachUser('pending', 'primero@colbeef.com');
        $second = $this->attachUser('pending', 'segundo@colbeef.com');
        Http::fakeSequence()
            ->push([
                'local_user_id' => '101',
                'role' => 'juridica',
                'active' => true,
            ])
            ->push(['error' => 'Fallo controlado'], 500);

        $exitCode = Artisan::call('portal:reprovision', [
            'application' => 'juricom',
            '--apply' => true,
            '--allow-production' => true,
        ]);

        $this->assertSame(1, $exitCode);
        $this->assertSame(
            'ready',
            $first->applications()->firstOrFail()->pivot->provisioning_status
        );
        $this->assertSame(
            'error',
            $second->applications()->firstOrFail()->pivot->provisioning_status
        );
    }

    private function attachUser(string $status, ?string $email = null): User
    {
        $user = User::factory()->create([
            'username' => $email ?? 'persona@colbeef.com',
            'email' => $email ?? 'persona@colbeef.com',
            'is_active' => true,
        ]);
        $user->applications()->attach($this->application->id, [
            'local_role' => 'juridica',
            'local_permissions' => '{}',
            'provisioning_status' => $status,
        ]);

        return $user;
    }
}
