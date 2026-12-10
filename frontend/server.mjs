import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { parseArgs } from 'node:util';
import next from 'next';

const { values } = parseArgs({ options: {
    dev: { type: 'boolean' },
    hostname: { type: 'string', short: 'H', default: '0.0.0.0' },
    port: { type: 'string', short: 'p', default: '3003' },
} });
const dev = values.dev ?? false;
const hostname = values.hostname;
const port = Number(values.port);
if (!/^[0-9]+$/.test(values.port) || !Number.isInteger(port) || port > 65535) throw new Error('Invalid frontend port.');

const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 });
const app = next({ dev, hostname, port, httpServer: server, turbopack: dev });
await app.prepare();
const key = process.env.AUTH_PROXY_KEY ?? '';
if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error('AUTH_PROXY_KEY must contain 64 hexadecimal characters.');

const handle = app.getRequestHandler();
server.on('request', (req, res) => {
    // Inbound HTTP headers are controlled by the client. Only the socket provides the peer address.
    delete req.headers['x-stock-auth-origin'];
    const address = (req.socket.remoteAddress ?? '').replace(/^::ffff:(?=\d+[.])/i, '');
    if (req.method === 'POST' && isIP(address)) {
        const metadata = Date.now() + ';' + address;
        const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(metadata).digest('hex');
        req.headers['x-stock-auth-origin'] = metadata + ';' + signature;
    }
    void handle(req, res).catch(() => {
        process.stderr.write('Stock Control frontend request failed.\n');
        if (res.headersSent) res.destroy();
        else res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Serviço temporariamente indisponível.');
    });
});
server.listen(port, hostname, () => {
    const address = server.address();
    console.log('Ready on http://' + hostname + ':' + address.port);
});
