<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    protected $attributes = [
        'role' => 'user',
        'is_active' => true,
        'must_change_password' => false,
        'token_version' => 1,
    ];

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'username',
        'email',
        'password',
        'role',
        'is_active',
        'must_change_password',
        'department',
        'job_title',
        'token_version',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
            'must_change_password' => 'boolean',
            'token_version' => 'integer',
        ];
    }

    public function applications(): BelongsToMany
    {
        return $this->belongsToMany(Application::class)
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

    public function ssoAuthorizationCodes(): HasMany
    {
        return $this->hasMany(SsoAuthorizationCode::class);
    }

    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    public function canAccessApplication(Application $application): bool
    {
        if (! $this->is_active || $this->must_change_password || ! $application->is_active) {
            return false;
        }

        $assigned = $this->applications()->whereKey($application->id)->first();
        if (! $assigned) {
            return false;
        }

        $status = $assigned->pivot->provisioning_status;
        if ($status === null || $status === 'not_required') {
            return true;
        }
        if ($status !== 'ready') {
            return false;
        }
        if ($application->sso_type !== 'workcolbeef_code') {
            return true;
        }

        return filled($assigned->pivot->local_user_id);
    }
}
