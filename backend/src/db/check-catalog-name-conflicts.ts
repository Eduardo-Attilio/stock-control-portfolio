import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getDatabaseUrl } from '../config/database';
import { catalogNameKey } from '../utils/catalog-name';

async function checkCatalogNames() {
    const url = new URL(getDatabaseUrl());
    const expectedPort = process.env.POSTGRES_HOST_PORT || '5435';
    const expectedDatabase = process.env.POSTGRES_DB;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.port !== expectedPort ||
        (expectedDatabase && decodeURIComponent(url.pathname.slice(1)) !== expectedDatabase) ||
        url.search || url.hash) {
        throw new Error('The diagnostic requires the configured local Stock Control database.');
    }

    const client = postgres(url.href, { max: 1, connect_timeout: 5 });
    try {
        const conflicts = await drizzle(client).transaction(tx => tx.execute(sql`
            WITH catalog AS (
                SELECT 'product' AS entity, id, name, deleted_at FROM public.products
                UNION ALL SELECT 'category', id, name, deleted_at FROM public.categories
                UNION ALL SELECT 'sector', id, name, deleted_at FROM public.sectors
            ), names AS (
                SELECT *, ${catalogNameKey(sql.identifier('name'))} AS name_key FROM catalog
            ), ranked AS (
                SELECT *, count(*) OVER (PARTITION BY entity, name_key) AS matches FROM names
            )
            SELECT r.entity, r.name_key, r.id, r.name, r.deleted_at IS NULL AS active,
                CASE r.entity
                    WHEN 'product' THEN jsonb_build_object(
                        'categoryId', p.category_id, 'category', c.name,
                        'quantity', p.quantity::text, 'unitType', p.unit_type,
                        'hasMovements', EXISTS (SELECT FROM public.moves m WHERE m.product_id = r.id))
                    WHEN 'category' THEN jsonb_build_object(
                        'products', (SELECT count(*) FROM public.products pc WHERE pc.category_id = r.id))
                    WHEN 'sector' THEN jsonb_build_object(
                        'accounts', (SELECT count(*) FROM public.users u WHERE u.sector_id = r.id),
                        'hasAdministrator', EXISTS (SELECT FROM public.admin_sectors a WHERE a.sector_id = r.id))
                END AS links
            FROM ranked r
            LEFT JOIN public.products p ON r.entity = 'product' AND p.id = r.id
            LEFT JOIN public.categories c ON c.id = p.category_id
            WHERE r.matches > 1
            ORDER BY r.entity, r.name_key, r.id
        `), { accessMode: 'read only' });
        console.log(JSON.stringify(conflicts, null, 2));
        if (conflicts.length) process.exitCode = 2;
    } finally {
        await client.end({ timeout: 5 });
    }
}

checkCatalogNames().catch(() => {
    console.error('Could not check catalog names. Verify the local database settings and availability.');
    process.exitCode = 1;
});
