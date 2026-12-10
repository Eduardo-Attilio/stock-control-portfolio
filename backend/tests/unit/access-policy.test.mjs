import assert from 'node:assert/strict';
import test from 'node:test';
import { visiblePrice } from '../../src/services/financial-policy.ts';

// The policy module initializes the lazy application client. These tests never connect.
process.env.DATABASE_URL = 'postgresql://unit_test@127.0.0.1:1/stock_control_unit_test';
const { authorizeAccount, requireAdministrator, requireMaster, requireSector } =
    await import('../../src/services/account-policy.ts');
const { allowsOperation, requireOperation } = await import('../../src/services/operation-policy.ts');

const master = { id: 'master', role: 'master' };
const admin = { id: 'admin', role: 'admin' };
const employee = { id: 'employee', role: 'user', sectorId: 'sector' };
const forbidden = { statusCode: 403 };
const noDatabase = { select: () => assert.fail('Policy should decide before querying the database') };

function fixtureTransaction(...rows) {
    let queries = 0;
    return {
        select() {
            const result = rows[queries++];
            assert.ok(result, 'Unexpected database query');
            const query = {
                innerJoin: () => query,
                leftJoin: () => query,
                where: () => Object.assign(Promise.resolve(result), {
                    for: () => Promise.resolve(result),
                    as: () => ({ sectorId: 'sector', resource: 'products', operation: 'read' }),
                }),
            };
            return { from: () => query };
        },
        get queries() { return queries; },
    };
}

test('Administrator and Master guards enforce the role hierarchy', () => {
    assert.doesNotThrow(() => requireAdministrator(admin));
    assert.doesNotThrow(() => requireAdministrator(master));
    assert.throws(() => requireAdministrator(employee), forbidden);
    assert.doesNotThrow(() => requireMaster(master));
    assert.throws(() => requireMaster(admin), forbidden);
    assert.throws(() => requireMaster(employee), forbidden);
});

test('Administrators may read and edit their own account without managing their access', async () => {
    for (const operation of ['read', 'edit']) {
        await authorizeAccount(noDatabase, admin, admin, operation);
    }
    for (const operation of ['role', 'assign', 'status', 'permissions', 'issue']) {
        await assert.rejects(authorizeAccount(noDatabase, admin, admin, operation), forbidden);
    }
});

test('Managed account operations protect Master and require Master to change roles or peer accounts', async () => {
    const peer = { ...admin, id: 'peer' };
    await assert.rejects(authorizeAccount(noDatabase, admin, master, 'read'), { statusCode: 404 });
    await assert.rejects(authorizeAccount(noDatabase, master, master, 'status'), forbidden);
    await assert.rejects(authorizeAccount(noDatabase, admin, peer, 'edit'), { statusCode: 404 });
    await assert.rejects(authorizeAccount(fixtureTransaction([{ sectorId: employee.sectorId }], [{ id: employee.sectorId }]), admin, employee, 'role'), forbidden);
    await assert.rejects(authorizeAccount(noDatabase, employee, employee, 'read'), forbidden);
    await authorizeAccount(noDatabase, master, admin, 'assign');
});

test('Administrators need an assigned and active sector to manage an employee', async () => {
    const unassigned = fixtureTransaction([]);
    await assert.rejects(authorizeAccount(unassigned, admin, employee, 'edit'), { statusCode: 404 });
    assert.equal(unassigned.queries, 1);

    const inactive = fixtureTransaction([{ sectorId: employee.sectorId }], []);
    await assert.rejects(authorizeAccount(inactive, admin, employee, 'edit'), { statusCode: 400 });
    assert.equal(inactive.queries, 2);

    const active = fixtureTransaction([{ sectorId: employee.sectorId }], [{ id: employee.sectorId }]);
    await authorizeAccount(active, admin, employee, 'edit');
    assert.equal(active.queries, 2);
});

test('Master can use an active sector without a sector assignment', async () => {
    const tx = fixtureTransaction([{ id: employee.sectorId }]);
    await requireSector(tx, master, employee.sectorId);
    assert.equal(tx.queries, 1);
});

test('Operational access for administrators and employees follows their grants', async () => {
    assert.equal(await allowsOperation(noDatabase, master, 'products', 'create'), true);
    const grant = { resource: 'products', operation: 'read' };
    assert.equal(await allowsOperation(fixtureTransaction([grant]), admin, 'products', 'read'), true);
    await assert.rejects(requireOperation(fixtureTransaction([]), admin, 'products', 'create'), forbidden);
    assert.equal(await allowsOperation(fixtureTransaction([], [{ adminId: null }], [grant]), employee, 'products', 'read'), true);
    await assert.rejects(requireOperation(fixtureTransaction([], [{ adminId: null }], []), employee, 'products', 'create'), forbidden);
    assert.equal(await allowsOperation(noDatabase, employee, 'moves', 'correct'), false);
});

test('Financial fields are removed for roles other than Master', () => {
    for (const unitPrice of ['0', '319', null]) {
        const product = { id: 'item', quantity: '0.25', unitPrice, referenceUnitPrice: '300',
            effectiveUnitPrice: '400', correctedUnitPrice: '400' };
        assert.deepEqual(visiblePrice(master, product), product);
        for (const actor of [admin, employee]) {
            assert.deepEqual(visiblePrice(actor, product), { id: 'item', quantity: '0.25' });
        }
        assert.equal(product.unitPrice, unitPrice);
    }
});
