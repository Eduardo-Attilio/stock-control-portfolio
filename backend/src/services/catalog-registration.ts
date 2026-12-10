import { eq, sql } from 'drizzle-orm';
import { categories, products, sectors } from '../db/schema';
import { AppError } from '../utils/apperror';
import { catalogNameConflictMessages, catalogNameKey } from '../utils/catalog-name';
import type { Transaction } from './account-policy';

const catalogs = { products, categories, sectors };

export async function requireAvailableCatalogName(tx: Transaction, catalog: keyof typeof catalogs, name: string) {
    const table = catalogs[catalog];
    const [existing] = await tx.select({ id: table.id }).from(table)
        .where(eq(catalogNameKey(table.name), catalogNameKey(sql`${name}::text`))).limit(1);
    if (existing) throw new AppError(catalogNameConflictMessages[catalog], 409);
}
