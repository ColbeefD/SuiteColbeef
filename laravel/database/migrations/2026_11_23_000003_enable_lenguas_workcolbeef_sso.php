<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('applications')
            ->where('slug', 'lenguas')
            ->update([
                'name' => 'Despacho de lenguas',
                'base_url' => 'http://192.168.20.205:8007/auth/sso/workcolbeef',
                'sso_type' => 'workcolbeef_code',
                'sso_audience' => 'lenguas',
                'updated_at' => now(),
            ]);
    }

    public function down(): void
    {
        DB::table('applications')
            ->where('slug', 'lenguas')
            ->where('sso_audience', 'lenguas')
            ->update([
                'name' => 'Lenguas',
                'base_url' => 'http://192.168.20.205:8005/',
                'sso_type' => 'none',
                'sso_audience' => null,
                'updated_at' => now(),
            ]);
    }
};
