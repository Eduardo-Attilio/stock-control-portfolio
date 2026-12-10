import assert from 'node:assert/strict';
import test from 'node:test';
import { activationSchema, authLoginSchema, personalPasswordSchema } from '../../src/validators/auth.validator.ts';
import { createCategorySchema } from '../../src/validators/category.validator.ts';
import { dateRangeSchema } from '../../src/validators/date-range.validator.ts';
import { adjustmentSchema, correctionSchema, createMoveSchema, listMovesSchema, reversalSchema } from '../../src/validators/move.validator.ts';
import { createProductSchema, updateProductSchema } from '../../src/validators/product.validator.ts';
import { positiveQuantitySchema, quantitySchema } from '../../src/validators/quantity.validator.ts';
import { createUserSchema, permissionsSchema, roleSchema, sectorSchema, sectorTransferSchema } from '../../src/validators/user.validator.ts';

const id = '00000000-0000-4000-8000-000000000001';
const email = 'person@example.test';
const account = { name: 'Example Person', email };
const move = { productId: id, type: 'in', quantity: '0.30000000000000000001' };
const product = { name: ' Example item ', categoryId: id, unitType: 'kg' };

function expectInvalid(schema, values) {
    for (const value of values) {
        assert.equal(schema.safeParse(value).success, false, `Should reject ${JSON.stringify(value)}`);
    }
}

test('Catalog validators normalize whitespace without changing case, accents or punctuation', () => {
    const name = '\u00a0 Café\t\u2003da Serra! \u0085';
    for (const schema of [createProductSchema, updateProductSchema, createCategorySchema, sectorSchema]) {
        const input = schema === createProductSchema || schema === updateProductSchema ? { ...product, name } : { name };
        assert.equal(schema.parse(input).name, 'Café da Serra!');
        assert.equal(schema.safeParse({ ...input, name: '\u00a0\t\u2003' }).success, false);
    }
});

test('Quantity validation preserves decimal text and accepts zero for product stock', () => {
    assert.equal(quantitySchema.parse(0), '0');
    assert.equal(quantitySchema.parse(0.25), '0.25');
    assert.equal(quantitySchema.parse(move.quantity), move.quantity);
    assert.equal(quantitySchema.parse('9'.repeat(40)), '9'.repeat(40));
});

test('Quantity validation rejects negative, non-finite, malformed and oversized values', () => {
    expectInvalid(quantitySchema, [
        -1, '-0.1', NaN, Infinity, 'Infinity', true, null, ' 1', '1\n', '1,5',
        '9'.repeat(41), `0.${'9'.repeat(41)}`, '1e1000',
    ]);
});

test('Positive movement quantities reject zero even with a decimal or exponent', () => {
    expectInvalid(positiveQuantitySchema, [0, '0.000', '0e10']);
    assert.equal(positiveQuantitySchema.parse('1e-40'), '1e-40');
});

test('Normal movement input accepts a v4 request ID and excludes server-managed fields', () => {
    const receipt = { ...move, unitPrice: '192.125' };
    assert.deepEqual(createMoveSchema.parse({ ...receipt, requestId: id }), { ...receipt, requestId: id });
    assert.deepEqual(createMoveSchema.parse({ ...move, type: 'out' }), { ...move, type: 'out' });
    expectInvalid(createMoveSchema, [
        { ...receipt, requestId: '00000000-0000-7000-8000-000000000001' },
        { ...receipt, nature: 'normal' }, move, { ...receipt, type: 'out' }, { ...receipt, type: 'adjustment' },
    ]);
});

test('Adjustments trim justification and count Unicode code points at both limits', () => {
    assert.equal(adjustmentSchema.parse({ ...move, justification: '  123456789🧾  ' }).justification, '123456789🧾');
    const longest = '🧾'.repeat(1000);
    assert.equal(adjustmentSchema.parse({ ...move, justification: longest }).justification, longest);
    expectInvalid(adjustmentSchema, ['a'.repeat(9), '🧾'.repeat(1001), 'Long reason\0'].map(justification => ({
        ...move, justification,
    })));
});

test('Corrections require a version and at least one valid change', () => {
    const correction = { originalMoveId: id, correctedQuantity: move.quantity, justification: 'Verified count' };
    assert.equal(correctionSchema.parse({ ...correction, expectedCorrectionCount: 0 }).correctedQuantity, move.quantity);
    assert.equal(correctionSchema.parse({ ...correction, correctedQuantity: undefined,
        correctedUnitPrice: '82.001', expectedCorrectionCount: 0 }).correctedUnitPrice, '82.001');
    expectInvalid(correctionSchema, [
        correction, { ...correction, expectedCorrectionCount: -1 },
        { ...correction, expectedCorrectionCount: 0.5 }, { ...correction, expectedCorrectionCount: '0' },
        { ...correction, expectedCorrectionCount: 0, correctedQuantity: '0.0' },
        { ...correction, expectedCorrectionCount: 0, correctedQuantity: undefined },
    ]);
});

test('Reversal input takes its stock fields from the original movement', () => {
    const reversal = { originalMoveId: id, justification: 'Verified reversal' };
    assert.deepEqual(reversalSchema.parse(reversal), reversal);
    expectInvalid(reversalSchema, [{ ...reversal, quantity: '1' }, { ...reversal, productId: id }]);
});

