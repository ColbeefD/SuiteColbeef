<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('username', 100)->nullable()->unique()->after('id');
            $table->string('role', 32)->default('user')->after('password');
            $table->boolean('is_active')->default(true)->after('role');
            $table->string('department', 120)->nullable()->after('is_active');
            $table->string('job_title', 120)->nullable()->after('department');
            $table->unsignedInteger('token_version')->default(1)->after('job_title');
        });

        Schema::create('applications', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 100)->unique();
            $table->string('name', 160);
            $table->string('module_slug', 100)->index();
            $table->string('module_name', 160);
            $table->string('base_url', 2048);
            $table->string('sso_type', 32)->default('none');
            $table->string('sso_audience', 100)->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('application_user', function (Blueprint $table) {
            $table->foreignId('application_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->primary(['application_id', 'user_id']);
        });

        Schema::create('sso_clients', function (Blueprint $table) {
            $table->id();
            $table->string('client_id', 100)->unique();
            $table->string('name', 160);
            $table->string('audience', 100)->unique();
            $table->string('secret_hash');
            $table->string('redirect_base_url', 2048);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('sso_authorization_codes', function (Blueprint $table) {
            $table->id();
            $table->string('code_hash', 64)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sso_client_id')->constrained()->cascadeOnDelete();
            $table->string('next_path', 500)->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamp('consumed_at')->nullable()->index();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('event', 100)->index();
            $table->string('subject_type', 100)->nullable();
            $table->string('subject_id', 100)->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });

        $now = now();
        DB::table('applications')->insert([
            ['slug' => 'control-operativo', 'name' => 'Control operativo', 'module_slug' => 'control-operativo', 'module_name' => 'Control operativo', 'base_url' => 'http://192.168.100.241:5001/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 10, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'validador-od', 'name' => 'Validador OD', 'module_slug' => 'control-operativo', 'module_name' => 'Control operativo', 'base_url' => 'http://192.168.20.205:3050/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 20, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'gestion-humana', 'name' => 'Gestión humana', 'module_slug' => 'gestion-humana', 'module_name' => 'Gestión humana', 'base_url' => 'http://192.168.20.205:5000/login', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 30, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'contratista', 'name' => 'Contratista', 'module_slug' => 'gestion-humana', 'module_name' => 'Gestión humana', 'base_url' => 'http://192.168.20.205:8009/login', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 40, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'desposte', 'name' => 'Desposte', 'module_slug' => 'logistica', 'module_name' => 'Logística', 'base_url' => 'http://192.168.20.205:8004/login', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 50, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'inventarios', 'name' => 'Inventarios', 'module_slug' => 'logistica', 'module_name' => 'Logística', 'base_url' => 'http://192.168.20.205:8501/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 60, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'app-logistica', 'name' => 'App Logística', 'module_slug' => 'logistica', 'module_name' => 'Logística', 'base_url' => 'http://192.168.20.205:8088/login.php', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 70, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'rendimientos', 'name' => 'Rendimientos', 'module_slug' => 'logistica', 'module_name' => 'Logística', 'base_url' => 'http://192.168.20.205:8090/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 80, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'lenguas', 'name' => 'Lenguas', 'module_slug' => 'logistica', 'module_name' => 'Logística', 'base_url' => 'http://192.168.20.205:8005/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 90, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'canales', 'name' => 'Canales', 'module_slug' => 'calidad', 'module_name' => 'Calidad', 'base_url' => 'http://192.168.20.205:8006/login', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 100, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'colbeef-ops', 'name' => 'Colbeef-Ops', 'module_slug' => 'calidad', 'module_name' => 'Calidad', 'base_url' => 'http://192.168.20.205:8081', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 110, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'pago-proveedores', 'name' => 'Pago proveedores', 'module_slug' => 'tesoreria-cartera', 'module_name' => 'Tesorería y cartera', 'base_url' => 'http://192.168.20.205:8100/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 120, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'juricom', 'name' => 'Juricom', 'module_slug' => 'administrativo', 'module_name' => 'Administrativo', 'base_url' => 'http://192.168.20.205:8010/app/login.html', 'sso_type' => 'workcolbeef_code', 'sso_audience' => 'juricom', 'is_active' => true, 'sort_order' => 130, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'contabilidad', 'name' => 'Contabilidad', 'module_slug' => 'administrativo', 'module_name' => 'Administrativo', 'base_url' => 'http://192.168.20.205:7000/login?next=/', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 140, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'datos-cifras', 'name' => 'Datos y cifras Colbeef', 'module_slug' => 'power-bi', 'module_name' => 'Power BI', 'base_url' => 'https://app.powerbi.com/view?r=eyJrIjoiOTVmN2UwN2QtNDMyYy00NjZlLTlmMWItYzQyNzNmMTFjYTY1IiwidCI6ImRkNGU4NmViLTcyMGEtNGQ4MC1iNjE2LTliOWNmOTU1ODZmNCJ9', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 150, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'control-pqrs', 'name' => 'Control PQRS', 'module_slug' => 'power-bi', 'module_name' => 'Power BI', 'base_url' => 'https://app.powerbi.com/view?r=eyJrIjoiZmViY2FjN2MtZDk2Yy00YWEwLTg2YjQtZjIxZWRlMjMzYzY2IiwidCI6ImRkNGU4NmViLTcyMGEtNGQ4MC1iNjE2LTliOWNmOTU1ODZmNCJ9', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 160, 'created_at' => $now, 'updated_at' => $now],
            ['slug' => 'analyzer', 'name' => 'Analyzer', 'module_slug' => 'power-bi', 'module_name' => 'Power BI', 'base_url' => 'http://192.168.20.205:9030/analyzer', 'sso_type' => 'none', 'sso_audience' => null, 'is_active' => true, 'sort_order' => 170, 'created_at' => $now, 'updated_at' => $now],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('sso_authorization_codes');
        Schema::dropIfExists('sso_clients');
        Schema::dropIfExists('application_user');
        Schema::dropIfExists('applications');

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'username',
                'role',
                'is_active',
                'department',
                'job_title',
                'token_version',
            ]);
        });
    }
};
