<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('application_user', function (Blueprint $table) {
            $table->string('local_role', 100)->nullable()->after('user_id');
            $table->json('local_permissions')->nullable()->after('local_role');
            $table->string('local_user_id', 255)->nullable()->after('local_permissions');
            $table->string('provisioning_status', 20)->default('not_required')->after('local_user_id');
            $table->text('provisioning_error')->nullable()->after('provisioning_status');
            $table->timestamp('provisioned_at')->nullable()->after('provisioning_error');
        });
    }

    public function down(): void
    {
        Schema::table('application_user', function (Blueprint $table) {
            $table->dropColumn([
                'local_role',
                'local_permissions',
                'local_user_id',
                'provisioning_status',
                'provisioning_error',
                'provisioned_at',
            ]);
        });
    }
};
