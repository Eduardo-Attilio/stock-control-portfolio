import assert from 'node:assert/strict';
import test from 'node:test';
import { testDatabaseUrl } from '../support/test-database.mjs';

const prefix = 'postgresql://stock_test@127.0.0.1:55436/';
const base = 'stock_control_stage3_test';
const parse = value => testDatabaseUrl(value, 'STAGE3_TEST_DATABASE_URL', base);

test('Integration URLs identify an explicit loopback test database', () => {
    assert.equal(parse(prefix + base).pathname, '/' + base);
    assert.equal(parse(prefix + base + '_2').pathname, '/' + base + '_2');
});

test('Integration URLs reject unsafe or ambiguous targets without echoing input', () => {
    const placeholder = 'synthetic-secret';
    for (const url of [
        undefined, 'not-a-url-' + placeholder,
        prefix + 'stockcontrol_demo', prefix + base + '_other',
        prefix + base + '?host=external.example.test', prefix + base + '#',
        prefix.replace('127.0.0.1', 'localhost') + base,
        prefix.replace(':55436', '') + base,
        prefix.replace('stock_test@', '') + base,
        prefix.replace('postgresql:', 'https:') + base,
        `postgresql://test:${placeholder}@external.example.test:55436/${base}`,
    ]) {
        assert.throws(() => parse(url), error =>
            error.message.includes('STAGE3_TEST_DATABASE_URL') && !error.message.includes(placeholder));
    }
});
