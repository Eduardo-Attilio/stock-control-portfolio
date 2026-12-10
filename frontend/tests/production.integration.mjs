import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { formatAccountCode } from '../lib/account-code.ts';
import { sessionCookieOptions } from '../lib/session-cookie.ts';
import { formatCurrency, productCostLabel } from '../lib/utils.ts';
import { acquisitionCost, normalizeQuantity, stockQuantity } from '../schemas/product.ts';
import { productBrowser } from './support/product-browser.mjs';

const frontend = new URL('../', import.meta.url);
const nextCli = fileURLToPath(new URL('node_modules/next/dist/bin/next', frontend));
const buildOnlyUrl = 'http://127.0.0.1:1';
const privateMarker = 'synthetic-internal-diagnostic';

async function captureCounterEvidence(browser, file) {
    const directory = process.env.STOCK_TEST_COUNTER_ARTIFACT_DIR;
    if (!directory) return;
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(directory, file + '.png'), Buffer.from(data, 'base64'));
}

function actionForm(html, fields) {
    const form = new FormData();
    for (const [input] of html.matchAll(/<input[^>]+>/g)) {
        const name = input.match(/\bname="([^"]+)"/)?.[1];
        if (!name?.startsWith('$ACTION_')) continue;
        const value = input.match(/\bvalue="([^"]*)"/)?.[1] ?? '';
        form.append(name, value.replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
    }
    assert.ok([...form.keys()].some(name => name.startsWith('$ACTION_REF_')));
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return form;
}

