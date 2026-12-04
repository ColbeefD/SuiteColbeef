<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('applications')
            ->where('slug', 'administracion-gh')
            ->update([
                'name' => 'Administración GH',
                'base_url' => 'http://192.168.20.205:5005/admin',
                'sso_type' => 'workcolbeef_code',
                'sso_audience' => 'facecol',
                'updated_at' => now(),
            ]);
    }

    public function down(): void
    {
        DB::table('applications')
            ->where('slug', 'administracion-gh')
            ->where('sso_audience', 'facecol')
            ->update([
                'sso_type' => 'none',
                'sso_audience' => null,
                'updated_at' => now(),
            ]);
    }
};
