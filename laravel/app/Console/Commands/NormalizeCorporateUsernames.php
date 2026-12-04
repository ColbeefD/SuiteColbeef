<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class NormalizeCorporateUsernames extends Command
{
    protected $signature = 'portal:normalize-corporate-usernames {--apply : Persiste los cambios}';

    protected $description = 'Usa el correo corporativo como username sin modificar cuentas sin correo corporativo';

    public function handle(): int
    {
        $domains = config('portal_auth.corporate_email_domains', []);
        $users = User::query()
            ->whereNotNull('email')
            ->get()
            ->filter(fn (User $user) => $this->isCorporate($user->email, $domains)
                && Str::lower($user->username) !== Str::lower($user->email))
            ->values();

        $conflicts = $users->filter(fn (User $user) => User::query()
            ->whereKeyNot($user->id)
            ->whereRaw('LOWER(username) = ?', [Str::lower($user->email)])
            ->exists());
        if ($conflicts->isNotEmpty()) {
            foreach ($conflicts as $user) {
                $this->error("Conflicto: {$user->email} ya está usado como username.");
            }

            return self::FAILURE;
        }

        if (! $this->option('apply')) {
            $this->info("SIMULACIÓN: {$users->count()} usuarios corporativos por actualizar.");

            return self::SUCCESS;
        }

        DB::transaction(function () use ($users): void {
            foreach ($users as $user) {
                $user->username = Str::lower($user->email);
                $user->token_version++;
                $user->save();
            }
        });

        $this->info("APLICADO: {$users->count()} usuarios corporativos actualizados.");

        return self::SUCCESS;
    }

    private function isCorporate(?string $email, array $domains): bool
    {
        if (! is_string($email) || ! str_contains($email, '@')) {
            return false;
        }

        return in_array(Str::lower(Str::afterLast($email, '@')), $domains, true);
    }
}
