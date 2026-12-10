import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { adminSectors, auditEvents, sectors, users } from '../db/schema';
import { audit, requireAdministrator, requireMaster, requireSector, withActor, type Identity, type Transaction } from './account-policy';
import { AppError } from '../utils/apperror';
import { pruneEmployeePermissions, sectorPermissions } from './operation-policy';

import { catalogStatus } from './catalog-status';
import { requireAvailableCatalogName } from './catalog-registration';
import type { CatalogStatus } from '../validators/catalog-status.validator';

const fields = { id: sectors.id, name: sectors.name, deletedAt: sectors.deletedAt };

const hasHistory = sql<boolean>`exists (select 1 from ${auditEvents} as sector_event where sector_event.sector_id = sectors.id)`;
const hasUsers = sql<boolean>`exists (select 1 from ${users} as sector_user where sector_user.sector_id = sectors.id)`;
const hasAssignment = sql<boolean>`exists (
    select 1 from ${adminSectors} as sector_owner where sector_owner.sector_id = sectors.id
)`;

async function lockSector(tx: Transaction, id: string) {
    const [sector] = await tx.select(fields).from(sectors).where(eq(sectors.id, id)).for('update');
    if (!sector) throw new AppError('Sector not found', 404);
    return sector;
}

async function sectorReferences(tx: Transaction, id: string) {
    const [references] = await tx.select({ hasUsers, hasAssignment, hasHistory }).from(sectors).where(eq(sectors.id, id));
    return references;
}

export function listSectors(identity: Identity, status: CatalogStatus = 'all') {
    return withActor(identity, undefined, async (tx, actor) => {
        requireAdministrator(actor);
        const scope = actor.role === 'master' ? undefined : and(isNull(sectors.deletedAt), inArray(sectors.id,
            tx.select({ id: adminSectors.sectorId }).from(adminSectors).where(eq(adminSectors.adminId, actor.id))));
        const rows = await tx.select({
            ...fields, adminId: adminSectors.adminId,
            ...(actor.role === 'master' && { hasHistory, hasUsers }),
        }).from(sectors)
            .leftJoin(adminSectors, eq(adminSectors.sectorId, sectors.id)).where(and(scope, catalogStatus(sectors.deletedAt, status)))
            .orderBy(sql`${sectors.name} collate public.stock_pt_br`, sectors.id);
        const ceilings = await sectorPermissions(tx, rows.map(row => row.id));
        return rows.map(row => ({ ...row, directManagement: actor.role === 'master' && !row.deletedAt && row.adminId === null, employeePermissions: ceilings.filter(grant => grant.sectorId === row.id)
            .map(({ resource, operation }) => ({ resource, operation })) }));
    });
}

export function transferAssignment(identity: Identity, sectorId: string, fromAdminId: string, toAdminId: string) {
    return withActor(identity, toAdminId, async (tx, actor, target) => {
        requireMaster(actor);
        if (target.role !== 'admin' || target.deletedAt) throw new AppError('Active administrator required', 409);
        await requireSector(tx, actor, sectorId);
        const [changed] = await tx.update(adminSectors).set({ adminId: toAdminId })
            .where(and(eq(adminSectors.sectorId, sectorId), eq(adminSectors.adminId, fromAdminId)))
            .returning({ sectorId: adminSectors.sectorId });
        if (!changed) throw new AppError('Sector owner has changed', 409);
        await audit(tx, actor.id, 'revoke', 'admin_sectors', fromAdminId, ['sector'], { sectorId });
        await audit(tx, actor.id, 'grant', 'admin_sectors', toAdminId, ['sector'], { sectorId });
        await pruneEmployeePermissions(tx, actor.id, { sectorIds: [sectorId], keepPending: true });
    }, false, [fromAdminId], true);
}

export function createSector(identity: Identity, name: string) {
    return withActor(identity, undefined, async (tx, actor) => {
        requireMaster(actor);
        const [sector] = await tx.insert(sectors).values({ name, createdBy: actor.id, updatedBy: actor.id }).returning(fields);
        await audit(tx, actor.id, 'create', 'sectors', sector.id, ['name']);
        return sector;
    });
}

export function validateSectorCreation(identity: Identity, name: string) {
    return withActor(identity, undefined, (tx, actor) => {
        requireMaster(actor);
        return requireAvailableCatalogName(tx, 'sectors', name);
    });
}

export function editSector(identity: Identity, id: string, change: { name: string } | { active: boolean }) {
    return withActor(identity, undefined, async (tx, actor) => {
        requireMaster(actor);
        const sector = await lockSector(tx, id);
        if ('name' in change && sector.deletedAt) throw new AppError('Reative o setor antes de editá-lo.', 409);
        if ('name' in change && change.name === sector.name) return sector;
        if ('active' in change && change.active === !sector.deletedAt) return sector;
        if ('active' in change && !change.active) {
            const references = await sectorReferences(tx, id);
            if (references.hasUsers || references.hasAssignment) throw new AppError('Sector is still in use', 409);
        }
        const values = 'name' in change ? { name: change.name } : { deletedAt: change.active ? null : sql`now()` };
        const [updated] = await tx.update(sectors).set({ ...values, updatedBy: actor.id, updatedAt: sql`now()` })
            .where(eq(sectors.id, id)).returning(fields);
        await audit(tx, actor.id, 'name' in change ? 'update' : change.active ? 'reactivate' : 'deactivate',
            'sectors', id, ['name' in change ? 'name' : 'status'], 'name' in change ? {
                corrections: [{ field: 'name', before: sector.name, after: updated.name }],
            } : undefined);
        return updated;
    });
}

export function purgeSector(identity: Identity, id: string) {
    return withActor(identity, undefined, async (tx, actor) => {
        requireMaster(actor);
        const sector = await lockSector(tx, id);
        const references = await sectorReferences(tx, id);
        if (!sector.deletedAt || references.hasUsers || references.hasAssignment || references.hasHistory) {
            throw new AppError('Só é possível excluir definitivamente um setor inativo, sem vínculos e sem referências históricas.', 409);
        }
        await tx.delete(sectors).where(eq(sectors.id, id));
        await audit(tx, actor.id, 'purge', 'sectors', id, [], { recordName: sector.name });
    });
}
