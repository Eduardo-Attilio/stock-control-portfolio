export function getDatabaseUrl(): string {
    const { DATABASE_URL, PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env;
    let value = DATABASE_URL;
    if (!value && PGHOST && PGPORT && PGDATABASE && PGUSER && PGPASSWORD) {
        if (!/^[a-z0-9.-]+$/i.test(PGHOST) || !/^[0-9]{1,5}$/.test(PGPORT) || +PGPORT < 1 || +PGPORT > 65535) {
            throw new Error('Invalid PostgreSQL host or port.');
        }
        const configured = new URL('postgresql://' + PGHOST + ':' + PGPORT);
        configured.username = encodeURIComponent(PGUSER);
        configured.password = encodeURIComponent(PGPASSWORD);
        configured.pathname = '/' + encodeURIComponent(PGDATABASE);
        value = configured.href;
    }
    if (!value) {
        throw new Error('DATABASE_URL environment variable is required.');
    }

    const url = URL.parse(value);
    if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
        throw new Error('DATABASE_URL must be a PostgreSQL URL with a host and database name.');
    }

    return value;
}
