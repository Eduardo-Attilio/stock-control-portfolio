import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/connection';
import { adminSectors, auditEvents, sectors, users, userSessions, type User } from '../db/schema';
import { AppError } from '../utils/apperror';

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Identity = { userId: string; sessionId: string };
export type Account = Pick<User, 'id' | 'code' | 'name' | 'email' | 'avatar' | 'role' | 'sectorId' | 'mustChangePassword' | 'deletedAt'>;
export const accountFields = {
    id: users.id, code: users.code, name: users.name, email: users.email, avatar: users.avatar,
    role: users.role, sectorId: users.sectorId, mustChangePassword: users.mustChangePassword, deletedAt: users.deletedAt,
};

export const publicAccount = (account: Account) => ({
    id: account.id, code: account.code, name: account.name, email: account.email, role: account.role, sectorId: account.sectorId,
    mustChangePassword: account.mustChangePassword, deletedAt: account.deletedAt,
    avatar: account.avatar ? '/avatars/' + account.id : null,
    isAdmin: account.role !== 'user',
});

export function deny(): never {
    throw new AppError('Access denied', 403);
}

export const unauthorized = () => new AppError('Invalid or expired credentials', 401);
export const liveSession = () => and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, sql`clock_timestamp()`));

export function requireAdministrator(actor: Pick<Account, 'role'>) {
    if (actor.role === 'user') deny();
}

export function requireMaster(actor: Pick<Account, 'role'>) {
    if (actor.role !== 'master') deny();
}

export function sectorScope(actor: Account, tx: Transaction) {
    requireAdministrator(actor);
    if (actor.role === 'master') return undefined;
    return and(eq(users.role, 'user'), inArray(users.sectorId,
        tx.select({ id: adminSectors.sectorId }).from(adminSectors).where(eq(adminSectors.adminId, actor.id))));
}

export async function requireSector(tx: Transaction, actor: Pick<Account, 'id' | 'role'>, id: string, hideUnassigned = false) {
    requireAdministrator(actor);
    if (actor.role !== 'master') {
        const [assignment] = await tx.select().from(adminSectors)
            .where(and(eq(adminSectors.adminId, actor.id), eq(adminSectors.sectorId, id)));
        if (!assignment) {
            if (hideUnassigned) throw new AppError('Account not found', 404);
            deny();
        }
    }
    const [sector] = await tx.select({ id: sectors.id }).from(sectors)
        .where(and(eq(sectors.id, id), isNull(sectors.deletedAt))).for('share');
    if (!sector) throw new AppError('Active sector required', 400);
}

export type AccountOperation = 'read' | 'edit' | 'status' | 'role' | 'permissions' | 'assign' | 'issue';
export async function authorizeAccount(tx: Transaction, actor: Account, target: Account, operation: AccountOperation) {
    requireAdministrator(actor);
    if ((operation === 'read' || operation === 'edit') && target.id === actor.id) return;
    if (actor.role === 'admin' && target.id !== actor.id) {
        if (target.role !== 'user') throw new AppError('Account not found', 404);
        await requireSector(tx, actor, target.sectorId!, true);
    }
    if (target.role === 'master' || target.id === actor.id) deny();
    if (operation === 'role' || operation === 'assign' || target.role === 'admin') requireMaster(actor);
}

// All administrative reads and writes recheck the session after locking the same
// user rows as login, reset, revocation and assignment changes, in stable order.
export function withActor<T>(identity: Identity, targetId: string | undefined,
    action: (tx: Transaction, actor: Account, target: Account) => Promise<T>, allowPending = false,
    relatedIds: string[] = [], changesHierarchy = false) {
    return db.transaction(async tx => {
        // Take the hierarchy lock before account locks so revocations and authorized
        // operations have a consistent order across API instances.
        await tx.execute(changesHierarchy ? sql`select pg_advisory_xact_lock(1937010539, 2)`
            : sql`select pg_advisory_xact_lock_shared(1937010539, 2)`);
        const ids = [identity.userId, ...relatedIds];
        if (targetId) ids.push(targetId);
        const rows = await tx.select(accountFields).from(users).where(inArray(users.id, ids)).orderBy(users.id).for('update');
        const actor = rows.find(row => row.id === identity.userId);
        if (!actor || actor.deletedAt) throw unauthorized();
        const [session] = await tx.select({ id: userSessions.id }).from(userSessions).where(and(
            eq(userSessions.id, identity.sessionId), eq(userSessions.userId, actor.id), liveSession()));
        if (!session) throw unauthorized();
        if (!allowPending && actor.mustChangePassword) deny();
        const target = targetId ? rows.find(row => row.id === targetId) : actor;
        if (!target) throw new AppError('Account not found', 404);
        return action(tx, actor, target);
    });
}

type Event = typeof auditEvents.$inferInsert;
export function audit(tx: Transaction, actorId: string, operation: Event['operation'], resource: Event['resource'],
    recordId: string, changedFields: Event['changedFields'], detail: Pick<Event, 'sectorId' | 'recordName' | 'permissionResource' | 'permissionOperation' | 'corrections'> = {}) {
    return tx.insert(auditEvents).values({ actorId, operation, resource, recordId, changedFields, ...detail });
}
