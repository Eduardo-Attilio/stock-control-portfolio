import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import express from 'express';
import postgres from 'postgres';
import { applyTestRuntimeGrants, fixtureConnectionOptions, requireEmptyTestDatabase, runtimeDatabaseUrl, testDatabaseUrl } from './support/test-database.mjs';
import { resolveMovePeriod } from '../../frontend/lib/move-period.ts';

const variable = 'PERIOD_TEST_DATABASE_URL';
const url = testDatabaseUrl(process.env[variable], variable, 'stock_control_period_test');
const db = postgres(url.href, fixtureConnectionOptions);
let server;
let requests = 0;

async function createActor(role) {
    const token = randomBytes(32).toString('hex');
    const hash = createHash('sha256').update(token).digest('hex');
    const [actor] = await db`insert into users (name,email,password,role,is_admin,sector_id,must_change_password)
        values (${role},${role + '@example.test'},'synthetic',${role},${role !== 'user'},
            ${role === 'user' ? '00000000-0000-4000-8000-000000000001' : null},false) returning id`;
    await db`insert into user_sessions (user_id,token_hash,expires_at) values (${actor.id},${hash},now()+interval '1 hour')`;
    if (role !== 'master') {
        await db`insert into user_permissions (user_id, role, resource, operation)
            values (${actor.id}, ${role}, 'moves', 'read'), (${actor.id}, ${role}, 'dashboard', 'read')`;
    }
    return { ...actor, role, token };
}

