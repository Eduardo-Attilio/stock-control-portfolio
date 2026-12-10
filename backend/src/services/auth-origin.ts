import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export function credentialOrigin(peer: string | undefined, forwarded: string | undefined,
    key = process.env.AUTH_PROXY_KEY, now = Date.now()) {
    const direct = peer?.replace(/^::ffff:(?=\d+[.])/i, '') ?? 'local';
    if (!forwarded || !key || !/^[a-f0-9]{64}$/i.test(key)) return direct;
    const match = /^(\d{13});([a-f0-9.:]{1,45});([a-f0-9]{64})$/i.exec(forwarded);
    if (!match) return direct;
    const [, time, address, signature] = match;
    if (!isIP(address) || Math.abs(Number(time) - now) > 30_000) return direct;
    const expected = createHmac('sha256', Buffer.from(key, 'hex')).update(time + ';' + address).digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? address : direct;
}
