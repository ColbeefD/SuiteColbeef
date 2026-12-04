<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $applicationId = DB::table('applications')->where('slug', 'rendimientos')->value('id');
        $userId = DB::table('users')
            ->where('username', 'coordinacion.logistico@colbeef.com')
            ->orWhere('email', 'coordinacion.logistico@colbeef.com')
            ->value('id');

        if (! $applicationId || ! $userId) {
            return;
        }

        $access = ['application_id' => $applicationId, 'user_id' => $userId];
        if (DB::table('application_user')->where($access)->exists()) {
            DB::table('application_user')->where($access)->update([
                'provisioning_status' => 'not_required',
                'provisioning_error' => null,
                'updated_at' => now(),
            ]);

            return;
        }

        DB::table('application_user')->insert([
            ...$access,
            'local_role' => null,
            'local_permissions' => null,
            'local_user_id' => null,
            'provisioning_status' => 'not_required',
            'provisioning_error' => null,
            'provisioned_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        $applicationId = DB::table('applications')->where('slug', 'rendimientos')->value('id');
        $userId = DB::table('users')
            ->where('username', 'coordinacion.logistico@colbeef.com')
            ->orWhere('email', 'coordinacion.logistico@colbeef.com')
            ->value('id');

        if (! $applicationId || ! $userId) {
            return;
        }

        DB::table('application_user')
            ->where('application_id', $applicationId)
            ->where('user_id', $userId)
            ->delete();
    }
};
