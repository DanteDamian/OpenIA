# Reportes de Scout

Ruta: `/convocatorias/reportes-scout`. Se accede desde Convocatorias o Radar GeoIA.
Requiere sesión válida y una membresía de la organización con slug `aigenterra`.
Lee indicadores de las tablas existentes del Radar con el cliente autenticado,
sin introducir migraciones, APIs de escritura ni cambios en el cron.

El historial se lee de `AIGENTERRA_SCOUT_REPORTS_JSON`, variable de servidor
privada, sin `NEXT_PUBLIC_`. No copie informes reales al repositorio. Una
configuración ausente produce un historial vacío; un dato inválido produce un
estado de error sin mostrar el contenido. En Vercel, una actualización de la
variable se aplica a un nuevo despliegue. Esta primera versión no sincroniza
automáticamente las ejecuciones programadas del Dot.

Cada informe requiere `id` (slug único), `date` (YYYY-MM-DD), `type`, `title`,
`summary` y arreglos `opportunities`, `ideas` y `prospects`. Cada entrada
requiere `title`, `next` y una `url` HTTPS. Las oportunidades añaden `id`,
`issuer`, `country`, `deadline` (YYYY-MM-DD) y `status`; ideas añaden `score`
(0 a 100); prospectos añaden `kind`. Las pruebas contienen ejemplos ficticios.
