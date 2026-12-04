<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::table('applications')->where('slug', 'inv-controller')->exists()) {
            return;
        }

        DB::table('applications')->insert([
            'slug' => 'inv-controller',
            'name' => 'Inv Controller',
            'module_slug' => 'control-operativo',
            'module_name' => 'Control operativo',
            'base_url' => 'http://192.168.20.205:5175/ingresar',
            'sso_type' => 'none',
            'sso_audience' => null,
            'is_active' => true,
            'sort_order' => 25,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        DB::table('applications')
            ->where('slug', 'inv-controller')
            ->where('base_url', 'http://192.168.20.205:5175/ingresar')
            ->where('sso_type', 'none')
            ->delete();
    }
};
