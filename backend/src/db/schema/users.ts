import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { sectors } from './sectors';

export const userRole = pgEnum('user_role', ['master', 'admin', 'user']);

export const users = pgTable('users', {
    id: uuid('id').primaryKey().defaultRandom(),
    code: integer('code').generatedAlwaysAsIdentity({ startWith: 10000 }).notNull().unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    password: text('password').notNull(),
    avatar: text('avatar'),
    isAdmin: boolean('is_admin').notNull().default(false),
    role: userRole('role').notNull().default('user'),
    sectorId: uuid('sector_id').references(() => sectors.id),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdBy: uuid('created_by').references((): AnyPgColumn => users.id),
    updatedBy: uuid('updated_by').references((): AnyPgColumn => users.id),
    token: text('token'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow()
}, table => [
    uniqueIndex('users_single_master').on(table.role).where(sql`${table.role} = 'master'`),
    unique('users_id_role_unique').on(table.id, table.role),
    check('users_legacy_role', sql`${table.isAdmin} = (${table.role} IN ('admin', 'master'))`),
    check('users_master_active', sql`${table.role} <> 'master' OR ${table.deletedAt} IS NULL`),
    check('users_employee_sector', sql`${table.role} <> 'user' OR ${table.sectorId} IS NOT NULL`),
]);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
