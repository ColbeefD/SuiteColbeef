<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();
        $values = [
            'name' => 'Gestión cartera',
            'module_slug' => 'tesoreria-cartera',
            'module_name' => 'Tesorería y cartera',
            'base_url' => 'http://192.168.20.205:8765/auth/sso/workcolbeef',
            'sso_type' => 'workcolbeef_code',
            'sso_audience' => 'gestion-cartera',
            'is_active' => true,
            'sort_order' => 125,
            'updated_at' => $now,
        ];
        if (DB::table('applications')->where('slug', 'gestion-cartera')->exists()) {
            DB::table('applications')->where('slug', 'gestion-cartera')->update($values);
        } else {
            DB::table('applications')->insert([
                'slug' => 'gestion-cartera',
                ...$values,
                'created_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        DB::table('applications')
            ->where('slug', 'gestion-cartera')
            ->where('sso_audience', 'gestion-cartera')
            ->delete();
    }
};
