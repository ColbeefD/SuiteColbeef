<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\User;
use App\Services\ApplicationProvisioner;
use App\Services\AuditLogger;
use App\Services\UserApplicationAccessManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PortalUserAdminController extends Controller
{
    public function index(ApplicationProvisioner $provisioner): JsonResponse
    {
        $users = User::query()
            ->with('applications:id,slug,name')
            ->orderBy('name')
            ->get()
            ->map(fn (User $user) => $this->serialize($user));

        return response()->json([
            'ok' => true,
            'users' => $users,
            'applications' => Application::query()
                ->orderBy('sort_order')
                ->get(['id', 'slug', 'name', 'module_name', 'is_active'])
                ->map(fn (Application $application) => [
                    ...$application->toArray(),
                    'available_roles' => $provisioner->roles($application),
                    'permission_fields' => $provisioner->permissionFields($application),
                    'provisioning_enabled' => $provisioner->isConfigured($application),
                ]),
        ]);
    }

    public function store(
        Request $request,
        AuditLogger $audit,
        ApplicationProvisioner $provisioner,
        UserApplicationAccessManager $accessManager
    ): JsonResponse
    {
        $this->normalizeCorporateIdentity($request);
        $validated = $request->validate($this->rules());
        $accesses = $this->validatedAccesses($validated, $provisioner);
        $admin = $request->attributes->get('portal_user');

        $user = DB::transaction(function () use ($validated) {
            $user = User::query()->create([
                'username' => Str::lower(trim($validated['username'])),
                'name' => trim($validated['name']),
                'email' => $this->normalizedEmail($validated['email'] ?? null),
                'password' => $validated['password'],
                'role' => $validated['role'],
                'is_active' => $validated['is_active'] ?? true,
                'must_change_password' => true,
                'department' => $validated['department'] ?? null,
                'job_title' => $validated['job_title'] ?? null,
            ]);
            return $user;
        });
        $errors = $accessManager->sync($user, $accesses);
        $user->load('applications:id,slug,name');

        $audit->write($request, 'admin.user_created', $admin, 'user', $user->id);

        return response()->json([
            'ok' => true,
            'user' => $this->serialize($user),
            'provisioning_errors' => $errors,
        ], 201);
    }

    public function update(
        Request $request,
        User $user,
        AuditLogger $audit,
        ApplicationProvisioner $provisioner,
        UserApplicationAccessManager $accessManager
    ): JsonResponse
    {
        $this->normalizeCorporateIdentity($request);
        $validated = $request->validate($this->rules($user));
        $accesses = $this->validatedAccesses($validated, $provisioner);
        $admin = $request->attributes->get('portal_user');

        if ($admin->id === $user->id && (
            ($validated['role'] ?? $user->role) !== 'admin'
            || ($validated['is_active'] ?? $user->is_active) !== true
        )) {
            return response()->json([
                'ok' => false,
                'error' => 'No puedes retirar tu propio acceso administrativo.',
            ], 422);
        }

        DB::transaction(function () use ($validated, $user) {
            $user->fill([
                'username' => Str::lower(trim($validated['username'])),
                'name' => trim($validated['name']),
                'email' => $this->normalizedEmail($validated['email'] ?? null),
                'role' => $validated['role'],
                'is_active' => $validated['is_active'],
                'department' => $validated['department'] ?? null,
                'job_title' => $validated['job_title'] ?? null,
            ]);
            if (filled($validated['password'] ?? null)) {
                $user->password = $validated['password'];
                $user->must_change_password = true;
            }
            $user->token_version++;
            $user->save();
        });
        $errors = $accessManager->sync($user->fresh(), $accesses);

        $audit->write($request, 'admin.user_updated', $admin, 'user', $user->id);

        return response()->json([
            'ok' => true,
            'user' => $this->serialize($user->fresh()->load('applications:id,slug,name')),
            'provisioning_errors' => $errors,
        ]);
    }

    private function rules(?User $user = null): array
    {
        return [
            'username' => [
                'required',
                'string',
                'min:3',
                'max:100',
                'regex:/^[a-zA-Z0-9._@-]+$/',
                Rule::unique('users', 'username')->ignore($user?->id),
            ],
            'name' => 'required|string|min:2|max:255',
            'email' => ['nullable', 'email:rfc', 'max:255', Rule::unique('users', 'email')->ignore($user?->id)],
            'password' => $user ? 'nullable|string|min:8|max:200' : 'required|string|min:8|max:200',
            'role' => 'required|in:user,admin',
            'is_active' => 'required|boolean',
            'department' => 'nullable|string|max:120',
            'job_title' => 'nullable|string|max:120',
            'application_ids' => 'array',
            'application_ids.*' => 'integer|exists:applications,id',
            'application_accesses' => 'array',
            'application_accesses.*.application_id' => 'required|integer|distinct|exists:applications,id',
            'application_accesses.*.role' => 'nullable|string|max:100',
            'application_accesses.*.permissions' => 'nullable|array',
        ];
    }

    /**
     * @return array<int, array{role:?string, permissions:array}>
     */
    private function validatedAccesses(array $validated, ApplicationProvisioner $provisioner): array
    {
        if (! array_key_exists('application_accesses', $validated)) {
            return collect($validated['application_ids'] ?? [])
                ->mapWithKeys(fn (int $id) => [$id => ['role' => null, 'permissions' => []]])
                ->all();
        }

        $applications = Application::query()
            ->whereKey(collect($validated['application_accesses'])->pluck('application_id'))
            ->get()
            ->keyBy('id');
        $accesses = [];
        $messages = [];
        foreach ($validated['application_accesses'] as $index => $access) {
            $application = $applications->get($access['application_id']);
            $role = filled($access['role'] ?? null) ? trim($access['role']) : null;
            $roles = $provisioner->roles($application);
            if ($roles !== [] && ($role === null || ! in_array($role, $roles, true))) {
                $messages["application_accesses.{$index}.role"] =
                    "Selecciona un rol válido para {$application->name}.";
            }
            $permissions = [];
            foreach ($provisioner->permissionFields($application) as $field) {
                $key = $field['key'];
                if (isset($field['roles']) && ! in_array($role, $field['roles'], true)) {
                    continue;
                }
                $type = $field['type'] ?? 'select';
                $value = $access['permissions'][$key] ?? null;
                if ($type === 'boolean') {
                    if ($value !== null && ! is_bool($value)) {
                        $messages["application_accesses.{$index}.permissions.{$key}"] =
                            "{$field['label']} debe ser verdadero o falso.";
                        continue;
                    }
                    $permissions[$key] = (bool) $value;
                    continue;
                }
                if ($type === 'multiselect') {
                    $values = $value ?? [];
                    if (($field['required'] ?? false) && $values === []) {
                        $messages["application_accesses.{$index}.permissions.{$key}"] =
                            "Selecciona al menos una opción para {$field['label']}.";
                        continue;
                    }
                    $allowed = collect($field['options'] ?? [])
                        ->map(fn ($option) => is_array($option) ? ($option['value'] ?? null) : $option)
                        ->filter(fn ($option) => is_string($option))
                        ->values()
                        ->all();
                    if (! is_array($values)
                        || array_diff($values, $allowed) !== []
                        || collect($values)->contains(fn ($item) => ! is_string($item))) {
                        $messages["application_accesses.{$index}.permissions.{$key}"] =
                            "Selecciona valores válidos para {$field['label']}.";
                        continue;
                    }
                    $permissions[$key] = array_values(array_unique($values));
                    continue;
                }
                $allowed = $field['options_by_role'][$role] ?? [];
                if ($allowed === []) {
                    continue;
                }
                if (! is_string($value) || ! in_array($value, $allowed, true)) {
                    $messages["application_accesses.{$index}.permissions.{$key}"] =
                        "Selecciona {$field['label']} para {$application->name}.";
                    continue;
                }
                $permissions[$key] = $value;
            }
            $accesses[$application->id] = ['role' => $role, 'permissions' => $permissions];
        }
        if ($messages !== []) {
            throw ValidationException::withMessages($messages);
        }

        return $accesses;
    }

    private function normalizedEmail(mixed $email): ?string
    {
        $normalized = Str::lower(trim((string) $email));

        return $normalized !== '' ? $normalized : null;
    }

    private function normalizeCorporateIdentity(Request $request): void
    {
        $email = $this->normalizedEmail($request->input('email'));
        if ($email === null) {
            return;
        }
        $domain = Str::afterLast($email, '@');
        if (in_array($domain, config('portal_auth.corporate_email_domains', []), true)) {
            $request->merge(['email' => $email, 'username' => $email]);
        }
    }

    private function serialize(User $user): array
    {
        return [
            'id' => $user->id,
            'username' => $user->username,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'is_active' => $user->is_active,
            'must_change_password' => $user->must_change_password,
            'department' => $user->department,
            'job_title' => $user->job_title,
            'applications' => $user->applications->map(fn (Application $app) => [
                'id' => $app->id,
                'slug' => $app->slug,
                'name' => $app->name,
                'local_role' => $app->pivot->local_role,
                'local_permissions' => json_decode($app->pivot->local_permissions ?: '[]', true),
                'local_user_id' => $app->pivot->local_user_id,
                'provisioning_status' => $app->pivot->provisioning_status,
                'provisioning_error' => $app->pivot->provisioning_error,
            ])->values(),
        ];
    }
}
