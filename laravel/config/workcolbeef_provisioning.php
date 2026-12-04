<?php

$application = static fn (
    string $prefix,
    string $defaultUrl,
    string $defaultRoles,
    array $permissionFields = []
): array => [
    'url' => env("{$prefix}_PROVISIONING_URL", $defaultUrl),
    'secret' => env("{$prefix}_PROVISIONING_SECRET"),
    'roles' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env("{$prefix}_PROVISIONING_ROLES", $defaultRoles))
    ))),
    'permission_fields' => $permissionFields,
];

return [
    'timeout_seconds' => (int) env('WORKCOLBEEF_PROVISIONING_TIMEOUT_SECONDS', 5),
    'max_clock_skew_seconds' => 300,
    'allow_production_reprovision' => (bool) env(
        'WORKCOLBEEF_ALLOW_PRODUCTION_REPROVISION',
        false
    ),

    'applications' => [
        'juricom' => $application(
            'JURICOM',
            'http://127.0.0.1:8010/api/internal/workcolbeef/users/sync',
            'admin,juridica,compras,solicitante,anticipos,lider_aprobador,proyectos,contabilidad,tesoreria',
            [[
                'key' => 'extra_roles',
                'label' => 'Roles adicionales',
                'type' => 'multiselect',
                'options' => ['admin', 'juridica', 'compras', 'solicitante', 'anticipos', 'lider_aprobador', 'proyectos', 'contabilidad', 'tesoreria'],
            ]]
        ),
        'desposte' => $application('ORION', 'http://127.0.0.1:8004/api/internal/workcolbeef/users/sync', 'admin,user'),
        'inventarios' => $application('INVENTARIOS', 'http://127.0.0.1:8502/api/internal/workcolbeef/users/sync', 'Consulta,Operador,Medico Veterinario,Administrador,Super Admin'),
        'app-logistica' => $application('LOGIMEAT', 'http://127.0.0.1:8088/api/internal/workcolbeef/users/sync/', 'Super Admin,Administrador,Operativo'),
        'contabilidad' => $application('CONTABILIDAD', 'http://127.0.0.1:7000/api/internal/workcolbeef/users/sync', 'admin,contabilidad,lider'),
        'contratista' => $application('CONTRATISTA', 'http://127.0.0.1:8009/api/internal/workcolbeef/users/sync', 'superadministrador,administrador,operativo,consulta'),
        'canales' => $application(
            'CANALES',
            'http://127.0.0.1:8016/api/internal/workcolbeef/users/sync',
            'ADMINISTRADOR,OPERACIONES,CALIDAD,GERENCIA,COORD CALIDAD,VISTA',
            [[
                'key' => 'puede_verificar_titulacion',
                'label' => 'Puede verificar titulación',
                'type' => 'boolean',
            ]]
        ),
        'inv-controller' => $application(
            'INV_CONTROLLER',
            'http://127.0.0.1:4000/api/internal/workcolbeef/users/sync',
            'admin,controller,jefe,encargado,director,contabilidad',
            [[
                'key' => 'scope',
                'label' => 'Alcance',
                'options_by_role' => [
                    'jefe' => ['compras', 'lyd', 'calidad', 'ambiental', 'desposte', 'beneficios', 'cajas'],
                    'director' => ['planta', 'ayf'],
                ],
            ]]
        ),
        'colbeef-ops' => $application(
            'COLBEEF_OPS',
            'http://127.0.0.1:3001/api/internal/workcolbeef/users/sync',
            'ADMIN,OPERARIO',
            [
                [
                    'key' => 'format_ids',
                    'label' => 'Formularios permitidos',
                    'type' => 'multiselect',
                    'required' => true,
                    'options_url' => env(
                        'COLBEEF_OPS_FORMATS_URL',
                        'http://127.0.0.1:3001/api/internal/workcolbeef/formats'
                    ),
                    'roles' => ['OPERARIO'],
                ],
                [
                    'key' => 'pcc_access',
                    'label' => 'Acceso a Verificación PCC',
                    'type' => 'boolean',
                    'roles' => ['OPERARIO'],
                ],
            ]
        ),
        'pago-proveedores' => $application('PAGO_PROVEEDORES', 'http://127.0.0.1:8100/api/internal/workcolbeef/users/sync', 'admin,operador'),
        'gestion-cartera' => $application(
            'GESTION_CARTERA',
            'http://127.0.0.1:8765/api/internal/workcolbeef/users/sync',
            'admin,usuario'
        ),
        'administracion-gh' => $application(
            'FACECOL',
            'http://127.0.0.1:4000/internal/workcolbeef/users/sync',
            'ADMINISTRADOR,CONTABLE'
        ),
        'focales-bienestar' => $application(
            'FOCALES_BIENESTAR',
            'http://127.0.0.1:3020/api/internal/workcolbeef/users/sync',
            'ADMIN,EDITOR,VIEWER'
        ),
        'lenguas' => $application(
            'LENGUAS',
            'http://127.0.0.1:8007/api/internal/workcolbeef/users/sync',
            'admin,supervisor,gerencia,logistico,auxiliar,planillaje,calidad,operador,user'
        ),
        'planner-controller' => $application(
            'PLANNER_CONTROLLER',
            'http://127.0.0.1:4173/api/internal/workcolbeef/users/sync',
            'admin,member'
        ),
    ],
];
