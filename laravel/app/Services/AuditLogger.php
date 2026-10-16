<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;

class AuditLogger
{
    public function write(
        Request $request,
        string $event,
        ?User $user = null,
        ?string $subjectType = null,
        int|string|null $subjectId = null,
        array $metadata = []
    ): void {
        AuditLog::query()->create([
            'user_id' => $user?->id,
            'event' => $event,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId === null ? null : (string) $subjectId,
            'ip_address' => $request->ip(),
            'metadata' => $metadata === [] ? null : $metadata,
        ]);
    }
}
