import { and, count, eq, exists, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { adminSectors, sectors, users, userPermissions } from '../db/schema';
import { credentialAttempt } from './request-limits';
import { AppError } from '../utils/apperror';
import { audit, authorizeAccount, publicAccount, requireAdministrator, requireMaster, requireSector, sectorScope,
    withActor, accountFields, type Account, type AccountOperation, type Transaction, type Identity } from './account-policy';
import { catalogStatus } from './catalog-status';
import { invalidateCodes, issueCode, revokeSessions, verifyCurrentPassword } from './credential.service';
import { saveAvatar, deleteAvatar, readAvatar } from './file.service';
import { assignedSectors, employeeOperation, operationalPermissions, pruneEmployeePermissions, sectorPermissions } from './operation-policy';
import type { CreateAccount, ListUsersInput, Permission, UpdateAccess } from '../validators/user.validator';

type AccountProfile = { name: string; email: string; role: Account['role']; sectorId: string | null };

export async function insertAccount(tx: Transaction, data: AccountProfile, creator?: string, passwordHash?: string) {
    const [account] = await tx.insert(users).values({ ...data, password: passwordHash ?? '!', mustChangePassword: passwordHash === undefined,
        isAdmin: data.role !== 'user', createdBy: creator, updatedBy: creator }).returning(accountFields);
    await audit(tx, creator ?? account.id, 'create', 'users', account.id, ['name', 'email', 'role', 'sector'], { sectorId: data.sectorId });
    return publicAccount(account);
}

export async function provision(tx: Transaction, data: AccountProfile, creator?: string) {
    const account = await insertAccount(tx, data, creator);
    return { ...account, activation: await issueCode(tx, creator ?? account.id, account.id, true) };
}

type AccountCreator = Pick<Account, 'id' | 'role'>;

async function primarySector(tx: Transaction, actor: AccountCreator, role: CreateAccount['role'], sectorId?: string) {
    if (role === 'admin') {
        requireMaster(actor);
        if (sectorId) throw new AppError('Use sectorIds for administrators');
        return null;
    }
    if (!sectorId) throw new AppError('Select an active sector for the employee');
    await requireSector(tx, actor, sectorId);
    return sectorId;
}

export function createUser(identity: Identity, data: CreateAccount) {
    return withActor(identity, undefined, (tx, actor) => createManagedAccount(tx, actor, data), false, [], true);
}

async function requireAccountCreationConditions(tx: Transaction, actor: AccountCreator, data: CreateAccount) {
    requireAdministrator(actor);
    const sectorId = await primarySector(tx, actor, data.role, data.sectorId);
    if (data.role === 'admin' && !data.sectorIds?.length) throw new AppError('Select at least one sector');
    if (data.role !== 'admin' && data.sectorIds) throw new AppError('Only administrators can receive sector assignments');
    return sectorId;
}

export function validateUserCreation(identity: Identity, data: CreateAccount) {
    return withActor(identity, undefined, async (tx, actor) => {
        const sectorId = await requireAccountCreationConditions(tx, actor, data);
        for (const id of new Set(data.sectorIds)) {
            await requireSector(tx, actor, id);
            const [assignment] = await tx.select({ sectorId: adminSectors.sectorId }).from(adminSectors)
                .where(eq(adminSectors.sectorId, id));
            if (assignment) throw new AppError('Sector already assigned', 409);
        }
        await requireAssignablePermissions(tx, actor, data.role, data.permissions ?? [], sectorId);
        const [account] = await tx.select({ id: users.id }).from(users).where(eq(users.email, data.email));
        if (account) throw new AppError('Email already registered', 409);
    });
}

export async function createManagedAccount(tx: Transaction, actor: AccountCreator, data: CreateAccount, passwordHash?: string) {
    const sectorId = await requireAccountCreationConditions(tx, actor, data);
    const profile = { name: data.name, email: data.email, role: data.role, sectorId };
    const account = passwordHash === undefined
        ? await provision(tx, profile, actor.id)
        : await insertAccount(tx, profile, actor.id, passwordHash);
    const permissions = data.permissions ?? [];
    await replacePermissions(tx, actor, account.id, data.role, permissions, sectorId);
    if (data.sectorIds) await replaceSectors(tx, actor, account.id, data.sectorIds);
    return account;
}

export function listUsers(identity: Identity, { offset, limit, status, name, role, sectorId }: ListUsersInput) {
    return withActor(identity, undefined, async (tx, actor) => {
        const state = catalogStatus(users.deletedAt, status);
        const sector = sectorId ? or(eq(users.sectorId, sectorId), exists(tx.select({ id: adminSectors.adminId })
            .from(adminSectors).where(and(eq(adminSectors.adminId, users.id), eq(adminSectors.sectorId, sectorId))))) : undefined;
        const pattern = name ? '%' + name.replace(/[\\%_]/g, '\\$&') + '%' : undefined;
        const criteria = and(sectorScope(actor, tx), state, sector,
            role ? eq(users.role, role) : undefined, pattern ? ilike(users.name, pattern) : undefined);
        const roleOrder = sql`case ${users.role} when 'master' then 0 when 'admin' then 1 else 2 end`;
        const matching = tx.select({ total: count().as('total') }).from(users).where(criteria).as('matching');
        const page = tx.select({
            ...accountFields,
            roleOrder: roleOrder.as('role_order'),
            sectorName: sql`${sectors.name}`.as('sector_name'),
            orderedSectorId: sql`${sectors.id}`.as('ordered_sector_id'),
        }).from(users).leftJoin(sectors, eq(sectors.id, users.sectorId)).where(criteria)
            .orderBy(roleOrder, sql`${sectors.name} collate public.stock_pt_br`, sectors.id,
                sql`${users.name} collate public.stock_pt_br`, users.id).offset(offset).limit(limit).as('page');
        const result = await tx.select().from(matching).leftJoin(page, sql`true`)
            .orderBy(page.roleOrder, sql`${page.sectorName} collate public.stock_pt_br`, page.orderedSectorId,
                sql`${page.name} collate public.stock_pt_br`, page.id);
        const rows = result.flatMap(({ page }) => page ? [page] : []);
        const adminIds = rows.filter(row => row.role === 'admin').map(row => row.id);
        const assignments = adminIds.length ? await tx.select({ adminId: adminSectors.adminId, sectorId: adminSectors.sectorId })
            .from(adminSectors).where(inArray(adminSectors.adminId, adminIds)) : [];
        const byAdmin = new Map<string, string[]>();
        for (const { adminId, sectorId } of assignments) {
            const sectors = byAdmin.get(adminId) ?? [];
            sectors.push(sectorId);
            byAdmin.set(adminId, sectors);
        }
        return { total: result[0].matching.total, data: rows.map(row => ({ ...publicAccount(row), sectorIds: byAdmin.get(row.id) ?? [] })) };
    });
}

function manage<T>(identity: Identity, id: string, operation: AccountOperation,
    action: (tx: Transaction, actor: Account, target: Account) => Promise<T>) {
    return withActor(identity, id, async (tx, actor, target) => {
        await authorizeAccount(tx, actor, target, operation);
        if (target.deletedAt && operation !== 'status' && operation !== 'read') throw new AppError('Account inactive', 409);
        return action(tx, actor, target);
    }, false, [], operation !== 'read');
}

export function checkEdit(identity: Identity, id: string) {
    return manage(identity, id, 'edit', async () => {});
}

export function getUser(identity: Identity, id: string) {
    return manage(identity, id, 'read', (tx, _actor, target) => profileWithAccess(tx, target));
}

async function profileWithAccess(tx: Transaction, target: Account) {
    const assigned = target.role === 'admin'
        ? await tx.select({ id: adminSectors.sectorId }).from(adminSectors).where(eq(adminSectors.adminId, target.id))
        : [];
    const permissions = await operationalPermissions(tx, target);
    return { ...publicAccount(target), sectorIds: assigned.map(row => row.id), permissions };
}

export function getOwnProfile(identity: Identity) {
    return withActor(identity, undefined, async (tx, actor) => actor.mustChangePassword
        ? { id: actor.id, mustChangePassword: true }
        : profileWithAccess(tx, actor), true);
}

export function getAvatar(identity: Identity, id: string) {
    return withActor(identity, id, async (tx, actor, target) => {
        if (actor.id !== target.id) {
            if (actor.role === 'user') throw new AppError('Account not found', 404);
            await authorizeAccount(tx, actor, target, 'read');
        }
        return readAvatar(target.avatar);
    });
}

export async function updateProfile(identity: Identity, id: string | undefined,
    data: { name?: string; email?: string; currentPassword?: string; removeAvatar?: true },
    file?: Express.Multer.File, access?: UpdateAccess, origin = 'local') {
    if (file && data.removeAvatar) throw new AppError('Choose upload or removal');
    // Route middleware authorizes uploads before parsing. The transaction verifies it again before linking.
    const uploaded = file ? await saveAvatar(file.buffer) : undefined;
    let replaced: string | null = null;
    try {
        const result = await withActor(identity, id, async (tx, actor, target) => {
            if (id) await authorizeAccount(tx, actor, target, 'edit');
            if (target.deletedAt) throw new AppError('Account inactive', 409);
            const name = data.name !== target.name ? data.name : undefined;
            if (name !== undefined) requireMaster(actor);
            const ownEmailChanged = actor.id === target.id && data.email !== undefined && data.email !== target.email;
            if (ownEmailChanged) {
                if (!data.currentPassword) throw new AppError('Current password required', 400);
                await credentialAttempt('edit-email', actor.id, origin,
                    () => verifyCurrentPassword(tx, actor.id, data.currentPassword!));
            }
            if (access) target = await updateAccess(tx, actor, target, access);
            const avatar = data.removeAvatar ? null : uploaded;
            if (avatar !== undefined) replaced = target.avatar;
            const fields: ('name' | 'email' | 'avatar')[] = [];
            if (name !== undefined) fields.push('name');
            if (data.email !== undefined && data.email !== target.email) fields.push('email');
            if (avatar !== undefined && avatar !== target.avatar) fields.push('avatar');
            if (!fields.length) return publicAccount(target);
            const [row] = await tx.update(users).set({ name, email: data.email, avatar,
                updatedBy: actor.id, updatedAt: sql`clock_timestamp()` }).where(eq(users.id, target.id)).returning(accountFields);
            await audit(tx, actor.id, 'update', 'users', target.id, fields, {
                corrections: name === undefined ? undefined : [{ field: 'name', before: target.name, after: name }],
            });
            return publicAccount(row);
        }, false, [], access !== undefined);
        if (replaced) await deleteAvatar(replaced);
        return result;
    } catch (error) {
        // Only the uncommitted upload may be removed on rollback.
        if (uploaded) await deleteAvatar(uploaded);
        throw error;
    }
}

async function replaceSectors(tx: Transaction, actor: AccountCreator, id: string, desired: string[]) {
    const current = await tx.select().from(adminSectors).where(eq(adminSectors.adminId, id));
    for (const sectorId of new Set(desired)) {
        if (current.some(row => row.sectorId === sectorId)) continue;
        await requireSector(tx, actor, sectorId);
        // A free sector can carry only explicitly authorized direct grants into an assignment.
        await pruneEmployeePermissions(tx, actor.id, { sectorIds: [sectorId], keepDirect: true });
        const [assigned] = await tx.insert(adminSectors).values({ adminId: id, sectorId })
            .onConflictDoNothing().returning({ sectorId: adminSectors.sectorId });
        if (!assigned) throw new AppError('Sector already assigned', 409);
        await audit(tx, actor.id, 'grant', 'admin_sectors', id, ['sector'], { sectorId });
    }
    for (const row of current) {
        if (desired.includes(row.sectorId)) continue;
        await tx.delete(adminSectors).where(and(eq(adminSectors.adminId, id), eq(adminSectors.sectorId, row.sectorId)));
        await audit(tx, actor.id, 'revoke', 'admin_sectors', id, ['sector'], { sectorId: row.sectorId });
    }
    const affected = [...new Set([...current.map(row => row.sectorId), ...desired])];
    await pruneEmployeePermissions(tx, actor.id, { sectorIds: affected, keepPending: true });
}

async function requireAssignablePermissions(tx: Transaction, actor: AccountCreator, role: 'admin' | 'user', desired: Permission[], sectorId?: string | null) {
    if (role === 'user' && desired.some(({ operation }) => !employeeOperation(operation))) {
        throw new AppError('Advanced movements require an administrator');
    }
    if (role === 'user' && desired.length) {
        if (actor.role === 'master' && sectorId) {
            const [sector] = await tx.select({ adminId: adminSectors.adminId }).from(sectors)
                .leftJoin(adminSectors, eq(adminSectors.sectorId, sectors.id))
                .where(and(eq(sectors.id, sectorId), isNull(sectors.deletedAt)));
            if (sector?.adminId === null) return true;
        }
        const ceiling = await sectorPermissions(tx, sectorId ? [sectorId] : []);
        if (desired.some(grant => !ceiling.some(limit => limit.resource === grant.resource && limit.operation === grant.operation))) {
            throw new AppError('Permission exceeds the sector administrator limit', 403);
        }
    }
    return false;
}

async function replacePermissions(tx: Transaction, actor: AccountCreator, id: string, role: 'admin' | 'user',
    desired: Permission[], sectorId?: string | null) {
    const directGrant = await requireAssignablePermissions(tx, actor, role, desired, sectorId);
    const columns = { resource: userPermissions.resource, operation: userPermissions.operation, directGrant: userPermissions.directGrant };
    const current = await tx.select(columns).from(userPermissions).where(eq(userPermissions.userId, id));
    const key = (p: Permission) => p.resource + '/' + p.operation;
    const desiredMap = new Map(desired.map(p => [key(p), p]));
    const currentGrants = new Map(current.map(grant => [key(grant), grant.directGrant]));
    for (const [name, p] of desiredMap) {
        if (currentGrants.get(name) === directGrant) continue;
        await tx.insert(userPermissions).values({ userId: id, role, ...p, directGrant })
            .onConflictDoUpdate({ target: [userPermissions.userId, userPermissions.resource, userPermissions.operation],
                set: { directGrant } });
        await audit(tx, actor.id, 'grant', 'user_permissions', id, ['permissions'],
            { permissionResource: p.resource, permissionOperation: p.operation });
    }
    for (const p of current) {
        if (desiredMap.has(key(p))) continue;
        await tx.delete(userPermissions).where(and(eq(userPermissions.userId, id),
            eq(userPermissions.resource, p.resource), eq(userPermissions.operation, p.operation)));
        await audit(tx, actor.id, 'revoke', 'user_permissions', id, ['permissions'],
            { permissionResource: p.resource, permissionOperation: p.operation });
    }
    if (role === 'admin') {
        await pruneEmployeePermissions(tx, actor.id, { sectorIds: await assignedSectors(tx, id), keepPending: true });
    }
}

export function assignSectors(identity: Identity, id: string, desired: string[]) {
    return manage(identity, id, 'assign', async (tx, actor, target) => {
        if (target.role !== 'admin') throw new AppError('Administrator required');
        await replaceSectors(tx, actor, id, desired);
    });
}

export function grantPermissions(identity: Identity, id: string, permissions: Permission[]) {
    return manage(identity, id, 'permissions', async (tx, actor, target) => {
        if (target.role === 'master') throw new AppError('Managed account required', 403);
        await replacePermissions(tx, actor, id, target.role, permissions, target.sectorId);
    });
}

async function applyTransfer(tx: Transaction, actor: Account, target: Account, sectorId: string) {
    if (target.role !== 'user') throw new AppError('Employee required', 403);
    await requireSector(tx, actor, sectorId);
    if (target.sectorId === sectorId) return target;
    const [updated] = await tx.update(users).set({ sectorId, updatedBy: actor.id, updatedAt: sql`now()` })
        .where(eq(users.id, target.id)).returning(accountFields);
    await audit(tx, actor.id, 'update', 'users', target.id, ['sector'], { sectorId });
    if (target.sectorId) await audit(tx, actor.id, 'update', 'users', target.id, ['sector'], { sectorId: target.sectorId });
    await pruneEmployeePermissions(tx, actor.id, { employeeId: target.id });
    await invalidateCodes(tx, target.id);
    if (target.mustChangePassword) await revokeSessions(tx, target.id, actor.id);
    return updated;
}

export function transfer(identity: Identity, id: string, sectorId: string) {
    return manage(identity, id, 'edit', async (tx, actor, target) => {
        await applyTransfer(tx, actor, target, sectorId);
    });
}

async function updateAccess(tx: Transaction, actor: Account, target: Account, access: UpdateAccess) {
    const changingRole = access.role !== undefined && access.role !== target.role;
    if (access.role !== undefined) await authorizeAccount(tx, actor, target, 'role');
    const role = access.role ?? target.role;
    if (access.sectorIds !== undefined) {
        await authorizeAccount(tx, actor, target, 'assign');
        if (role !== 'admin') throw new AppError('Administrator required');
    }
    if (access.permissions !== undefined) {
        await authorizeAccount(tx, actor, target, 'permissions');
    }
    if (access.sectorId !== undefined && role !== 'user') throw new AppError('Employee required');
    if (changingRole && role !== 'master') {
        if (role === 'admin' && !access.sectorIds?.length) throw new AppError('Select at least one sector');
        if (role === 'user' && !access.sectorId) throw new AppError('Active sector required');
        target = await applyRoleChange(tx, actor, target, role, access.sectorId);
    } else if (access.sectorId !== undefined && access.sectorId !== target.sectorId) {
        target = await applyTransfer(tx, actor, target, access.sectorId);
    }
    const permissions = access.permissions;
    if (permissions !== undefined && role !== 'master') await replacePermissions(tx, actor, target.id, role, permissions, target.sectorId);
    if (access.sectorIds !== undefined) await replaceSectors(tx, actor, target.id, access.sectorIds);
    return target;
}

async function applyRoleChange(tx: Transaction, actor: Account, target: Account, role: CreateAccount['role'], sector?: string) {
    const sectorId = await primarySector(tx, actor, role, sector);
    await replaceSectors(tx, actor, target.id, []);
    if (target.role !== 'master') await replacePermissions(tx, actor, target.id, target.role, []);
    await invalidateCodes(tx, target.id);
    await revokeSessions(tx, target.id, actor.id);
    const [updated] = await tx.update(users)
        .set({ role, isAdmin: role === 'admin', sectorId, updatedBy: actor.id, updatedAt: sql`now()` })
        .where(eq(users.id, target.id)).returning(accountFields);
    await audit(tx, actor.id, 'update', 'users', target.id, ['role', 'sector'], { sectorId });
    if (target.sectorId && target.sectorId !== sectorId) {
        await audit(tx, actor.id, 'update', 'users', target.id, ['sector'], { sectorId: target.sectorId });
    }
    return updated;
}

export function changeRole(identity: Identity, id: string, access: UpdateAccess) {
    return manage(identity, id, 'role', async (tx, actor, target) => {
        if (target.role === access.role) throw new AppError('Account already has this role', 409);
        await updateAccess(tx, actor, target, access);
    });
}

export function setActive(identity: Identity, id: string, active: boolean) {
    return manage(identity, id, 'status', async (tx, actor, target) => {
        if (active === !target.deletedAt) return;
        if (active && target.role === 'user') await requireSector(tx, actor, target.sectorId!);
        if (!active) {
            if (target.role === 'admin') await replaceSectors(tx, actor, id, []);
            await revokeSessions(tx, id, actor.id);
            await invalidateCodes(tx, id);
        }
        await tx.update(users).set({ deletedAt: active ? null : sql`now()`, updatedBy: actor.id, updatedAt: sql`now()` })
            .where(eq(users.id, id));
        await audit(tx, actor.id, active ? 'reactivate' : 'deactivate', 'users', id, ['status']);
    });
}

export function issueCredential(identity: Identity, id: string) {
    return manage(identity, id, 'issue', async (tx, actor, target) => ({
        ...await issueCode(tx, actor.id, id, target.mustChangePassword), activation: target.mustChangePassword, userCode: target.code,
    }));
}
