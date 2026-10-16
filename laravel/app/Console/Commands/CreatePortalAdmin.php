<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class CreatePortalAdmin extends Command
{
    protected $signature = 'portal:create-admin
        {username : Usuario único}
        {email : Correo corporativo}
        {--name= : Nombre completo}
        {--password-env= : Variable de entorno que contiene la contraseña}';

    protected $description = 'Crea el primer administrador individual de WorkColbeef';

    public function handle(): int
    {
        $username = Str::lower(trim((string) $this->argument('username')));
        $email = Str::lower(trim((string) $this->argument('email')));
        $name = trim((string) ($this->option('name') ?: $username));
        $passwordVariable = trim((string) $this->option('password-env'));
        $password = $passwordVariable !== ''
            ? (string) env($passwordVariable, '')
            : (string) $this->secret('Contraseña (mínimo 8 caracteres)');
        $confirmation = $passwordVariable !== ''
            ? $password
            : (string) $this->secret('Confirmar contraseña');

        $validator = Validator::make(compact('username', 'email', 'name', 'password'), [
            'username' => 'required|min:3|max:100|regex:/^[a-zA-Z0-9._-]+$/|unique:users,username',
            'email' => 'required|email:rfc|max:255|unique:users,email',
            'name' => 'required|min:2|max:255',
            'password' => 'required|min:8|max:200',
        ]);
        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }
        if (! hash_equals($password, $confirmation)) {
            $this->error('Las contraseñas no coinciden.');

            return self::FAILURE;
        }

        User::query()->create([
            'username' => $username,
            'email' => $email,
            'name' => $name,
            'password' => $password,
            'role' => 'admin',
            'is_active' => true,
        ]);

        $this->info('Administrador creado correctamente.');

        return self::SUCCESS;
    }
}
