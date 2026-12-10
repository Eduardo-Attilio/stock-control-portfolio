import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import express from 'express';
import postgres from 'postgres';
import { applyTestRuntimeGrants, fixtureConnectionOptions, requireEmptyTestDatabase, runtimeDatabaseUrl, testDatabaseUrl } from './support/test-database.mjs';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

const variable = 'STAGE5A_TEST_DATABASE_URL';
const url = testDatabaseUrl(process.env[variable], variable, 'stock_control_stage5a_test');
const sql = postgres(url.href, fixtureConnectionOptions);
let server, base, checks = 0;

async function send(method, path, token, body) {
    const response = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    checks++;
    return { status: response.status, ...await response.json() };
}
async function request(method, path, token, body, status = 200) {
    const result = await send(method, path, token, body);
    assert.equal(result.status, status, method + ' ' + path);
    return result.data;
}
async function activate(account) {
    const pending = await request('POST', '/auth/activate', null, { userCode: String(account.code), code: account.activation.code });
    const password = randomBytes(24).toString('hex');
    await request('POST', '/auth/activate/password', pending.token, { newPassword: password });
    return (await request('POST', '/auth/login', null, { userCode: String(account.code), password })).token;
}
async function counts() {
    const [row] = await sql`select (select count(*) from users) as users, (select count(*) from audit_events) as events,
        (select count(*) from password_reset_codes) as codes, (select count(*) from admin_sectors) as assignments`;
    return row;
}
await test('Sector ownership and linked movements remain consistent under concurrency', async t => {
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

    await migrate(drizzle(sql), { migrationsFolder: fileURLToPath(new URL('../drizzle/', import.meta.url)) });
    await applyTestRuntimeGrants(sql);
    const app = express();
    const { default: routes } = await import('../src/routes/index.ts');
    const { globalErrorHandler } = await import('../src/middlewares/error.middleware.ts');
    app.use(express.json());
    app.use('/api', routes);
    app.use(globalErrorHandler);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port + '/api';

    const master = randomBytes(32).toString('hex');
    const [owner] = await sql`insert into users(name,email,password,role,is_admin,sector_id,must_change_password)
        values ('Master','master@example.test','!','master',true,null,false) returning id, code`;
    assert.equal(owner.code, 10000);
    await sql`insert into user_sessions(user_id,token_hash,expires_at)
        values (${owner.id},${createHash('sha256').update(master).digest('hex')},now()+interval '1 hour')`;
    const sector = async name => (await request('POST','/sectors',master,{name},201)).id;
    const a = await sector('Receiving'), b = await sector('Sales'), c = await sector('Transit');
    const movePermission = operation => ({ resource: 'moves', operation });
    const advanced = ['read', 'create_in', 'create_out', 'adjust', 'correct', 'reverse'].map(movePermission);
    const adminData = (name, sectorIds) => ({ name, email: name+'@example.test', role:'admin', sectorIds, permissions: advanced });
    const admin = await request('POST','/users',master,adminData('First',[a,b]),201);
    assert.equal(admin.code, 10001);
    const beforeConflict = await counts();
    await request('POST','/users',master,adminData('Conflict',[c,a]),409);
    await request('POST','/users',master,adminData('Missing',[]),400);
    await request('POST','/users',master,adminData('Unknown',[c,randomUUID()]),400);
    assert.deepEqual(await counts(), beforeConflict);
    const creations = await Promise.all(['Second','Third'].map(name => send('POST','/users',master,adminData(name,[c]))));
    assert.deepEqual(creations.map(r=>r.status).sort(),[201,409]);
    const peer = creations.find(r=>r.status===201).data;
    const transferB = '/sectors/'+b+'/administrator';
    await request('PUT',transferB,master,{fromAdminId:admin.id,toAdminId:peer.id});
    await request('PUT',transferB,master,{fromAdminId:peer.id,toAdminId:admin.id});
    const adminToken = await activate(admin);
    const peerToken = await activate(peer);
    const general = '00000000-0000-4000-8000-000000000001';
    await request('POST', '/users/validate', adminToken, {
        name: 'Outside the assigned sectors', email: 'outside@example.test', sectorId: general,
    }, 403);
    const employee = await request('POST','/users',master,{name:'Employee',email:'employee@example.test',sectorId:a},201);
    const employeeToken = await activate(employee);
    const transfer = '/sectors/'+a+'/administrator';
    const destination = {fromAdminId:admin.id,toAdminId:peer.id};
    await request('PUT',transfer,null,destination,401);
    await request('PUT',transfer,employeeToken,destination,403);
    await request('PUT',transfer,adminToken,destination,403);
    await request('POST','/users',adminToken,adminData('Unauthorized',[a]),403);
    await request('PUT','/users/'+peer.id+'/sectors',master,{sectorIds:[c,a]},409);
    await request('PUT',transfer,master,destination);
    await request('PUT',transfer,master,destination,409);
    assert.equal((await request('GET','/sectors',master)).find(s=>s.id===a).adminId,peer.id);
    await request('GET','/users/'+employee.id,adminToken,undefined,404);
    await request('GET','/users/'+employee.id,peerToken);
    await request('DELETE','/users/'+peer.id,master);
    assert.equal((await request('GET','/sectors',master)).find(s=>s.id===a).adminId,null);
    await request('PUT','/users/'+admin.id+'/sectors',master,{sectorIds:[a,b]});
    await request('POST','/users/'+peer.id+'/reactivate',master);
    assert.deepEqual((await request('GET','/users/'+peer.id,master)).sectorIds,[]);
    assert.equal((await request('GET','/users/'+employee.id,master)).sectorId,a);
    const grants = await sql`select operation,record_id from audit_events where resource='admin_sectors' and sector_id=${a}`;
    const expected = [['grant',admin.id],['revoke',admin.id],['grant',peer.id],['revoke',peer.id],['grant',admin.id],['update',admin.id]];
    assert.deepEqual(grants.map(e=>[e.operation,e.record_id]).sort(), expected.sort());
    await assert.rejects(sql`insert into admin_sectors(admin_id,sector_id) values (${peer.id},${a})`, {code:'23505'});

    const category = await request('POST','/categories',master,{name:'Test'},201);
    const product = await request('POST','/products',master,{name:'Stock',categoryId:category.id,unitPrice:319,unitType:'un'},201);
    const movement = (productId, type, quantity, unitPrice = '319') =>
        ({ productId, type, quantity, ...(type === 'in' && { unitPrice }) });
    const normal = (type,quantity) => request('POST','/moves',master,movement(product.id,type,quantity),201);
    const info = async id => (await request('GET','/moves?id='+id,master))[0];
    const stock = async () => (await request('GET','/products/'+product.id,master)).quantity;
    const justification = 'Quantity verified against the delivery record';
    const correction = (id,quantity,count) => ({originalMoveId:id, correctedQuantity:quantity, expectedCorrectionCount:count, justification});
    const reverse = id => ({originalMoveId:id,justification});
    const duplicate = { requestId: randomUUID(), ...movement(product.id, 'in', '1.50') };
    const repeated = await Promise.all([
        send('POST','/moves',master,duplicate),
        send('POST','/moves',master,{...duplicate,quantity:'1.5'}),
    ]);
    assert.deepEqual(repeated.map(result => [result.status, result.data.id]), [[201,duplicate.requestId],[201,duplicate.requestId]]);
    assert.equal(Number(await stock()),1.5);
    await request('POST','/moves',master,{...duplicate,quantity:'2'},409);
    await request('POST','/moves',master,{...duplicate,unitPrice:'320'},409);
    await request('POST','/moves',adminToken,duplicate,409);
    const retry = { requestId:randomUUID(), ...movement(product.id, 'out', '2') };
    await request('POST','/moves',master,retry,400);
    assert.equal(await info(retry.requestId),undefined);
    await normal('in','0.5');
    await request('POST','/moves',master,retry,201);
    const [auditCount] = await sql`select count(*)::int as count from audit_events where resource='moves' and record_id=${duplicate.requestId}`;
    assert.equal(auditCount.count,1);
    assert.equal(Number(await stock()),0);
    const incoming = await normal('in','10');
    const outgoing = await normal('out','7');
    assert.equal((await info(incoming.id)).canReverse,false);
    const adjustment = { requestId:randomUUID(),productId:product.id,type:'in',quantity:'2',justification };
    const physical = await request('POST','/moves/adjustments',adminToken,adjustment,201);
    assert.equal((await request('POST','/moves/adjustments',adminToken,adjustment,201)).id,physical.id);
    await request('POST','/moves/adjustments',adminToken,{...adjustment,justification:'Different reason for the adjustment'},409);
    assert.equal(physical.adjustmentKind,'physical');
    assert.equal(physical.canCorrect,false);
    assert.equal(physical.canReverse,true);
    await request('POST','/moves/corrections',master,correction(physical.id,'1',0),400);
    const target = correction(outgoing.id,'5.99999999999999999999',0);
    await request('POST','/moves/corrections',employeeToken,target,403);
    await request('POST','/moves/corrections',null,target,401);
    await request('POST','/moves/corrections',master,{...target, justification:'short'},400);
    await request('POST','/moves/corrections',master,{...target, correctedQuantity:'0'},400);
    await request('POST','/moves/corrections',master,correction(incoming.id,'1',0),409);
    await request('POST','/moves/corrections',master,correction(outgoing.id,'7',0),409);
    const concurrent = await Promise.all([adminToken,master].map(token => send('POST','/moves/corrections',token,target)));
    assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
    const recorded = concurrent.find(r=>r.status===201).data;
    assert.equal(recorded.adjustmentKind,'correction');
    assert.equal(recorded.type,'in');
    assert.equal(recorded.quantity,'1.00000000000000000001');
    assert.equal(recorded.originalMoveId,outgoing.id);
    assert.equal(recorded.justification,justification);
    assert.equal(recorded.canReverse,false);
    assert.equal(recorded.canCorrect,false);
    assert.ok([admin.id,owner.id].includes(recorded.userId));
    assert.equal(await stock(),'6.00000000000000000001');
    const corrected = await info(outgoing.id);
    assert.equal(corrected.effectiveQuantity,target.correctedQuantity);
    assert.equal(corrected.quantity,'7');
    assert.equal(corrected.correctionCount,1);
    assert.equal(corrected.canReverse,false);
    assert.equal(corrected.canCorrect,true);
    await request('POST','/moves/reversals',master,reverse(outgoing.id),409);
    await request('POST','/moves/reversals',master,reverse(recorded.id),409);
    await request('POST','/moves/corrections',master,correction(recorded.id,'1',0),409);
    const restored = await request('POST','/moves/corrections',adminToken,correction(outgoing.id,'7',1),201);
    assert.equal(restored.type,'out');
    assert.equal((await info(outgoing.id)).canReverse,true);
    const reversed = await request('POST','/moves/reversals',master,reverse(outgoing.id),201);
    assert.equal(reversed.quantity,'7');
    assert.equal((await info(outgoing.id)).isReversed,true);
    await request('POST','/moves/corrections',master,correction(outgoing.id,'8',2),409);
    await request('POST','/moves/reversals',master,reverse(outgoing.id),409);
    await request('POST','/moves/corrections',master,correction(reversed.id,'8',0),400);
    await request('POST','/moves/reversals',master,reverse(reversed.id),400);
    const race = await Promise.all([
        send('POST','/moves/reversals',master,reverse(incoming.id)),
        send('POST','/moves/corrections',adminToken,correction(incoming.id,'11',0)),
    ]);
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    await request('PUT','/users/'+employee.id+'/permissions',master,{permissions:[{resource:'moves',operation:'read'}]});
    const [visible] = await request('GET','/moves?id='+physical.id,employeeToken);
    assert.equal(visible.canCorrect,false);
    assert.equal(visible.canReverse,false);
    assert.equal(visible.unitPrice,undefined);
    const physicalReversal = await request('POST','/moves/reversals',adminToken,reverse(physical.id),201);
    assert.equal(physicalReversal.originalMoveId,physical.id);
    assert.equal((await info(physical.id)).isReversed,true);
    const firstIn = await normal('in','10');
    const secondIn = await normal('in','10');
    // Leave exactly ten units available for two competing deductions of nine.
    const [excess] = await sql`select (quantity - 10)::text as quantity from products where id=${product.id}`;
    await normal('out',excess.quantity);
    const deductions = await Promise.all([
        send('POST','/moves/corrections',adminToken,correction(firstIn.id,'1',0)),
        send('POST','/moves/corrections',master,correction(secondIn.id,'1',0)),
    ]);
    assert.deepEqual(deductions.map(result => result.status).sort(),[201,409]);
    assert.equal(Number(await stock()),1);
    assert.equal((await info(firstIn.id)).correctionCount + (await info(secondIn.id)).correctionCount,1);
    await request('DELETE','/products/'+product.id,master,undefined,409);
    await normal('out','1');
    await request('DELETE','/products/'+product.id,master);
    assert.equal((await info(physical.id)).canReverse,false);
    await request('POST','/moves/reversals',master,reverse(physical.id),404);
    await assert.rejects(sql`update moves set quantity=1 where id=${outgoing.id}`,{code:'23514'});
    const [ledger] = await sql`select p.quantity = sum(case when m.type='in' then m.quantity else -m.quantity end) as consistent
        from products p join moves m on m.product_id=p.id where p.id=${product.id} group by p.id`;
    assert.equal(ledger.consistent,true);

    await t.test('Quantity corrections and reversals preserve exact original fractional stock', async () => {
        const item = await request('POST', '/products', master, {
            name: 'Historical cost', categoryId: category.id, unitPrice: 319, unitType: 'un',
            quantity: '0.30000000000000000001',
        }, 201);
        const [original] = await request('GET', '/moves?productId=' + item.id, master);
        await request('PUT', '/products/' + item.id, master, { unitPrice: 499 }, 400);

        const increased = await request('POST', '/moves/corrections', master,
            correction(original.id, '0.4', 0), 201);
        const restored = await request('POST', '/moves/corrections', master,
            correction(original.id, original.quantity, 1), 201);
        const reversal = await request('POST', '/moves/reversals', master, reverse(original.id), 201);

        assert.equal(increased.quantity, '0.09999999999999999999');
        assert.equal(restored.quantity, increased.quantity);
        assert.deepEqual([increased.unitPrice, restored.unitPrice, reversal.unitPrice], ['319', '319', '319']);
        const historical = await info(original.id);
        assert.equal(historical.unitPrice, '319');
        assert.equal(historical.quantity, '0.30000000000000000001');
        const stored = await request('GET', '/products/' + item.id, master);
        assert.equal(stored.unitPrice, null);
        assert.match(stored.quantity, /^0(?:\.0+)?$/);
    });
    await t.test('The moving weighted average replays the specified example and preserves original prices', async () => {
        const item = await request('POST', '/products', master, {
            name: 'Weighted stock', categoryId: category.id, unitType: 'kg', unitPrice: '999',
        }, 201);
        assert.equal(item.unitPrice, null);
        assert.equal(item.referenceUnitPrice, null);
        assert.deepEqual(await request('GET', '/moves?productId=' + item.id, master), []);
        await request('POST', '/moves/adjustments', master, { productId:item.id, type:'in', quantity:'1', justification }, 409);
        const post = (type, quantity, cost) => request('POST', '/moves', master, movement(item.id, type, quantity, cost), 201);
        const inventory = async () => Number((await request('GET', '/dashboard/inventory-value', master)).totalValue);
        const baseline = await inventory();
        const first = await post('in', '30', '1000');
        const second = await post('in', '20', '1500');
        const issued = await post('out', '10');
        await post('in', '10', '1800');
        const current = () => request('GET', '/products/' + item.id, master);
        assert.equal((await current()).unitPrice, '1320');
        assert.equal((await inventory()) - baseline, 66000);
        const replacement = { originalMoveId: second.id, correctedUnitPrice: '2000', expectedCorrectionCount: 0, justification };
        await request('POST', '/moves/corrections', peerToken, replacement, 401);
        const beforeCorrection = await request('GET', '/dashboard/moves-summary', master);
        const fix = await request('POST', '/moves/corrections', adminToken, replacement, 201);
        assert.equal(fix.quantity, '0');
        assert.equal(fix.unitPrice, undefined);
        assert.equal((await info(second.id)).unitPrice, '1500');
        assert.equal((await info(second.id)).effectiveUnitPrice, '2000');
        assert.equal((await info(issued.id)).unitPrice, '1200');
        assert.equal((await info(issued.id)).effectiveUnitPrice, '1400');
        assert.equal((await current()).quantity, '50');
        assert.equal((await current()).unitPrice, '1480');
        assert.equal((await inventory()) - baseline, 74000);
        const afterCorrection = await request('GET', '/dashboard/moves-summary', master);
        assert.equal(Number(afterCorrection.in.count), Number(beforeCorrection.in.count));
        assert.equal(Number(afterCorrection.out.count), Number(beforeCorrection.out.count));
        assert.equal(Number(afterCorrection.in.value) - Number(beforeCorrection.in.value), 10000);
        assert.equal(Number(afterCorrection.out.value) - Number(beforeCorrection.out.value), 2000);
        const graph = await request('GET', '/dashboard/moves-graph', master);
        assert.equal(graph.reduce((total, day) => total + Number(day.totalValue), 0), Number(afterCorrection.out.value));
        await request('POST', '/moves/corrections', master,
            { ...correction(first.id, '31.25', 0), correctedUnitPrice: '1000.125' }, 201);
        assert.equal((await info(first.id)).effectiveQuantity, '31.25');
        assert.equal((await info(first.id)).effectiveUnitPrice, '1000.125');
        assert.equal((await info(first.id)).quantity, '30');
        assert.equal((await current()).quantity, '51.25');
        const restored = await request('POST', '/moves/reversals', master, reverse(issued.id), 201);
        assert.equal(restored.effectiveUnitPrice, (await info(issued.id)).effectiveUnitPrice);
        await post('out', (await current()).quantity);
        assert.equal((await current()).unitPrice, null);
        await post('in', '0.125', '201.125');
        assert.equal((await current()).unitPrice, '201.125');
    });
    await t.test('Fractional stock and dashboard totals use exact internal costs across replay and reversal', async () => {
        const [precision] = await sql`select stock_weighted_cost(2, 100, 1, 200) as recurring`;
        assert.equal(precision.recurring, '133.333333333333333333333333');

        const inventory = async () => (await request('GET', '/dashboard/inventory-value', master)).totalValue;
        const baseline = await inventory();
        const item = await request('POST', '/products', master,
            { name: 'Fractional valuation', unitType: 'kg', categoryId: category.id }, 201);
        const post = (type, quantity, cost) => request('POST', '/moves', master, movement(item.id, type, quantity, cost), 201);
        const first = await post('in', '2.5', '1000.125');
        await post('in', '2.5', '2000.375');
        const outgoing = await post('out', '1.25');
        assert.equal((await info(outgoing.id)).unitPrice, '1500.25');

        const correctionBody = { originalMoveId: first.id, expectedCorrectionCount: 0, justification };
        for (const [correctedUnitPrice, error] of [
            ['', 'Acquisition unit cost is required'],
            ['invalid', 'Invalid acquisition cost'],
            ['-1', 'Acquisition unit cost cannot be negative'],
            ['2147483647.0001', 'Acquisition unit cost exceeds the allowed limit'],
        ]) {
            const result = await send('POST', '/moves/corrections', master, { ...correctionBody, correctedUnitPrice });
            assert.equal(result.status, 400);
            assert.equal(result.error, error);
        }
        assert.equal((await info(first.id)).correctionCount, 0);
        await request('POST', '/moves/corrections', master, { ...correctionBody, correctedUnitPrice: '1200.375' }, 201);
        const corrected = await info(outgoing.id);
        assert.equal(corrected.unitPrice, '1500.25');
        assert.equal(corrected.effectiveUnitPrice, '1600.375');
        const adjustment = await request('POST', '/moves/adjustments', master,
            { productId: item.id, type: 'in', quantity: '0.5', justification }, 201);
        assert.equal(adjustment.effectiveUnitPrice, '1600.375');
        await post('in', '1.25', '3976.375');
        assert.equal((await request('GET', '/products/' + item.id, master)).unitPrice, '2140.375');
        const reversal = await request('POST', '/moves/reversals', master, reverse(outgoing.id), 201);
        assert.equal(reversal.effectiveUnitPrice, '1600.375');
        const productAfter = await request('GET', '/products/' + item.id, master);
        assert.equal(productAfter.quantity, '6.75');
        assert.equal(productAfter.unitPrice, '2040.375');
        const total = await inventory();
        const [value] = await sql`select trim_scale(${total}::numeric - ${baseline}::numeric)::text as delta`;
        assert.equal(value.delta, '13772.53125');

        const beforeDepletion = await request('GET', '/dashboard/moves-summary', master);
        await post('out', '6.75');
        const afterDepletion = await request('GET', '/dashboard/moves-summary', master);
        const graph = await request('GET', '/dashboard/moves-graph', master);
        assert.ok(graph.length > 0 && graph.every(day => typeof day.totalValue === 'string'));
        const graphTotals = JSON.stringify(graph.map(day => day.totalValue));
        const [sums] = await sql`select ${afterDepletion.out.value}::numeric - ${beforeDepletion.out.value}::numeric = 13772.53125 as delta,
            (select sum(value::numeric) from jsonb_array_elements_text(${graphTotals}::jsonb)) = ${afterDepletion.out.value}::numeric as consistent`;
        assert.deepEqual({ ...sums }, { delta: true, consistent: true });
        console.log('Exact dashboard outgoing total in decimal cents:', afterDepletion.out.value);
        assert.equal((await request('GET', '/products/' + item.id, master)).unitPrice, null);
        await post('in', '0.125', '201.125');
        assert.equal((await request('GET', '/products/' + item.id, master)).unitPrice, '201.125');
        assert.equal((await info(first.id)).unitPrice, '1000.125');
    });
    await t.test('Employees lose incompatible grants on changes of owner, sector and administrator permissions', async () => {
        const catalogCreate = { resource: 'products', operation: 'create' };
        const read = movePermission('read');
        const inbound = movePermission('create_in');
        const outbound = movePermission('create_out');
        const setPermissions = (token, id, permissions, status = 200) =>
            request('PUT', '/users/' + id + '/permissions', token, { permissions }, status);
        const createEmployee = (token, name, sectorId, permissions, status = 201) =>
            request('POST', '/users', token, { name, email: name + '@example.test', sectorId, permissions }, status);
        await setPermissions(master, admin.id, [read, inbound, catalogCreate]);
        for (const manager of [master, adminToken]) {
            await setPermissions(manager, employee.id, [outbound], 403);
            await createEmployee(manager, 'Rejected', a, [outbound], 403);
        }
        await setPermissions(master, employee.id, [movePermission('adjust')], 400);
        await createEmployee(employeeToken, 'EmployeeRejected', a, [], 403);
        const other = await createEmployee(adminToken, 'EmployeeB', b, [read, inbound]);
        const blankSector = await sector('Unassigned');
        const direct = await createEmployee(master, 'DirectEmployee', blankSector, [read, outbound]);
        const directToken = await activate(direct);
        await request('GET', '/moves', directToken);
        const staleGrant = { resource: 'products', operation: 'read' };
        await sql.unsafe("insert into user_permissions (user_id, resource, operation) values ($1, 'products', 'read')", [direct.id]);
        await request('GET', '/products', directToken, undefined, 403);
        const pendingOwner = await request('POST', '/users', master, {
            ...adminData('PendingOwner', [blankSector]), permissions: [read, staleGrant],
        }, 201);
        await request('GET', '/moves', directToken, undefined, 403);
        await activate(pendingOwner);
        await request('GET', '/moves', directToken);
        await request('GET', '/products', directToken, undefined, 403);
        const grants = await sql.unsafe('select operation, direct_grant from user_permissions where user_id = $1', [direct.id]);
        assert.deepEqual([...grants], [{ operation: 'read', direct_grant: false }]);
        await request('DELETE', '/users/' + pendingOwner.id, master);
        await request('GET', '/moves', directToken, undefined, 403);
        await setPermissions(master, direct.id, [read]);
        await request('GET', '/moves', directToken);
        await request('DELETE', '/users/' + direct.id, master);
        await setPermissions(master, admin.id, [read, inbound, outbound, catalogCreate]);
        await setPermissions(master, employee.id, [read, catalogCreate, outbound]);

        const draft = { name: 'Grant scoped product', categoryId: category.id, unitType: 'kg', quantity: '1', unitPrice: '199' };
        await request('POST', '/products', employeeToken, draft, 403);
        const item = await request('POST', '/products', employeeToken, { ...draft, quantity: '0' }, 201);
        await request('POST', '/moves', employeeToken, movement(item.id, 'in', '1'), 403);
        await setPermissions(adminToken, employee.id, [read, catalogCreate, inbound]);
        await request('POST', '/moves', employeeToken, movement(item.id, 'out', '1'), 403);
        await request('POST', '/moves', employeeToken, { productId: item.id, type: 'in', quantity: '1' }, 400);
        const received = await request('POST', '/moves', employeeToken, movement(item.id, 'in', '1'), 201);
        assert.equal(received.unitPrice, undefined);
        await setPermissions(master, admin.id, [read, catalogCreate]);
        await request('POST', '/moves', employeeToken, movement(item.id, 'in', '1'), 403);
        await request('POST', '/products', employeeToken, { ...draft, name: 'Revoked while editing' }, 403);
        const retry = await request('POST', '/products', employeeToken,
            { ...draft, name: 'Revoked while editing', quantity: '0', unitPrice: undefined }, 201);
        assert.equal((await request('GET', '/products/' + retry.id, master)).quantity, '0');
        assert.deepEqual(await request('GET', '/moves?productId=' + retry.id, master), []);
        await setPermissions(master, admin.id, [read, inbound, catalogCreate]);
        await request('POST', '/moves', employeeToken, movement(item.id, 'in', '1'), 403);
        const stored = await sql`select user_id from user_permissions where operation='create_in'
            and user_id in (${employee.id}, ${other.id})`;
        assert.equal(stored.length, 0);
        await setPermissions(master, employee.id, [read, inbound]);
        await setPermissions(master, peer.id, [read]);
        await request('PUT', transfer, master, destination);
        const ceiling = (await request('GET', '/sectors', master)).find(entry => entry.id === a).employeePermissions;
        assert.deepEqual(ceiling, [read]);
        assert.deepEqual((await request('GET', '/auth/me', employeeToken)).permissions, [read]);
        await request('PUT', '/users/' + employee.id + '/sector', master, { sectorId: blankSector });
        await request('GET', '/moves', employeeToken, undefined, 403);
        await request('PUT', '/users/' + employee.id + '/sector', master, { sectorId: b });
        assert.deepEqual((await request('GET', '/auth/me', employeeToken)).permissions, []);
        await setPermissions(adminToken, employee.id, [read]);
        await request('DELETE', '/users/' + admin.id, master);
        await request('GET', '/moves', employeeToken, undefined, 403);
        await request('POST', '/users/' + admin.id + '/reactivate', master);
        await request('PUT', '/users/' + admin.id + '/sectors', master, { sectorIds: [b] });
        await request('GET', '/moves', employeeToken, undefined, 403);
    });
    await t.test('Catalog and account listings sort before pagination using Portuguese names', async () => {
        const names = async path => (await request('GET', path, master)).map(row => row.name);
        for (const name of ['zebra', 'Âncora', 'abacaxi', 'Ébano']) {
            await request('POST', '/categories', master, { name }, 201);
            await request('POST', '/products', master, { name, unitPrice: '100', categoryId: category.id, unitType: 'un' }, 201);
            await sector(name);
        }
        assert.deepEqual((await names('/categories?includeProductCount=true')).filter(name => name !== 'Test'), ['abacaxi', 'Âncora', 'Ébano', 'zebra']);
        assert.deepEqual(await names('/products?limit=2&offset=1'), ['Âncora', 'Ébano']);
        assert.deepEqual((await names('/sectors')).filter(name => ['zebra', 'Âncora', 'abacaxi', 'Ébano'].includes(name)),
            ['abacaxi', 'Âncora', 'Ébano', 'zebra']);
        await request('POST','/users',master,{name:'Ana',email:'ana@example.test',sectorId:c},201);
        await request('POST','/users',master,{name:'Zoe',email:'zoe@example.test',sectorId:b},201);
        const listed = await request('GET', '/users?limit=30', master);
        assert.equal(listed[0].role, 'master');
        const adminNames = listed.filter(row => row.role === 'admin').map(row => row.name);
        assert.deepEqual(adminNames, [...adminNames].sort((left, right) => left.localeCompare(right, 'pt-BR')));
        assert.deepEqual(listed.filter(row => row.role === 'user').map(row => row.name), ['Employee', 'EmployeeB', 'Zoe', 'Ana']);
    });
    await t.test('The former default sector follows ordinary lifecycle and explicit assignment rules', async () => {
        const path = '/sectors/' + general;
        const profile = { name: 'Explicit sector', email: 'explicit-sector@example.test' };
        const [column] = await sql`select column_default from information_schema.columns
            where table_schema='public' and table_name='users' and column_name='sector_id'`;
        assert.equal(column.column_default, null);
        await assert.rejects(sql`insert into users(name,email,password) values ('Missing sector','missing@example.test','!')`,
            { code: '23514', constraint_name: 'users_employee_sector' });

        const withoutSector = async () => {
            const baseline = await counts();
            await request('POST', '/users/validate', master, profile, 400);
            await request('POST', '/users', master, profile, 400);
            assert.deepEqual(await counts(), baseline);
        };
        await withoutSector();
        assert.equal((await request('PUT', path, master, { name: 'Initial sector renamed' })).name, 'Initial sector renamed');
        await request('POST', '/users/validate', master, { ...profile, sectorId: general });
        await request('DELETE', path, master);
        await request('POST', '/users', master, { ...profile, sectorId: general }, 400);
        await request('POST', '/users/validate', master, { ...profile, sectorId: a });
        assert.equal((await request('POST', path + '/reactivate', master)).deletedAt, null);
        await request('DELETE', path, master);
        await request('DELETE', path + '/permanent', master, { confirm: true });
        assert.ok(!(await request('GET', '/sectors', master)).some(row => row.id === general));
        await withoutSector();
        const account = await request('POST', '/users', master, { ...profile, sectorId: a }, 201);
        assert.equal(account.sectorId, a);
        await request('PUT', '/users/' + account.id + '/sector', master, { sectorId: b });
        assert.equal((await request('GET', '/users/' + account.id, master)).sectorId, b);
        const audit = await sql`select operation, actor_id, record_name from audit_events where resource='sectors' and record_id=${general}`;
        assert.deepEqual(audit.map(row => row.operation).sort(), ['deactivate', 'deactivate', 'purge', 'reactivate', 'update']);
        assert.ok(audit.every(row => row.actor_id === owner.id));
        assert.equal(audit.find(row => row.operation === 'purge').record_name, 'Initial sector renamed');
    });
    console.log('Stage 5A passed: '+checks+' HTTP checks and database assertions.');
});
