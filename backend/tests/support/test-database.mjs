import assert from 'node:assert/strict';

export function testDatabaseUrl(value, variable, baseName) {
    const url = typeof value === 'string' ? URL.parse(value) : null;
    const validName = new RegExp(`^/${baseName}(?:_[0-9]+)?$`);
    assert.ok(url && ['postgres:', 'postgresql:'].includes(url.protocol) &&
        url.hostname === '127.0.0.1' && url.username && Number(url.port) > 0 &&
        validName.test(url.pathname) && !url.href.includes('?') && !url.href.includes('#'),
    `${variable} must identify a dedicated local test database (${baseName}) with an explicit user and port`);
    return url;
}

// A single fixture connection retains the advisory lock until the suite ends.
export const fixtureConnectionOptions = {
    max: 1,
    idle_timeout: 0,
    max_lifetime: 0,
    connect_timeout: 5,
    onnotice: () => {},
};

export async function requireEmptyTestDatabase(sql, url) {
    const [state] = await sql`select current_database() as name,
        current_schema() as schema,
        shobj_description(oid, 'pg_database') as marker,
        pg_try_advisory_lock(1937010539, 1) as locked
        from pg_database where datname = current_database()`;
    assert.ok('/' + state.name === url.pathname && state.schema === 'public',
        'Connected database or default schema does not match the integration target');
    assert.ok(state.marker === 'stock-control-integration-test', 'Test database requires the integration marker');
    assert.ok(state.locked, 'Test database is in use by another integration suite');

    const [contents] = await sql`select
        exists (select from pg_namespace where nspname not in ('public', 'information_schema')
            and nspname not like 'pg\\_%') as other_schema,
        exists (select from pg_class where relnamespace = 'public'::regnamespace)
            or exists (select from pg_depend where refclassid = 'pg_namespace'::regclass
            and refobjid = 'public'::regnamespace)
            or exists (select from pg_extension where extname <> 'plpgsql')
            or exists (select from pg_largeobject_metadata) as user_objects`;
    assert.ok(!contents.other_schema && !contents.user_objects, 'Test requires an empty database');
}

// When requested, keep synthetic fixtures on their owner connection and run the API with its restricted role.
export async function applyTestRuntimeGrants(sql) {
    if (!process.env.STOCK_TEST_RUNTIME_PASSWORD) return;
    const { grantRuntime } = await import('../../tools/setup-database.mjs');
    await sql.unsafe('create schema if not exists drizzle');
    await grantRuntime(sql);
}

export function runtimeDatabaseUrl(url) {
    const password = process.env.STOCK_TEST_RUNTIME_PASSWORD;
    if (!password) return url.href;
    const runtime = new URL(url);
    runtime.username = 'stock_runtime';
    runtime.password = encodeURIComponent(password);
    return runtime.href;
}
