import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { AppError } from '../../src/utils/apperror.ts';
import { RequestBudget } from '../../src/services/request-limits.ts';
import { credentialOrigin } from '../../src/services/auth-origin.ts';

const denied = async () => { throw new AppError('Invalid credentials', 401); };
const succeeded = async () => 'ok';
const isFailure = error => error.statusCode === 401;

test('The fifth credential failure starts a fixed 15-minute restriction', async () => {
    let time = 0;
    const window = 900_000;
    const budget = new RequestBudget(window, 5, () => time);
    const attempt = (action, key = '10000/client') => budget.attempt(key, action, isFailure);
    for (let count = 0; count < 5; count++) {
        time += 1000;
        await assert.rejects(attempt(denied), { statusCode: 401 });
    }
    await assert.rejects(attempt(succeeded), { statusCode: 429, retryAfter: 900 });
    assert.equal(await attempt(succeeded, '10000/other-client'), 'ok');
    time += window - 1;
    await assert.rejects(attempt(succeeded), { statusCode: 429, retryAfter: 1 });
    time++;
    assert.equal(await attempt(succeeded), 'ok');
    await assert.rejects(attempt(denied), { statusCode: 401 });
    assert.equal(await attempt(succeeded), 'ok');
    for (let count = 0; count < 4; count++) await assert.rejects(attempt(denied), { statusCode: 401 });
    assert.equal(await attempt(succeeded), 'ok');
});

test('Credential budgets reserve concurrent attempts and reclaim expired entries', async () => {
    let time = 0;
    const budget = new RequestBudget(2000, 1, () => time, 1);
    const entry = Promise.withResolvers();
    const pending = budget.attempt('first', () => entry.promise, isFailure);
    await assert.rejects(budget.attempt('first', succeeded, isFailure), { statusCode: 429 });
    assert.throws(() => budget.charge('second'), { statusCode: 429 });
    entry.resolve('ok');
    await pending;
    time += 2000;
    assert.doesNotThrow(() => budget.charge('second'));
});

test('Credential origin uses the socket unless the frontend signs a recent client address', () => {
    const clock = 1_796_700_000_000;
    const key = 'a'.repeat(64);
    const metadata = clock + ';192.0.2.10';
    const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(metadata).digest('hex');
    const signed = metadata + ';' + signature;
    assert.equal(credentialOrigin('::ffff:127.0.0.1', signed, key, clock), '192.0.2.10');
    assert.equal(credentialOrigin('::ffff:127.0.0.1', signed, key, clock + 30_001), '127.0.0.1');
    assert.equal(credentialOrigin('127.0.0.1', '192.0.2.10', key, clock), '127.0.0.1');
});
