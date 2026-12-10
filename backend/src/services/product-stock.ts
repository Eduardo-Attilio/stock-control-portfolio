import { and, eq, isNull } from 'drizzle-orm';
import { products } from '../db/schema';
import { AppError } from '../utils/apperror';
import type { Transaction } from './account-policy';

export const activeProduct = (id: string) => and(eq(products.id, id), isNull(products.deletedAt));
export const productNotFound = () => new AppError('Active product not found', 404);

export async function lockActiveProduct(tx: Transaction, id: string) {
    const [product] = await tx.select({ unitPrice: products.unitPrice, quantity: products.quantity, unitType: products.unitType, categoryId: products.categoryId })
        .from(products).where(activeProduct(id)).for('update');
    if (!product) throw productNotFound();
    return product;
}

export function stockQuantityLabel(quantity: string, unitType: typeof products.$inferSelect.unitType) {
    const amount = quantity.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    const unit = unitType === 'un' ? (amount === '1' ? 'unidade' : 'unidades') : unitType;
    return `${amount.replace('.', ',')} ${unit}`;
}
