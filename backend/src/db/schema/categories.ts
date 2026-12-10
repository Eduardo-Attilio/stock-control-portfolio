import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from './users';
import { catalogNameIndexes, catalogNameKey } from '../../utils/catalog-name';

export const categories = pgTable('categories', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    createdBy: uuid('created_by').references(() => users.id),
    updatedBy: uuid('updated_by').references(() => users.id),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow()
}, table => [uniqueIndex(catalogNameIndexes.categories).on(catalogNameKey(table.name))]);

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