async function get(path, actor, params = {}, expectedStatus = 200, includeTotal = false) {
    const query = new URLSearchParams(params);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}?${query}`, {
        headers: actor ? { Authorization: 'Bearer ' + actor.token } : {},
    });
    requests++;
    assert.equal(response.status, expectedStatus, path + '?' + query);
    const result = await response.json();
    const { data } = result;
    if (expectedStatus !== 200) {
        assert.equal(data, null);
        assert.equal(result.total, undefined);
    }
    else if (actor.role !== 'master') assert.doesNotMatch(JSON.stringify(data), /"(unitPrice|totalValue|value)"\s*:/);
    return includeTotal ? result : data;
}

await test('Movement and dashboard filters use the same Sao Paulo calendar days', async t => {
    t.after(async () => {
        try {
            if (server) await new Promise(resolve => server.close(resolve));
        } finally {
            await db.end({ timeout: 5 });
        }
    });

    await requireEmptyTestDatabase(db, url);
    process.env.DATABASE_URL = runtimeDatabaseUrl(url);
    const { db: applicationDb } = await import('../src/db/connection.ts');
    t.after(() => applicationDb.$client.end({ timeout: 5 }));

    const drizzle = new URL('../drizzle/', import.meta.url);
    const { entries } = JSON.parse(await readFile(new URL('meta/_journal.json', drizzle), 'utf8'));
    for (const { tag } of entries) {
        const migration = await readFile(new URL(tag + '.sql', drizzle), 'utf8');
        await db.begin(async tx => {
            for (const statement of migration.split('--> statement-breakpoint')) await tx.unsafe(statement);
        });
    }

    const master = await createActor('master');
    const admin = await createActor('admin');
    const employee = await createActor('user');
    await db`insert into admin_sectors (admin_id, sector_id) values (${admin.id}, '00000000-0000-4000-8000-000000000001')`;
    const [{ id: categoryId }] = await db`insert into categories (name) values ('Period tests') returning id`;
    const [{ id: product }, { id: otherProduct }] = await db`insert into products
        (name, category_id, quantity, unit_price) values
        ('Period product', ${categoryId}, 50, 200), ('Other period product', ${categoryId}, 30, 200) returning id`;

    async function fixture(date, type = 'out', productId = product, unitPrice = 200, originalId = null, demo = false) {
        const [{ id }] = await db`insert into moves
            (created_at, product_id, user_id, type, quantity, unit_price, original_move_id, nature, justification, is_demo, legacy)
            values (${date}::timestamp, ${productId}, ${master.id}, ${type}, 1, ${unitPrice}, ${originalId},
                ${originalId ? 'adjustment' : 'normal'}, ${originalId ? 'Historical correction' : null}, ${demo}, true) returning id`;
        if (!originalId) await db`insert into move_valuations(move_id, quantity, unit_price) values (${id}, 1, ${unitPrice})`;
        return id;
    }

    const historical = await fixture('2018-11-04 03:00:00');
    const historicalLast = await fixture('2018-11-05 01:59:59.999999');
    await fixture('2018-11-05 02:00:00');
    const before = await fixture('2025-12-31 02:59:59.999999');
    const first = await fixture('2025-12-31 03:00:00', 'out', product, 200, null, true);
    const last = await fixture('2026-01-01 02:59:59.999999');
    const next = await fixture('2026-01-01 03:00:00', 'out', product, null);
    const correction = await fixture('2026-01-02 02:59:59.999999', 'in', product, 200, first);
    const after = await fixture('2026-01-04 03:00:00', 'out', otherProduct);

    const { default: routes } = await import('../src/routes/index.ts');
    const { globalErrorHandler } = await import('../src/middlewares/error.middleware.ts');
    await applyTestRuntimeGrants(db);
    const app = express();
    app.use('/api', routes);
    app.use(globalErrorHandler);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    const sameDay = { startDate: '2025-12-31', endDate: '2025-12-31' };
    const crossYear = { startDate: '2025-12-31', endDate: '2026-01-01' };
    const ids = rows => rows.map(row => row.id);

    for (const actor of [master, admin, employee]) {
        const rows = await get('/moves', actor, sameDay);
        assert.deepEqual(ids(rows), [last, first]);
        assert.equal(rows[1].correctionCount, 1);
        assert.equal(rows[1].createdAt, '2025-12-31T03:00:00.000Z');
        const summary = await get('/dashboard/moves-summary', actor, sameDay);
        assert.equal(Number(summary.out.count), rows.length);
        assert.equal(Number(summary.in.count), 0);
        assert.deepEqual(ids(await get('/dashboard/stagnant-products', actor, sameDay)), [otherProduct]);
        if (actor.role !== 'master') await get('/dashboard/moves-graph', actor, sameDay, 403);
    }
    for (const path of ['/moves', '/dashboard/moves-summary', '/dashboard/moves-graph', '/dashboard/stagnant-products']) {
        await get(path, null, sameDay, 401);
        await get(path, master, { startDate: '2026-01-01', endDate: '2025-12-31' }, 400);
        await get(path, master, { startDate: '2025-02-29' }, 400);
        await get(path, master, { endDate: ['2025-12-31', '2026-01-01'] }, 400);
    }

    assert.deepEqual(ids(await get('/moves', master, crossYear)), [correction, next, last, first]);
    for (const [offset, expected] of [[0, [correction, next]], [2, [last, first]], [4, []]]) {
        const page = await get('/moves', master, { ...crossYear, limit: 2, offset }, 200, true);
        assert.equal(page.total, 4);
        assert.deepEqual(ids(page.data), expected);
    }
    assert.deepEqual(ids(await get('/moves', master, { ...crossYear, type: 'out', nature: 'normal', productId: product })),
        [next, last, first]);
    const linked = await get('/moves', master, { ...crossYear, originalMoveId: first }, 200, true);
    assert.equal(linked.total, 1);
    assert.deepEqual(ids(linked.data), [correction]);
    assert.deepEqual(await get('/moves', master, { ...sameDay, id: before }, 200, true),
        { error: null, data: [], total: 0 });
    assert.deepEqual(ids(await get('/moves', master, { endDate: sameDay.endDate, limit: 1 })), [last]);
    assert.deepEqual(ids(await get('/moves', master, { startDate: crossYear.endDate })), [after, correction, next]);
    assert.deepEqual(ids(await get('/moves', master, { limit: 1 })), [after]);
    assert.deepEqual(ids(await get('/moves', master, { startDate: '2018-11-04', endDate: '2018-11-04' })),
        [historicalLast, historical]);
    assert.equal((await get('/dashboard/moves-summary', master, crossYear)).out.value, null);
    assert.deepEqual((await get('/dashboard/moves-graph', master, crossYear)).map(row =>
        [row.date, row.totalValue === null ? null : Number(row.totalValue)]),
    [['2025-12-31', 400], ['2026-01-01', null]]);

    const now = new Date('2026-01-04T02:00:00Z');
    const quickPeriods = [
        ['7', '2025-12-28', '2026-01-03', [correction, next, last, first, before]],
        ['30', '2025-12-05', '2026-01-03', [correction, next, last, first, before]],
        ['this-month', '2026-01-01', '2026-01-31', [after, correction, next]],
        ['last-month', '2025-12-01', '2025-12-31', [last, first, before]],
    ];
    for (const [period, startDate, endDate, expected] of quickPeriods) {
        const resolved = resolveMovePeriod({ period }, '', now);
        assert.deepEqual(resolved, { period, startDate, endDate });
        assert.deepEqual(ids(await get('/moves', master, { startDate, endDate })), expected);
    }
    const multiYear = { startDate: '2018-11-04', endDate: '2026-01-01' };
    assert.deepEqual(resolveMovePeriod({ period: 'custom', ...multiYear }, '7'),
        { period: 'custom', ...multiYear, error: undefined });
    assert.equal((await get('/moves', master, multiYear)).length, 8);
    assert.ok(resolveMovePeriod({ period: 'custom', startDate: '2026-01-01', endDate: '2025-12-31' }, '').error);
    assert.ok(resolveMovePeriod({ period: 'custom', startDate: '2025-12-31' }, '').error);
    assert.deepEqual(resolveMovePeriod({}, '', now), { period: '' });
    assert.deepEqual(resolveMovePeriod({}, '7', now), resolveMovePeriod({ period: '7' }, '', now));

    await t.test('Financial summaries and graphs preserve exact fractional costs at the local day boundary', async () => {
        const range = { startDate: '2026-03-01', endDate: '2026-03-01' };
        await db`with recorded as (
            insert into moves (created_at, product_id, user_id, type, quantity, unit_price)
            values ('2026-03-02 02:59:59.999999', ${product}, ${master.id}, 'out', '0.10000000000000000001', 319),
                ('2026-03-02 03:00:00', ${product}, ${master.id}, 'out', 1, 319) returning id, quantity, unit_price
            ) insert into move_valuations select id, quantity, unit_price from recorded`;

        const summary = await get('/dashboard/moves-summary', master, range);
        const graph = await get('/dashboard/moves-graph', master, range);

        assert.equal(Number(summary.out.count), 1);
        assert.equal(String(summary.out.value), '31.90000000000000000319');
        assert.equal(graph.length, 1);
        assert.equal(graph[0].date, '2026-03-01');
        assert.equal(String(graph[0].totalValue), '31.90000000000000000319');
    });
    console.log(`Period filters passed ${requests} HTTP checks.`);
});
