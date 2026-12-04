<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $apps = [
            [
                'slug' => 'focales-bienestar',
                'name' => 'Focales Bienestar',
                'module_slug' => 'gestion-humana',
                'module_name' => 'Gestión humana',
                'base_url' => 'http://192.168.20.205:3020/',
                'sso_type' => 'none',
                'sso_audience' => null,
                'is_active' => true,
                'sort_order' => 42,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'administracion-gh',
                'name' => 'Administración GH',
                'module_slug' => 'gestion-humana',
                'module_name' => 'Gestión humana',
                'base_url' => 'http://192.168.20.205:5005/admin',
                'sso_type' => 'none',
                'sso_audience' => null,
                'is_active' => true,
                'sort_order' => 45,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'slug' => 'agent-bull',
                'name' => 'Agent Bull',
                'module_slug' => 'power-bi',
                'module_name' => 'Power BI',
                'base_url' => 'http://192.168.20.205:8017/',
                'sso_type' => 'none',
                'sso_audience' => null,
                'is_active' => true,
                'sort_order' => 180,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ];

        foreach ($apps as $app) {
            if (DB::table('applications')->where('slug', $app['slug'])->exists()) {
                continue;
            }
            DB::table('applications')->insert($app);
        }
    }

    public function down(): void
    {
        DB::table('applications')
            ->whereIn('slug', ['focales-bienestar', 'administracion-gh', 'agent-bull'])
            ->where('sso_type', 'none')
            ->delete();
    }
};
