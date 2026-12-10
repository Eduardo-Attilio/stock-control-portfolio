import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, pgEnum, pgTable, primaryKey, unique, uuid } from 'drizzle-orm/pg-core';
import { sectors } from './sectors';
import { userRole, users } from './users';

export const adminSectors = pgTable('admin_sectors', {
    adminId: uuid('admin_id').notNull(),
    role: userRole('role').notNull().default('admin'),
    sectorId: uuid('sector_id').notNull().references(() => sectors.id),
}, table => [
    primaryKey({ columns: [table.adminId, table.sectorId] }),
    unique('admin_sectors_one_owner').on(table.sectorId),
    check('admin_sectors_admin_only', sql`${table.role} = 'admin'`),
    foreignKey({ columns: [table.adminId, table.role], foreignColumns: [users.id, users.role] }),
]);

export const permissionResource = pgEnum('permission_resource', ['dashboard', 'categories', 'products', 'moves']);
export const permissionOperation = pgEnum('permission_operation', ['read', 'create', 'update', 'deactivate', 'adjust', 'correct', 'reverse', 'create_in', 'create_out']);

export const userPermissions = pgTable('user_permissions', {
    userId: uuid('user_id').notNull(),
    role: userRole('role').notNull().default('user'),
    resource: permissionResource('resource').notNull(),
    operation: permissionOperation('operation').notNull(),
    directGrant: boolean('direct_grant').notNull().default(false),
}, table => [
    primaryKey({ columns: [table.userId, table.resource, table.operation] }),
    check('user_permissions_direct_employee', sql`${table.role} = 'user' OR NOT ${table.directGrant}`),
    check('user_permissions_managed_roles', sql`${table.role} IN ('admin', 'user')`),
    foreignKey({ columns: [table.userId, table.role], foreignColumns: [users.id, users.role] }),
    check('user_permissions_valid_operation', sql`
        (${table.resource} IN ('categories', 'products') AND ${table.operation} IN ('read', 'create', 'update', 'deactivate')) OR
        (${table.resource} = 'dashboard' AND ${table.operation} = 'read') OR
        (${table.resource} = 'moves' AND (${table.operation} IN ('read', 'create_in', 'create_out') OR
            (${table.role} = 'admin' AND ${table.operation} IN ('adjust', 'correct', 'reverse'))))
    `),
]);
