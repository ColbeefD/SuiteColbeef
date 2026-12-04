<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Application extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'module_slug',
        'module_name',
        'base_url',
        'sso_type',
        'sso_audience',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class)
            ->withPivot([
                'local_role',
                'local_permissions',
                'local_user_id',
                'provisioning_status',
                'provisioning_error',
                'provisioned_at',
            ])
            ->withTimestamps();
    }
}
