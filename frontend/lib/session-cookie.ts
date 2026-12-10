export function sessionCookieOptions() {
    const setting = process.env.SESSION_COOKIE_SECURE;
    if (setting !== undefined && setting !== 'true' && setting !== 'false') {
        throw new Error('SESSION_COOKIE_SECURE must be true or false.');
    }
    return {
        httpOnly: true, sameSite: 'lax' as const, path: '/',
        secure: setting === undefined ? process.env.NODE_ENV === 'production' : setting === 'true',
    };
}
