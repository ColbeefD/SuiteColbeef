<?php

use App\Http\Controllers\AdminAuthController;
use App\Http\Controllers\ApplicationAdminController;
use App\Http\Controllers\BugReportController;
use App\Http\Controllers\ChatProxyController;
use App\Http\Controllers\PortalAuthController;
use App\Http\Controllers\PortalSsoController;
use App\Http\Controllers\PortalUserAdminController;
use App\Http\Controllers\PowerBiPinController;
use App\Http\Controllers\SsoController;
use App\Http\Controllers\UsageStatsController;
use Illuminate\Support\Facades\Route;

Route::post('/admin/login', [AdminAuthController::class, 'login']);
Route::get('/admin/session', [AdminAuthController::class, 'session']);
Route::post('/admin/logout', [AdminAuthController::class, 'logout']);

Route::post('/auth/login', [PortalAuthController::class, 'login'])
    ->middleware('throttle:30,1');
Route::get('/auth/session', [PortalAuthController::class, 'session']);
Route::post('/auth/logout', [PortalAuthController::class, 'logout']);
Route::post('/sso/exchange', [PortalSsoController::class, 'exchange'])
    ->middleware('throttle:60,1');

Route::post('/chat', [ChatProxyController::class, 'chat']);

Route::get('/powerbi/pin/session', [PowerBiPinController::class, 'session']);
Route::post('/powerbi/pin', [PowerBiPinController::class, 'verify'])
    ->middleware('throttle:30,1');

Route::post('/stats/event', [UsageStatsController::class, 'record'])
    ->middleware('throttle:120,1');

Route::post('/bugs/report', [BugReportController::class, 'store'])
    ->middleware('throttle:20,1');

Route::middleware('portal.auth')->group(function () {
    Route::post('/sso/authorize/{application:slug}', [PortalSsoController::class, 'authorize']);

    Route::middleware('portal.admin')->prefix('portal-admin')->group(function () {
        Route::get('/users', [PortalUserAdminController::class, 'index']);
        Route::post('/users', [PortalUserAdminController::class, 'store']);
        Route::put('/users/{user}', [PortalUserAdminController::class, 'update'])
            ->whereNumber('user');
        Route::get('/applications', [ApplicationAdminController::class, 'index']);
        Route::post('/applications', [ApplicationAdminController::class, 'store']);
        Route::put('/applications/{application}', [ApplicationAdminController::class, 'update'])
            ->whereNumber('application');
    });
});

Route::middleware('admin.jwt')->group(function () {
    Route::get('/admin/ping', fn () => response()->json([
        'ok' => true,
        'status' => 'authenticated',
    ]));
    Route::get('/admin/stats', [UsageStatsController::class, 'summary']);
    Route::get('/admin/bugs/summary', [BugReportController::class, 'adminSummary']);
    Route::get('/admin/bugs/{id}/attachment', [BugReportController::class, 'attachment'])
        ->whereNumber('id');
    Route::patch('/admin/bugs/{id}/resolve', [BugReportController::class, 'resolve'])
        ->whereNumber('id');
    Route::post('/admin/sso/gh', [SsoController::class, 'issueGestionHumana']);
});

