import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function productBrowser(t, executable, url) {
    const temp = await realpath(tmpdir());
    const profile = await mkdtemp(join(temp, 'stock-product-browser-'));
    const chrome = spawn(executable, [
        '--headless=new', '--disable-gpu', '--no-first-run', '--no-proxy-server', '--remote-debugging-port=0',
        '--user-data-dir=' + profile, 'about:blank',
    ], { stdio: 'ignore', windowsHide: true });
    const stopped = once(chrome, 'close');
    stopped.catch(() => {});
    let socket;
    let send;
    t.after(async () => {
        try {
            if (socket?.readyState === WebSocket.OPEN) await send('Browser.close', {}, 2000).catch(() => {});
        } finally {
            socket?.close();
            if (chrome.exitCode === null) chrome.kill();
            await stopped;
            const verified = await realpath(profile);
            assert.equal(verified, profile);
            assert.equal(dirname(verified), temp);
            await rm(verified, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        }
    });
    const pages = await t.waitFor(async () => {
        assert.equal(chrome.exitCode, null);
        const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\s/);
        const result = await fetch('http://127.0.0.1:' + port + '/json/list', { signal: AbortSignal.timeout(1000) });
        assert.ok(result.ok);
        return result.json();
    }, { timeout: 12000 });
    socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
    let sequence = 0;
    const pending = new Map();
    socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);
        pending.get(message.id)?.(message);
    });
    send = async (method, params = {}, timeout = 10000) => {
        const id = ++sequence;
        const timer = new AbortController();
        try {
            const reply = new Promise(resolve => pending.set(id, resolve));
            socket.send(JSON.stringify({ id, method, params }));
            const message = await Promise.race([
                reply,
                delay(timeout, null, { signal: timer.signal }).then(() => assert.fail('No browser response for ' + method)),
            ]);
            assert.equal(message.error, undefined);
            return message.result;
        } finally {
            timer.abort();
            pending.delete(id);
        }
    };
    const evaluate = async (expression, awaitPromise = false) => {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
        assert.equal(result.exceptionDetails, undefined);
        return result.result.value;
    };
    const wait = async (expression, description) => {
        try {
            await t.waitFor(async () => assert.ok(await evaluate(expression)), { timeout: 10000 });
        } catch (error) {
            throw new Error(description, { cause: error });
        }
    };
    const key = async (name, code, modifiers = 0) => {
        const params = { key: name, windowsVirtualKeyCode: code, modifiers };
        await send('Input.dispatchKeyEvent', name === 'Enter'
            ? { type: 'keyDown', code: 'Enter', text: '\r', ...params }
            : { type: 'rawKeyDown', ...params });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    };
    const textbox = async (selector, value) => {
        await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()');
        await key('a', 65, 2);
        if (value) await send('Input.insertText', { text: value });
        else await key('Backspace', 8);
    };
    const click = async (selector, touch = false) => {
        const rect = await evaluate(`new Promise(resolve => {
            const node = document.querySelector(${JSON.stringify(selector)});
            const center = () => {
                const { x, y, width, height } = node.getBoundingClientRect();
                return { x: x + width / 2, y: y + height / 2 };
            };
            const reachable = ({ x, y }) => node.contains(document.elementFromPoint(x, y));
            const before = center();
            if (!reachable(before)) node.scrollIntoView({ block: 'nearest' });
            if (!${touch}) return resolve(center());

            // Wait for the moving drawer to settle before dispatching physical touch coordinates.
            let prior;
            let frames = 0;
            function measure() {
                const point = center();
                if (prior && Math.hypot(point.x - prior.x, point.y - prior.y) < 0.1 && reachable(point)) frames++;
                else frames = 0;
                if (frames >= 4) return resolve(point);
                prior = point;
                requestAnimationFrame(measure);
            }
            requestAnimationFrame(measure);
        })`, true);
        if (touch) {
            await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [rect] });
            await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } else {
            await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...rect, button: 'left', clickCount: 1 });
            await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rect, button: 'left', clickCount: 1 });
        }
    };
    const go = async path => {
        const address = url + path;
        const result = await send('Page.navigate', { url: address }, 20000);
        assert.equal(result.errorText, undefined);
        await wait("document.readyState === 'complete' && (location.pathname === '/login' || location.href === " + JSON.stringify(address) + ')', 'The page finishes loading');
    };
    await send('Page.enable');
    await send('Network.enable');
    assert.ok((await send('Network.setCookie', { name: 'session_token', value: 'synthetic-catalog', url })).success);
    return { evaluate, send, wait, key, textbox, click, go };
}
