<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $values = [
            'name' => 'Planner Controller',
            'module_slug' => 'power-bi',
            'module_name' => 'Power BI',
            'base_url' => 'http://192.168.20.205:4173/auth/sso/workcolbeef',
            'sso_type' => 'workcolbeef_code',
            'sso_audience' => 'planner-controller',
            'is_active' => true,
            'sort_order' => 185,
            'updated_at' => $now,
        ];
        if (DB::table('applications')->where('slug', 'planner-controller')->exists()) {
            DB::table('applications')->where('slug', 'planner-controller')->update($values);
        } else {
            DB::table('applications')->insert([
                'slug' => 'planner-controller',
                ...$values,
                'created_at' => $now,
            ]);
        }

        $applicationId = DB::table('applications')
            ->where('slug', 'planner-controller')
            ->value('id');
        $profiles = [
            'director.controller@colbeef.com' => ['admin', 'arley'],
            'control.interno@colbeef.com' => ['member', 'laura'],
            'lider.proyectos@colbeef.com' => ['member', 'diego'],
        ];
        foreach ($profiles as $username => [$role, $profileKey]) {
            $userId = DB::table('users')->where('username', $username)->value('id');
            if (! $userId) {
                continue;
            }
            $access = ['application_id' => $applicationId, 'user_id' => $userId];
            $accessValues = [
                    'local_role' => $role,
                    'local_permissions' => json_encode(
                        ['profile_key' => $profileKey],
                        JSON_THROW_ON_ERROR
                    ),
                    'local_user_id' => null,
                    'provisioning_status' => 'pending',
                    'provisioning_error' => null,
                    'provisioned_at' => null,
                    'updated_at' => $now,
            ];
            if (DB::table('application_user')->where($access)->exists()) {
                DB::table('application_user')->where($access)->update($accessValues);
            } else {
                DB::table('application_user')->insert([
                    ...$access,
                    ...$accessValues,
                    'created_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        $applicationId = DB::table('applications')
            ->where('slug', 'planner-controller')
            ->value('id');
        if ($applicationId) {
            DB::table('application_user')->where('application_id', $applicationId)->delete();
            DB::table('applications')->where('id', $applicationId)->delete();
        }
    }
};