test('Product creation defaults to zero stock and ignores a cost without an acquisition', () => {
    const expected = { ...product, name: 'Example item', unitPrice: undefined, quantity: '0', minimumQuantity: '0', maximumQuantity: '0' };
    assert.deepEqual(createProductSchema.parse(product), expected);
    assert.deepEqual(createProductSchema.parse({ ...product, unitPrice: '100' }), expected);
    assert.equal(createProductSchema.parse({ ...product, quantity: '0e4', unitPrice: '100' }).unitPrice, undefined);
    expectInvalid(createProductSchema, [{ ...product, quantity: '1' }]);
});

test('Product costs accept bounded decimal cents without rounding', () => {
    for (const unitPrice of [0, 2147483647, '100.1234', 1.25]) {
        assert.equal(createProductSchema.parse({ ...product, quantity: '1', unitPrice }).unitPrice, String(unitPrice));
    }
    expectInvalid(createProductSchema, [-1, '1.12345', '', null, 2147483648].map(unitPrice => ({ ...product, quantity: '1', unitPrice })));
});

test('Product updates preserve omitted fields and reject direct stock edits', () => {
    assert.deepEqual(updateProductSchema.parse({ minimumQuantity: '0' }), { minimumQuantity: '0' });
    expectInvalid(updateProductSchema, [{}, { name: 'Updated', quantity: '1' }, { unitPrice: '100' }]);
});

test('Date filters accept same-day, cross-year and independently omitted limits', () => {
    for (const range of [{}, { startDate: '2024-02-29' }, { endDate: '2026-01-01' },
        { startDate: '2025-12-31', endDate: '2025-12-31' }, { startDate: '2025-12-31', endDate: '2026-01-01' }]) {
        assert.deepEqual(dateRangeSchema.parse(range), range);
    }
});

test('Date filters reject year zero, invalid calendar days, timestamps and reversed ranges', () => {
    expectInvalid(dateRangeSchema, [
        { startDate: '0000-01-01' }, { endDate: '2025-02-29' }, { startDate: '2025-04-31' },
        { startDate: '2026-01-01T00:00:00Z' }, { endDate: ['2026-01-01'] },
        { startDate: '2026-01-01', endDate: '2025-12-31' },
    ]);
});

test('Movement listing validates period ordering together with pagination', () => {
    assert.deepEqual(listMovesSchema.parse({ startDate: '2024-02-29', limit: '2' }), {
        startDate: '2024-02-29', offset: 0, limit: 2,
    });
    expectInvalid(listMovesSchema, [{ offset: '-1' }, { limit: '0' }, { limit: '101' }, { startDate: '2026-01-01', endDate: '2025-12-31' }]);
});

test('Personal password validation counts UTF-8 bytes at the bcrypt boundary', () => {
    const password = 'á'.repeat(36);
    assert.equal(personalPasswordSchema.parse({ newPassword: password }).newPassword, password);
    expectInvalid(personalPasswordSchema, [{ newPassword: password + 'a' }, { newPassword: '1234567' }]);
});

test('Public credential flows normalize decimal user IDs and require canonical activation codes', () => {
    const code = 'a1'.repeat(32);
    const userCode = '010000';
    assert.deepEqual(activationSchema.parse({ userCode, code }), { userCode: 10000, code });
    expectInvalid(activationSchema, [
        { userCode, code: code.toUpperCase() }, { userCode, code: code.slice(1) }, { userCode, code, password: 'example' },
    ]);
    const password = 'example';
    for (const spelling of ['010000', '10000', '00010000']) {
        assert.equal(authLoginSchema.parse({ userCode: spelling, password }).userCode, 10000);
    }
    assert.equal(authLoginSchema.parse({ userCode: '2147483647', password }).userCode, 2147483647);
    expectInvalid(authLoginSchema, [
        { email, password }, { userCode, password: '' }, { userCode, password, role: 'master' },
        ...['9999', '2147483648', '-10000', '1e4', '10000.0', ' 10000', 10000]
            .map(userCode => ({ userCode, password })),
    ]);
});

test('Managed accounts default to employee and never accept Master as input', () => {
    assert.deepEqual(createUserSchema.parse(account), { ...account, role: 'user' });
    expectInvalid(createUserSchema, [{ ...account, role: 'master' }, { ...account, isAdmin: true }]);
    expectInvalid(roleSchema, [{ role: 'master' }]);
});

test('Permission validation enforces the operations supported by each resource', () => {
    const allowed = [{ resource: 'moves', operation: 'correct' }, { resource: 'dashboard', operation: 'read' }];
    assert.deepEqual(permissionsSchema.parse({ permissions: allowed }), { permissions: allowed });
    expectInvalid(permissionsSchema, [
        { resource: 'moves', operation: 'update' }, { resource: 'dashboard', operation: 'create' },
        { resource: 'products', operation: 'reverse' }, { resource: 'moves', operation: 'create' },
    ].map(permission => ({ permissions: [permission] })));
});

test('A sector owner transfer requires two different account IDs', () => {
    const toAdminId = '00000000-0000-4000-8000-000000000002';
    const transfer = { fromAdminId: id, toAdminId };
    assert.deepEqual(sectorTransferSchema.parse(transfer), transfer);
    expectInvalid(sectorTransferSchema, [{ ...transfer, toAdminId: id }]);
});
