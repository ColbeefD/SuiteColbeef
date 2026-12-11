<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $applicationId = DB::table('applications')
            ->where('slug', 'gestion-humana')
            ->value('id');

        if (! $applicationId) {
            return;
        }

        DB::table('applications')
            ->where('id', $applicationId)
            ->update([
                'base_url' => 'https://gh.colbeef.com/',
                'sso_type' => 'none',
                'sso_audience' => null,
                'is_active' => true,
                'updated_at' => $now,
            ]);

        DB::table('users')
            ->where('is_active', true)
            ->orderBy('id')
            ->chunkById(200, function ($users) use ($applicationId, $now): void {
                $rows = $users->map(
                    fn ($user) => [
                            'application_id' => $applicationId,
                            'user_id' => $user->id,
                            'local_role' => null,
                            'local_permissions' => '[]',
                            'local_user_id' => null,
                            'provisioning_status' => 'not_required',
                            'provisioning_error' => null,
                            'provisioned_at' => $now,
                            'created_at' => $now,
                            'updated_at' => $now,
                    ],
                )->all();
                DB::table('application_user')->insertOrIgnore($rows);
                DB::table('application_user')
                    ->where('application_id', $applicationId)
                    ->whereIn('user_id', $users->pluck('id'))
                    ->update([
                        'local_role' => null,
                        'local_permissions' => '[]',
                        'local_user_id' => null,
                        'provisioning_status' => 'not_required',
                        'provisioning_error' => null,
                        'provisioned_at' => $now,
                        'updated_at' => $now,
                    ]);
            });
    }

    public function down(): void
    {
        DB::table('applications')
            ->where('slug', 'gestion-humana')
            ->where('base_url', 'https://gh.colbeef.com/')
            ->update([
                'base_url' => 'http://192.168.20.205:5000/login',
                'updated_at' => now(),
            ]);
    }
};
