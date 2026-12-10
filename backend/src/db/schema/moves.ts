import { sql } from 'drizzle-orm';
import { bigint, boolean, check, foreignKey, index, numeric, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { products } from "./products";
import { users } from "./users";

export const moveTypeEnum = pgEnum('move_type', ['in', 'out']);
export const moveNature = pgEnum('move_nature', ['normal', 'adjustment', 'reversal']);

export const moves = pgTable('moves', {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id').notNull().references(() => products.id),
    userId: uuid('user_id').notNull().references(() => users.id),
    type: moveTypeEnum('type').notNull(),
    nature: moveNature('nature').notNull().default('normal'),
    justification: text('justification'),
    originalMoveId: uuid('original_move_id'),
    isDemo: boolean('is_demo').notNull().default(false),
    quantity: numeric('quantity').notNull(),
    unitPrice: numeric('unit_price'),
    correctedQuantity: numeric('corrected_quantity'),
    correctedUnitPrice: numeric('corrected_unit_price'),
    legacy: boolean('legacy').notNull().default(false),
    position: bigint('position', { mode: 'bigint' }).generatedAlwaysAsIdentity(),
    createdAt: timestamp('created_at').notNull().defaultNow()
}, table => [
    unique('moves_id_product_unique').on(table.id, table.productId),
    index('moves_original_links').on(table.originalMoveId).where(sql`${table.originalMoveId} IS NOT NULL`),
    index('moves_product_chronology').on(table.productId, table.createdAt, table.position, table.id),
    uniqueIndex('moves_single_reversal').on(table.originalMoveId).where(sql`${table.nature} = 'reversal'`),
    check('moves_positive_quantity', sql`${table.quantity} < 'Infinity'::numeric AND
        (${table.quantity} > 0 OR (${table.quantity} = 0 AND ${table.correctedUnitPrice} IS NOT NULL))`),
    check('moves_valid_costs', sql`
        (${table.legacy} OR ${table.unitPrice} IS NOT NULL) AND
        (${table.unitPrice} IS NULL OR (${table.unitPrice} >= 0 AND ${table.unitPrice} < 'Infinity'::numeric)) AND
        (${table.correctedQuantity} IS NULL OR (${table.correctedQuantity} > 0 AND ${table.correctedQuantity} < 'Infinity'::numeric)) AND
        (${table.correctedUnitPrice} IS NULL OR (${table.correctedUnitPrice} >= 0 AND ${table.correctedUnitPrice} < 'Infinity'::numeric AND
            trunc(${table.correctedUnitPrice}, 4) = ${table.correctedUnitPrice})) AND
        ((${table.correctedQuantity} IS NULL AND ${table.correctedUnitPrice} IS NULL) OR
            (${table.nature} = 'adjustment' AND ${table.originalMoveId} IS NOT NULL)) AND
        (${table.legacy} OR ${table.nature} <> 'adjustment' OR ${table.originalMoveId} IS NULL OR
            ${table.correctedQuantity} IS NOT NULL OR ${table.correctedUnitPrice} IS NOT NULL)
    `),
    check('moves_justification_length', sql`${table.nature} = 'normal' OR
        char_length(btrim(${table.justification})) BETWEEN 10 AND 1000`),
    foreignKey({
        name: 'moves_original_same_product',
        columns: [table.originalMoveId, table.productId],
        foreignColumns: [table.id, table.productId],
    }),
    check('moves_require_justification', sql`${table.nature} = 'normal' OR
        (${table.justification} IS NOT NULL AND ${table.justification} ~ '[^[:space:]]')`),
    check('moves_original_reference', sql`
        (${table.nature} <> 'reversal' OR ${table.originalMoveId} IS NOT NULL) AND
        (${table.originalMoveId} IS NULL OR (${table.nature} <> 'normal' AND ${table.originalMoveId} <> ${table.id}))
    `),
]);

export const moveValuations = pgTable('move_valuations', {
    moveId: uuid('move_id').primaryKey().references(() => moves.id),
    quantity: numeric('quantity').notNull(),
    unitPrice: numeric('unit_price'),
}, table => [
    check('move_valuations_valid', sql`${table.quantity} > 0 AND ${table.quantity} < 'Infinity'::numeric AND
        (${table.unitPrice} IS NULL OR (${table.unitPrice} >= 0 AND ${table.unitPrice} < 'Infinity'::numeric))`),
]);

export type Move = typeof moves.$inferSelect;
export type NewMove = typeof moves.$inferInsert;
