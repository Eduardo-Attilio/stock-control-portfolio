import { and, eq, isNull, sql } from 'drizzle-orm';
import { moves, moveValuations, products } from '../db/schema';
import type { DateRangeInput } from '../validators/date-range.validator';
import { requireMaster, type Account, type Transaction } from './account-policy';
import { visiblePrice } from './financial-policy';
import { costHistoryField, productFields } from './product.service';
import { moveLocalDay, movePeriod } from './move-period';

export async function getInventoryValue(tx: Transaction, actor: Account) {
    requireMaster(actor);
    const [result] = await tx.select({
        totalValue: sql<number | null>`CASE
            WHEN COUNT(*) FILTER (WHERE ${products.unitPrice} IS NULL AND ${products.quantity} > 0) > 0 THEN NULL
            ELSE COALESCE(SUM(${products.quantity} * ${products.unitPrice}), 0) END`,
    }).from(products).where(isNull(products.deletedAt));
    return result ? result.totalValue : 0;
}

export async function getMovesSummary(tx: Transaction, actor: Account, range: DateRangeInput) {
    const isMaster = actor.role === 'master';
    const rows = await tx.select({
        type: moves.type,
        count: sql<number>`COUNT(*)`,
        totalValue: isMaster ? sql<number | null>`CASE WHEN COUNT(${moveValuations.unitPrice}) = COUNT(*)
            THEN SUM(${moveValuations.quantity} * ${moveValuations.unitPrice}) ELSE NULL END` : sql<null>`NULL`,
    }).from(moves).innerJoin(moveValuations, eq(moveValuations.moveId, moves.id))
        .where(movePeriod(range)).groupBy(moves.type);

    const movementSummary = (type: 'in' | 'out') => {
        const row = rows.find(row => row.type === type);
        return { count: row?.count ?? 0, ...(isMaster && { value: row ? row.totalValue : 0 }) };
    };
    return { in: movementSummary('in'), out: movementSummary('out') };
}

export async function getMovesGraph(tx: Transaction, actor: Account, range: DateRangeInput) {
    requireMaster(actor);
    return tx.select({ date: moveLocalDay, totalValue: sql<number | null>`CASE WHEN COUNT(${moveValuations.unitPrice}) = COUNT(*)
        THEN SUM(${moveValuations.quantity} * ${moveValuations.unitPrice}) ELSE NULL END` })
        .from(moves).innerJoin(moveValuations, eq(moveValuations.moveId, moves.id))
        .where(and(eq(moves.type, 'out'), movePeriod(range)))
        .groupBy(({ date }) => date).orderBy(({ date }) => date);
}

export async function getLowStockProducts(tx: Transaction, actor: Account) {
    const rows = await tx.select({ ...productFields, ...(actor.role === 'master' && costHistoryField) }).from(products)
        .where(and(isNull(products.deletedAt), sql`${products.quantity} <= (${products.minimumQuantity} * 1.1)`))
        .orderBy(products.quantity);
    return rows.map(row => visiblePrice(actor, row));
}

export async function getStagnantProducts(tx: Transaction, actor: Account, range: DateRangeInput) {
    const rows = await tx.select({ ...productFields, ...(actor.role === 'master' && costHistoryField) }).from(products)
        .where(and(isNull(products.deletedAt), sql`${products.id} NOT IN (
            SELECT ${moves.productId} FROM ${moves} JOIN ${moveValuations} ON ${moveValuations.moveId} = ${moves.id}
            WHERE ${and(eq(moves.type, 'out'), movePeriod(range))}
        )`));
    return rows.map(row => visiblePrice(actor, row));
}
