import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';
import postgres from 'postgres';
import { applyTestRuntimeGrants, fixtureConnectionOptions, requireEmptyTestDatabase, runtimeDatabaseUrl, testDatabaseUrl } from './support/test-database.mjs';

const variable = 'STAGE4_TEST_DATABASE_URL';
const url = testDatabaseUrl(process.env[variable], variable, 'stock_control_stage4_test');
const sql = postgres(url.href, fixtureConnectionOptions);
let server;
let base;
let requests = 0;

async function http(method, path, actor, body) {
    const response = await fetch(base + '/api' + path, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(actor && { Authorization: 'Bearer ' + actor.token }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    requests++;
    return response;
}

async function request(method, path, actor, body, status = 200, includeTotal = false) {
    const response = await http(method, path, actor, body);
    assert.equal(response.status, status, method + ' ' + path);
    const json = await response.json();
    if (status < 400 && /^\/(categories|products|moves|dashboard)/.test(path)) {
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.doesNotMatch(JSON.stringify(json), /"(email|password|token|tokenHash|codeHash)"\s*:/);
        if (actor.role !== 'master') {
            assert.doesNotMatch(JSON.stringify(json), /"(unitPrice|referenceUnitPrice|effectiveUnitPrice|correctedUnitPrice|hasCostHistory|totalValue|value)"\s*:/);
        }
    }
    if (status >= 400) {
        assert.equal(json.data, null);
        assert.equal(json.total, undefined);
    }
    return includeTotal ? json : json.data;
}

async function migrate(name) {
    const source = await readFile(new URL('../drizzle/' + name + '.sql', import.meta.url), 'utf8');
    await sql.begin(async tx => {
        for (const statement of source.split('--> statement-breakpoint')) await tx.unsafe(statement);
    });
}

async function account(name, role, sectorId = null) {
    const token = randomBytes(32).toString('hex');
    const digest = createHash('sha256').update(token).digest('hex');
    const [user] = await sql`insert into users (name,email,password,role,is_admin,sector_id,must_change_password)
        values (${name},${name+'@example.test'},'synthetic',${role},${role !== 'user'},${sectorId},false) returning id`;
    await sql`insert into user_sessions (user_id,token_hash,expires_at) values (${user.id},${digest},now()+interval '1 hour')`;
    return { ...user, token, role, name };
}

const r = { read: 'read', create: 'create', update: 'update', deactivate: 'deactivate' };
const permission = (resource, operation) => ({ resource, operation });
const movement = (productId, type, quantity, unitPrice = '425') =>
    ({ productId, type, quantity, ...(type === 'in' && { unitPrice }) });
const reason = '  Physical count confirmed missing units  ';
const productPath = id => '/products/' + id;
const categoryPath = id => '/categories/' + id;
const adjustPath = '/moves/adjustments';
const reversePath = '/moves/reversals';

async function databaseState() {
    const [state] = await sql`select
        (select md5(string_agg(to_jsonb(c)::text, '' order by id)) from categories c) as categories,
        (select md5(string_agg(to_jsonb(p)::text, '' order by id)) from products p) as products,
        (select md5(string_agg(to_jsonb(m)::text, '' order by id)) from moves m) as moves,
        (select md5(string_agg(to_jsonb(a)::text, '' order by id)) from audit_events a) as audit`;
    return state;
}

async function concurrent(path, first, second, body, statuses) {
    const responses = await Promise.all([http('POST', path, first, body), http('POST', path, second, body)]);
    assert.deepEqual(responses.map(response => response.status).sort(), statuses);
    const payloads = await Promise.all(responses.map(response => response.json()));
    const rejected = responses.findIndex(response => response.status === 400);
    if (rejected >= 0) assert.match(payloads[rejected].error, /Quantidade disponível para saída: 0,10000000000000000001 unidades/);
    return payloads[responses.findIndex(response => response.status === 201)].data;
}

await test('Catalog and stock operations preserve access rules and atomicity', async t => {
    t.after(async () => {
        try {
            if (server) await new Promise(resolve => server.close(resolve));
        } finally {
            await sql.end({ timeout: 5 });
        }
    });

    await requireEmptyTestDatabase(sql, url);
    process.env.DATABASE_URL = runtimeDatabaseUrl(url);
    const { db } = await import('../src/db/connection.ts');
    t.after(() => db.$client.end({ timeout: 5 }));

    await migrate('0000_optimal_carnage');
    await migrate('0001_access_model');
    await migrate('0002_account_transition');

    const master = await account('Master', 'master');
    const admin = await account('Administrator', 'admin');
    const general = '00000000-0000-4000-8000-000000000001';
    const [otherSector] = await sql`insert into sectors(name) values ('Other sector') returning id`;
    const employee = await account('Employee', 'user', general);
    const viewer = await account('Viewer', 'user', otherSector.id);
    const [legacyCategory] = await sql`insert into categories(name) values ('Legacy') returning id`;
    const [legacyProduct] = await sql`insert into products(name,category_id,unit_price,quantity)
        values ('Old product',${legacyCategory.id},199,1) returning id`;
    const [legacyMove] = await sql`insert into moves(product_id,user_id,type,quantity,unit_price,is_demo)
        values (${legacyProduct.id},${master.id},'in',1,199,true) returning id`;
    const legacyState = await databaseState();
    await migrate('0003_operational_integrity');
    assert.deepEqual(await databaseState(), legacyState);

    await migrate('0004_optional_unit_prices');
    assert.deepEqual(await databaseState(), legacyState);
    await migrate('0005_sector_ownership_and_move_links');
    await migrate('0006_administrator_permissions');
    assert.deepEqual({ ...await databaseState(), audit: legacyState.audit }, legacyState);
    assert.equal((await sql`select count(*)::int as count from user_permissions where user_id=${admin.id}`)[0].count, 14);
    const orphan = await account('Unassigned', 'user', otherSector.id);
    const [pendingSector] = await sql`insert into sectors(name) values ('Legacy unassigned') returning id`;
    await sql`update users set sector_id=${pendingSector.id} where id=${orphan.id}`;
    await sql`insert into user_permissions(user_id,resource,operation) values (${orphan.id},'moves','create')`;
    await sql`insert into admin_sectors(admin_id,sector_id) values (${admin.id},${general}),(${admin.id},${otherSector.id})`;
    await migrate('0007_movement_valuation_and_hierarchy');
    await t.test('The name migration is atomic on a conflict and preserves a populated catalog', async () => {
        const [conflict] = await sql`insert into sectors (name, deleted_at) values ('  GERAL  ', now()) returning id`;
        const before = await databaseState();
        const sectorsBefore = await sql`select * from sectors order by id`;
        const valuationsBefore = await sql`select * from move_valuations order by move_id`;
        await assert.rejects(migrate('0008_catalog_name_uniqueness'), { code: '23505', constraint_name: 'sectors_catalog_name_unique' });
        assert.deepEqual(await databaseState(), before);
        assert.deepEqual(await sql`select * from sectors order by id`, sectorsBefore);
        assert.deepEqual(await sql`select * from move_valuations order by move_id`, valuationsBefore);
        const indexes = () => sql`select indexname from pg_indexes where schemaname='public'
            and (indexname like '%catalog_name_unique' or indexname='sectors_name_unique') order by indexname`;
        assert.deepEqual((await indexes()).map(row => row.indexname), ['sectors_name_unique']);
        await sql`update sectors set name='Resolved test sector' where id=${conflict.id}`;
        const resolvedSectors = await sql`select * from sectors order by id`;
        await migrate('0008_catalog_name_uniqueness');
        assert.deepEqual((await indexes()).map(row => row.indexname),
            ['categories_catalog_name_unique', 'products_catalog_name_unique', 'sectors_catalog_name_unique']);
        assert.deepEqual(await databaseState(), before);
        assert.deepEqual(await sql`select * from sectors order by id`, resolvedSectors);
        assert.deepEqual(await sql`select * from move_valuations order by move_id`, valuationsBefore);
    });
    await t.test('Migration assigns deterministic codes without replacing existing UUIDs', async () => {
        const prior = await sql`select id, name, role from users order by (role='master') desc, created_at, id`;
        const oldLedger = await sql`select * from moves order by id`;
        await migrate('0009_catalog_lifecycle_and_user_codes');
        const migrated = await sql`select id, name, role, code from users order by code`;
        assert.deepEqual([...migrated], prior.map((row, index) => ({ ...row, code: 10000 + index })));
        assert.equal(migrated[0].id, master.id);
        assert.deepEqual(await sql`select * from moves order by id`, oldLedger);
    });
    await migrate('0010_direct_employee_grants');
    await migrate('0011_catalog_corrections');
    await migrate('0012_explicit_employee_sector');
    await applyTestRuntimeGrants(sql);
    const migratedState = await databaseState();
    const [original] = await sql`select unit_price, quantity, legacy from moves where id=${legacyMove.id}`;
    assert.deepEqual(original, { unit_price: '199', quantity: '1', legacy: true });
    assert.equal((await sql`select operation from user_permissions where user_id=${orphan.id}`).length, 0);
    assert.deepEqual((await sql`select operation from user_permissions where user_id=${admin.id}
        and resource='moves' and operation in ('create_in','create_out') order by operation`).map(row => row.operation),
    ['create_in','create_out']);

    const { default: routes } = await import('../src/routes/index.ts');
    const { globalErrorHandler } = await import('../src/middlewares/error.middleware.ts');
    const app = express();
    app.use(express.json());
    app.use('/api', routes);
    app.use(globalErrorHandler);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port;

    const grant = (actor, permissions) =>
        request('PUT', '/users/' + actor.id + '/permissions', master, { permissions });
    const operationalRoutes = [
        ['GET', '/categories'], ['GET', '/categories?includeProductCount=true'], ['GET', categoryPath(legacyCategory.id)],
        ['POST', '/categories'], ['POST', '/categories/validate'], ['PUT', categoryPath(legacyCategory.id)], ['DELETE', categoryPath(legacyCategory.id)],
        ['GET', '/products?name=old'], ['GET', productPath(legacyProduct.id)],
        ['POST', '/products'], ['POST', '/products/validate'], ['PUT', productPath(legacyProduct.id)], ['DELETE', productPath(legacyProduct.id)],
        ['GET', '/moves?productId=' + legacyProduct.id], ['POST', '/moves'],
        ['GET', '/moves/product-options?name=old'], ['GET', '/products/category-options?operation=create'],
        ['GET', '/products/name-options?name=old'],
        ['POST', adjustPath], ['POST', reversePath], ['GET', '/dashboard/moves-summary'],
        ['GET', '/dashboard/low-stock'], ['GET', '/dashboard/stagnant-products'],
        ['GET', '/dashboard/moves-graph'], ['GET', '/dashboard/inventory-value'],
    ];
    for (const [method, path] of operationalRoutes) {
        await request(method, path, undefined, undefined, 401);
        await request(method, path, employee, undefined, 403);
    }
    await request('PUT', '/users/' + employee.id + '/permissions', employee, {
        permissions: [permission('products', r.read)],
    }, 403);
    assert.deepEqual(await databaseState(), migratedState);

    const employeeGrants = [
        permission('categories', r.read), permission('categories', r.create), permission('categories', r.update),
        permission('categories', r.deactivate), permission('products', r.create), permission('products', r.update),
        permission('products', r.deactivate), permission('moves', r.read), permission('moves', 'create_in'), permission('moves', 'create_out'),
        permission('dashboard', r.read),
    ];
    await grant(employee, employeeGrants);
    await grant(viewer, [permission('products', r.read), permission('moves', r.read)]);
    await request('GET', '/categories?includeProductCount=true', employee, undefined, 403);
    const categories = await request('GET', '/categories?includeProductCount=false', employee);
    assert.equal(categories[0].productCount, undefined);
    await request('GET', productPath(legacyProduct.id), employee, undefined, 403);
    await request('GET', '/products/name-options?name=old', employee, undefined, 403);
    const withoutRead = await http('DELETE', productPath(legacyProduct.id), employee);
    assert.equal(withoutRead.status, 409);
    assert.equal((await withoutRead.json()).error, 'Não é possível inativar este produto enquanto houver saldo em estoque.');
    assert.deepEqual(await request('GET', '/products/category-options?operation=create', employee), [{ id: legacyCategory.id, name: 'Legacy' }]);
    assert.deepEqual(await request('GET', '/moves/product-options?name=old', employee), [{ id: legacyProduct.id, name: 'Old product', unitType: 'un' }]);
    await grant(employee, [...employeeGrants, permission('products', r.read)]);
    assert.equal((await request('GET', '/categories?includeProductCount=true', employee))[0].productCount, 1);
    await request('GET', '/users', employee, undefined, 403);

    for (const actor of [admin, employee]) {
        await request('GET', '/dashboard/moves-graph', actor, undefined, 403);
        await request('GET', '/dashboard/inventory-value', actor, undefined, 403);
        const summary = await request('GET', '/dashboard/moves-summary', actor);
        assert.equal(Number(summary.in.count), 1);
        await request('GET', '/dashboard/low-stock', actor);
        const stagnant = await request('GET', '/dashboard/stagnant-products', actor);
        assert.equal(stagnant[0].id, legacyProduct.id);
        await request('GET', '/products', actor);
        await request('GET', productPath(legacyProduct.id), actor);
        await request('GET', '/moves', actor);
    }
    assert.equal(Number((await request('GET', '/dashboard/inventory-value', master)).totalValue), 199);
    assert.equal(Number((await request('GET', '/dashboard/moves-summary', master)).in.value), 199);

    const category = await request('POST', '/categories', employee, { name: 'Parts' }, 201);
    await request('PUT', categoryPath(category.id), employee, { name: 'Parts updated' });
    const empty = await request('POST', '/categories', admin, { name: 'Empty' }, 201);
    await request('DELETE', categoryPath(empty.id), employee);

    const productInput = { name: 'Parts stock', categoryId: category.id, unitType: 'un', unitPrice: 425,
        quantity: '0.30000000000000000001', minimumQuantity: '0.1', maximumQuantity: '10' };
    const { unitPrice, ...operationalInput } = productInput;
    const beforeRejectedPrices = await databaseState();
    for (const actor of [admin, employee]) {
        await request('POST', '/products', actor, operationalInput, 400);
        await request('PUT', productPath(legacyProduct.id), actor, { name: 'Ignored', unitPrice }, 400);
    }
    await request('POST', '/products', master, operationalInput, 400);
    assert.deepEqual(await databaseState(), beforeRejectedPrices);
    const adminProduct = await request('POST', '/products', admin, { ...productInput, name: 'Parts without initial stock', quantity: '0' }, 201);
    assert.equal((await request('GET', productPath(adminProduct.id), master)).unitPrice, null);
    await request('DELETE', productPath(adminProduct.id), admin);
    assert.deepEqual(await request('GET', '/moves?productId=' + adminProduct.id, master), []);
    const product = await request('POST', '/products', employee, productInput, 201);
    const p = productPath(product.id);
    const history = '/moves?productId=' + product.id;
    assert.equal(product.quantity, productInput.quantity);
    const initialHistory = await request('GET', history, viewer, undefined, 200, true);
    const [initial] = initialHistory.data;
    assert.equal(initialHistory.total, 1);
    assert.equal(initial.quantity, productInput.quantity);
    assert.equal(initial.type, 'in');
    assert.equal(initial.nature, 'normal');
    assert.equal(initial.userName, employee.name);
    assert.equal(initial.userId, employee.id);
    assert.ok(initial.createdAt);
    assert.equal((await request('GET', history, master))[0].unitPrice, String(unitPrice));
    assert.equal((await request('GET', '/dashboard/inventory-value', master)).totalValue, '326.50000000000000000425');
    assert.equal((await request('GET', '/dashboard/moves-summary', master)).in.value, '326.50000000000000000425');
    await request('DELETE', categoryPath(category.id), admin, undefined, 400);
    await t.test('Every authorized role is refused against the stored balance, including fractional stock', async () => {
        const before = await databaseState();
        for (const actor of [master, admin, employee]) {
            const whole = await http('DELETE', productPath(legacyProduct.id), actor, { quantity: '0' });
            assert.equal(whole.status, 409);
            assert.match((await whole.json()).error, /Estoque disponível: 1 unidade\./);
            const fractional = await http('DELETE', p, actor);
            assert.equal(fractional.status, 409);
            assert.match((await fractional.json()).error, /Estoque disponível: 0,30000000000000000001 unidades\./);
        }
        await request('DELETE', p, viewer, undefined, 403);
        assert.deepEqual(await databaseState(), before);
    });
    await request('PUT', p, employee, { quantity: '0', name: 'Ignored' }, 400);
    await request('PUT', p, employee, { minimumQuantity: '11' }, 400);
    const edited = await request('PUT', p, employee, { name: product.name, maximumQuantity: '9' });
    assert.equal(edited.quantity, product.quantity);
    assert.equal(edited.minimumQuantity, '0.1');
    assert.equal(edited.maximumQuantity, '9');
    await request('PUT', p, master, { unitPrice }, 400);
    await request('PUT', p, admin, { name: 'Updated by admin' }, 409);
    assert.equal((await request('GET', p, master)).unitPrice, String(unitPrice));
    assert.equal((await request('GET', history, master))[0].unitPrice, String(unitPrice));

    const regular = await request('POST', '/moves', employee, movement(product.id, 'out', '0.2'), 201);
    assert.equal(regular.nature, 'normal');
    const updatedHistory = await request('GET', history + '&limit=1', viewer, undefined, 200, true);
    assert.equal(updatedHistory.total, 2);
    assert.deepEqual(updatedHistory.data.map(move => move.id), [regular.id]);
    assert.equal((await request('GET', `/moves?id=${regular.id}`, master))[0].unitPrice, String(unitPrice));
    assert.equal((await request('GET', p, viewer)).quantity, '0.10000000000000000001');
    const adjustment = { productId: product.id, type: 'in', quantity: '0.2', justification: reason };
    await request('POST', adjustPath, employee, adjustment, 403);
    await request('POST', reversePath, employee, { originalMoveId: regular.id, justification: reason }, 403);
    await request('POST', '/moves', employee, { ...adjustment, nature: 'adjustment' }, 400);
    for (const justification of ['', ' \t\n  ', 'short', 'x'.repeat(1001)]) {
        await request('POST', adjustPath, admin, { ...adjustment, justification }, 400);
        await request('POST', reversePath, admin, { originalMoveId: regular.id, justification }, 400);
    }
    for (const quantity of [0, '-1', 'NaN', 'Infinity', true]) {
        await request('POST', '/moves', employee, movement(product.id, 'in', quantity), 400);
    }
    const adjusted = await request('POST', adjustPath, admin, adjustment, 201);
    assert.equal(adjusted.nature, 'adjustment');
    assert.equal(adjusted.justification, reason.trim());
    assert.equal(adjusted.userId, admin.id);
    assert.equal(adjusted.userName, admin.name);
    await request('POST', adjustPath, master, { ...adjustment, type: 'out', quantity: '0.1' }, 201);
    await request('POST', reversePath, master, { originalMoveId: initial.id, justification: reason }, 400);
    const reversed = await concurrent(reversePath, master, admin, { originalMoveId: regular.id, justification: reason }, [201, 409]);
    assert.equal(reversed.nature, 'reversal');
    assert.equal(reversed.type, 'in');
    assert.equal(reversed.quantity, regular.quantity);
    assert.equal(reversed.originalMoveId, regular.id);
    assert.equal(reversed.justification, reason.trim());
    const matching = await request('GET', history + '&type=in&nature=reversal', viewer);
    assert.deepEqual(matching.map(move => move.id), [reversed.id]);
    assert.deepEqual(await request('GET', history + '&type=out&nature=reversal', viewer), []);
    await request('POST', reversePath, master, { originalMoveId: reversed.id, justification: reason }, 400);
    assert.equal((await request('GET', p, viewer)).quantity, '0.40000000000000000001');

    await concurrent('/moves', admin, employee, movement(product.id, 'out', '0.3'), [201, 400]);
    assert.equal((await request('GET', p, viewer)).quantity, '0.10000000000000000001');
    const graph = await request('GET', '/dashboard/moves-graph', master);
    assert.ok(graph.some(point => Number(point.totalValue) > 0));
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
        const response = await http(method, '/moves/' + adjusted.id, master, { justification: 'Cannot change a movement' });
        assert.equal(response.status, 404);
    }
    await assert.rejects(sql`update moves set quantity=2 where id=${legacyMove.id}`, { code: '23514' });
    await assert.rejects(sql`update moves set justification='Cannot change a movement' where id=${adjusted.id}`, { code: '23514' });
    await assert.rejects(sql`update products set quantity=-1 where id=${product.id}`, { code: '23514' });

    await sql`create function fail_stock_audit() returns trigger language plpgsql as $$
        begin
            if new.resource::text = tg_argv[0] then raise exception 'Synthetic audit failure'; end if;
            return new;
        end; $$`;
    for (const [resource, method, path, body] of [
        ['categories', 'POST', '/categories', { name: 'Rollback category' }],
        ['products', 'PUT', p, { maximumQuantity: '11' }],
        ['moves', 'POST', adjustPath, adjustment],
        ['moves', 'POST', reversePath, { originalMoveId: legacyMove.id, justification: reason }],
        ['moves', 'POST', '/products', { ...productInput, name: 'Rollback initial stock' }],
    ]) {
        await sql.unsafe("create trigger fail_stage4_audit before insert on audit_events for each row execute function fail_stock_audit('" + resource + "')");
        const before = await databaseState();
        await request(method, path, master, body, 500);
        assert.deepEqual(await databaseState(), before);
        await sql`drop trigger fail_stage4_audit on audit_events`;
    }

    await t.test('A correction rolls back stock, history and audit together on audit failure', async () => {
        await sql`create trigger fail_stage4_audit before insert on audit_events
            for each row execute function fail_stock_audit('moves')`;
        try {
            const before = await databaseState();
            const valuationBefore = await sql`select * from move_valuations order by move_id`;

            await request('POST', '/moves/corrections', master, {
                originalMoveId: legacyMove.id,
                correctedQuantity: '2',
                expectedCorrectionCount: 0,
                justification: 'Correct the original receipt quantity',
            }, 500);

            assert.deepEqual(await databaseState(), before);
            assert.deepEqual(await sql`select * from move_valuations order by move_id`, valuationBefore);
        } finally {
            await sql`drop trigger fail_stage4_audit on audit_events`;
        }
    });

    await t.test('Zero-stock deactivation and category deactivation preserve the ledger, costs and historical indicators', async () => {
        const consumed = await request('POST', '/moves', employee, movement(product.id, 'out', '0.10000000000000000001'), 201);
        assert.match((await request('GET', p, master)).quantity, /^0(?:\.0+)?$/);
        const ledger = () => sql`select m.*, v.quantity as effective_quantity, v.unit_price as effective_cost
            from moves m join move_valuations v on v.move_id=m.id where m.product_id=${product.id} order by m.id`;
        const indicators = () => Promise.all(['moves-summary', 'moves-graph', 'inventory-value']
            .map(endpoint => request('GET', '/dashboard/' + endpoint, master)));
        const before = await databaseState();
        const priorLedger = await ledger();
        const priorIndicators = await indicators();
        await request('DELETE', categoryPath(category.id), employee, undefined, 400);
        assert.deepEqual(await databaseState(), before);
        await request('DELETE', p, employee);
        await request('DELETE', categoryPath(category.id), employee);
        assert.ok((await request('GET', p, viewer)).deletedAt);
        assert.ok((await request('GET', categoryPath(category.id), master)).deletedAt);
        const [stored] = await sql`select category_id, quantity = 0 as empty, deleted_at from products where id=${product.id}`;
        assert.equal(stored.category_id, category.id);
        assert.ok(stored.empty && stored.deleted_at);
        const historical = await request('GET', history, master);
        assert.ok(historical.some(move => move.id === consumed.id && move.unitPrice !== null));
        assert.ok(historical.every(move => !move.canCorrect && !move.canReverse));
        const inactive = await databaseState();
        await request('POST', '/moves', admin, movement(product.id, 'in', 1), 404);
        await request('POST', adjustPath, admin, adjustment, 404);
        await request('POST', reversePath, admin, { originalMoveId: consumed.id, justification: reason }, 404);
        await request('POST', '/moves/corrections', master, {
            originalMoveId: initial.id, correctedQuantity: '1', expectedCorrectionCount: 0, justification: reason,
        }, 404);
        await request('POST', '/products', master, {
            name: '  parts STOCK  ', categoryId: legacyCategory.id, unitType: 'un',
        }, 409);
        assert.deepEqual(await databaseState(), inactive);
        assert.deepEqual(await ledger(), priorLedger);
        assert.deepEqual(await indicators(), priorIndicators);
    });

    await t.test('Stock entry and product deactivation serialize in both lock orders', async () => {
        for (const entryFirst of [true, false]) {
            const item = await request('POST', '/products', master, {
                name: entryFirst ? 'Entry locks first' : 'Deactivation locks first', categoryId: legacyCategory.id, unitType: 'kg',
            }, 201);
            const path = productPath(item.id);
            assert.equal((await request('GET', path, master)).quantity, '0');
            const entry = () => http('POST', '/moves', admin, movement(item.id, 'in', '0.001'));
            const deactivate = () => http('DELETE', path, employee);
            const responses = [];
            await sql.begin(async tx => {
                await tx`select id from products where id=${item.id} for update`;
                for (const send of entryFirst ? [entry, deactivate] : [deactivate, entry]) {
                    responses.push(send());
                    const deadline = Date.now() + 5000;
                    for (;;) {
                        await tx`select pg_stat_clear_snapshot()`;
                        const [waiting] = await tx`select count(*)::int as count from pg_stat_activity
                            where datname=current_database() and wait_event_type='Lock' and query like '%"products"%for update%'`;
                        if (waiting.count === responses.length) break;
                        assert.ok(Date.now() < deadline, 'Request did not reach the product row lock');
                        await delay(15);
                    }
                }
            });
            const [first, second] = await Promise.all(responses);
            assert.deepEqual([first.status, second.status], entryFirst ? [201, 409] : [200, 404]);
            if (entryFirst) assert.match((await second.json()).error, /Estoque disponível: 0,001 kg\./);
            const [stored] = await sql`select quantity, deleted_at from products where id=${item.id}`;
            assert.equal(stored.quantity, entryFirst ? '0.001' : '0');
            assert.equal(Boolean(stored.deleted_at), !entryFirst);
            assert.equal((await request('GET', '/moves?productId=' + item.id, master)).length, Number(entryFirst));
            if (entryFirst) await request('POST', '/moves', admin, movement(item.id, 'out', stored.quantity), 201);
        }
    });

    await t.test('Catalog suggestions use normalized names, category scope and the full active catalog', async () => {
        const other = await request('POST', '/categories', master, { name: 'Search fixtures' }, 201);
        const names = ['Filtro Ácido', 'Filtro B', ...Array.from({ length: 21 }, (_, i) => 'Filtro ' + String(i + 10))];
        for (const name of names) {
            await request('POST', '/products', master, { name, categoryId: other.id, unitType: 'kg' }, 201);
        }
        const hidden = await request('POST', '/products', master, { name: 'Filtro Ausente', categoryId: other.id, unitType: 'kg' }, 201);
        await request('DELETE', productPath(hidden.id), master);
        await request('POST', '/products', master, { name: 'Filtro Externo', categoryId: legacyCategory.id, unitType: 'kg' }, 201);
        const params = new URLSearchParams({ name: 'fIlTro', categoryId: other.id });
        const options = await request('GET', '/products/name-options?' + params, viewer);
        const listed = await request('GET', '/products?' + params + '&limit=24', viewer);
        assert.equal(options.length, 20);
        assert.deepEqual(options, listed.slice(0, 20).map(({ id, name, unitType }) => ({ id, name, unitType })));
        for (const offset of [0, 10, 20, 30]) {
            const page = await request('GET', '/products?' + params + '&limit=10&offset=' + offset, viewer, undefined, 200, true);
            assert.equal(page.total, names.length);
            assert.deepEqual(page.data.map(row => row.id), listed.slice(offset, offset + 10).map(row => row.id));
        }
        const inactive = await request('GET', '/products?' + params + '&status=inactive', viewer, undefined, 200, true);
        assert.equal(inactive.total, 1);
        assert.deepEqual(inactive.data.map(row => row.id), [hidden.id]);
        assert.equal(listed.length, names.length);
        assert.ok(listed.findIndex(row => row.name === 'Filtro Ácido') < listed.findIndex(row => row.name === 'Filtro B'));
        params.set('name', '\u00a0FILTRO\u2003\tÁCIDO ');
        assert.deepEqual((await request('GET', '/products/name-options?' + params, viewer)).map(row => row.name), ['Filtro Ácido']);
        params.set('name', '%_');
        assert.deepEqual(await request('GET', '/products/name-options?' + params, viewer), []);
        assert.deepEqual(await request('GET', '/products?' + params, viewer, undefined, 200, true),
            { error: null, data: [], total: 0 });
        params.set('name', 'Externo');
        assert.deepEqual(await request('GET', '/products/name-options?' + params, viewer), []);
        params.delete('categoryId');
        assert.equal((await request('GET', '/products/name-options?' + params, viewer))[0].name, 'Filtro Externo');
    });

    await t.test('Catalog registration and stock acquisitions have separate financial effects', async () => {
        const input = { categoryId: legacyCategory.id, unitType: 'un' };
        const valueBefore = await request('GET', '/dashboard/inventory-value', master);
        const summaryBefore = await request('GET', '/dashboard/moves-summary', master);
        const name = 'Pending acquisition';
        for (const [index, actor] of [master, admin, employee, viewer].entries()) {
            if (actor === viewer) await grant(viewer, [permission('products', r.read), permission('products', r.create), permission('moves', r.read)]);
            const item = await request('POST', '/products', actor, { ...input, name: name + index }, 201);
            const persisted = await request('GET', productPath(item.id), master);
            assert.equal(persisted.quantity, '0');
            assert.equal(persisted.unitPrice, null);
            assert.equal(persisted.referenceUnitPrice, null);
            assert.equal(persisted.hasCostHistory, false);
            assert.deepEqual(await request('GET', '/moves?productId=' + item.id, master), []);
        }
        const item = await request('POST', '/products', master, { ...input, name, quantity: '0', unitPrice: '999' }, 201);
        assert.equal(item.unitPrice, null);
        assert.equal(item.referenceUnitPrice, null);
        assert.equal(item.hasCostHistory, false);
        assert.deepEqual(await request('GET', '/moves?productId=' + item.id, master), []);
        assert.deepEqual(await request('GET', '/dashboard/inventory-value', master), valueBefore);
        assert.deepEqual(await request('GET', '/dashboard/moves-summary', master), summaryBefore);

        const before = await databaseState();
        await request('POST', '/products', viewer, { ...input, name, quantity: '1', unitPrice: '999' }, 403);
        for (const [unitPrice, error] of [
            [undefined, 'Acquisition unit cost is required'],
            ['-1', 'Acquisition unit cost cannot be negative'],
            ['1.12345', 'Invalid acquisition cost'],
            ['2147483647.0001', 'Acquisition unit cost exceeds the allowed limit'],
        ]) {
            for (const [path, payload] of [
                ['/products', { ...input, name, quantity: '1', unitPrice }],
                ['/moves', { productId: item.id, type: 'in', quantity: '1', unitPrice }],
            ]) {
                const response = await http('POST', path, master, payload);
                assert.equal(response.status, 400);
                assert.equal((await response.json()).error, error);
            }
        }
        assert.deepEqual(await databaseState(), before);

        const first = await request('POST', '/moves', employee, movement(item.id, 'in', '999', '1234.5678'), 201);
        const itemPath = productPath(item.id);
        const firstStock = await request('GET', itemPath, master);
        assert.equal(firstStock.quantity, '999');
        assert.equal(firstStock.unitPrice, '1234.5678');
        assert.equal(firstStock.hasCostHistory, true);
        await request('POST', '/moves', employee, movement(item.id, 'in', '1', '1234.6590'), 201);
        const weighted = await request('GET', itemPath, master);
        assert.equal(weighted.quantity, '1000');
        assert.match(weighted.unitPrice, /^1234\.56789120*$/);
        const [calculation] = await sql`select quantity * unit_price = 1234567.8912 as precise from products where id=${item.id}`;
        assert.ok(calculation.precise);
        assert.match((await request('GET', '/dashboard/inventory-value', master)).totalValue, /^1234766\.89120*$/);

        await request('POST', '/moves', employee, movement(item.id, 'out', '1000'), 201);
        const depleted = await request('GET', itemPath, master);
        assert.equal(depleted.quantity, '0');
        assert.equal(depleted.unitPrice, null);
        assert.equal(depleted.hasCostHistory, true);
        const [zeroValue] = await sql`select coalesce(quantity * unit_price, 0) as value from products where id=${item.id}`;
        assert.equal(zeroValue.value, '0');
        await request('POST', '/moves', employee, movement(item.id, 'in', '2', '0'), 201);
        const free = await request('GET', itemPath, master);
        assert.equal(free.unitPrice, '0');
        assert.equal(free.hasCostHistory, true);
        const [originalReceipt] = await request('GET', '/moves?id=' + first.id, master);
        assert.equal(originalReceipt.unitPrice, '1234.5678');
    });

    async function expectConflict(response, error) {
        assert.equal(response.status, 409);
        assert.deepEqual(await response.json(), { error, data: null });
    }

    await t.test('Catalog preflight follows create permissions and rules without writing or reserving names', async () => {
        const category = await request('POST', '/categories', master, { name: 'Preflight category' }, 201);
        const inactiveProduct = await request('POST', '/products', master,
            { categoryId: category.id, unitType: 'un', name: 'Reserved product' }, 201);
        await request('DELETE', productPath(inactiveProduct.id), master);
        await request('DELETE', categoryPath(category.id), master);
        const sector = await request('POST', '/sectors', master, { name: 'Reserved sector' }, 201);
        await request('DELETE', '/sectors/' + sector.id, master);
        const product = { categoryId: legacyCategory.id, unitType: 'kg', name: 'New preflight product', quantity: '0.5', unitPrice: '0' };
        const before = await databaseState();
        const sectorsBefore = await sql`select * from sectors order by id`;
        const valuationsBefore = await sql`select * from move_valuations order by move_id`;

        for (const [resource, input] of [['products', product], ['categories', { name: 'New preflight category' }],
            ['sectors', { name: 'New preflight sector' }]]) {
            const path = '/' + resource + '/validate';
            await request('POST', path, undefined, input, 401);
            await request('POST', path, viewer, input, 403);
            if (resource === 'sectors') await request('POST', path, admin, input, 403);
            else {
                await request('POST', path, admin, input);
                await request('POST', path, employee, input);
            }
            const accepted = await http('POST', path, master, input);
            assert.equal(accepted.status, 200);
            assert.equal(accepted.headers.get('cache-control'), 'no-store');
            assert.deepEqual(await accepted.json(), { error: null, data: null });
        }
        for (const [path, actor, input, status] of [
            ['/products', master, { ...product, categoryId: category.id }, 404],
            ['/products', master, { ...product, unitType: 'box' }, 400],
            ['/products', master, { ...product, quantity: '-1' }, 400],
            ['/products', master, { ...product, unitPrice: undefined }, 400],
            ['/products', master, { ...product, minimumQuantity: '1.00000000000000000001', maximumQuantity: '1e0' }, 400],
            ['/categories', master, { name: '\u00a0 ' }, 400],
            ['/sectors', master, { name: '\u00a0 ' }, 400],
        ]) await request('POST', path + '/validate', actor, input, status);
        await expectConflict(await http('POST', '/products/validate', employee, { ...product, name: ' RESERVED\u00a0 PRODUCT ' }),
            'Product name already registered');
        await expectConflict(await http('POST', '/categories/validate', employee, { name: ' PREFLIGHT  CATEGORY ' }),
            'Category name already registered');
        await expectConflict(await http('POST', '/sectors/validate', master, { name: ' reserved  SECTOR ' }),
            'Sector name already registered');
        assert.deepEqual(await databaseState(), before);
        assert.deepEqual(await sql`select * from sectors order by id`, sectorsBefore);
        assert.deepEqual(await sql`select * from move_valuations order by move_id`, valuationsBefore);

        const changing = await request('POST', '/categories', master, { name: 'Changing preflight category' }, 201);
        const changingProduct = { ...product, categoryId: changing.id };
        await request('POST', '/products/validate', employee, changingProduct);
        await request('DELETE', categoryPath(changing.id), master);
        await request('POST', '/products', employee, changingProduct, 404);
        const currentGrants = [...employeeGrants, permission('products', r.read)];
        await grant(employee, currentGrants.filter(p => p.operation !== 'create_in'));
        await request('POST', '/products/validate', employee, product, 403);
        await request('POST', '/products', employee, product, 403);
        await grant(employee, currentGrants);

        await request('POST', '/products', master, product, 201);
        const beforeRejected = await databaseState();
        await expectConflict(await http('POST', '/products', employee, product), 'Product name already registered');
        assert.deepEqual(await databaseState(), beforeRejected);
    });

    await t.test('Product names are unique across categories and stock writes roll back on conflicts', async () => {
        const firstCategory = legacyCategory.id;
        const secondCategory = (await request('POST', '/categories', master, { name: 'Other catalog category' }, 201)).id;
        const input = { categoryId: firstCategory, unitType: 'kg', name: 'Arroz 5kg' };
        const item = await request('POST', '/products', master, { ...input, quantity: '2', unitPrice: '875.125' }, 201);
        const before = await databaseState();
        const values = await sql`select * from move_valuations order by move_id`;
        const inventory = await request('GET', '/dashboard/inventory-value', master);
        const conflict = 'Product name already registered';
        for (const [index, name] of ['Arroz 5kg', 'ARROZ 5KG', 'arroz 5kg', 'Arroz 5Kg', ' Arroz 5kg ', 'Arroz  5kg'].entries()) {
            const actor = [master, admin, employee][index % 3];
            await expectConflict(await http('POST', '/products', actor, {
                ...input, name, categoryId: index % 2 ? secondCategory : firstCategory, quantity: '3', unitPrice: '999',
            }), conflict);
        }
        await assert.rejects(sql`insert into products(name, category_id) values (${'\u00a0ARROZ\u20035KG\t'}, ${secondCategory})`,
            { code: '23505', constraint_name: 'products_catalog_name_unique' });
        assert.deepEqual(await databaseState(), before);
        assert.deepEqual(await sql`select * from move_valuations order by move_id`, values);
        assert.deepEqual(await request('GET', '/dashboard/inventory-value', master), inventory);

        const distinct = [];
        for (const name of ['Arroz 10kg', 'Arroz Integral 5kg', 'Arroz Parboilizado 5kg', 'Café Grão', 'Cafe Grão', 'Café-Grão']) {
            distinct.push(await request('POST', '/products', employee, { ...input, name, categoryId: secondCategory }, 201));
        }
        await expectConflict(await http('POST', '/products', admin, { ...input, name: 'CAFÉ GRÃO' }), conflict);

        const itemPath = productPath(item.id);
        assert.equal((await request('PUT', itemPath, master, { name: item.name })).name, item.name);
        await request('PUT', itemPath, employee, { categoryId: secondCategory }, 409);
        distinct[0] = await request('PUT', productPath(distinct[0].id), admin, { name: '  ARROZ\u00a0  10KG ' });
        assert.equal(distinct[0].name, 'ARROZ 10KG');
        const unchanged = await databaseState();
        await expectConflict(await http('PUT', productPath(distinct[1].id), employee, { name: ' ARROZ  10kg ', maximumQuantity: '99' }), conflict);
        assert.deepEqual(await databaseState(), unchanged);
        await request('PUT', itemPath, master, { name: 'Arroz Branco 5kg' });
        const updated = await request('PUT', itemPath, master, { maximumQuantity: '99', unitType: 'kg' });
        assert.deepEqual([updated.id, updated.quantity, updated.unitPrice], [item.id, item.quantity, item.unitPrice]);
        assert.deepEqual(await sql`select * from move_valuations order by move_id`, values);
        assert.equal((await databaseState()).moves, before.moves);
        assert.deepEqual(await request('GET', '/dashboard/inventory-value', master), inventory);
        assert.ok((await sql`select id from audit_events where resource='products' and record_id=${item.id} and operation='update'`).length);

        await request('POST', '/moves', master, movement(item.id, 'out', updated.quantity), 201);
        await request('DELETE', itemPath, master);
        await expectConflict(await http('POST', '/products', master, { ...input, name: ' ARROZ  BRANCO  5KG ' }), conflict);
        const creations = await Promise.all([master, employee].map((actor, index) =>
            http('POST', '/products', actor, { ...input, name: index ? 'ARROZ\t EM DISPUTA' : 'Arroz em disputa' })));
        assert.deepEqual(creations.map(response => response.status).sort(), [201, 409]);
        await expectConflict(creations.find(response => response.status === 409), conflict);
        await creations.find(response => response.status === 201).json();

        const targets = distinct.slice(0, 2);
        const edits = await Promise.all(targets.map((row, index) => http('PUT', productPath(row.id),
            index ? employee : admin, { name: index ? ' LOTE  CONCORRENTE ' : 'Lote concorrente' })));
        assert.deepEqual(edits.map(response => response.status).sort(), [200, 409]);
        const rejected = edits.findIndex(response => response.status === 409);
        await expectConflict(edits[rejected], conflict);
        await edits[1 - rejected].json();
        assert.equal((await request('GET', productPath(targets[rejected].id), master)).name, targets[rejected].name);
    });

    await t.test('Categories and sectors reject equivalent names on create, rename and concurrent writes', async () => {
        for (const [path, error] of [
            ['/categories', 'Category name already registered'],
            ['/sectors', 'Sector name already registered'],
        ]) {
            const create = name => request('POST', path, master, { name }, 201);
            const first = await create('  Área   Norte  ');
            assert.equal(first.name, 'Área Norte');
            await expectConflict(await http('POST', path, master, { name: 'ÁREA\u00a0NORTE' }), error);
            const second = await create('Area Norte');
            const edit = (id, name) => http('PUT', path + '/' + id, master, { name });
            await expectConflict(await edit(second.id, ' área   norte '), error);
            assert.equal((await request('PUT', path + '/' + first.id, master, { name: 'ÁREA NORTE' })).id, first.id);
            await request('DELETE', path + '/' + first.id, master);
            await expectConflict(await http('POST', path, master, { name: 'área  norte' }), error);

            const creations = await Promise.all(['Área Oeste', 'área  oeste'].map(name => http('POST', path, master, { name })));
            assert.deepEqual(creations.map(response => response.status).sort(), [201, 409]);
            await expectConflict(creations.find(response => response.status === 409), error);
            const winner = (await creations.find(response => response.status === 201).json()).data;
            const edits = await Promise.all([edit(second.id, 'Área Central'), edit(winner.id, 'ÁREA\tCENTRAL')]);
            assert.deepEqual(edits.map(response => response.status).sort(), [200, 409]);
            await expectConflict(edits.find(response => response.status === 409), error);
            await edits.find(response => response.status === 200).json();
            if (path === '/sectors') {
                assert.equal((await request('POST', path + '/' + first.id + '/reactivate', master)).id, first.id);
            }
        }
    });

    await t.test('Catalog lifecycle preserves history and reserves names until a confirmed Master purge', async () => {
        const first = await request('POST', '/categories', master, { name: 'Lifecycle category' }, 201);
        const unused = await request('POST', '/categories', master, { name: 'Unused category' }, 201);
        const make = name => request('POST', '/products', master, { name, categoryId: first.id, unitType: 'kg' }, 201);
        const item = await make('Lifecycle product');
        const spare = await make('Lifecycle spare');
        const itemPath = productPath(item.id);
        const sparePath = productPath(spare.id);
        const firstPath = categoryPath(first.id);
        await request('PUT', firstPath, master, { name: 'Lifecycle renamed category' });
        await request('PUT', itemPath, master, { categoryId: unused.id, unitType: 'g', name: 'Lifecycle edited' });
        await request('PUT', itemPath, master, { categoryId: first.id, unitType: 'kg' });
        const receipt = await request('POST', '/moves', master, movement(item.id, 'in', '1'), 201);
        await request('POST', '/moves/corrections', master, { originalMoveId: receipt.id, correctedUnitPrice: '500',
            expectedCorrectionCount: 0, justification: reason }, 201);
        await request('POST', reversePath, master, { originalMoveId: receipt.id, justification: reason }, 201);
        const historicalLedger = await request('GET', '/moves?productId=' + item.id, master);
        assert.equal(historicalLedger.length, 3);
        assert.ok(historicalLedger.every(move => move.userCode === 10000));
        const blockedEdits = [{ name: 'Forbidden' }, { categoryId: unused.id }, { unitType: 'g' }];
        for (const change of blockedEdits) await request('PUT', itemPath, employee, change, 409);
        await request('PUT', itemPath, master, { unitType: 'g' }, 409);
        const storedBefore = await request('GET', itemPath, master);
        const corrected = await request('PUT', itemPath, master, { name: 'Lifecycle corrected', categoryId: unused.id, maximumQuantity: '2' });
        assert.deepEqual([corrected.id, corrected.quantity, corrected.unitPrice], [item.id, storedBefore.quantity, storedBefore.unitPrice]);
        const [event] = await sql`select corrections from audit_events where record_id=${item.id} and corrections is not null
            order by occurred_at desc limit 1`;
        assert.deepEqual(event.corrections, [
            { field: 'name', before: 'Lifecycle edited', after: 'Lifecycle corrected' },
            { field: 'categoryId', before: first.id, after: unused.id },
            { field: 'maximumQuantity', before: storedBefore.maximumQuantity, after: corrected.maximumQuantity },
        ]);
        assert.ok((await request('GET', '/moves?productId=' + item.id, master)).every(move => move.productName === corrected.name));
        await request('PUT', itemPath, master, { name: 'Lifecycle edited', categoryId: first.id });
        await request('DELETE', firstPath, master, undefined, 400);
        await request('DELETE', itemPath, employee);
        await request('DELETE', sparePath, master);
        await request('DELETE', firstPath, employee);
        await request('PUT', itemPath, master, { maximumQuantity: '3' }, 409);
        await request('PUT', firstPath, master, { name: 'Inactive rename' }, 409);
        await request('POST', itemPath + '/reactivate', null, undefined, 401);
        await request('POST', itemPath + '/reactivate', viewer, undefined, 403);
        await request('POST', firstPath + '/reactivate', viewer, undefined, 403);
        await request('POST', itemPath + '/reactivate', employee, undefined, 409);

        const all = await request('GET', '/products?status=all&name=Lifecycle&offset=1&limit=1', master);
        assert.deepEqual(all.map(row => row.id), [spare.id]);
        assert.equal((await request('GET', '/products?status=inactive&name=Lifecycle', master)).length, 2);
        assert.equal((await request('GET', '/products?status=active&name=Lifecycle', master)).length, 0);
        assert.equal((await request('GET', '/products/name-options?status=inactive&name=Lifecycle', master)).length, 2);
        assert.equal((await request('GET', '/moves/product-options?status=all&name=Lifecycle', master)).length, 0);
        assert.ok((await request('GET', '/categories?status=inactive', master)).some(row => row.id === first.id));
        assert.ok(!(await request('GET', '/products/category-options?operation=create&status=all', master)).some(row => row.id === first.id));

        await request('DELETE', firstPath + '/permanent', master, { confirm: true }, 409);
        await request('DELETE', itemPath + '/permanent', master, { confirm: true }, 409);
        await request('DELETE', sparePath + '/permanent', employee, { confirm: true }, 403);
        await request('DELETE', sparePath + '/permanent', master, { confirm: false }, 400);
        await sql`create trigger fail_stage4_audit before insert on audit_events
            for each row execute function fail_stock_audit('products')`;
        try {
            const beforePurge = await databaseState();
            await request('DELETE', sparePath + '/permanent', master, { confirm: true }, 500);
            assert.deepEqual(await databaseState(), beforePurge);
        } finally {
            await sql`drop trigger fail_stage4_audit on audit_events`;
        }
        await request('DELETE', sparePath + '/permanent', master, { confirm: true });
        await request('GET', sparePath, master, undefined, 404);
        await request('POST', firstPath + '/reactivate', employee);
        const inactive = await request('GET', itemPath, master);
        assert.ok(inactive.deletedAt && inactive.hasMovementHistory);
        await request('PUT', firstPath, master, { name: 'Corrected category with history' });
        await request('POST', itemPath + '/reactivate', employee);
        const active = await request('GET', itemPath, master);
        assert.deepEqual([active.id, active.categoryId, active.quantity, active.unitPrice, active.deletedAt],
            [item.id, first.id, inactive.quantity, inactive.unitPrice, null]);
        assert.deepEqual((await request('GET', '/moves?productId=' + item.id, master)).map(({ id, unitPrice }) => [id, unitPrice]),
            historicalLedger.map(({ id, unitPrice }) => [id, unitPrice]));
        await request('PUT', itemPath, master, { unitType: 'g' }, 409);
        assert.notEqual((await make(spare.name)).id, spare.id);

        const unusedPath = categoryPath(unused.id);
        await request('DELETE', unusedPath, master);
        await request('DELETE', unusedPath + '/permanent', master, { confirm: true });
        const events = await sql`select resource, record_id, record_name from audit_events where operation='purge' order by resource`;
        assert.deepEqual([...events], [
            { resource: 'categories', record_id: unused.id, record_name: unused.name },
            { resource: 'products', record_id: spare.id, record_name: spare.name },
        ]);
    });

    await t.test('Concurrent first movement and catalog renames are serialized', async () => {
        for (const resource of ['products', 'categories']) {
            for (const movementFirst of [true, false]) {
                const label = resource + ' ' + movementFirst;
                const group = await request('POST', '/categories', master, { name: 'Race ' + label }, 201);
                const item = await request('POST', '/products', master, { name: 'Race item ' + label, categoryId: group.id, unitType: 'kg' }, 201);
                const target = resource === 'products' ? item : group;
                const path = '/' + resource + '/' + target.id;
                const renamed = 'Renamed ' + label;
                const responses = [];
                const entry = () => http('POST', '/moves', employee, movement(item.id, 'in', '1'));
                const rename = () => http('PUT', path, admin, { name: renamed });
                const lockPattern = '%"' + resource + '"%for %';
                await sql.begin(async tx => {
                    await tx`select id from ${tx(resource)} where id=${target.id} for update`;
                    for (const send of movementFirst ? [entry, rename] : [rename, entry]) {
                        responses.push(send());
                        const deadline = Date.now() + 5000;
                        for (;;) {
                            await tx`select pg_stat_clear_snapshot()`;
                            const [waiting] = await tx`select count(*)::int as count from pg_stat_activity
                                where datname=current_database() and wait_event_type='Lock' and query like ${lockPattern}`;
                            if (waiting.count === responses.length) break;
                            assert.ok(Date.now() < deadline, 'Request did not reach the catalog row lock');
                            await delay(15);
                        }
                    }
                });
                const [first, second] = await Promise.all(responses);
                assert.deepEqual([first.status, second.status], movementFirst ? [201, 409] : [200, 201]);
                const stored = await request('GET', path, master);
                assert.equal(stored.name, movementFirst ? target.name : renamed);
                const recorded = await (movementFirst ? first : second).json();
                if (resource === 'products') assert.equal(recorded.data.productName, stored.name);
                await request('PUT', path, employee, { name: 'Late change' }, 409);
            }
        }
    });

    await request('DELETE', '/users/' + employee.id, master);
    await request('GET', '/moves', employee, undefined, 401);
    const persisted = (await request('GET', history, viewer)).find(row => row.id === initial.id);
    assert.equal(persisted.userName, employee.name);
    assert.equal(persisted.userId, employee.id);
    assert.ok((await request('GET', history, viewer)).some(row => row.justification === reason.trim()));
    await request('GET', '/users', viewer, undefined, 403);
    await grant(viewer, []);
    await request('GET', history, viewer, undefined, 403);
    await request('GET', '/products', viewer, undefined, 403);

    const events = await sql`select actor_id,operation,resource,record_id,changed_fields from audit_events
        where resource in ('categories','products','moves')`;
    const expectedEvents = [
        ['categories', 'create', category.id, employee.id], ['categories', 'update', category.id, employee.id],
        ['categories', 'deactivate', category.id, employee.id], ['products', 'create', product.id, employee.id],
        ['products', 'update', product.id, employee.id], ['products', 'deactivate', product.id, employee.id],
        ['moves', 'create', initial.id, employee.id], ['moves', 'create', regular.id, employee.id],
        ['moves', 'create', adjusted.id, admin.id], ['moves', 'create', reversed.id, reversed.userId],
    ];
    for (const [resource, operation, record, actor] of expectedEvents) {
        assert.equal(events.filter(row => row.resource === resource && row.operation === operation &&
            row.record_id === record && row.actor_id === actor).length, 1);
    }
    assert.doesNotMatch(JSON.stringify(events), /password|hash|token|physical count/i);
    const [reconciled] = await sql`select p.quantity = sum(case m.type when 'in' then m.quantity else -m.quantity end) as same
        from products p join moves m on m.product_id = p.id where p.id = ${product.id} group by p.quantity`;
    assert.ok(reconciled.same);
    console.log('Operations passed: ' + requests + ' HTTP checks and database assertions.');
});
