import assert, { AssertionError } from 'node:assert/strict';
import postgres from 'postgres';
import { demoCategories, demoDayMs, demoOutboundMoves, demoProducts, getDemoMoveDates } from './demo-data.js';

const quantityMatches = (actual: string, expected: string | number) =>
    actual.replace(/\.0+$/, '') === String(expected);

const moveKey = (productId: string, type: string, quantity: string, legacyAge: number) =>
    [productId, type, quantity.replace(/\.0+$/, ''), legacyAge].join(':');

async function readUnchangedFields(tx: postgres.TransactionSql) {
    const [snapshot] = await tx.unsafe(`
        SELECT
            (SELECT md5(string_agg(to_jsonb(u)::text, '' ORDER BY u.id)) FROM public.users u) AS users,
            (SELECT md5(string_agg(to_jsonb(c)::text, '' ORDER BY c.id)) FROM public.categories c) AS categories,
            (SELECT md5(string_agg(to_jsonb(p)::text, '' ORDER BY p.id)) FROM public.products p) AS products,
            (SELECT md5(string_agg((to_jsonb(m) - 'created_at')::text, '' ORDER BY m.id)) FROM public.moves m) AS moves
    `);
    return snapshot;
}

async function repair() {
    const args = process.argv.slice(2);
    assert(args.length === 0 || (args.length === 1 && args[0] === '--apply'), 'Use no argument to preview or --apply to update.');
    const apply = args.length === 1;

    const { NODE_ENV, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, SEED_ADMIN_EMAIL, SEED_USER_EMAIL } = process.env;
    assert(NODE_ENV === 'development', 'The repair requires NODE_ENV=development.');
    assert(POSTGRES_DB && POSTGRES_USER && POSTGRES_PASSWORD && SEED_ADMIN_EMAIL && SEED_USER_EMAIL,
        'Development database and demo account settings are required.');

    const client = postgres({
        host: '127.0.0.1',
        port: 5435,
        database: POSTGRES_DB,
        username: POSTGRES_USER,
        password: POSTGRES_PASSWORD,
        max: 1,
        connect_timeout: 5,
    });

    try {
        const result = await client.begin(apply ? 'read write' : 'isolation level repeatable read read only', async tx => {
            const [target] = await tx.unsafe(`
                SELECT current_database() AS name, current_user AS role, inet_server_port() AS port
            `);
            assert(target.name === POSTGRES_DB && target.role === POSTGRES_USER && target.port === 5434,
                'The connection does not match the local Compose database.');

            if (apply) {
                await tx.unsafe(`SET LOCAL lock_timeout = '5s'`);
                await tx.unsafe(`LOCK TABLE public.users, public.categories, public.products, public.moves IN SHARE ROW EXCLUSIVE MODE`);
            }

            const users = await tx.unsafe(`SELECT id, name, email, is_admin, deleted_at FROM public.users`);
            const admin = users.find(user => user.is_admin && user.name === 'Administrator' &&
                user.email === SEED_ADMIN_EMAIL && user.deleted_at === null);
            const standardUser = users.find(user => !user.is_admin && user.name === 'Usuario' &&
                user.email === SEED_USER_EMAIL && user.deleted_at === null);
            assert(users.length === 2 && admin && standardUser, 'The demo users do not match the legacy seed.');

            const categories = await tx.unsafe(`SELECT id, name, deleted_at FROM public.categories`);
            const categoryIds = demoCategories.map(name => categories.find(category =>
                category.name === name && category.deleted_at === null)?.id);
            assert(categories.length === demoCategories.length && categoryIds.every(Boolean),
                'The categories do not match the legacy seed.');

            const products = await tx.unsafe(`
                SELECT id, name, category_id, unit_type, unit_price, quantity, minimum_quantity, maximum_quantity,
                       deleted_at, created_at AT TIME ZONE 'UTC' AS created_at
                FROM public.products
            `);
            assert.equal(products.length, demoProducts.length, 'The number of products does not match the legacy seed.');
            const productsByName = new Map(products.map(product => [product.name, product]));
            const seedProducts = demoProducts.map(expected => {
                const legacyName = expected.name === 'Enxaguante Bucal 250ml' ? 'Absorvente 16 Unidades' : expected.name;
                const actual = productsByName.get(legacyName);
                assert(actual && actual.category_id === categoryIds[expected.categoryIndex] &&
                    actual.unit_type === expected.unitType && actual.unit_price === expected.unitPrice &&
                    actual.deleted_at === null && quantityMatches(actual.quantity, Number(expected.quantity) - expected.outTotal) &&
                    quantityMatches(actual.minimum_quantity, expected.minimumQuantity) &&
                    quantityMatches(actual.maximum_quantity, expected.maximumQuantity),
                'The catalogue or stock levels do not match the legacy seed.');
                return actual;
            });

            const movements = await tx.unsafe(`
                SELECT id, product_id, user_id, type, quantity, unit_price, created_at AT TIME ZONE 'UTC' AS created_at
                FROM public.moves
            `);
            assert.equal(movements.length, demoProducts.length + demoOutboundMoves.length,
                'The number of movements does not match the legacy seed.');
            const firstReceipt = movements.find(move => move.type === 'in');
            assert(firstReceipt, 'The legacy receipts are missing.');
            const legacyRun = firstReceipt.created_at.getTime() + 30 * demoDayMs;
            const maxClockDifference = 60_000;
            assert(seedProducts.every(product => Math.abs(product.created_at.getTime() - legacyRun) <= maxClockDifference),
                'Product and receipt timestamps do not match the legacy seed.');

            const prices = new Map(seedProducts.map(product => [product.id, product.unit_price]));
            const legacyMoves = new Map<string, string>();
            for (const movement of movements) {
                const age = (legacyRun - movement.created_at.getTime()) / demoDayMs;
                const legacyAge = Math.round(age);
                const key = moveKey(movement.product_id, movement.type, movement.quantity, legacyAge);
                assert(movement.user_id === admin.id && movement.unit_price === prices.get(movement.product_id) &&
                    Math.abs(age - legacyAge) * demoDayMs <= maxClockDifference && !legacyMoves.has(key),
                'A movement does not match the legacy seed or its signature is ambiguous.');
                legacyMoves.set(key, movement.id);
            }

            const dates = getDemoMoveDates(new Date());
            const schedule = [
                ...demoProducts.map((product, index) => ({
                    key: moveKey(seedProducts[index].id, 'in', product.quantity, 30), date: dates.inbound[index],
                })),
                ...demoOutboundMoves.map(([index, quantity, legacyAge], moveIndex) => ({
                    key: moveKey(seedProducts[index].id, 'out', String(quantity), legacyAge), date: dates.outbound[moveIndex],
                })),
            ];
            const plan = schedule.map(({ key, date }) => {
                const id = legacyMoves.get(key);
                assert(id, 'An expected legacy movement was not found.');
                legacyMoves.delete(key);
                return { id, created_at: date.toISOString().slice(0, -1) };
            });
            assert.equal(legacyMoves.size, 0, 'Unexpected legacy movements remain.');

            if (apply) {
                const before = await readUnchangedFields(tx);
                const updated = await tx.unsafe(`
                    UPDATE public.moves AS move
                    SET created_at = planned.created_at
                    FROM jsonb_to_recordset($1::jsonb) AS planned(id uuid, created_at timestamp)
                    WHERE move.id = planned.id
                    RETURNING move.id, move.created_at AT TIME ZONE 'UTC' AS created_at
                `, [tx.json(plan)]);
                const updatedDates = new Map(updated.map(row => [row.id, row.created_at.toISOString().slice(0, -1)]));
                assert(updated.length === plan.length && plan.every(row => updatedDates.get(row.id) === row.created_at),
                    'The persisted dates do not match the plan.');
                assert.deepEqual(await readUnchangedFields(tx), before, 'Fields outside the requested dates changed.');
            }

            return plan.length;
        });
        console.log(apply ? `Updated dates for ${result} movements.` : `Preview verified ${result} legacy movements.`);
    } finally {
        await client.end({ timeout: 5 });
    }
}

repair().catch(error => {
    console.error(error instanceof AssertionError ? error.message : 'The repair could not be completed.');
    process.exitCode = 1;
});
