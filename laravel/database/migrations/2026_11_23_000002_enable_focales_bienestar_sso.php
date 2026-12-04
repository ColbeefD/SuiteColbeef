<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('applications')
            ->where('slug', 'focales-bienestar')
            ->update([
                'base_url' => 'http://192.168.20.205:3020/',
                'sso_type' => 'workcolbeef_code',
                'sso_audience' => 'focales-bienestar',
                'updated_at' => now(),
            ]);
    }

    public function down(): void
    {
        DB::table('applications')
            ->where('slug', 'focales-bienestar')
            ->where('sso_audience', 'focales-bienestar')
            ->update([
                'sso_type' => 'none',
                'sso_audience' => null,
                'updated_at' => now(),
            ]);
    }
};
