<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SsoClient extends Model
{
    protected $fillable = [
        'client_id',
        'name',
        'audience',
        'secret_hash',
        'redirect_base_url',
        'is_active',
    ];

    protected $hidden = ['secret_hash'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function authorizationCodes(): HasMany
    {
        return $this->hasMany(SsoAuthorizationCode::class);
    }
}
