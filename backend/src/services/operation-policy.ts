import { and, eq, exists, inArray, isNotNull, isNull, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { adminSectors, sectors, users, userPermissions, type permissionOperation, type permissionResource } from '../db/schema';
import { audit, deny, withActor, type Account, type Identity, type Transaction } from './account-policy';

export async function assignedSectors(tx: Transaction, adminId: string) {
    const assignments = await tx.select({ sectorId: adminSectors.sectorId }).from(adminSectors)
        .where(eq(adminSectors.adminId, adminId));
    return assignments.map(row => row.sectorId);
}

type Resource = (typeof permissionResource.enumValues)[number];
type Operation = (typeof permissionOperation.enumValues)[number];

export const directionOperation = (type: 'in' | 'out') => type === 'in' ? 'create_in' : 'create_out';
export const employeeOperation = (operation: Operation) => !['adjust', 'correct', 'reverse'].includes(operation);

const ceiling = alias(userPermissions, 'sector_permission_ceiling');
function sectorCeilings(tx: Transaction) {
    return tx.select({ sectorId: adminSectors.sectorId, resource: ceiling.resource, operation: ceiling.operation })
        .from(adminSectors)
        .innerJoin(users, eq(users.id, adminSectors.adminId))
        .innerJoin(sectors, eq(sectors.id, adminSectors.sectorId))
        .innerJoin(ceiling, eq(ceiling.userId, adminSectors.adminId))
        .where(and(isNull(users.deletedAt), eq(users.mustChangePassword, false), isNull(sectors.deletedAt)))
        .as('sector_ceilings');
}

export async function sectorPermissions(tx: Transaction, sectorIds: string[]) {
    if (!sectorIds.length) return [];
    const current = sectorCeilings(tx);
    const rows = await tx.select().from(current).where(inArray(current.sectorId, sectorIds));
    return rows.filter(row => employeeOperation(row.operation));
}

export async function operationalPermissions(tx: Transaction, actor: Account) {
    const columns = { resource: userPermissions.resource, operation: userPermissions.operation };
    if (actor.role === 'master') return [];
    if (actor.role === 'admin') return tx.select(columns).from(userPermissions).where(eq(userPermissions.userId, actor.id));
    if (!actor.sectorId) return [];
    const current = sectorCeilings(tx);
    const [sector] = await tx.select({ adminId: adminSectors.adminId }).from(sectors)
        .leftJoin(adminSectors, eq(adminSectors.sectorId, sectors.id))
        .where(and(eq(sectors.id, actor.sectorId), isNull(sectors.deletedAt)));
    if (!sector) return [];
    const applicable = sector.adminId === null
        ? eq(userPermissions.directGrant, true)
        : exists(tx.select({ sectorId: current.sectorId }).from(current).where(and(
            eq(current.sectorId, actor.sectorId), eq(current.resource, userPermissions.resource),
            eq(current.operation, userPermissions.operation))));
    const rows = await tx.select(columns).from(userPermissions).where(and(eq(userPermissions.userId, actor.id), applicable));
    return rows.filter(row => employeeOperation(row.operation));
}

export async function pruneEmployeePermissions(tx: Transaction, actorId: string,
    scope: { sectorIds: string[]; keepPending?: boolean; keepDirect?: boolean } | { employeeId: string }) {
    if ('sectorIds' in scope && !scope.sectorIds.length) return;
    const owner = alias(users, 'permission_owner');
    const keepPending = 'keepPending' in scope && scope.keepPending;
    const scopedEmployees = and(eq(users.role, 'user'),
        'sectorIds' in scope ? inArray(users.sectorId, scope.sectorIds) : eq(users.id, scope.employeeId));
    const employees = tx.select({ id: users.id }).from(users).where(and(scopedEmployees,
        'keepDirect' in scope && scope.keepDirect ? eq(userPermissions.directGrant, false) : undefined,
        notExists(tx.select({ id: adminSectors.adminId }).from(adminSectors)
            .innerJoin(owner, eq(owner.id, adminSectors.adminId))
            .innerJoin(sectors, eq(sectors.id, adminSectors.sectorId))
            .leftJoin(ceiling, and(eq(ceiling.userId, owner.id),
                eq(ceiling.resource, userPermissions.resource), eq(ceiling.operation, userPermissions.operation)))
            .where(and(eq(adminSectors.sectorId, users.sectorId), isNull(sectors.deletedAt), isNull(owner.deletedAt),
                or(keepPending ? eq(owner.mustChangePassword, true) : undefined,
                    and(eq(owner.mustChangePassword, false), isNotNull(ceiling.userId))))))));
    const revoked = await tx.delete(userPermissions).where(inArray(userPermissions.userId, employees)).returning();
    for (const { userId, resource, operation } of revoked) {
        await audit(tx, actorId, 'revoke', 'user_permissions', userId, ['permissions'],
            { permissionResource: resource, permissionOperation: operation });
    }
    // Grants retained under an effective administrator become delegated permanently.
    const delegated = tx.select({ id: users.id }).from(users)
        .innerJoin(adminSectors, eq(adminSectors.sectorId, users.sectorId))
        .innerJoin(owner, eq(owner.id, adminSectors.adminId))
        .where(and(scopedEmployees, isNull(owner.deletedAt), eq(owner.mustChangePassword, false)));
    await tx.update(userPermissions).set({ directGrant: false })
        .where(and(eq(userPermissions.directGrant, true), inArray(userPermissions.userId, delegated)));
}

export async function allowsOperation(tx: Transaction, actor: Account, resource: Resource, operation: Operation) {
    if (actor.role === 'master') return true;
    return (actor.role !== 'user' || employeeOperation(operation)) &&
        (await operationalPermissions(tx, actor)).some(grant => grant.resource === resource && grant.operation === operation);
}

export async function requireOperation(tx: Transaction, actor: Account, resource: Resource, operation: Operation) {
    if (!await allowsOperation(tx, actor, resource, operation)) deny();
}

export function withOperation<T>(identity: Identity, resource: Resource, operation: Operation,
    action: (tx: Transaction, actor: Account) => Promise<T>) {
    return withActor(identity, undefined, async (tx, actor) => {
        await requireOperation(tx, actor, resource, operation);
        return action(tx, actor);
    });
}
