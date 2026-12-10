import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { z } from 'zod';
import { globalErrorHandler } from '../../src/middlewares/error.middleware.ts';
import { AppError } from '../../src/utils/apperror.ts';

test('Express preserves public errors and keeps internal diagnostics out of responses', async t => {
    const privateMarker = 'synthetic-sensitive-detail';
    const logs = t.mock.method(console, 'error', () => {});
    const app = express();
    app.use(express.json({ limit: 128 }));
    app.get('/business', () => { throw new AppError('Insufficient stock', 400); });
    app.get('/invalid', () => { z.string(privateMarker).parse(null); });
    app.get('/internal', () => {
        const cause = Object.assign(new Error(privateMarker), { name: 'PostgresError', code: '23514' });
        throw new Error(`SELECT ${privateMarker}`, { cause });
    });
    app.get('/typed-internal', () => { throw new AppError(privateMarker, 500); });
    app.post('/body', (_request, response) => response.json({ error: null, data: null }));
    app.use(globalErrorHandler);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = `http://127.0.0.1:${server.address().port}`;

    const cases = [
        ['/business', undefined, 400, 'Insufficient stock'],
        ['/invalid', undefined, 400, 'Invalid request fields'],
        ['/internal', undefined, 500, 'Internal server error'],
        ['/typed-internal', undefined, 500, 'Internal server error'],
        ['/body', `{ "${privateMarker}":`, 400, 'Invalid request fields'],
        ['/body', JSON.stringify(privateMarker.repeat(10)), 413, 'Request body is too large'],
    ];
    for (const [path, body, status, message] of cases) {
        const response = await fetch(url + path, body === undefined ? undefined : {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        });
        assert.equal(response.status, status);
        assert.deepEqual(await response.json(), { error: message, data: null });
    }
    assert.equal(logs.mock.callCount(), 2);
    assert.deepEqual(logs.mock.calls[0].arguments, [
        'Unhandled request error', { method: 'GET', route: '/internal', sqlState: '23514' },
    ]);
    assert.doesNotMatch(JSON.stringify(logs.mock.calls.map(call => call.arguments)), new RegExp(privateMarker));
});

test('A failure after headers were sent is logged without forwarding the original error', t => {
    const log = t.mock.method(console, 'error', () => {});
    const next = t.mock.fn();
    const original = new Error('synthetic-private-response-detail');
    globalErrorHandler(original, { method: 'GET', route: { path: '/stream' } }, { headersSent: true }, next);

    assert.deepEqual(log.mock.calls[0].arguments, [
        'Request failed after response headers were sent', { method: 'GET', route: '/stream' },
    ]);
    assert.equal(next.mock.calls.length, 1);
    assert.notEqual(next.mock.calls[0].arguments[0], original);
    assert.equal(next.mock.calls[0].arguments[0].message, 'Response interrupted');
});
