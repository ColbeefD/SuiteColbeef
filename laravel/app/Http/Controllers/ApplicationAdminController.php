<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ApplicationAdminController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'ok' => true,
            'applications' => Application::query()->orderBy('sort_order')->get(),
        ]);
    }

    public function store(Request $request, AuditLogger $audit): JsonResponse
    {
        $application = Application::query()->create($request->validate($this->rules()));
        $audit->write(
            $request,
            'admin.application_created',
            $request->attributes->get('portal_user'),
            'application',
            $application->id
        );

        return response()->json(['ok' => true, 'application' => $application], 201);
    }

    public function update(
        Request $request,
        Application $application,
        AuditLogger $audit
    ): JsonResponse {
        $application->update($request->validate($this->rules($application)));
        $audit->write(
            $request,
            'admin.application_updated',
            $request->attributes->get('portal_user'),
            'application',
            $application->id
        );

        return response()->json(['ok' => true, 'application' => $application->fresh()]);
    }

    private function rules(?Application $application = null): array
    {
        return [
            'slug' => [
                'required',
                'string',
                'max:100',
                'regex:/^[a-z0-9-]+$/',
                Rule::unique('applications', 'slug')->ignore($application?->id),
            ],
            'name' => 'required|string|max:160',
            'module_slug' => 'required|string|max:100|regex:/^[a-z0-9-]+$/',
            'module_name' => 'required|string|max:160',
            'base_url' => 'required|url:http,https|max:2048',
            'sso_type' => 'required|in:none,workcolbeef_code',
            'sso_audience' => 'nullable|required_if:sso_type,workcolbeef_code|string|max:100',
            'is_active' => 'required|boolean',
            'sort_order' => 'required|integer|min:0|max:100000',
        ];
    }
}
