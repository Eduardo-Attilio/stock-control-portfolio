import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../db/connection';
import { passwordResetCodes as codes, userSessions as sessions, users } from '../db/schema';
import { accountFields, audit, liveSession, publicAccount, unauthorized, withActor, type Identity, type Transaction } from './account-policy';
import { assignedSectors, pruneEmployeePermissions } from './operation-policy';
import { AppError } from '../utils/apperror';

const secret = () => randomBytes(32).toString('hex');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const now = sql`clock_timestamp()`;
export const hashPassword = (password: string) => bcrypt.hash(password, 12);

export async function revokeSessions(tx: Transaction, id: string, actorId: string) {
    const result = await tx.update(sessions).set({ revokedAt: now })
        .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
    if (result.count) await audit(tx, actorId, 'revoke', 'user_sessions', id, ['credential_status']);
}

export async function invalidateCodes(tx: Transaction, id: string) {
    // Use one statement timestamp for both the expiry predicate and consumed_at.
    await tx.update(codes).set({ consumedAt: sql`statement_timestamp()` }).where(and(eq(codes.userId, id),
        isNull(codes.consumedAt), gt(codes.expiresAt, sql`statement_timestamp()`)));
}

export async function issueCode(tx: Transaction, actorId: string, id: string, pending: boolean) {
    await invalidateCodes(tx, id);
    if (pending) await revokeSessions(tx, id, actorId);
    const code = secret();
    const [record] = await tx.insert(codes).values({ userId: id, codeHash: digest(code),
        createdAt: sql`statement_timestamp()`, expiresAt: sql`statement_timestamp() + interval '15 minutes'`,
    }).returning({ id: codes.id, expiresAt: codes.expiresAt });
    await audit(tx, actorId, 'create', 'password_reset_codes', record.id, ['credential_status']);
    return { code, expiresAt: record.expiresAt };
}

async function newSession(tx: Transaction, id: string, expiresAt?: Date) {
    const token = secret();
    await tx.insert(sessions).values({ userId: id, tokenHash: digest(token), createdAt: now,
        expiresAt: expiresAt ?? sql`clock_timestamp() + interval '7 days'` });
    return token;
}

export async function authenticate(token: string) {
    const [session] = await db.select({ account: accountFields, sessionId: sessions.id }).from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId)).where(and(eq(sessions.tokenHash, digest(token)),
            liveSession(), isNull(users.deletedAt)));
    if (!session) throw unauthorized();
    return session;
}

async function lockedAccount(tx: Transaction, userCode: number) {
    const [account] = await tx.select({ ...accountFields, password: users.password }).from(users)
        .where(and(eq(users.code, userCode), isNull(users.deletedAt))).for('update');
    return account;
}

// Fixed synthetic bcrypt hash with the same work factor as personal passwords.
const referenceHash = '$2b$12$QeVYUeLhXcWE/zN7ypu8juf2Ra4SoMmy2i7/9bJCjz4D3uj0lUwIu';

export function login(userCode: number | undefined, password: string) {
    return db.transaction(async tx => {
        // The reserved value keeps the lookup shape for malformed identifiers.
        const account = await lockedAccount(tx, userCode ?? 0);
        const eligible = account && !account.mustChangePassword;
        const matches = await bcrypt.compare(password, eligible ? account.password : referenceHash);
        if (!eligible || !matches) throw unauthorized();
        await revokeSessions(tx, account.id, account.id);
        const token = await newSession(tx, account.id);
        await audit(tx, account.id, 'create', 'user_sessions', account.id, ['credential_status']);
        return { ...publicAccount(account), token };
    });
}

async function consume(tx: Transaction, userId: string, code: string) {
    const [record] = await tx.update(codes).set({ consumedAt: sql`statement_timestamp()` })
        .where(and(eq(codes.userId, userId), eq(codes.codeHash, digest(code)), isNull(codes.consumedAt),
            gt(codes.expiresAt, sql`statement_timestamp()`)))
        .returning({ id: codes.id, expiresAt: codes.expiresAt });
    if (!record) throw unauthorized();
    await audit(tx, userId, 'update', 'password_reset_codes', record.id, ['credential_status']);
    return record;
}

export function activate(userCode: number, code: string) {
    return db.transaction(async tx => {
        const account = await lockedAccount(tx, userCode);
        if (!account?.mustChangePassword) throw unauthorized();
        const record = await consume(tx, account.id, code);
        await revokeSessions(tx, account.id, account.id);
        const token = await newSession(tx, account.id, record.expiresAt);
        await audit(tx, account.id, 'create', 'user_sessions', account.id, ['credential_status']);
        return { mustChangePassword: true, token, expiresAt: record.expiresAt };
    });
}

async function setPassword(tx: Transaction, id: string, newPassword: string, currentHash?: string) {
    if (currentHash && await bcrypt.compare(newPassword, currentHash)) {
        throw new AppError('Choose a different password', 400);
    }
    const [issued] = await tx.select({ id: codes.id }).from(codes)
        .where(and(eq(codes.userId, id), eq(codes.codeHash, digest(newPassword)))).limit(1);
    if (issued) throw new AppError('Choose a personal password', 400);
    const password = await hashPassword(newPassword);
    await tx.update(users).set({ password, mustChangePassword: false, updatedBy: id, updatedAt: now }).where(eq(users.id, id));
    await revokeSessions(tx, id, id);
    await invalidateCodes(tx, id);
    await audit(tx, id, 'update', 'users', id, ['credential_status']);
}

export function finishActivation(identity: Identity, password: string) {
    return withActor(identity, undefined, async (tx, actor) => {
        if (!actor.mustChangePassword) throw new AppError('Activation already completed', 403);
        await setPassword(tx, actor.id, password);
        if (actor.role === 'admin') {
            const sectorIds = await assignedSectors(tx, actor.id);
            await pruneEmployeePermissions(tx, actor.id, { sectorIds });
            for (const sectorId of sectorIds) {
                await audit(tx, actor.id, 'update', 'admin_sectors', actor.id, ['status'], { sectorId });
            }
        }
        return { mustChangePassword: false };
    }, true, [], true);
}

export function resetPassword(userCode: number, code: string, password: string) {
    return db.transaction(async tx => {
        const account = await lockedAccount(tx, userCode);
        if (!account || account.mustChangePassword || account.role === 'master') throw unauthorized();
        await consume(tx, account.id, code);
        await setPassword(tx, account.id, password, account.password);
    });
}

export async function verifyCurrentPassword(tx: Transaction, id: string, candidate: string) {
    const [row] = await tx.select({ hash: users.password }).from(users).where(eq(users.id, id));
    if (!(await bcrypt.compare(candidate, row.hash))) throw new AppError('Incorrect current password', 401);
    return row.hash;
}

export function changePassword(identity: Identity, current: string, password: string) {
    return withActor(identity, undefined, async (tx, actor) => {
        const hash = await verifyCurrentPassword(tx, actor.id, current);
        await setPassword(tx, actor.id, password, hash);
    });
}

export function logout(identity: Identity) {
    return withActor(identity, undefined, async (tx, actor) => {
        await tx.update(sessions).set({ revokedAt: now }).where(eq(sessions.id, identity.sessionId));
        await audit(tx, actor.id, 'revoke', 'user_sessions', identity.sessionId, ['credential_status']);
    }, true);
}
