<?php

return [
    'secret' => env('PORTAL_AUTH_SECRET', env('ADMIN_JWT_SECRET', '')),
    'cookie_name' => env('PORTAL_AUTH_COOKIE', 'workcolbeef_user_token'),
    'ttl_minutes' => (int) env('PORTAL_AUTH_TTL_MINUTES', 480),
    'sso_code_ttl_seconds' => (int) env('SSO_CODE_TTL_SECONDS', 60),
    'corporate_email_domains' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('PORTAL_CORPORATE_EMAIL_DOMAINS', 'colbeef.com,colbeef.com.co'))
    ))),
];
