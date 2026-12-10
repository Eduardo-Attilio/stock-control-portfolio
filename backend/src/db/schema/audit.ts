import { jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';
import { sectors } from './sectors';
import { permissionResource, permissionOperation } from './access';

export const auditOperation = pgEnum('audit_operation', ['create', 'update', 'deactivate', 'reactivate', 'grant', 'revoke', 'purge']);
export const auditResource = pgEnum('audit_resource', ['users', 'sectors', 'admin_sectors', 'user_permissions', 'categories', 'products', 'moves', 'user_sessions', 'password_reset_codes']);
// Store only explicitly selected catalog corrections and never credential values.
export const auditField = pgEnum('audit_field', ['name', 'email', 'avatar', 'role', 'sector', 'status', 'permissions', 'category', 'unit', 'price', 'quantity', 'limits', 'nature', 'credential_status']);

export type CatalogCorrection = {
    field: 'name' | 'categoryId' | 'unitType' | 'minimumQuantity' | 'maximumQuantity';
    before: string;
    after: string;
};

export const auditEvents = pgTable('audit_events', {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').notNull().references(() => users.id),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    operation: auditOperation('operation').notNull(),
    resource: auditResource('resource').notNull(),
    recordId: uuid('record_id').notNull(),
    recordName: text('record_name'),
    sectorId: uuid('sector_id').references(() => sectors.id),
    permissionResource: permissionResource('permission_resource'),
    permissionOperation: permissionOperation('permission_operation'),
    corrections: jsonb('corrections').$type<CatalogCorrection[]>(),
    changedFields: auditField('changed_fields').array().notNull().default([]),
});
