import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
    const nonce = randomBytes(16).toString('base64');
    const devScript = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
    const policy = [
        "default-src 'self'",
        "script-src 'self' 'nonce-" + nonce + "'" + devScript,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ].join('; ');
    const headers = new Headers(request.headers);
    headers.set('Content-Security-Policy', policy);
    headers.set('x-nonce', nonce);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set('Content-Security-Policy', policy);
    return response;
}

export const config = {
    matcher: ['/((?!api/|avatars/|_next/|favicon.ico).*)'],
};
