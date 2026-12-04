<?php

namespace App\Services;

use App\Models\Application;
use App\Models\User;
use Illuminate\Support\Collection;
use Throwable;

class UserApplicationAccessManager
{
    public function __construct(private readonly ApplicationProvisioner $provisioner) {}

    /**
     * @param  array<int, array{role:?string, permissions:array}>  $accesses
     * @return array<int, string> Application ID => provisioning error
     */
    public function sync(User $user, array $accesses): array
    {
        $current = $user->applications()->get()->keyBy('id');
        $selected = Application::query()
            ->whereKey(array_keys($accesses))
            ->get()
            ->keyBy('id');
        $errors = [];

        $this->revokeRemoved($user, $current, $selected);

        foreach ($selected as $application) {
            $access = $accesses[$application->id];
            $role = $access['role'];
            $permissions = $access['permissions'];
            $configured = $this->provisioner->isConfigured($application);
            $attributes = [
                'local_role' => $role,
                'local_permissions' => json_encode($permissions, JSON_THROW_ON_ERROR),
                'provisioning_status' => $configured ? 'pending' : 'not_required',
                'provisioning_error' => null,
                'provisioned_at' => $configured ? null : now(),
            ];

            if ($current->has($application->id)) {
                $user->applications()->updateExistingPivot($application->id, $attributes);
            } else {
                $user->applications()->attach($application->id, $attributes);
            }

            if (! $configured) {
                continue;
            }

            try {
                $result = $this->provisioner->sync(
                    $user,
                    $application,
                    $role,
                    $permissions,
                    $user->is_active
                );
                $user->applications()->updateExistingPivot($application->id, [
                    'local_role' => $result['role'],
                    'local_user_id' => $result['local_user_id'],
                    'provisioning_status' => 'ready',
                    'provisioning_error' => null,
                    'provisioned_at' => now(),
                ]);
            } catch (Throwable $exception) {
                $message = mb_substr($exception->getMessage(), 0, 1000);
                $errors[$application->id] = $message;
                $user->applications()->updateExistingPivot($application->id, [
                    'provisioning_status' => 'error',
                    'provisioning_error' => $message,
                    'provisioned_at' => null,
                ]);
            }
        }

        return $errors;
    }

    private function revokeRemoved(User $user, Collection $current, Collection $selected): void
    {
        foreach ($current->reject(fn (Application $application) => $selected->has($application->id)) as $application) {
            if ($this->provisioner->isConfigured($application)) {
                try {
                    $this->provisioner->sync(
                        $user,
                        $application,
                        $application->pivot->local_role,
                        (array) json_decode($application->pivot->local_permissions ?: '[]', true),
                        false
                    );
                } catch (Throwable) {
                    // The central permission is still revoked even when the remote app is unavailable.
                }
            }

            $user->applications()->detach($application->id);
        }
    }
}
