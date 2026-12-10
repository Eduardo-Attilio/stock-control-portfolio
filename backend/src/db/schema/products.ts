import { sql } from 'drizzle-orm';
import { check, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { categories } from "./categories";
import { users } from './users';
import { catalogNameIndexes, catalogNameKey } from '../../utils/catalog-name';

export const unitTypeEnum = pgEnum('unit_type', ['kg', 'g', 'l', 'ml', 'un']);

export const products = pgTable('products', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    categoryId: uuid('category_id').notNull().references(() => categories.id),
    unitPrice: numeric('unit_price'),
    referenceUnitPrice: numeric('reference_unit_price'),
    unitType: unitTypeEnum('unit_type').notNull().default('un'),
    quantity: numeric('quantity').notNull().default('0'),
    minimumQuantity: numeric('minimum_quantity').notNull().default('0'),
    maximumQuantity: numeric('maximum_quantity').notNull().default('0'),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow()
}, table => [
    uniqueIndex(catalogNameIndexes.products).on(catalogNameKey(table.name)),
    check('products_nonnegative_stock', sql`${table.quantity} >= 0 AND ${table.quantity} < 'Infinity'::numeric`),
    check('products_valid_costs', sql`(${table.unitPrice} >= 0 AND ${table.unitPrice} < 'Infinity'::numeric) AND
        (${table.referenceUnitPrice} >= 0 AND ${table.referenceUnitPrice} < 'Infinity'::numeric)`),
    check('products_stock_limits', sql`${table.minimumQuantity} >= 0 AND
        ${table.maximumQuantity} >= ${table.minimumQuantity} AND ${table.maximumQuantity} < 'Infinity'::numeric`),
]);

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
