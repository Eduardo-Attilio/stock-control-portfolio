import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { credentialRestrictionMs } from '../src/services/request-limits.ts';
import { once } from 'node:events';
import bcrypt from 'bcrypt';
import express from 'express';
import postgres from 'postgres';
import { applyTestRuntimeGrants, fixtureConnectionOptions, requireEmptyTestDatabase, runtimeDatabaseUrl, testDatabaseUrl } from './support/test-database.mjs';

const variable = 'STAGE3_TEST_DATABASE_URL';
const url = testDatabaseUrl(process.env[variable], variable, 'stock_control_stage3_test');
const sql = postgres(url.href, fixtureConnectionOptions);
const password = () => randomBytes(24).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const email = label => label + '@example.test';
const general = '00000000-0000-4000-8000-000000000001';
let server, base, requests = 0;
const secrets = new Set();
const memo = value => { secrets.add(value); return value; };

async function request(method, path, token, body, status = 200, includeTotal = false) {
    const response = await fetch(base + '/api' + path, {
        method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json();
    assert.equal(response.status, status, method + ' ' + path + ' expected ' + status + ', got ' + response.status);
    const serialized = JSON.stringify(json);
    assert.ok(!/"(?:password|tokenHash|codeHash|currentPassword|newPassword)"\s*:/.test(serialized), 'Private response field');
    if (!['/auth/login', '/auth/activate'].includes(path)) {
        assert.ok(!/"token"\s*:/.test(serialized), 'Session token outside issuance');
    }
    if (!(method === 'POST' && (path === '/users' || path.endsWith('/reset-code')))) {
        assert.ok(!/"code"\s*:\s*"/.test(serialized), 'Code outside issuance');
    }
    if (json.data?.token) memo(json.data.token);
    if (json.data?.activation?.code) memo(json.data.activation.code);
    if (typeof json.data?.code === 'string') memo(json.data.code);
    requests++;
    if (status >= 400) assert.equal(json.total, undefined);
    return includeTotal ? json : json.data;
}

async function race(path, body, token) {
    const run = () => fetch(base + '/api' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
        body: JSON.stringify(body),
    });
    const responses = await Promise.all([run(), run()]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 401], path);
    const winner = responses.find(r => r.ok);
    requests += 2;
    return (await winner.json()).data;
}

async function activate(label, code) {
    const address = email(label);
    const [accountCode] = await sql.unsafe('select code from users where email = $1', [address]);
    const userCode = String(accountCode.code).padStart(6, '0');
    const pending = await race('/auth/activate', { userCode, code });
    const token = memo(pending.token);
    assert.equal(pending.mustChangePassword, true);
    assert.deepEqual(Object.keys(await request('GET', '/auth/me', token)).sort(), ['id', 'mustChangePassword']);
    for (const path of ['/users', '/sectors', '/categories']) await request('GET', path, token, undefined, 403);
    await request('PATCH', '/auth/me', token, { name: 'Denied' }, 403);
    await request('POST', '/auth/activate/password', token, { newPassword: code }, 400);
    await request('POST', '/auth/activate/password', token, { newPassword: 'á'.repeat(37) }, 400);
    const personal = memo(password());
    const done = await race('/auth/activate/password', { newPassword: personal }, token);
    assert.deepEqual(done, { mustChangePassword: false });
    const [account] = await sql`select id, must_change_password from users where email=${address}`;
    assert.equal(account.must_change_password, false);
    const [live] = await sql`select count(*)::int as count from user_sessions where user_id=${account.id} and revoked_at is null`;
    assert.equal(live.count, 0);
    await request('GET', '/auth/me', token, undefined, 401);
    await request('POST', '/auth/activate', null, { userCode, code }, 401);
    const signedIn = await request('POST', '/auth/login', null, { userCode, password: personal });
    assert.equal(signedIn.mustChangePassword, false);
    return { token: signedIn.token, password: personal };
}

await test('Accounts preserve role, sector, activation and session rules', async t => {
    t.after(async () => {
        try {
            if (server) await new Promise(resolve => server.close(resolve));
        } finally {
            await sql.end({ timeout: 5 });
        }
    });

    await requireEmptyTestDatabase(sql, url);
    process.env.DATABASE_URL = runtimeDatabaseUrl(url);
    const temp = await realpath(tmpdir());
    const avatars = await mkdtemp(join(temp, 'stock-account-avatars-'));
    process.env.NODE_ENV = 'test';
    process.env.STOCK_TEST_AVATAR_DIRECTORY = avatars;
    t.after(async () => {
        const resolved = await realpath(avatars);
        assert.equal(resolved, avatars);
        assert.equal(dirname(resolved), temp);
        await rm(resolved, { recursive: true });
    });
    const { db } = await import('../src/db/connection.ts');
    t.after(() => db.$client.end({ timeout: 5 }));
    const { provisionMaster } = await import('../src/db/provision-master.ts');
    const { default: routes } = await import('../src/routes/index.ts');
    const { globalErrorHandler } = await import('../src/middlewares/error.middleware.ts');

    const migrate = async name => {
        const source = await readFile(new URL('../drizzle/' + name + '.sql', import.meta.url), 'utf8');
        await sql.begin(async tx => {
            for (const statement of source.split('--> statement-breakpoint')) await tx.unsafe(statement);
        });
    };
    await migrate('0000_optimal_carnage');
    await migrate('0001_access_model');
    const legacyPassword = memo(password());
    const legacyToken = memo(randomBytes(32).toString('hex'));
    const hash = await bcrypt.hash(legacyPassword, 10);
    const [legacy] = await sql`insert into users(name,email,password,token) values ('Legacy',${email('legacy')},${hash},${legacyToken}) returning id`;
    await migrate('0002_account_transition');
    const [transition] = await sql`select password,token,must_change_password from users where id=${legacy.id}`;
    assert.ok(transition.password === hash && transition.token === null && !transition.must_change_password);
    await migrate('0003_operational_integrity');
    await migrate('0004_optional_unit_prices');
    await migrate('0005_sector_ownership_and_move_links');
    await migrate('0006_administrator_permissions');
    await migrate('0007_movement_valuation_and_hierarchy');
    await migrate('0008_catalog_name_uniqueness');
    await migrate('0009_catalog_lifecycle_and_user_codes');
    await migrate('0010_direct_employee_grants');
    await migrate('0011_catalog_corrections');
    const previousLinks = await sql`select id, sector_id from users order by id`;
    await migrate('0012_explicit_employee_sector');
    assert.deepEqual(await sql`select id, sector_id from users order by id`, previousLinks);
    assert.equal(previousLinks.find(row => row.id === legacy.id).sector_id, general);
    await applyTestRuntimeGrants(sql);
    const app = express();
    app.use(express.json());
    app.use('/api', routes);
    app.use(globalErrorHandler);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port;

    const masters = await Promise.allSettled(['master','other'].map(label => provisionMaster('Master', email(label))));
    assert.equal(masters.filter(r => r.status === 'fulfilled').length, 1);
    const [master] = await sql`select id,email,code from users where role='master'`;
    const label = master.email.split('@')[0];
    const first = masters.find(r => r.status === 'fulfilled').value;
    const fresh = await provisionMaster('Master', master.email);
    await request('POST', '/auth/activate', null, { userCode: String(master.code), code: first.code }, 401);
    const m = await activate(label, fresh.code);
    await assert.rejects(() => provisionMaster('Master', master.email));
    const me = await request('GET', '/auth/me', m.token);
    await request('GET', '/users?limit=101', m.token, undefined, 400);
    assert.ok(me.isAdmin && me.role === 'master' && me.email === master.email);
    await request('GET', '/users', legacyToken, undefined, 401);
    await request('GET', '/users', null, undefined, 401);
    const [legacyCode] = await sql.unsafe('select code from users where id = $1', [legacy.id]);
    const employeeToken = (await request('POST','/auth/login',null,{ userCode: String(legacyCode.code), password: legacyPassword })).token;
    await request('GET', '/users', employeeToken, undefined, 403);
    await request('GET', '/sectors', employeeToken, undefined, 403);
    await request('PATCH', '/auth/me', employeeToken, { role: 'admin' }, 400);
    await request('PATCH', '/auth/me', employeeToken, { name: 'Owner' }, 403);
    const sector = await request('POST','/sectors',m.token,{ name: 'Receiving' },201);
    const extra = await request('POST','/sectors',m.token,{ name: 'Temporary' },201);
    await request('PUT','/sectors/'+extra.id,m.token,{ name:'Auxiliary' });
    await request('DELETE','/sectors/'+extra.id,m.token);
    await request('POST','/sectors/'+extra.id+'/reactivate',m.token);
    const create = (role, label, token, sectorId, status = 201) => request('POST','/users',token,{
        name: label, email: email(label), role, sectorId,
        ...(role === 'admin' && { sectorIds: [label === 'peer' ? extra.id : general],
            permissions: [{ resource: 'products', operation: 'read' }] }),
    },status);
    const admin = await create('admin','admin',m.token);
    const otherAdmin = await create('admin','peer',m.token);
    const a = await activate('admin', admin.activation.code);
    const employee = await create('user','employee',m.token,sector.id);
    await request('POST', '/users', m.token, {
        name: 'Different Name', email: email('employee'), sectorId: sector.id,
    }, 409);
    const e = await activate('employee',employee.activation.code);
    const u = id => '/users/' + id;
    await create('admin','invalid',a.token,undefined,403);
    await create('user','outside',a.token,sector.id,403);
    await request('POST','/users',m.token,{ name:'Invalid', email:email('invalid'), password:password() },400);
    await request('POST','/users',m.token,{ name:'Invalid', email:email('invalid'), role:'master' },400);
    for (const id of [master.id, admin.id, otherAdmin.id]) {
        const status = id === admin.id ? 403 : 404;
        await request('DELETE',u(id),a.token,undefined,status);
        await request('POST',u(id)+'/reactivate',a.token,undefined,status);
        await request('POST',u(id)+'/reset-code',a.token,undefined,status);
    }
    await request('PUT',u(otherAdmin.id),a.token,{ name:'Denied' },404);
    const upload = new FormData();
    upload.set('avatar', new Blob(['synthetic'], { type:'text/plain' }), 'test.txt');
    const deniedUpload = await fetch(base + '/api' + u(otherAdmin.id), {
        method: 'PUT', headers: { Authorization: 'Bearer ' + a.token }, body: upload,
    });
    assert.equal(deniedUpload.status,404, 'Authorization must run before the multipart filter');
    requests++;
    const badPhoto = new FormData();
    badPhoto.set('name', 'Legacy');
    badPhoto.set('avatar', new Blob(['synthetic invalid image'], { type:'image/png' }), 'test.png');
    const rejectedPhoto = await fetch(base + '/api/auth/me', {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + employeeToken }, body: badPhoto,
    });
    requests++;
    assert.equal(rejectedPhoto.status,400);
    assert.equal((await rejectedPhoto.json()).error,'Invalid avatar image');
    assert.equal((await request('GET','/auth/me',employeeToken)).name,'Legacy');
    await request('PATCH','/auth/me',employeeToken,{ email:master.email, currentPassword:legacyPassword },409);
    assert.equal((await request('GET','/auth/me',employeeToken)).email,email('legacy'));
    await t.test('Self profile updates protect avatars and keep email changes atomic', async () => {
        const filename = 'synthetic.png';
        const png = await sharp({ create: { width: 100, height: 80, channels: 3, background: '#336699' } }).png().toBuffer();
        const avatarPath = '/api/auth/avatars/' + legacy.id;
        const avatar = token => fetch(base + avatarPath, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
        const upload = (token, fields) => {
            const form = new FormData();
            form.set('avatar', new Blob([png], { type: 'image/png' }), filename);
            for (const [name, value] of Object.entries(fields)) form.set(name, value);
            return fetch(base + '/api/auth/me', { method: 'PATCH', headers: { Authorization: 'Bearer ' + token }, body: form });
        };
        const changed = email('legacy-corrected');
        await request('PATCH', '/auth/me', employeeToken, { email: changed }, 400);
        const rejected = await upload(employeeToken, { email: changed, currentPassword: password() });
        assert.equal(rejected.status, 401);
        assert.deepEqual(await readdir(avatars), []);
        assert.equal((await request('GET', '/auth/me', employeeToken)).email, email('legacy'));

        const rejectUpload = async (form, status) => {
            const response = await fetch(base + '/api/auth/me', {
                method: 'PATCH', headers: { Authorization: 'Bearer ' + employeeToken }, body: form,
            });
            assert.equal(response.status, status);
            await response.text();
        };
        const oversized = new FormData();
        oversized.set('avatar', new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' }), filename);
        await rejectUpload(oversized, 413);
        const tooManyFields = new FormData();
        ['one', 'two', 'three', 'four'].forEach(name => tooManyFields.set(name, 'synthetic'));
        await rejectUpload(tooManyFields, 400);
        assert.deepEqual(await readdir(avatars), []);
        const saved = await upload(employeeToken, { email: email('legacy') });
        assert.equal(saved.status, 200);
        assert.equal((await saved.json()).data.avatar, '/avatars/' + legacy.id);
        assert.equal((await avatar()).status, 401);
        assert.equal((await avatar(e.token)).status, 404);
        assert.equal((await avatar(a.token)).status, 200);
        const own = await avatar(employeeToken);
        assert.equal(own.status, 200);
        assert.equal(own.headers.get('cache-control'), 'private, no-store');
        const dimensions = await sharp(Buffer.from(await own.arrayBuffer())).metadata();
        assert.deepEqual([dimensions.width, dimensions.height], [50, 50]);

        const modified = await upload(employeeToken, { email: changed, currentPassword: legacyPassword });
        assert.equal(modified.status, 200);
        const updatedProfile = (await modified.json()).data;
        assert.deepEqual([updatedProfile.id, updatedProfile.code, updatedProfile.email],
            [legacy.id, legacyCode.code, changed]);
        assert.equal((await request('GET', '/auth/me', employeeToken)).email, changed);
        assert.equal((await readdir(avatars)).length, 1);
        assert.equal((await avatar(employeeToken)).status, 200);
        const signedIn = await request('POST', '/auth/login', null,
            { userCode: String(legacyCode.code), password: legacyPassword });
        assert.equal(signedIn.email, changed);
        assert.equal((await avatar(signedIn.token)).status, 200);
        await request('PATCH', '/auth/me', signedIn.token, { removeAvatar: true });
        assert.equal((await avatar(signedIn.token)).status, 404);
        assert.deepEqual(await readdir(avatars), []);
        await request('PUT', u(master.id), m.token, { email: email('master-other') }, 400);
    });

    await t.test('The login limit applies to equivalent IDs and preserves the public credential error', async () => {
        const unknownCode = '1234567890';
        const headers = { 'Content-Type': 'application/json' };
        const login = body => fetch(base + '/api/auth/login', { method: 'POST', headers, body: JSON.stringify(body) });
        const alias = await login({ email: master.email, password: password() });
        assert.equal(alias.status, 401);
        const genericError = await alias.json();
        for (let attempt = 0; attempt < 5; attempt++) {
            const response = await login({ userCode: '0'.repeat(attempt) + unknownCode, password: password() });
            assert.equal(response.status, 401);
            assert.deepEqual(await response.json(), genericError);
        }
        const limited = await login({ userCode: unknownCode, password: password() });
        assert.equal(limited.status, 429);
        const retryAfter = Number(limited.headers.get('retry-after'));
        assert.ok(retryAfter >= credentialRestrictionMs / 1000 - 1 && retryAfter <= credentialRestrictionMs / 1000);
    });
    await request('PUT',u(master.id),a.token,{ name:'Denied' },404);
    await request('PUT',u(master.id)+'/role',m.token,{ role:'user' },403);
    await request('DELETE',u(master.id),m.token,undefined,403);
    await request('POST',u(master.id)+'/reset-code',m.token,undefined,403);
    await t.test('PostgreSQL rejects demotion and deactivation of the installation Master', async () => {
        await assert.rejects(sql`update users set role='admin' where id=${master.id}`, { code: '23514' });
        await assert.rejects(sql`update users set deleted_at=now() where id=${master.id}`, { code: '23514' });
        const [stored] = await sql`select role, deleted_at from users where id=${master.id}`;
        assert.deepEqual(stored, { role: 'master', deleted_at: null });
    });
    await request('PUT',u(admin.id)+'/sectors',a.token,{ sectorIds:[sector.id] },403);
    const assign = ids => request('PUT',u(admin.id)+'/sectors',m.token,{ sectorIds:ids });
    await assign([sector.id]);
    await request('PUT',u(admin.id)+'/sectors',m.token,{ sectorIds:[sector.id,general,'00000000-0000-4000-8000-000000000099'] },400);
    assert.deepEqual((await request('GET','/auth/me',a.token)).sectorIds,[sector.id]);
    await request('DELETE','/sectors/'+sector.id,m.token,undefined,409);
    await request('GET',u(legacy.id),a.token,undefined,404);
    const visiblePage = await request('GET', '/users?limit=1', a.token, undefined, 200, true);
    assert.equal(visiblePage.total, 1);
    assert.deepEqual(visiblePage.data.map(row => row.id), [employee.id]);
    assert.deepEqual(await request('GET', '/users?limit=1&offset=1', a.token, undefined, 200, true),
        { error: null, data: [], total: 1 });
    assert.deepEqual(await request('GET', '/users?role=master', a.token, undefined, 200, true),
        { error: null, data: [], total: 0 });
    await request('PUT',u(employee.id),a.token,{ name:'Managed' },403);
    const owned = await create('user','owned',a.token,sector.id);
    await request('PUT',u(employee.id)+'/role',a.token,{ role:'admin' },403);
    await request('PUT',u(employee.id)+'/sector',a.token,{ sectorId:general },403);
    await request('PUT',u(legacy.id)+'/sector',a.token,{ sectorId:sector.id },404);
    const permission = { resource:'products', operation:'read' };

    await t.test('Account preflight checks scope, email and grants without allocating an identity or credentials', async () => {
        const snapshot = async () => {
            const [state] = await sql`select
                (select count(*) from users) as users, (select count(*) from audit_events) as audit,
                (select count(*) from user_sessions) as sessions, (select count(*) from password_reset_codes) as codes,
                (select count(*) from user_permissions) as grants, (select count(*) from admin_sectors) as assignments,
                (select last_value from users_code_seq) as last_code, (select is_called from users_code_seq) as sequence_used`;
            return state;
        };
        const before = await snapshot();
        const input = { name: 'employee', email: email('preflight'), sectorId: sector.id, permissions: [permission] };
        const validate = (token, body, status) => request('POST', '/users/validate', token, body, status);
        await validate(null, input, 401);
        await validate(e.token, input, 403);
        await validate(a.token, { ...input, sectorId: extra.id }, 403);
        await validate(a.token, { ...input, role: 'admin', sectorId: undefined, sectorIds: [extra.id] }, 403);
        await validate(m.token, { ...input, role: 'admin', sectorId: undefined, sectorIds: [extra.id] }, 409);
        await validate(m.token, { ...input, role: 'admin', sectorId: undefined, sectorIds: [] }, 400);
        await validate(m.token, { ...input, sectorId: '00000000-0000-4000-8000-000000000099' }, 400);
        await validate(a.token, { ...input, email: 'invalid' }, 400);
        await validate(a.token, { ...input, email: email('employee') }, 409);
        await validate(a.token, { ...input, email: email('Employee') });
        await validate(a.token, { ...input, permissions: [{ resource: 'moves', operation: 'adjust' }] }, 400);
        await validate(a.token, { ...input, permissions: [{ resource: 'products', operation: 'create' }] }, 403);
        assert.equal(await validate(a.token, input), null);
        assert.equal(await validate(m.token, input), null);
        assert.deepEqual(await snapshot(), before);

        await assign([general]);
        await request('POST', '/users', a.token, input, 403);
        assert.equal((await snapshot()).last_code, before.last_code);
        await assign([sector.id]);
        const homonym = await request('POST', '/users', m.token, input, 201);
        assert.equal(homonym.name, employee.name);
        assert.equal(BigInt(homonym.code), BigInt(before.last_code) + 1n);
        await request('POST', '/users', a.token, input, 409);
        const [stored] = await sql`select count(*)::int as count from users where email=${input.email}`;
        assert.equal(stored.count, 1);
    });

    const withInitialPermission = await request('POST','/users',a.token,{
        name:'Initial access',email:email('initial'),sectorId:sector.id,permissions:[permission],
    },201);
    assert.deepEqual((await request('GET',u(withInitialPermission.id),a.token)).permissions,[permission]);
    await request('POST','/users',a.token,{
        name:'Invalid permission',email:email('invalid-permission'),sectorId:sector.id,
        permissions:[{ resource:'dashboard', operation:'create' }],
    },400);
    assert.equal((await sql`select count(*)::int as count from users where email=${email('invalid-permission')}`)[0].count,0);
    const permissions = list => request('PUT',u(employee.id)+'/permissions',a.token,{ permissions:list });
    await permissions([permission]);
    assert.deepEqual((await request('GET',u(employee.id),a.token)).permissions,[permission]);
    assert.deepEqual((await request('GET','/auth/me',e.token)).permissions,[permission]);
    await permissions([]);
    assert.deepEqual((await request('GET','/auth/me',e.token)).permissions,[]);
    await assign([general,sector.id]);
    await request('PUT',u(employee.id)+'/sector',a.token,{ sectorId:general });
    await assign([sector.id]);
    await request('GET',u(employee.id),a.token,undefined,404);
    await request('POST',u(employee.id)+'/reset-code',a.token,undefined,404);
    await assign([general,sector.id]);
    const issue = () => request('POST',u(employee.id)+'/reset-code',a.token,undefined,201);
    const expired = await issue();
    await sql`update password_reset_codes set created_at=now()-interval '16 minutes', expires_at=now()-interval '1 minute' where code_hash=${digest(expired.code)}`;
    const nextPassword = memo(password());
    const reset = code => ({ userCode:String(employee.code), code, newPassword:nextPassword });
    await request('POST','/auth/reset-password',null,reset(expired.code),401);
    const stale = await issue();
    const current = await issue();
    await request('POST','/auth/reset-password',null,reset(stale.code),401);
    await race('/auth/reset-password',reset(current.code));
    await request('GET','/auth/me',e.token,undefined,401);
    await request('POST','/auth/login',null,{userCode:String(employee.code),password:e.password},401);
    const signIn = () => request('POST','/auth/login',null,{userCode:String(employee.code),password:nextPassword});
    const signedIn = await signIn();
    const replaced = await signIn();
    await request('GET','/auth/me',signedIn.token,undefined,401);
    await request('DELETE',u(employee.id),a.token);
    await request('GET','/auth/me',replaced.token,undefined,401);
    await request('POST',u(employee.id)+'/reactivate',a.token);
    await request('GET','/auth/me',replaced.token,undefined,401);
    const activeEmployee = await signIn();
    await request('DELETE',u(admin.id),m.token);
    await request('GET','/auth/me',a.token,undefined,401);
    assert.ok((await request('GET',u(owned.id),m.token)).mustChangePassword);
    await request('GET','/auth/me',activeEmployee.token);
    await request('POST',u(admin.id)+'/reactivate',m.token);
    assert.deepEqual((await request('GET',u(admin.id),m.token)).sectorIds,[]);
    const adminLogin = await request('POST','/auth/login',null,{ userCode:String(admin.code), password:a.password });
    assert.deepEqual(await request('GET','/users',adminLogin.token),[]);
    await request('PUT',u(employee.id)+'/role',m.token,{ role:'admin', sectorIds:[general] });
    await request('GET','/auth/me',activeEmployee.token,undefined,401);
    await request('PUT',u(employee.id)+'/role',m.token,{ role:'user',sectorId:general });
    const expiring = await signIn();
    await sql`update user_sessions set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where token_hash=${digest(expiring.token)}`;
    await request('GET','/auth/me',expiring.token,undefined,401);
    const final = await signIn();
    await request('POST','/auth/logout',final.token);
    await request('GET','/auth/me',final.token,undefined,401);
    await request('POST','/auth/change-password',m.token,{ currentPassword:password(),newPassword:password() },401);
    const masterPassword = memo(password());
    await request('POST','/auth/change-password',m.token,{ currentPassword:m.password,newPassword:masterPassword });
    await request('GET','/auth/me',m.token,undefined,401);
    const renewedMaster = await request('POST','/auth/login',null,{ userCode:String(master.code),password:masterPassword });

    await t.test('Account codes disambiguate homonyms and survive administrative reactivation', async () => {
        const requestHomonym = label => request('POST', '/users', renewedMaster.token, {
            name: 'Homonym', email: email(label), sectorId: general,
        }, 201);
        const [first, second] = await Promise.all([requestHomonym('first-homonym'), requestHomonym('second-homonym')]);
        assert.notEqual(first.id, second.id);
        assert.notEqual(first.code, second.code);
        assert.ok(first.code >= 10000 && second.code >= 10000);
        assert.equal(first.name, second.name);
        await request('PUT', u(first.id), renewedMaster.token, { code: 10000 }, 400);
        const masterBefore = await request('GET', '/auth/me', renewedMaster.token);
        await request('PATCH', '/auth/me', renewedMaster.token, { name: 'Corrected Master' });
        const masterAfter = await request('GET', '/auth/me', renewedMaster.token);
        assert.deepEqual([masterAfter.id, masterAfter.code, masterAfter.name], [masterBefore.id, masterBefore.code, 'Corrected Master']);
        await request('PUT', u(admin.id), renewedMaster.token, { name: 'Corrected Administrator' });
        await request('PUT', u(first.id), renewedMaster.token, { name: 'Corrected Employee' });
        assert.equal((await request('GET', '/auth/me', adminLogin.token)).name, 'Corrected Administrator');
        await request('PUT', u(first.id), renewedMaster.token, { name: 'Homonym' });
        await request('PUT', u(first.id), renewedMaster.token, { name: 'Homonym' });
        const corrections = await sql`select actor_id, corrections from audit_events where record_id=${first.id} and corrections is not null order by occurred_at`;
        assert.deepEqual([...corrections], [
            { actor_id: master.id, corrections: [{ field: 'name', before: 'Homonym', after: 'Corrected Employee' }] },
            { actor_id: master.id, corrections: [{ field: 'name', before: 'Corrected Employee', after: 'Homonym' }] },
        ]);
        await assert.rejects(sql`update users set code=default where id=${first.id}`, { code: '23514' });
        await assert.rejects(sql`update users set id=gen_random_uuid() where id=${first.id}`, { code: '23514' });
        await request('DELETE', u(first.id), renewedMaster.token);
        await request('PUT', u(first.id), renewedMaster.token, { name: 'Blocked while inactive', email: email('blocked') }, 409);
        const unsupported = await fetch(base + '/api' + u(first.id) + '/permanent', {
            method: 'DELETE', headers: { Authorization: 'Bearer ' + renewedMaster.token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirm: true }),
        });
        assert.equal(unsupported.status, 404);
        await unsupported.text();

        const filtered = async status => request('GET','/users?name=Homonym&status=' + status, renewedMaster.token);
        assert.deepEqual((await filtered('inactive')).map(({ id }) => id), [first.id]);
        assert.deepEqual((await filtered('active')).map(({ id, mustChangePassword }) => [id, mustChangePassword]), [[second.id, true]]);
        assert.equal((await filtered('all')).length, 2);
        await request('POST', u(first.id) + '/reactivate', renewedMaster.token);
        const reactivated = await request('GET', u(first.id), renewedMaster.token);
        assert.equal(reactivated.code, first.code);
        assert.equal(reactivated.mustChangePassword, true);
        await request('POST', '/auth/activate', null, { userCode: String(first.code), code: first.activation.code }, 401);
        await request('PUT', u(first.id), renewedMaster.token, { name: first.name, email: email('updated-homonym') });
        assert.equal((await request('GET', u(first.id), renewedMaster.token)).email, email('updated-homonym'));
    });

    await t.test('Sector names and permanent removal respect current and historical references', async () => {
        const token = renewedMaster.token;
        const createSector = name => request('POST', '/sectors', token, { name }, 201);
        const unused = await createSector('Unused sector');
        const unusedPath = '/sectors/' + unused.id;
        await request('DELETE', unusedPath + '/permanent', token, { confirm: true }, 409);
        await request('DELETE', unusedPath, token);
        await request('PUT', unusedPath, token, { name: 'Rejected while inactive' }, 409);
        assert.ok((await request('GET', '/sectors?status=inactive', token)).some(row => row.id === unused.id));
        assert.ok(!(await request('GET', '/sectors?status=active', token)).some(row => row.id === unused.id));
        assert.ok((await request('GET', '/sectors?status=all', token)).some(row => row.id === unused.id));
        await request('DELETE', unusedPath + '/permanent', token, {}, 400);
        await request('DELETE', unusedPath + '/permanent', adminLogin.token, { confirm: true }, 403);
        await request('DELETE', unusedPath + '/permanent', token, { confirm: true });
        assert.notEqual((await createSector(unused.name)).id, unused.id);

        const previous = await createSector('Previous sector');
        const member = await request('POST', '/users', token, { name: 'Transferred', email: email('transferred'), sectorId: previous.id }, 201);
        const previousPath = '/sectors/' + previous.id;
        await request('PUT', previousPath, token, { name: 'Renamed while linked' });
        await request('PUT', u(member.id) + '/sector', token, { sectorId: general });
        await request('DELETE', previousPath, token);
        await request('DELETE', previousPath + '/permanent', token, { confirm: true }, 409);
        assert.equal((await request('POST', previousPath + '/reactivate', token)).id, previous.id);
        await request('PUT', previousPath, token, { name: 'Renamed after transfer' });
        const generalPath = '/sectors/' + general;
        await request('PUT', generalPath, adminLogin.token, { name: 'Denied rename' }, 403);
        const renamed = await request('PUT', generalPath, token, { name: 'Renamed General' });
        assert.equal(renamed.name, 'Renamed General');
        assert.equal((await request('GET', u(member.id), token)).sectorId, general);
        await request('DELETE', generalPath, token, undefined, 409);
        await request('DELETE', generalPath + '/permanent', token, { confirm: true }, 409);
        const [renameEvent] = await sql`select corrections from audit_events where resource='sectors'
            and record_id=${general} and operation='update'`;
        assert.deepEqual(renameEvent.corrections, [{ field: 'name', before: 'Geral', after: 'Renamed General' }]);

        const [event] = await sql`select resource, record_id, record_name from audit_events where operation='purge' and record_id=${unused.id}`;
        assert.deepEqual(event, { resource: 'sectors', record_id: unused.id, record_name: unused.name });
    });
    const events = await sql`select * from audit_events`;
    for (const resource of ['users','admin_sectors','user_permissions','password_reset_codes','sectors']) {
        assert.ok(events.some(e=>e.resource===resource && e.actor_id && e.record_id && e.occurred_at), resource);
    }
    for (const op of ['grant','revoke']) {
        assert.ok(events.some(e=>e.record_id===employee.id && e.actor_id===admin.id && e.operation===op && e.permission_resource==='products'));
        assert.ok(events.some(e=>e.record_id===admin.id && e.actor_id===master.id && e.operation===op && e.sector_id===general));
    }
    const privateData = JSON.stringify([events, await sql`select * from user_sessions`,
        await sql`select * from password_reset_codes`, await sql`select password,token from users`]);
    for (const value of secrets) assert.ok(!privateData.includes(value), 'Raw credential persisted');
    console.log(`Passed: ${requests} HTTP responses, migration, bootstrap concurrency, storage and audit checks.`);
});
