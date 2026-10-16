<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PortalUserAdminController extends Controller
{
    public function index(): JsonResponse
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
                ->get(['id', 'slug', 'name', 'module_name', 'is_active']),
        ]);
    }

    public function store(Request $request, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate($this->rules());
        $admin = $request->attributes->get('portal_user');

        $user = DB::transaction(function () use ($validated) {
            $user = User::query()->create([
                'username' => Str::lower(trim($validated['username'])),
                'name' => trim($validated['name']),
                'email' => Str::lower(trim($validated['email'])),
                'password' => $validated['password'],
                'role' => $validated['role'],
                'is_active' => $validated['is_active'] ?? true,
                'department' => $validated['department'] ?? null,
                'job_title' => $validated['job_title'] ?? null,
            ]);
            $user->applications()->sync($validated['application_ids'] ?? []);

            return $user->load('applications:id,slug,name');
        });

        $audit->write($request, 'admin.user_created', $admin, 'user', $user->id);

        return response()->json(['ok' => true, 'user' => $this->serialize($user)], 201);
    }

    public function update(Request $request, User $user, AuditLogger $audit): JsonResponse
    {
        $validated = $request->validate($this->rules($user));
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
                'email' => Str::lower(trim($validated['email'])),
                'role' => $validated['role'],
                'is_active' => $validated['is_active'],
                'department' => $validated['department'] ?? null,
                'job_title' => $validated['job_title'] ?? null,
            ]);
            if (filled($validated['password'] ?? null)) {
                $user->password = $validated['password'];
            }
            $user->token_version++;
            $user->save();
            $user->applications()->sync($validated['application_ids'] ?? []);
        });

        $audit->write($request, 'admin.user_updated', $admin, 'user', $user->id);

        return response()->json([
            'ok' => true,
            'user' => $this->serialize($user->fresh()->load('applications:id,slug,name')),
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
                'regex:/^[a-zA-Z0-9._-]+$/',
                Rule::unique('users', 'username')->ignore($user?->id),
            ],
            'name' => 'required|string|min:2|max:255',
            'email' => ['required', 'email:rfc', 'max:255', Rule::unique('users', 'email')->ignore($user?->id)],
            'password' => $user ? 'nullable|string|min:8|max:200' : 'required|string|min:8|max:200',
            'role' => 'required|in:user,admin',
            'is_active' => 'required|boolean',
            'department' => 'nullable|string|max:120',
            'job_title' => 'nullable|string|max:120',
            'application_ids' => 'array',
            'application_ids.*' => 'integer|exists:applications,id',
        ];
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
            'department' => $user->department,
            'job_title' => $user->job_title,
            'applications' => $user->applications->map(fn (Application $app) => [
                'id' => $app->id,
                'slug' => $app->slug,
                'name' => $app->name,
            ])->values(),
        ];
    }
}
