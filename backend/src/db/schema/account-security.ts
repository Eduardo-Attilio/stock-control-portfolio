import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';

export const userSessions = pgTable('user_sessions', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, table => [
    check('sessions_token_digest', sql`${table.tokenHash} ~ '^[a-f0-9]{64}$'`),
    check('sessions_expiry', sql`${table.expiresAt} > ${table.createdAt}`),
    check('sessions_revocation', sql`${table.revokedAt} IS NULL OR ${table.revokedAt} >= ${table.createdAt}`),
]);

export const passwordResetCodes = pgTable('password_reset_codes', {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id),
    codeHash: text('code_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull().default(sql`now() + interval '15 minutes'`),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
}, table => [
    check('reset_code_digest', sql`${table.codeHash} ~ '^[a-f0-9]{64}$'`),
    check('reset_code_lifetime', sql`${table.expiresAt} = ${table.createdAt} + interval '15 minutes'`),
    check('reset_code_consumption', sql`${table.consumedAt} IS NULL OR
        (${table.consumedAt} >= ${table.createdAt} AND ${table.consumedAt} < ${table.expiresAt})`),
]);