async function submitLogin(url) {
    const page = await fetch(url + '/login', { signal: AbortSignal.timeout(15_000) });
    assert.equal(page.status, 200);
    const body = actionForm(await page.text(), { userCode: '010000', password: 'synthetic-test-password' });
    return fetch(url + '/login', { method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
}

function runNext(args, env, stdio) {
    const launcher = args[0] === 'start' ? [fileURLToPath(new URL('server.mjs', frontend)), ...args.slice(1)] : [nextCli, ...args];
    return spawn(process.execPath, launcher, {
        cwd: frontend,
        env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', AUTH_PROXY_KEY: 'a'.repeat(64), ...env },
        stdio,
        windowsHide: true,
    });
}

async function startUrl(process) {
    let output = '';
    for await (const chunk of process.stdout.iterator({ destroyOnReturn: false })) {
        output += chunk;
        const address = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (address && output.includes('Ready')) return address;
    }
    assert.fail('Next.js exited before becoming ready');
}

test('Cookie defaults follow the execution mode and reject invalid configuration', () => {
    const original = { NODE_ENV: process.env.NODE_ENV, SESSION_COOKIE_SECURE: process.env.SESSION_COOKIE_SECURE };
    try {
        delete process.env.SESSION_COOKIE_SECURE;
        process.env.NODE_ENV = 'development';
        assert.equal(sessionCookieOptions().secure, false);
        process.env.NODE_ENV = 'production';
        assert.equal(sessionCookieOptions().secure, true);
        for (const setting of ['', 'FALSE', '1', ' false ']) {
            process.env.SESSION_COOKIE_SECURE = setting;
            assert.throws(sessionCookieOptions, /must be true or false/);
        }
    } finally {
        for (const [key, value] of Object.entries(original)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
});

test('Account codes are padded to six digits and retain longer numbers', () => {
    assert.equal(formatAccountCode(10000), '010000');
    assert.equal(formatAccountCode(10001), '010001');
    assert.equal(formatAccountCode(1000000), '1000000');
});

test('Currency display rounds only the final exact value and distinguishes stock history', () => {
    const display = cents => formatCurrency(cents).replace(/\s/g, ' ');
    assert.equal(display('1234.5678912'), 'R$ 12,35');
    assert.equal(display('1234567.8912'), 'R$ 12.345,68');
    assert.equal(display('125000'), 'R$ 1.250,00');
    assert.equal(display('50'), 'R$ 0,50');
    assert.equal(productCostLabel({ quantity: '0', unitPrice: null, hasCostHistory: false }), '—');
    assert.match(productCostLabel({ quantity: '0', unitPrice: null, hasCostHistory: true }), /com histórico/);
    assert.match(productCostLabel({ quantity: '2', unitPrice: '0', hasCostHistory: true }), /0,00/);
});

test('Acquisition fields report specific errors and preserve decimal cents', () => {
    for (const [input, expected] of [
        ['', /Informe o custo unitário de aquisição/],
        ['-1', /não pode ser negativo/],
        ['1,1234567', /até seis casas decimais/],
        ['texto', /custo unitário válido/],
        ['21474836,48', /limite permitido/],
        ['100000000', /limite permitido/],
    ]) {
        const result = acquisitionCost.safeParse(input);
        assert.equal(result.success, false);
        assert.match(result.error.issues[0].message, expected);
    }
    assert.equal(acquisitionCost.parse('12,345678'), '1234.5678');
    assert.equal(acquisitionCost.parse('21474836,47'), '2147483647');
    assert.equal(acquisitionCost.parse('0'), '0');
});

test('Quantity normalization preserves draft input and decimal precision', () => {
    for (const draft of ['', '0,', '-1', 'text']) assert.equal(normalizeQuantity(draft), draft);
    assert.equal(stockQuantity.parse('0200'), '200');
    assert.equal(stockQuantity.parse('000'), '0');
    assert.equal(stockQuantity.parse('00,10000000000000000001'), '0.10000000000000000001');
    for (const invalid of ['', '-1', '1.2.3', '1.' + '1'.repeat(41)]) {
        assert.equal(stockQuantity.safeParse(invalid).success, false);
    }
});

test('The compiled frontend reads API and cookie settings at runtime', async t => {
    const build = runNext(['build'], {
        API_BASE_URL: buildOnlyUrl,
        SESSION_COOKIE_SECURE: 'false',
    }, 'inherit');
    const [buildExit] = await once(build, 'exit');
    assert.equal(buildExit, 0, 'Next.js build should succeed');

    const requests = [];
    let failNextProfile = false;
    let signedIn = false;
    let allowEntry = false;
    let revokeOnPost = false;
    let rejectCost = false;
    const categoryId = '49167cc2-5157-448f-b1d6-265751bb4ca9';
    const productId = '86744a04-c2f7-4ccc-9b45-a750beac133a';
    const productWrites = [];
    const otherCategoryId = '459a1d27-8416-4299-bf6e-91ad97baf194';
    const catalog = Array.from({ length: 13 }, (_, index) => ({
        id: `1a61fc91-aa02-4324-88e8-${String(index).padStart(12, '0')}`, categoryId,
        name: index === 12 ? 'Arroz Integral' : 'Arroz ' + String(index).padStart(2, '0'),
        quantity: index === 0 ? '0.001' : '0', unitType: 'kg', categoryName: 'Alimentos', deletedAt: null,
        hasMovementHistory: index === 0,
    }));
    catalog.push({ ...catalog[0], id: productId, categoryId: otherCategoryId, name: 'Arroz Externo', categoryName: 'Outros' });
    let catalogCanDeactivate = true;
    let mockRegistrationReject = false;
    const registrationWrites = [];
    const registrationChecks = [];
    const validationConflicts = {
        '/api/products/validate': 'Product name already registered',
        '/api/categories/validate': 'Category name already registered',
        '/api/sectors/validate': 'Sector name already registered',
        '/api/users/validate': 'Email already registered',
    };
    let managerEmail = 'manager@example.test';
    const managerId = '49167cc2-5157-448f-b1d6-265751bb4ca8';
    const mockSector = { id: otherCategoryId, name: 'Compras', deletedAt: null, adminId: null, employeePermissions: [] };
    const panelProducts = catalog.map((product, index) => ({ ...product, name: 'Produto ' + (index + 1),
        quantity: '2', minimumQuantity: '3', maximumQuantity: '10', unitPrice: '1200' }));
    const moveId = '47167cc2-5157-448f-b1d6-265751bb4ca8';
    let failStagnant = false;
    let showSectorGrid = false;
    const sectorGrid = ['Compras', 'Geral', 'Logística', 'Marketing', 'Qualidade', 'Suporte', 'Relacionamento com fornecedores']
        .map((name, index) => ({
            ...mockSector, name, id: catalog[index].id, hasHistory: index === 2, hasUsers: index === 0,
            deletedAt: index === 2 || index === 5 ? '2026-12-07T12:00:00Z' : null,
        }));
    const api = createServer(async (request, response) => {
        requests.push(`${request.method} ${request.url}`);
        if (request.method === 'POST' && Object.hasOwn(validationConflicts, request.url)) {
            const chunks = [];
            for await (const chunk of request) chunks.push(chunk);
            const body = JSON.parse(Buffer.concat(chunks));
            registrationChecks.push([request.url, body]);
            if (body.name === 'Slow validation') await delay(900);
            const error = body.name === 'Duplicate name' || body.email === 'duplicate@example.test'
                ? validationConflicts[request.url] : null;
            return response.writeHead(error ? 409 : 200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify({ error, data: null }));
        }
        if (request.headers.authorization === 'Bearer synthetic-sidebar-admin' && request.url === '/api/auth/me') {
            return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: null, data: {
                id: managerId, code: 10002, name: 'Test Administrator', email: 'admin@example.test', role: 'admin',
                sectorId: null, deletedAt: null, mustChangePassword: false, avatar: null, sectorIds: [],
                permissions: [{ resource: 'categories', operation: 'read' }],
            } }));
        }
        if (request.headers.authorization === 'Bearer synthetic-manager') {
            const { pathname, searchParams } = new URL(request.url, 'http://127.0.0.1');
            const respond = (data, status = 200, error = null, total) => response.writeHead(status, {
                'Content-Type': 'application/json', 'Cache-Control': 'no-store',
            }).end(JSON.stringify({ error, data, total }));
            const manager = {
                id: managerId, code: 10000, name: 'Test Master', email: managerEmail, role: 'master',
                sectorId: null, deletedAt: null, mustChangePassword: false, avatar: null, sectorIds: [], permissions: [],
            };
            if (request.method === 'POST' && pathname === '/api/auth/logout') return respond(null);
            if (request.method === 'PATCH' && pathname === '/api/auth/me') {
                const chunks = [];
                for await (const chunk of request) chunks.push(chunk);
                const body = JSON.parse(Buffer.concat(chunks));
                assert.equal(body.currentPassword, 'synthetic-current-password');
                managerEmail = body.email;
                return respond({ ...manager, email: managerEmail });
            }
            if (request.method === 'GET') {
                if (pathname === '/api/auth/me' || pathname === '/api/users/' + managerId) return respond(manager);
                if (pathname === '/api/sectors') return respond(showSectorGrid ? sectorGrid : [mockSector]);
                if (pathname === '/api/categories') return respond([]);
                if (pathname === '/api/users') return respond([manager], 200, null, 1);
                if (pathname === '/api/products') return respond([], 200, null, 0);
                if (pathname === '/api/moves') {
                    if (searchParams.get('type') === 'in') return respond([], 200, null, 0);
                    return respond([{
                        id: moveId, productId, productName: panelProducts[0].name, userId: manager.id,
                        userName: manager.name, userCode: manager.code, type: 'out', nature: 'normal',
                        quantity: '1', unitPrice: '1200', createdAt: '2026-12-08T12:00:00Z',
                    }], 200, null, 1);
                }
                if (pathname === '/api/dashboard/inventory-value') return respond({ totalValue: 33600 });
                if (pathname === '/api/dashboard/moves-summary') return respond({ in: { count: 18, value: 45000 }, out: { count: 4, value: 11400 } });
                if (pathname === '/api/dashboard/moves-graph') return respond(Array.from({ length: 6 }, (_, index) =>
                    ({ date: '2026-12-0' + (index + 2), totalValue: index % 2 ? 3450 : 350 })));
                if (pathname === '/api/dashboard/low-stock') return respond(panelProducts);
                if (pathname === '/api/dashboard/stagnant-products') {
                    if (failStagnant) return respond(null, 500, 'Service unavailable');
                    if (searchParams.get('startDate') === '2026-12-02') {
                        await delay(1000);
                        return respond(panelProducts.slice(0, 1));
                    }
                    return respond(panelProducts.slice(0, 9));
                }
            }
            if (request.method === 'POST' && ['/api/categories', '/api/sectors', '/api/users'].includes(pathname)) {
                const chunks = [];
                for await (const chunk of request) chunks.push(chunk);
                const body = JSON.parse(Buffer.concat(chunks));
                registrationWrites.push([pathname, body]);
                if (mockRegistrationReject && pathname === '/api/categories') {
                    mockRegistrationReject = false;
                    return respond(null, 409, 'Category name already registered');
                }
                return respond({ id: managerId, code: 10001, name: body.name,
                    activation: { code: 'synthetic-delivery', expiresAt: '2026-12-08T12:00:00Z' } }, 201);
            }
        }
        if (request.headers.authorization === 'Bearer synthetic-catalog') {
            const respond = (data, status = 200, error = null, total) => response.writeHead(status, {
                'Content-Type': 'application/json', 'Cache-Control': 'no-store',
            }).end(JSON.stringify({ error, data, total }));
            if (request.url === '/api/auth/me') return respond({
                id: 'synthetic-catalog', name: 'Test Catalog', email: 'catalog@example.test', role: 'user',
                mustChangePassword: false, avatar: null, sectorIds: [],
                permissions: [
                    { resource: 'products', operation: 'create' },
                    { resource: 'products', operation: 'update' },
                    { resource: 'products', operation: 'read' },
                    ...(catalogCanDeactivate ? [{ resource: 'products', operation: 'deactivate' }] : []),
                    { resource: 'moves', operation: 'read' },
                    { resource: 'moves', operation: 'create_out' },
                    ...(allowEntry ? [{ resource: 'moves', operation: 'create_in' }] : []),
                ],
            });
            if (['create', 'update'].some(operation => request.url === '/api/products/category-options?operation=' + operation)) {
                return respond([{ id: categoryId, name: 'Synthetic category' }]);
            }
            if (request.url.startsWith('/api/products/category-options?operation=read')) {
                return respond([{ id: categoryId, name: 'Alimentos' }, { id: otherCategoryId, name: 'Outros' }]);
            }
            const { pathname, searchParams } = new URL(request.url, 'http://127.0.0.1');
            if (request.method === 'GET' && ['/api/products', '/api/products/name-options', '/api/moves/product-options'].includes(pathname)) {
                const name = searchParams.get('name')?.toLowerCase() ?? '';
                const category = searchParams.get('categoryId');
                const status = pathname === '/api/moves/product-options' ? 'active' : searchParams.get('status');
                const matches = catalog.filter(row => row.name.toLowerCase().includes(name) &&
                    (!category || row.categoryId === category) && (status === 'all' || Boolean(row.deletedAt) === (status === 'inactive')))
                    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
                if (pathname !== '/api/products') {
                    if (name === 'arroz 02') await delay(800);
                    return respond(matches.map(({ id, name, unitType }) => ({ id, name, unitType })));
                }
                const offset = Number(searchParams.get('offset'));
                return respond(matches.slice(offset, offset + Number(searchParams.get('limit'))), 200, null, matches.length);
            }
            if (request.method === 'DELETE' && pathname === '/api/products/' + catalog[1].id) {
                catalog[1].quantity = '0.001';
                return respond(null, 409, 'Não é possível inativar este produto enquanto houver saldo em estoque. Estoque disponível: 0,001 kg.');
            }
            if (request.method === 'DELETE' && pathname === '/api/products/' + catalog[2].id) {
                catalog[2].deletedAt = '2026-12-07T12:00:00Z';
                return respond(null);
            }
            if (request.method === 'POST' && pathname === '/api/products/' + catalog[2].id + '/reactivate') {
                catalog[2].deletedAt = null;
                return respond(null);
            }
            const productPath = '/api/products/' + productId;
            if (request.method === 'GET' && request.url === productPath) return respond({
                id: productId, categoryId, name: 'Existing product', unitType: 'kg',
                quantity: '0', minimumQuantity: '0', maximumQuantity: '50',
            });
            if ((request.method === 'POST' && request.url === '/api/products') ||
                (request.method === 'PUT' && request.url === productPath)) {
                const chunks = [];
                for await (const chunk of request) chunks.push(chunk);
                const body = JSON.parse(Buffer.concat(chunks));
                productWrites.push(body);
                if (revokeOnPost) {
                    revokeOnPost = false;
                    allowEntry = false;
                    return respond(null, 403, 'Access denied');
                }
                if (rejectCost) return respond(null, 400, 'Acquisition unit cost exceeds the allowed limit');
                if (body.name === 'Duplicate name') return respond(null, 409, 'Product name already registered');
                return respond({ id: 'synthetic-product' }, 201);
            }
        }
        if (request.url.startsWith('/unexpected/')) {
            response.writeHead(200, { 'Content-Type': 'text/html' }).end(privateMarker);
            return;
        }
        const failure = request.url.startsWith('/failure/') || request.url.startsWith('/api/dashboard/');
        if (request.url === '/api/auth/login' && signedIn) {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ error: null, data: { token: 'synthetic-master' } }));
            return;
        }
        if (request.url === '/api/auth/logout' && request.headers.authorization === 'Bearer synthetic-master') {
            signedIn = false;
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ error: null, data: null }));
            return;
        }
        if (request.url === '/api/auth/me' && request.headers.authorization === 'Bearer synthetic-activation') {
            response.writeHead(200, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ error: null, data: { id: 'synthetic-activation', mustChangePassword: true } }));
            return;
        }
        if (request.url === '/api/auth/me' && request.headers.authorization === 'Bearer synthetic-forbidden') {
            response.writeHead(403, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ error: 'Access denied', data: null }));
            return;
        }
        if (request.url === '/api/auth/me' && request.headers.authorization === 'Bearer synthetic-master' && signedIn) {
            if (failNextProfile) {
                failNextProfile = false;
                response.writeHead(503, { 'Content-Type': 'application/json' });
                response.end(JSON.stringify({ error: privateMarker, data: null }));
                return;
            }
            response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            response.end(JSON.stringify({ error: null, data: {
                id: 'synthetic-master', code: 10000, name: 'Test Master', email: 'master@example.test', role: 'master',
                sectorId: null, deletedAt: null, mustChangePassword: false, avatar: null, sectorIds: [], permissions: [],
            } }));
            return;
        }
        if (request.method === 'POST' && request.url === '/api/categories') {
            response.writeHead(404, { 'Content-Type': 'application/json' });
            response.end(JSON.stringify({ error: 'Category not found', data: null }));
            return;
        }
        response.writeHead(failure ? 503 : 401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify({ error: failure ? privateMarker : 'Invalid or expired credentials', data: null }));
    });
    api.listen(0, '127.0.0.1');
    t.after(() => new Promise(resolve => api.close(resolve)));
    await once(api, 'listening');
    const apiUrl = `http://127.0.0.1:${api.address().port}`;

    await t.test('Product search and deactivation work in a real browser with a simulated API', {
        skip: process.env.STOCK_TEST_CHROME ? false : 'Set STOCK_TEST_CHROME to a Chromium executable',
    }, async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const browser = await productBrowser(subtest, process.env.STOCK_TEST_CHROME, await startUrl(server));
        const field = '#product-name';
        const option = '[role=option]';
        const button = label => `button[aria-label="${label}"]`;
        const text = value => `document.body.innerText.includes(${JSON.stringify(value)})`;
        const inputValue = value => `document.querySelector('${field}')?.value === ${JSON.stringify(value)}`;
        const row = value => `[...document.querySelectorAll('tbody tr')].some(row => row.cells[0].textContent === ${JSON.stringify(value)})`;
        const selection = name => `[...document.querySelectorAll('${option}')].some(el => el.textContent === ${JSON.stringify(name)})`;
        const hasButton = label => `Boolean(document.querySelector(${JSON.stringify(button(label))}))`;
        const confirm = async name => {
            const dialog = `[...document.querySelectorAll('[role=dialog][data-state=open]')].find(el =>
                el.textContent.includes(${JSON.stringify('Deseja inativar ' + name + '?')}))`;
            await browser.wait(`!document.querySelector('[data-slot=dialog-overlay]')`, 'The previous confirmation closes');
            await browser.click(button('Inativar ' + name));
            await browser.wait(`Boolean(${dialog})`, 'Confirmation opens for ' + name);
            await browser.evaluate(`[...(${dialog}).querySelectorAll('button')].find(el => el.textContent === 'Inativar').click()`);
        };
        await browser.go('/products');
        await browser.wait(row('Arroz 00'), 'The first page loads');
        assert.ok(await browser.evaluate(text('Total: 14 produtos')));
        assert.ok(await browser.evaluate(text('Exibindo 1–10 de 14 produtos')));
        assert.equal(await browser.evaluate(row('Arroz Integral')), false);
        await browser.wait(`document.querySelector('${button('Inativar Arroz 00')}')?.disabled`, 'Fractional stock disables deactivation');
        assert.equal(await browser.evaluate(text('zere o estoque com movimentações autorizadas')), true);

        await browser.textbox(field, 'ArRoZ');
        await browser.wait(selection('Arroz Integral'), 'Suggestions reach beyond the current page');
        await browser.key('ArrowUp', 38);
        await browser.key('Enter', 13);
        await browser.wait(inputValue('Arroz Integral'), 'Keyboard selects the last option');
        assert.equal(await browser.evaluate('location.search'), '');
        assert.ok(await browser.evaluate(text('Total: 14 produtos')));

        await browser.evaluate(`(() => {
            const category = document.querySelector('select[name=categoryId]');
            category.value = '${categoryId}';
            category.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await browser.textbox(field, 'ARROZ');
        await browser.wait(selection('Arroz Integral'), 'The draft category scopes suggestions');
        assert.equal(await browser.evaluate(selection('Arroz Externo')), false);
        await browser.key('Enter', 13);
        await browser.wait(`new URLSearchParams(location.search).get('categoryId') === '${categoryId}' && ${row('Arroz 00')}`,
            'Enter without a highlighted option applies the partial search');
        await browser.wait(`[...document.querySelectorAll('button')].some(el => el.textContent === 'Próximo' && !el.disabled)`,
            'The filtered results remain paginated');
        await browser.evaluate(`[...document.querySelectorAll('button')].find(el => el.textContent === 'Próximo').click()`);
        await browser.wait(`location.search.includes('page=2') && ${row('Arroz Integral')}`, 'Page two retains the filters');
        assert.ok(await browser.evaluate(text('Total: 13 produtos')));
        assert.ok(await browser.evaluate(text('Exibindo 11–13 de 13 produtos')));
        assert.ok(await browser.evaluate(`document.querySelector('.page-heading .record-count')?.previousElementSibling?.matches('h1')`));
        assert.ok(await browser.evaluate(`[...document.querySelectorAll('nav[aria-label="Paginação"] button')].find(el => el.textContent === 'Próximo').disabled`));
        await captureCounterEvidence(browser, 'produtos-filtrados-pagina-2');

        await browser.textbox(field, 'Arroz 02');
        await subtest.waitFor(() => assert.ok(requests.some(request => request.includes('/name-options?name=Arroz+02'))));
        await browser.textbox(field, 'arroz integral');
        await browser.wait(selection('Arroz Integral'), 'An older response cannot replace the newest query');
        assert.equal(await browser.evaluate(selection('Arroz 02')), false);
        await browser.click(option);
        await browser.wait(inputValue('Arroz Integral'), 'Pointer selection fills the input');
        assert.match(await browser.evaluate('location.search'), /page=2/);
        await browser.textbox(field, 'Sem resultado');
        await browser.wait(text('Nenhum produto encontrado.'), 'An empty search shows feedback');
        assert.ok(await browser.evaluate(text('Total: 13 produtos')));
        await browser.evaluate("document.querySelector('.filter-bar').requestSubmit()");
        await browser.wait(text('Total: 0 produtos'), 'Submitting the empty search updates the applied total');
        await browser.textbox(field, '');
        await browser.wait(inputValue(''), 'The query can be cleared');
        await browser.click('form a[href="/products"]');
        await browser.wait(`location.search === '' && ${row('Arroz 00')}`, 'Clear filters returns to the first page');
        assert.ok(await browser.evaluate(text('Total: 14 produtos')));

        await confirm('Arroz 01');
        await browser.wait(text('Estoque disponível: 0,001 kg.'), 'The latest balance is shown after API rejection');
        await browser.wait(`document.querySelector('${button('Inativar Arroz 01')}')?.disabled`, 'The rejected row refreshes');
        const zeroStockId = catalog[2].id;
        await confirm('Arroz 02');
        await subtest.waitFor(() => assert.ok(requests.includes('DELETE /api/products/' + zeroStockId)));
        await browser.wait(hasButton('Reativar Arroz 02'), 'Successful deactivation preserves the row and enables reactivation');
        await browser.go('/products?status=inactive');
        await browser.wait(row('Arroz 02'), 'The inactive filter includes the deactivated product');
        assert.ok(await browser.evaluate(text('Total: 1 produto')));
        assert.equal(await browser.evaluate(row('Arroz 00')), false);
        await browser.textbox(field, 'Arroz');
        await browser.wait(selection('Arroz 02'), 'Administrative suggestions include the inactive product');
        assert.equal(await browser.evaluate(selection('Arroz 01')), false);
        await browser.key('Escape', 27);
        await browser.click(button('Reativar Arroz 02'));
        await browser.wait(`!(${row('Arroz 02')})`, 'Reactivation removes the product from the inactive filter');
        assert.ok(await browser.evaluate(text('Total: 0 produtos')));
        catalogCanDeactivate = false;
        await browser.go('/products?name=Arroz');
        await browser.wait(row('Arroz 00'), 'Read-only product access remains available');
        assert.equal(await browser.evaluate(hasButton('Inativar Arroz 00')), false);
        catalogCanDeactivate = true;

        await browser.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await browser.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        await browser.evaluate(`localStorage.setItem('theme', 'dark')`);
        await browser.go('/products?categoryId=' + categoryId);
        await browser.wait(`document.documentElement.classList.contains('dark') && ${row('Arroz 00')}`, 'The mobile page loads in dark mode');
        await captureCounterEvidence(browser, 'produtos-mobile-escuro');
        await browser.textbox(field, 'Integral');
        await browser.wait(selection('Arroz Integral'), 'Suggestions are usable on a mobile viewport');
        await browser.click(option, true);
        await browser.wait(inputValue('Arroz Integral'), 'Touch selects a suggestion');
        assert.equal(await browser.evaluate('document.documentElement.scrollWidth === innerWidth'), true);

        await browser.go('/moves/add');
        await browser.wait(`Boolean(document.querySelector('#search'))`, 'The movement selector still loads');
        await browser.textbox('#search', 'Integral');
        await browser.wait(selection('Arroz Integral (kg)'), 'Movement suggestions include the unit');
        await browser.key('ArrowDown', 40);
        await browser.key('Enter', 13);
        await browser.wait(`document.querySelector('[name=productId]')?.value === '${catalog.find(row => row.name === 'Arroz Integral').id}'`,
            'Movement selection still supplies the product identifier');
    });

    await t.test('Dashboard and administrative counters display completed queries in both themes', {
        skip: process.env.STOCK_TEST_CHROME ? false : 'Set STOCK_TEST_CHROME to a Chromium executable',
    }, async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const url = await startUrl(server);
        const browser = await productBrowser(subtest, process.env.STOCK_TEST_CHROME, url);
        await browser.send('Network.setCookie', { name: 'session_token', value: 'synthetic-manager', url });
        const count = (panel, label) => `document.querySelector(${JSON.stringify(panel + ' header .record-count')})?.innerText === ${JSON.stringify(label)}`;
        const period = '/dashboard?period=custom&startDate=2026-12-01&endDate=2026-12-08';
        await browser.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await browser.go(period);
        await browser.evaluate("localStorage.setItem('theme', 'light')");
        await browser.go(period);
        await browser.wait(count('.dashboard-stock', 'Total: 14 produtos'), 'The stock count includes every product');
        await browser.wait(count('.dashboard-stagnant', 'Total: 9 produtos'), 'The stagnant count matches the applied period');
        assert.ok(await browser.evaluate(`[...document.querySelectorAll('.dashboard-panels .record-count')]
            .every(counter => !counter.closest('.dashboard-list-scroll') && getComputedStyle(counter).backgroundColor !== 'rgba(0, 0, 0, 0)')`));
        await browser.wait(`[...document.querySelectorAll('.dashboard-list-scroll')].some(list => list.scrollHeight > list.clientHeight)`,
            'At least one desktop panel scrolls internally');
        await captureCounterEvidence(browser, 'dashboard-claro');

        await browser.evaluate("localStorage.setItem('theme', 'dark')");
        await browser.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await browser.send('Page.navigate', { url: url + period.replace('12-01', '12-02') });
        await browser.wait(`location.search.includes('12-02') && document.querySelector('.dashboard-stock header .record-count') &&
            !document.querySelector('.dashboard-stagnant header .record-count')`, 'Loading the new period does not show the old count');
        await browser.wait(count('.dashboard-stagnant', 'Total: 1 produto'), 'The new period shows a singular count');
        assert.ok(await browser.evaluate('document.documentElement.classList.contains("dark") && document.documentElement.scrollWidth === innerWidth'));
        await browser.evaluate("document.querySelector('.dashboard-stagnant').scrollIntoView({ block: 'start', behavior: 'instant' })");
        await captureCounterEvidence(browser, 'dashboard-mobile-escuro');

        failStagnant = true;
        await browser.go(period);
        failStagnant = false;
        await browser.wait(`document.querySelector('.dashboard-stagnant')?.innerText.includes('Não foi possível consultar') &&
            !document.querySelector('.dashboard-stagnant .record-count')`, 'A failed query does not display zero');
        for (const [path, label] of [
            ['/categories', 'Total: 0 categorias'], ['/users', 'Total: 1 usuário'], ['/sectors', 'Total: 1 setor'],
            ['/moves?id=' + moveId, 'Total: 1 movimentação'], ['/moves?type=in', 'Total: 0 movimentações'],
        ]) {
            await browser.go(path);
            await browser.wait(count('', label), 'Listing counter shows ' + label);
            assert.ok(await browser.evaluate(`document.querySelector('.page-heading .record-count')?.previousElementSibling?.matches('h1')`));
        }

        showSectorGrid = true;
        subtest.after(() => { showSectorGrid = false; });
        await browser.evaluate("localStorage.setItem('theme', 'light')");
        for (const [width, height, theme, columns] of [
            [1440, 900, 'light', 4], [900, 900, 'light', 2], [390, 844, 'dark', 1],
        ]) {
            await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
            await browser.evaluate(`localStorage.setItem('theme', '${theme}')`);
            await browser.go('/sectors');
            await browser.wait(count('', 'Total: 7 setores'), 'The sector grid shows the full response');
            const grid = await browser.evaluate(`(() => {
                const cards = [...document.querySelectorAll('.sector-grid > section')];
                const boxes = cards.map(card => card.getBoundingClientRect());
                const title = document.querySelector('.page-heading h1');
                const badge = title.nextElementSibling;
                const general = cards.find(card => card.querySelector('h2').textContent === 'Geral');
                const inactive = cards.find(card => card.querySelector('h2').textContent === 'Suporte');
                return {
                    columns: boxes.filter(box => box.top === boxes[0].top).length,
                    sameHeight: boxes.every(box => Math.abs(box.height - boxes[0].height) < 1),
                    contentsFit: cards.every(card => card.scrollHeight <= card.clientHeight + 1 && card.scrollWidth <= card.clientWidth + 1),
                    noPageOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
                    gap: badge.getBoundingClientRect().left - title.getBoundingClientRect().right,
                    canEditGeneral: !general.querySelector('input[name=name]').readOnly &&
                        Boolean(general.querySelector('button[aria-label="Inativar Geral"]:not([disabled])')),
                    preservesNotices: cards[0].innerText.includes('O setor ainda está vinculado') &&
                        inactive.innerText.includes('Reative o setor antes de editá-lo.') &&
                        Boolean(inactive.querySelector('button[aria-label="Reativar Suporte"]')),
                };
            })()`);
            assert.deepEqual(grid, {
                columns, sameHeight: true, contentsFit: true, noPageOverflow: true, gap: 12,
                canEditGeneral: true, preservesNotices: true,
            });
            await browser.wait(`document.documentElement.classList.contains('${theme}')`, 'The requested theme is applied');
            await captureCounterEvidence(browser, 'setores-' + width + '-' + theme);
        }
    });

    await t.test('Product form uses effective entry permission and recovers between authorization checks', async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const page = await startUrl(server) + '/products/add';
        const headers = { Cookie: 'session_token=synthetic-catalog' };
        const open = async () => {
            const response = await fetch(page, { headers, signal: AbortSignal.timeout(15_000) });
            assert.equal(response.status, 200);
            return response.text();
        };
        const draft = { name: 'Synthetic draft', categoryId, unitType: 'kg', minimumQuantity: '020', maximumQuantity: '01000' };
        const submit = (html, values) => fetch(page, { method: 'POST', body: actionForm(html, { ...draft, registrationConfirmed: 'yes', ...values }),
            headers, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
        const locked = await open();
        const initialStock = html => html.match(/<input\s[^>]*\sid="quantity"[^>]*>/)?.[0] ?? '';
        assert.match(initialStock(locked), /\sdisabled=""/);
        assert.match(initialStock(locked), /\svalue="0"/);
        assert.match(locked, /<input(?=[^>]*type="hidden")(?=[^>]*name="quantity")(?=[^>]*value="0")[^>]*>/);
        assert.doesNotMatch(locked, /name="unitPrice"/);
        const rejected = await submit(locked, { quantity: '1', unitPrice: '12,34' });
        assert.equal(rejected.status, 200);
        assert.match(await rejected.text(), /A entrada inicial exige permissão para criar entradas/);
        assert.equal(productWrites.length, 0);

        allowEntry = true;
        const enabled = await open();
        assert.match(initialStock(enabled), /\sname="quantity"/);
        assert.doesNotMatch(initialStock(enabled), /\sdisabled=""/);
        rejectCost = true;
        const costRejected = await submit(enabled, { quantity: '00,125', unitPrice: '12,34' });
        assert.equal(costRejected.status, 200);
        assert.match(await costRejected.text(), /O custo unitário ultrapassa o limite permitido/);
        rejectCost = false;
        revokeOnPost = true;
        const stale = await submit(enabled, { quantity: '00,125', unitPrice: '12,34' });
        assert.equal(stale.status, 200);
        const staleHtml = await stale.text();
        assert.match(staleHtml, /A entrada inicial exige permissão para criar entradas/);
        assert.match(initialStock(staleHtml), /\sdisabled=""/);
        assert.equal(productWrites.length, 2);
        assert.equal(productWrites[1].quantity, '0.125');
        const saved = await submit(staleHtml, {});
        assert.equal(saved.status, 303);
        assert.equal(saved.headers.get('location'), '/products');
        await saved.text();
        assert.deepEqual(productWrites[2], { ...draft, minimumQuantity: '20', maximumQuantity: '1000', quantity: '0' });
    });

    await t.test('Product create and edit show a specific name conflict and accept a corrected submission', async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const url = await startUrl(server);
        const headers = { Cookie: 'session_token=synthetic-catalog' };
        const fields = { categoryId, unitType: 'kg', minimumQuantity: '5', maximumQuantity: '60' };
        for (const [path, edit] of [['/products/add', false], ['/products/' + productId, true]]) {
            const page = await fetch(url + path, { headers, signal: AbortSignal.timeout(15_000) });
            assert.equal(page.status, 200);
            const html = await page.text();
            const submit = (pageHtml, name) => fetch(url + path, {
                method: 'POST', body: actionForm(pageHtml, { ...fields, ...(edit ? { id: productId } : { registrationConfirmed: 'yes' }), name }),
                headers, redirect: 'manual', signal: AbortSignal.timeout(15_000),
            });
            const rejected = await submit(html, 'Duplicate name');
            assert.equal(rejected.status, 200);
            const rejectedHtml = await rejected.text();
            assert.ok(rejectedHtml.includes('Já existe um produto cadastrado com esse nome.'));
            assert.ok(!rejectedHtml.includes('Product name already registered'));
            assert.ok(!rejectedHtml.includes('products_catalog_name_unique'));
            const corrected = await submit(rejectedHtml, 'Available name');
            assert.equal(corrected.status, 303);
            assert.equal(corrected.headers.get('location'), '/products');
            await corrected.text();
            assert.deepEqual(productWrites.at(-1), { ...fields, name: 'Available name', ...(edit ? {} : { quantity: '0' }) });
        }
    });

    await t.test('Chrome requires validation and review before sending all four registration forms', {
        skip: process.env.STOCK_TEST_CHROME ? false : 'Set STOCK_TEST_CHROME to a Chromium executable',
    }, async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const url = await startUrl(server);
        const browser = await productBrowser(subtest, process.env.STOCK_TEST_CHROME, url);
        const dialog = 'document.querySelector("[role=dialog][data-state=open]")';
        const dialogCheckbox = '[role=dialog][data-state=open] input[type=checkbox]';
        const byText = (root, value) => `[...${root}.querySelectorAll('button')].find(el => el.textContent.trim() === ${JSON.stringify(value)})`;
        const open = (button, warning) => browser.wait(`Boolean(${byText('document', button)})`, 'Registration opens').then(async () => {
            await browser.evaluate(`${byText('document', button)}.click()`);
            await browser.wait(`${dialog}?.innerText.includes(${JSON.stringify(warning)})`, 'Correct warning is visible');
            assert.equal(await browser.evaluate(`${byText('(' + dialog + ')', 'Confirmar cadastro')}.disabled`), true);
        });
        const confirm = async () => {
            await browser.click(dialogCheckbox);
            await browser.wait(`!${byText('(' + dialog + ')', 'Confirmar cadastro')}?.disabled`, 'Checkbox enables confirmation');
            await browser.evaluate(`(() => {
                const submit = ${byText('(' + dialog + ')', 'Confirmar cadastro')};
                submit.click();
                submit.click();
            })()`);
        };
        const text = value => `document.body.innerText.includes(${JSON.stringify(value)})`;
        const reject = async (button, message, selector, draft) => {
            await browser.evaluate(`${byText('document', button)}.click()`);
            await browser.wait(text(message), 'Preflight shows the form error');
            assert.equal(await browser.evaluate(`!${dialog}`), true);
            assert.equal(await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).value`), draft);
        };
        const writes = productWrites.length;
        await browser.go('/products/add');
        await browser.wait("Boolean(document.querySelector('select#categoryId option[value=\"" + categoryId + "\"]'))", 'Product form loads');
        await browser.evaluate(`document.querySelector('#categoryId').value = '${categoryId}'`);
        const checks = registrationChecks.length;
        await browser.textbox('#name', ' ');
        await reject('Criar produto', 'Confira os campos do produto.', '#name', ' ');
        assert.equal(registrationChecks.length, checks);
        await browser.textbox('#name', 'Slow validation');
        await browser.evaluate(`(() => {
            const button = ${byText('document', 'Criar produto')};
            button.click();
            button.click();
        })()`);
        await browser.wait(`${byText('document', 'Validando…')}?.disabled`, 'Preflight disables the submit button');
        await browser.textbox('#name', 'Duplicate name');
        await browser.wait(`Boolean(${byText('document', 'Criar produto')})`, 'The stale response is handled');
        assert.equal(await browser.evaluate(`!${dialog}`), true);
        assert.equal(registrationChecks.length, checks + 1);
        await reject('Criar produto', 'Já existe um produto cadastrado com esse nome.', '#name', 'Duplicate name');
        assert.equal(productWrites.length, writes);
        await browser.textbox('#name', 'Browser product');
        await open('Criar produto', 'Após a primeira movimentação');
        assert.equal(productWrites.length, writes);
        await browser.evaluate(`${byText('(' + dialog + ')', 'Voltar')}.click()`);
        await browser.wait(`!${dialog}`, 'Back returns to form');
        assert.equal(await browser.evaluate("document.querySelector('#name').value"), 'Browser product');
        assert.equal(productWrites.length, writes);
        const checksAfterCancel = registrationChecks.length;
        await browser.textbox('#name', 'Revised product');
        await open('Criar produto', 'Após a primeira movimentação');
        assert.equal(registrationChecks.length, checksAfterCancel + 1);
        assert.equal(registrationChecks.at(-1)[1].name, 'Revised product');
        await confirm();
        await browser.wait("location.pathname === '/products'", 'Confirmed product is saved');
        assert.equal(productWrites.length, writes + 1);

        await browser.send('Network.setCookie', { name: 'session_token', value: 'synthetic-manager', url });
        await browser.go('/categories/add');
        await browser.wait("Boolean(document.querySelector('#name'))", 'Category form loads');
        await browser.textbox('#name', 'Duplicate name');
        await reject('Criar categoria', 'Já existe uma categoria cadastrada com esse nome.', '#name', 'Duplicate name');
        await browser.textbox('#name', 'Browser category');
        await open('Criar categoria', 'histórico de movimentações');
        assert.equal(registrationWrites.length, 0);
        mockRegistrationReject = true;
        await confirm();
        await browser.wait(text('Já existe uma categoria cadastrada com esse nome.'), 'Backend rejection is shown');
        assert.equal(await browser.evaluate("document.querySelector('#name').value"), 'Browser category');
        await browser.textbox('#name', 'Changed category');
        await open('Criar categoria', 'histórico de movimentações');
        await confirm();
        await browser.wait("location.pathname === '/categories'", 'Category is saved after correction');

        await browser.go('/sectors');
        await browser.wait("Boolean(document.querySelector('input[name=name]'))", 'Sector form loads');
        await browser.textbox('input[name=name]', 'Duplicate name');
        await reject('Criar setor', 'Já existe um setor cadastrado com esse nome.', 'input[name=name]', 'Duplicate name');
        await browser.textbox('input[name=name]', 'Browser sector');
        await open('Criar setor', 'registros históricos');
        assert.equal(registrationWrites.length, 2);
        await confirm();
        await browser.wait(text('Setor atualizado.'), 'Confirmed sector is saved');

        await browser.go('/users/add');
        await browser.wait("Boolean(document.querySelector('#email'))", 'User form loads');
        await browser.textbox('#name', 'Browser user');
        await browser.textbox('#email', 'duplicate@example.test');
        await browser.evaluate(`(() => {
            const select = document.querySelector('select[name=sectorId]');
            select.value = '${mockSector.id}';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await reject('Criar conta e emitir código', 'Este e-mail já está cadastrado.', '#email', 'duplicate@example.test');
        await browser.textbox('#email', 'browser@example.test');
        await open('Criar conta e emitir código', 'Somente o Master poderá corrigir o nome');
        assert.equal(registrationWrites.length, 3);
        assert.equal(await browser.evaluate(`${dialog}.innerText.includes('synthetic-delivery')`), false);
        await confirm();
        await browser.wait(text('ID do usuário 010001'), 'Confirmed account shows the generated identity');
        assert.deepEqual(registrationWrites.map(([path]) => path), ['/api/categories', '/api/categories', '/api/sectors', '/api/users']);
        await browser.go('/users');
        await browser.wait(text('ID (010000)'), 'The listing displays the code next to the name');
        await browser.go('/users/' + managerId);
        await browser.wait("document.querySelector('#account-id')?.readOnly && document.querySelector('#account-id').value === '010000' && !document.querySelector('#name').readOnly",
            'The Master can correct the name while the visible ID stays immutable');
        await browser.go('/conta');
        await browser.textbox('#email', 'corrected@example.test');
        await browser.wait("Boolean(document.querySelector('#currentPassword'))", 'Changing email requires the current password');
        await browser.textbox('#currentPassword', 'synthetic-current-password');
        await browser.click('form button[type=submit]:not([aria-label])');
        await browser.wait(text('Alterações salvas.'), 'The account form confirms the save');
        assert.equal(await browser.evaluate("location.pathname"), '/conta');
        assert.ok(await browser.evaluate("document.body.innerText.includes('corrected@example.test')"));
        managerEmail = 'manager@example.test';
    });

    await t.test('The mobile sidebar keeps the footer usable as the Chrome viewport changes', {
        skip: process.env.STOCK_TEST_CHROME ? false : 'Set STOCK_TEST_CHROME to a Chromium executable',
    }, async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const url = await startUrl(server);
        const browser = await productBrowser(subtest, process.env.STOCK_TEST_CHROME, url);
        const drawer = '[data-sidebar=sidebar][data-mobile=true][data-state=open]';
        const toggle = '[data-sidebar=trigger]';
        const logout = drawer + ' button[aria-label="Encerrar sessão"]';
        const themeButton = drawer + ' button[aria-haspopup=menu]';
        const resize = (width, height, mobile = true) => browser.send('Emulation.setDeviceMetricsOverride', {
            width, height, deviceScaleFactor: 1, mobile, screenOrientation: width > height
                ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 },
        });
        const fits = `(() => {
            const panel = document.querySelector('${drawer}');
            if (!panel) return false;
            const footer = panel.querySelector('[data-sidebar=footer]');
            const scroll = panel.querySelector('[data-sidebar=content]');
            const height = visualViewport.height;
            const visible = node => {
                const bounds = node.getBoundingClientRect();
                return bounds.height > 0 && bounds.top >= 0 && bounds.bottom <= height + 1 &&
                    node.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
            };
            return Math.abs(panel.getBoundingClientRect().bottom - height) <= 1 && visible(footer) &&
                visible(document.querySelector('${logout}')) && visible(document.querySelector('${themeButton}')) &&
                panel.scrollWidth <= panel.clientWidth && scroll.scrollWidth <= scroll.clientWidth &&
                document.documentElement.scrollWidth === innerWidth;
        })()`;
        await browser.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        for (const [identity, name, links] of [
            ['manager', 'Test Master', 7], ['sidebar-admin', 'Test Administrator', 3], ['catalog', 'Test Catalog', 3],
        ]) {
            await browser.send('Network.setCookie', { name: 'session_token', value: 'synthetic-' + identity, url });
            for (const [width, height, theme] of [[320, 490, 'light'], [360, 640, 'dark'], [390, 730, 'light'], [412, 810, 'dark'], [740, 270, 'dark']]) {
                await resize(width, height);
                await browser.go('/conta');
                await browser.wait(`Boolean(document.querySelector('${toggle}')) && !document.querySelector('[data-slot=sidebar-container]')`, 'Mobile sidebar is ready');
                await browser.evaluate(`localStorage.setItem('theme', '${theme}')`);
                await browser.go('/conta');
                await browser.wait(`document.documentElement.classList.contains('${theme}') && Boolean(document.querySelector('${toggle}')) &&
                    !document.querySelector('[data-slot=sidebar-container]')`, 'The requested mobile theme is ready');
                await browser.click(toggle, true);
                await browser.wait(fits, `Sidebar footer fits ${identity} at ${width}×${height} in ${theme}`);
                assert.equal(await browser.evaluate(`document.querySelectorAll('${drawer} [data-sidebar=menu-button]').length`), links);
                assert.equal(await browser.evaluate(`document.querySelector('${drawer} [data-sidebar=footer]').innerText.includes('${name}')`), true);
                assert.equal(await browser.evaluate(`document.querySelector('${logout}').textContent.trim()`), '');
                if (width === 320) {
                    await resize(width, 310);
                    await browser.wait(fits, 'The open drawer follows a shorter visible viewport');
                    if (identity === 'manager') {
                        assert.equal(await browser.evaluate(`(() => {
                            const content = document.querySelector('${drawer} [data-sidebar=content]');
                            content.scrollTop = content.scrollHeight;
                            return content.scrollTop > 0 && content.getBoundingClientRect().bottom <=
                                document.querySelector('${drawer} [data-sidebar=footer]').getBoundingClientRect().top + 1;
                        })()`), true);
                        await browser.wait(fits, 'Scrolling links leaves the footer fixed in the drawer');
                    }
                    await resize(width, height);
                    await browser.wait(fits, 'The open drawer follows a taller visible viewport');
                }
            }
        }
        await resize(844, 390);
        await browser.send('Network.setCookie', { name: 'session_token', value: 'synthetic-manager', url });
        await browser.go('/conta');
        await browser.wait(`Boolean(document.querySelector('[data-slot=sidebar-container]')) && !document.querySelector('${drawer}')`,
            'The existing desktop sidebar remains at the wider landscape breakpoint');
        await resize(390, 620);
        await browser.wait(`!document.querySelector('[data-slot=sidebar-container]') && Boolean(document.querySelector('${toggle}'))`, 'The drawer returns on mobile');
        await browser.click(toggle, true);
        await browser.wait(fits, 'Theme and logout controls are both reachable');
        await browser.click(themeButton, true);
        await browser.wait(`Boolean(document.querySelector('[role=menuitem]'))`, 'The theme menu opens');
        await browser.evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(el => el.textContent === 'Claro').click()`);
        await browser.wait(`document.documentElement.classList.contains('light')`, 'The theme can be changed from the drawer');
        await browser.click(logout, true);
        await browser.wait(`location.pathname === '/login'`, 'The footer can end the session');
    });

    await t.test('Login fits four viewports in both themes and remains keyboard accessible in Chrome', {
        skip: process.env.STOCK_TEST_CHROME ? false : 'Set STOCK_TEST_CHROME to a Chromium executable',
    }, async subtest => {
        const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
            { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: 'false' }, ['ignore', 'pipe', 'pipe']);
        server.stderr.resume();
        const stopped = once(server, 'close');
        subtest.after(async () => {
            if (server.exitCode === null) server.kill();
            await stopped;
        });
        const url = await startUrl(server);
        const browser = await productBrowser(subtest, process.env.STOCK_TEST_CHROME, url);
        await browser.send('Network.deleteCookies', { name: 'session_token', url });
        await browser.go('/login');
        await browser.wait("Boolean(document.querySelector('#login-title'))", 'The login page loads');
        for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844], [320, 568]]) {
            await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
            for (const theme of ['light', 'dark']) {
                await browser.evaluate(`localStorage.setItem('theme', '${theme}')`);
                await browser.go('/login');
                await browser.wait(`document.documentElement.classList.contains('${theme}') && Boolean(document.querySelector('#login-title'))`,
                    'Login theme is applied');
                await browser.send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });
                assert.equal(await browser.evaluate('document.documentElement.scrollWidth === innerWidth'), true);
                assert.equal(await browser.evaluate("document.querySelector('button[type=submit]').getBoundingClientRect().right <= innerWidth"), true);
                if (process.env.STOCK_TEST_LOGIN_ARTIFACT_DIR) {
                    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
                    await writeFile(join(process.env.STOCK_TEST_LOGIN_ARTIFACT_DIR, `login-${theme}-${width}x${height}.png`), Buffer.from(data, 'base64'));
                }
            }
        }
        await browser.textbox('#userCode', '010000');
        await browser.key('Tab', 9);
        assert.equal(await browser.evaluate('document.activeElement.id'), 'password');
        await browser.textbox('#password', 'synthetic-incorrect-password');
        await browser.key('Tab', 9);
        assert.equal(await browser.evaluate("document.activeElement.textContent.trim()"), 'Entrar');
        await browser.key('Enter', 13);
        await browser.wait("document.querySelector('[role=alert]')?.textContent.includes('ID ou senha inválidos.')", 'Invalid login remains visible');
    });

    for (const [name, baseUrl, diagnostic] of [
        ['Uses the runtime URL and preserves authentication feedback', apiUrl, null],
        ['Reports a missing API URL only on the server', ' ', /API_BASE_URL is missing or empty/],
        ['Reports an invalid API URL without logging its value', `http://localhost/?${privateMarker}`, /API_BASE_URL must be an HTTP/],
        ['Rejects an API URL with a duplicated route prefix', `${apiUrl}/api/`, /trailing \/api/],
        ['Reports unavailable connections without exposing the address', buildOnlyUrl, /ECONNREFUSED/],
        ['Logs upstream failures without exposing response details', `${apiUrl}/failure`, /"status":503/],
        ['Handles a host that does not serve the API', `${apiUrl}/unexpected`, /unexpected response/],
    ]) {
        await t.test(name, async subtest => {
            const previousRequests = requests.length;
            const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
                { API_BASE_URL: baseUrl, SESSION_COOKIE_SECURE: 'true' }, ['ignore', 'pipe', 'pipe']);
            let errors = '';
            server.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
            const stopped = once(server, 'close');
            subtest.after(async () => {
                if (server.exitCode === null) server.kill();
                await stopped;
            });
            const url = await startUrl(server);

            const response = await fetch(url + '/', { redirect: 'manual', signal: AbortSignal.timeout(15_000),
                headers: diagnostic ? { Cookie: 'session_token=synthetic-master' } : undefined });
            const html = await response.text();
            const login = await submitLogin(url);
            const result = await login.text();
            assert.equal(login.headers.has('set-cookie'), false);
            for (const body of [html, result]) {
                assert.doesNotMatch(body, /API_BASE_URL|synthetic-internal-diagnostic|ECONNREFUSED|server-api\.ts|Stock Control service is temporarily unavailable/);
                assert.ok(!body.includes(baseUrl.trim() || buildOnlyUrl));
            }

            if (!diagnostic) {
                assert.equal(response.status, 307, errors);
                assert.equal(response.headers.get('location'), '/login');
                assert.ok(result.includes('ID ou senha inválidos.'));
                assert.deepEqual(requests.slice(previousRequests), ['POST /api/auth/login']);

                const sessionPage = (path, token) => fetch(url + path, { redirect: 'manual',
                    headers: { Cookie: 'session_token=' + token }, signal: AbortSignal.timeout(15_000) });
                const invalidLogin = await sessionPage('/login', 'synthetic-expired');
                assert.equal(invalidLogin.status, 200);
                assert.match(invalidLogin.headers.get('cache-control'), /no-store/);
                assert.match(await invalidLogin.text(), /name="password"/);
                const activationLogin = await sessionPage('/login', 'synthetic-activation');
                assert.equal(activationLogin.status, 307);
                assert.equal(activationLogin.headers.get('location'), '/primeiro-acesso/senha');
                signedIn = true;
                const successful = await submitLogin(url);
                assert.equal(successful.status, 303);
                const cookie = successful.headers.get('set-cookie');
                assert.match(cookie, /HttpOnly/i);
                assert.match(cookie, /Secure/i);
                assert.match(cookie, /SameSite=lax/i);
                assert.match(cookie, /Path=\//i);
                assert.doesNotMatch(cookie, /(?:Expires|Max-Age|Domain)=/i);
                failNextProfile = true;
                const unverified = await sessionPage('/login', 'synthetic-master');
                assert.equal(unverified.status, 200);
                const unverifiedHtml = await unverified.text();
                assert.match(unverifiedHtml, /Serviço temporariamente indisponível/);
                assert.doesNotMatch(unverifiedHtml, /name="password"/);
                const authenticatedLogin = await sessionPage('/login', 'synthetic-master');
                assert.equal(authenticatedLogin.status, 307);
                assert.equal(authenticatedLogin.headers.get('location'), '/dashboard');
                assert.doesNotMatch(await authenticatedLogin.text(), /name="password"/);

                const missingPage = await fetch(url + '/missing-page', { signal: AbortSignal.timeout(15_000) });
                assert.equal(missingPage.status, 404);
                assert.ok((await missingPage.text()).includes('Página não encontrada'));

                const dashboard = await fetch(url + '/dashboard', {
                    headers: { Cookie: 'session_token=synthetic-master' }, signal: AbortSignal.timeout(15_000),
                });
                assert.equal(dashboard.status, 200);
                assert.match(dashboard.headers.get('cache-control'), /no-store/);
                const dashboardHtml = await dashboard.text();
                assert.match(dashboardHtml, /Não foi possível consultar o estoque baixo/);
                assert.match(dashboardHtml, /Não foi possível consultar os produtos sem saída/);
                assert.match(dashboardHtml, /Não foi possível consultar os valores das saídas/);
                assert.ok(!dashboardHtml.includes(privateMarker));

                const categoryUrl = url + '/categories/add';
                const masterCookie = 'session_token=synthetic-master';
                const category = await fetch(categoryUrl, {
                    headers: { Cookie: masterCookie }, signal: AbortSignal.timeout(15_000),
                });
                assert.equal(category.status, 200);
                const categoryHtml = await category.text();
                const submitCategory = cookie => fetch(categoryUrl, {
                    method: 'POST', body: actionForm(categoryHtml, { name: 'Synthetic Category', registrationConfirmed: 'yes' }),
                    headers: cookie ? { Cookie: cookie } : undefined, redirect: 'manual', signal: AbortSignal.timeout(15_000),
                });
                const beforeCategory = requests.length;
                failNextProfile = true;
                const interrupted = await submitCategory(masterCookie);
                assert.equal(interrupted.status, 200);
                const interruptedHtml = await interrupted.text();
                assert.ok(interruptedHtml.includes('Serviço temporariamente indisponível. Tente novamente mais tarde.'));
                assert.ok(!interruptedHtml.includes(privateMarker));
                const anonymous = await submitCategory();
                assert.equal(anonymous.status, 303);
                assert.equal(anonymous.headers.get('location'), '/login');
                await anonymous.text();
                const forbiddenCookie = 'session_token=synthetic-forbidden';
                const forbiddenSubmission = await submitCategory(forbiddenCookie);
                // Next.js renders the not-found page for a native form submission rejected by an access guard.
                assert.equal(forbiddenSubmission.status, 404);
                await forbiddenSubmission.text();
                const forbiddenPage = await fetch(categoryUrl, {
                    headers: { Cookie: forbiddenCookie }, signal: AbortSignal.timeout(15_000),
                });
                assert.equal(forbiddenPage.status, 403);
                assert.ok((await forbiddenPage.text()).includes('Sua conta não tem permissão para acessar este recurso.'));
                assert.ok(!requests.slice(beforeCategory).includes('POST /api/categories'));

                const businessRejection = await submitCategory(masterCookie);
                assert.equal(businessRejection.status, 200);
                assert.ok((await businessRejection.text()).includes('Categoria não encontrada ou inativa.'));

                const logout = await fetch(url + '/dashboard', { method: 'POST', redirect: 'manual',
                    headers: { Cookie: masterCookie }, body: actionForm(dashboardHtml, {}), signal: AbortSignal.timeout(15_000) });
                assert.equal(logout.status, 303);
                assert.equal(logout.headers.get('location'), '/login');
                assert.match(logout.headers.get('set-cookie'), /Max-Age=0/i);
                assert.match(logout.headers.get('set-cookie'), /Secure/i);
                assert.equal((await sessionPage('/dashboard', 'synthetic-master')).headers.get('location'), '/login');
                assert.match(await (await sessionPage('/login', 'synthetic-master')).text(), /name="password"/);
            } else {
                assert.equal(response.status, 500, errors);
                assert.ok(html.includes('digest'), 'The initial response should contain only an opaque error reference');
                assert.ok(result.includes('Serviço temporariamente indisponível. Tente novamente mais tarde.'));
                await subtest.waitFor(() => assert.match(errors, diagnostic));
                assert.ok(!errors.includes(privateMarker));
                const upstreamPrefix = ['/failure', '/unexpected'].find(prefix => baseUrl === apiUrl + prefix);
                assert.deepEqual(requests.slice(previousRequests), upstreamPrefix
                    ? [`GET ${upstreamPrefix}/api/auth/me`, `POST ${upstreamPrefix}/api/auth/login`] : []);
            }
        });
    }

    for (const [name, setting] of [
        ['Allows local HTTP and keeps login and logout cookies coherent', 'false'],
        ['Rejects invalid cookie settings before issuing a session', privateMarker],
    ]) {
        await t.test(name, async subtest => {
            const server = runNext(['start', '--hostname', '127.0.0.1', '--port', '0'],
                { API_BASE_URL: apiUrl, SESSION_COOKIE_SECURE: setting }, ['ignore', 'pipe', 'pipe']);
            let errors = '';
            server.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
            const stopped = once(server, 'close');
            subtest.after(async () => {
                if (server.exitCode === null) server.kill();
                await stopped;
            });
            const url = await startUrl(server);
            const before = requests.length;
            const masterCookie = 'session_token=synthetic-master';
            const localCookie = /(?:^|;)\s*Secure(?:;|$)|(?:Domain|Expires|Max-Age)=/i;
            if (setting !== 'false') {
                const login = await submitLogin(url);
                assert.equal(login.headers.has('set-cookie'), false);
                assert.match(await login.text(), /Serviço temporariamente indisponível/);
                await subtest.waitFor(() => assert.match(errors, /SESSION_COOKIE_SECURE must be true or false/));
                assert.ok(!errors.includes(privateMarker));
                assert.equal(requests.length, before);
                return;
            }
            signedIn = true;
            const login = await submitLogin(url);
            assert.equal(login.status, 303);
            const cookie = login.headers.get('set-cookie');
            await login.text();
            assert.match(cookie, /HttpOnly/i);
            assert.match(cookie, /SameSite=lax/i);
            assert.doesNotMatch(cookie, localCookie);
            const dashboard = await fetch(url + '/dashboard', { headers: { Cookie: masterCookie } });
            const dashboardHTML = await dashboard.text();
            const logout = await fetch(url + '/dashboard', { method: 'POST', redirect: 'manual',
                headers: { Cookie: masterCookie }, body: actionForm(dashboardHTML, {}) });
            assert.equal(logout.status, 303);
            const removed = logout.headers.get('set-cookie');
            await logout.text();
            assert.match(removed, /Max-Age=0/i);
            assert.match(removed, /Path=\//i);
            assert.match(removed, /HttpOnly/i);
            assert.match(removed, /SameSite=lax/i);
            assert.doesNotMatch(removed, /Secure|Domain=/i);
            const expired = await fetch(url + '/dashboard', { redirect: 'manual', headers: { Cookie: masterCookie } });
            assert.equal(expired.headers.get('location'), '/login');
            await expired.text();
            signedIn = true;
            const repeated = await submitLogin(url);
            assert.equal(repeated.status, 303);
            await repeated.text();
        });
    }
});
