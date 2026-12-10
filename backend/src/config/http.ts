export const port = Number(process.env.PORT ?? 3002);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
}

function parseHttpUrl(value: string, name: string): URL {
    const url = URL.parse(value);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error(`${name} must be an HTTP or HTTPS URL without credentials, query or fragment.`);
    }
    return url;
}

const corsOriginValue = process.env.CORS_ORIGIN ?? 'http://localhost:3003';
const parsedCorsOrigin = parseHttpUrl(corsOriginValue, 'CORS_ORIGIN');

if (parsedCorsOrigin.pathname !== '/') {
    throw new Error('CORS_ORIGIN must not include a path.');
}

export const corsOrigin = parsedCorsOrigin.origin;
