import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { pathToFileURL } from 'node:url';

const migrator = 'stock_migrator';
const runtime = 'stock_runtime';

const tables = [
    'admin_sectors', 'audit_events', 'categories', 'moves', 'move_valuations', 'password_reset_codes',
    'products', 'sectors', 'user_permissions', 'user_sessions', 'users',
];
const enums = [
    'audit_field', 'audit_operation', 'audit_resource', 'move_nature', 'move_type', 'permission_operation',
    'permission_resource', 'unit_type', 'user_role',
];
const functions = [
    ['protect_installation_master', ''],
    ['preserve_move_justification', ''],
    ['stock_protect_user_identity', ''],
    ['stock_weighted_cost', 'numeric, numeric, numeric, numeric'],
    ['stock_replay_product', 'uuid, numeric'],
];

export async function prepareDatabase(connection, migrationPassword, runtimePassword) {
    if (!migrationPassword || !runtimePassword || migrationPassword === runtimePassword) {
        throw new Error('Distinct migration and runtime database passwords are required.');
    }
    await connection.begin(async sql => {
        await sql`select pg_advisory_xact_lock(1937010539, 3)`;
        const [{ db, administrator }] = await sql`select current_database() as db, current_user as administrator`;
        if ([migrator, runtime].includes(administrator)) throw new Error('Database administrator is required for provisioning.');

        // A rejected provisioning statement must not include passwords in PostgreSQL diagnostics.
        await sql`set local log_min_error_statement = 'panic'`;
        await sql`set local log_statement = 'none'`;
        for (const [role, password] of [[migrator, migrationPassword], [runtime, runtimePassword]]) {
            const [existing] = await sql`select oid from pg_roles where rolname = ${role}`;
            if (!existing) await sql`create role ${sql(role)}`;
            if (existing && (await sql`select 1 from pg_auth_members where member = ${existing.oid} or roleid = ${existing.oid}`).length) {
                throw new Error('Installation roles must have no role memberships.');
            }
            const [{ command }] = await sql`select format(
                'alter role %I login nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit password %L',
                ${role}::text, ${password}::text) as command`;
            await sql.unsafe(command);
        }

        await sql`revoke connect, temporary on database ${sql(db)} from public`;
        await sql`revoke all on database ${sql(db)} from ${sql(runtime)}`;
        await sql`grant connect on database ${sql(db)} to ${sql(runtime)}, ${sql(migrator)}`;
        await sql`grant create on database ${sql(db)} to ${sql(migrator)}`;
        await sql`alter schema public owner to ${sql(migrator)}`;
        await sql`create schema if not exists drizzle authorization ${sql(migrator)}`;
        await sql`alter schema drizzle owner to ${sql(migrator)}`;
        await sql`revoke all on schema public, drizzle from public, ${sql(runtime)}`;

        // Adopt only known Stock Control objects on older installations.
        for (const name of tables) {
            await sql`alter table if exists public.${sql(name)} owner to ${sql(migrator)}`;
        }
        await sql`alter table if exists drizzle.__drizzle_migrations owner to ${sql(migrator)}`;
        for (const name of enums) {
            const [{ present }] = await sql`select to_regtype(${'public.' + name}) is not null as present`;
            if (present) await sql`alter type public.${sql(name)} owner to ${sql(migrator)}`;
        }
        for (const [name, args] of functions) {
            const [{ present }] = await sql`select to_regprocedure(${'public.' + name + '(' + args + ')'}) is not null as present`;
            if (present) {
                await sql`alter function public.${sql(name)}(${sql.unsafe(args)}) owner to ${sql(migrator)}`;
            }
        }
        const [{ collation }] = await sql`select to_regcollation('public.stock_pt_br') as collation`;
        if (collation) await sql`alter collation public.stock_pt_br owner to ${sql(migrator)}`;
        await sql`alter default privileges for role ${sql(migrator)} revoke execute on functions from public`;
    });
}

export async function grantRuntime(connection) {
    await connection.begin(async sql => {
        const role = sql(runtime);
        await sql`grant usage on schema public to ${role}`;
        await sql`revoke all on all tables in schema public, drizzle from public, ${role}`;
        // Reset column grants as well as table grants when provisioning is repeated.
        for (const [table, columns] of [
            ['users', ['name','email','avatar','password','must_change_password','role','sector_id','is_admin','deleted_at','updated_by','updated_at']],
            ['admin_sectors', ['admin_id']], ['user_permissions', ['direct_grant']],
            ['password_reset_codes', ['consumed_at']], ['user_sessions', ['revoked_at']], ['audit_events', ['sector_id']],
        ]) {
            await sql`revoke all (${sql(columns)}) on public.${sql(table)} from public, ${role}`;
        }
        await sql`revoke all on all sequences in schema public, drizzle from public, ${role}`;
        await sql`revoke execute on all functions in schema public from public, ${role}`;

        await sql`grant select, insert on users, admin_sectors, user_permissions, password_reset_codes, user_sessions, moves to ${role}`;
        await sql`grant select, insert, update, delete on categories, products, sectors to ${role}`;
        await sql`grant select, insert, update on move_valuations to ${role}`;
        await sql`grant delete on admin_sectors, user_permissions to ${role}`;
        await sql`grant update (name, email, avatar, password, must_change_password, role, sector_id, is_admin, deleted_at, updated_by, updated_at) on users to ${role}`;
        await sql`grant update (admin_id) on admin_sectors to ${role}`;
        await sql`grant update (direct_grant) on user_permissions to ${role}`;
        await sql`grant update (consumed_at) on password_reset_codes to ${role}`;
        await sql`grant update (revoked_at) on user_sessions to ${role}`;
        await sql`grant select (sector_id), insert on audit_events to ${role}`;
        await sql`grant usage on sequence users_code_seq to ${role}`;
        await sql`grant execute on function stock_weighted_cost(numeric, numeric, numeric, numeric),
            stock_replay_product(uuid, numeric) to ${role}`;
    });
}

async function main() {
    const { PGHOST: host, PGPORT, PGDATABASE: database, PGUSER: username, PGPASSWORD: password,
        DB_MIGRATOR_PASSWORD: migrationPassword, DB_RUNTIME_PASSWORD: runtimePassword } = process.env;
    if (!host || !PGPORT || !database || !username || !password || [migrationPassword, runtimePassword].includes(password)) {
        throw new Error('Database provisioning configuration is incomplete.');
    }
    const options = { host, port: Number(PGPORT), database, max: 1, connect_timeout: 10, onnotice: () => {} };
    const administrator = postgres({ ...options, username, password });
    try {
        await prepareDatabase(administrator, migrationPassword, runtimePassword);
    } finally {
        await administrator.end();
    }
    const connection = postgres({ ...options, username: migrator, password: migrationPassword });
    try {
        await migrate(drizzle(connection), { migrationsFolder: './drizzle' });
        await grantRuntime(connection);
    } finally {
        await connection.end();
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(error => {
        const cause = error?.cause ?? error;
        const code = typeof cause?.code === 'string' && /^[0-9A-Z]{5}$/.test(cause.code) ? cause.code : undefined;
        console.error('Database provisioning failed.', { sqlState: code });
        process.exitCode = 1;
    });
}
