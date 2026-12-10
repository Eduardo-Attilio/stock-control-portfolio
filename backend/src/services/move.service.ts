import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { moves, moveValuations, products, users, type Move } from '../db/schema';
import { AppError } from '../utils/apperror';
import type { CorrectionInput, ListMovesInput } from '../validators/move.validator';
import { audit, requireAdministrator, type Account, type Transaction } from './account-policy';
import { visiblePrice } from './financial-policy';
import { allowsOperation, directionOperation, requireOperation } from './operation-policy';
import { movePeriod } from './move-period';
import { requireActiveCategory } from './category.service';
import { lockActiveProduct, stockQuantityLabel } from './product-stock';

const moveFields = {
    id: moves.id,
    productId: moves.productId,
    userId: moves.userId,
    type: moves.type,
    nature: moves.nature,
    justification: moves.justification,
    originalMoveId: moves.originalMoveId,
    quantity: moves.quantity,
    unitPrice: moves.unitPrice,
    correctedUnitPrice: moves.correctedUnitPrice,
    correctedQuantity: moves.correctedQuantity,
    createdAt: moves.createdAt,
};

type MoveData = Pick<Move, 'productId' | 'type' | 'quantity'>;
type UnlinkedMove = Omit<MoveData, 'type'> & (
    { nature: 'normal'; type: 'in'; unitPrice: string } |
    { nature: 'normal'; type: 'out' } |
    { nature: 'adjustment'; type: Move['type']; justification: string }
);
type LinkedMove = MoveData & { nature: 'reversal'; justification: string; originalMoveId: string };

const child = alias(moves, 'linked_move');
const correctionCount = sql<number>`count(${child.id}) filter (where ${child.nature} = 'adjustment')::int`;
const movePosition = sql`case when not ${moves.legacy} then ${moves.position} end`;

function moveCriteria(filters: ListMovesInput) {
    return and(
        movePeriod(filters),
        filters.id ? eq(moves.id, filters.id) : undefined,
        filters.originalMoveId ? eq(moves.originalMoveId, filters.originalMoveId) : undefined,
        filters.productId ? eq(moves.productId, filters.productId) : undefined,
        filters.type ? eq(moves.type, filters.type) : undefined,
        filters.nature ? eq(moves.nature, filters.nature) : undefined,
    );
}

function readMoves(tx: Transaction, filters: ListMovesInput) {
    return tx.select({
        ...moveFields,
        productName: sql<string>`${products.name}`.as('product_name'),
        userName: sql<string>`${users.name}`.as('user_name'),
        userCode: users.code,
        activeProduct: isNull(products.deletedAt).as('active_product'),
        correctionCount: correctionCount.as('correction_count'),
        effectiveQuantity: sql<string | null>`${moveValuations.quantity}`.as('effective_quantity'),
        effectiveUnitPrice: sql<string | null>`${moveValuations.unitPrice}`.as('effective_unit_price'),
        correctionsCancel: sql<boolean>`${moveValuations.quantity} = ${moves.quantity}`.as('corrections_cancel'),
        isReversed: sql<boolean>`count(${child.id}) filter (where ${child.nature} = 'reversal') > 0`.as('is_reversed'),
        reversalStockAvailable: sql<boolean>`${moves.type} = 'out' or ${products.quantity} >= ${moves.quantity}`.as('reversal_stock_available'),
        sortPosition: movePosition.as('sort_position'),
    }).from(moves)
        .innerJoin(products, eq(moves.productId, products.id))
        .innerJoin(users, eq(moves.userId, users.id))
        .leftJoin(moveValuations, eq(moveValuations.moveId, moves.id))
        .leftJoin(child, eq(child.originalMoveId, moves.id))
        .where(moveCriteria(filters))
        .groupBy(moves.id, products.id, users.id, moveValuations.moveId)
        .orderBy(desc(moves.createdAt), sql`${movePosition} desc nulls last`, desc(moves.id))
        .offset(filters.offset).limit(filters.limit);
}

type MovementRow = Awaited<ReturnType<typeof readMoves>>[number];

async function movementActions(tx: Transaction, actor: Account) {
    const [correct, reverse] = actor.role === 'user' ? [false, false] : await Promise.all([
        allowsOperation(tx, actor, 'moves', 'correct'),
        allowsOperation(tx, actor, 'moves', 'reverse'),
    ]);
    return { correct, reverse };
}

function presentMove(actor: Account, row: MovementRow, actions: Awaited<ReturnType<typeof movementActions>>) {
    const { activeProduct, reversalStockAvailable, correctionsCancel, effectiveQuantity, sortPosition: _sortPosition, ...move } = row;
    const eligible = activeProduct && !move.isReversed && move.originalMoveId === null;
    return visiblePrice(actor, {
        ...move, adjustmentKind: move.nature === 'adjustment' ? (move.originalMoveId ? 'correction' : 'physical') : null,
        effectiveQuantity: move.nature === 'normal' && !move.isReversed ? effectiveQuantity : null,
        canCorrect: actions.correct && eligible && move.nature === 'normal',
        canReverse: actions.reverse && eligible && correctionsCancel && reversalStockAvailable,
    });
}

type LockedProduct = Awaited<ReturnType<typeof lockActiveProduct>>;
type DemoEvent = { createdAt: Date; isDemo: true };

function currentEventTime(productId: string) {
    // Use the clock after acquiring the row lock. The identity orders equal timestamps.
    return sql`greatest(clock_timestamp() at time zone 'UTC',
        (select max(${moves.createdAt}) from ${moves} where ${moves.productId} = ${productId}))`;
}

async function appendMove(tx: Transaction, actor: Account, data: UnlinkedMove | LinkedMove, product: LockedProduct,
    incomingCost: string | null, requestId?: string, demo?: DemoEvent) {
    const amount = sql`${data.quantity}::numeric`;
    const [positive] = await tx.execute<{ enough: boolean; hasStock: boolean }>(sql`
        select ${product.quantity}::numeric >= ${amount} as enough, ${product.quantity}::numeric > 0 as "hasStock"`);
    if (data.type === 'out' && !positive.enough) {
        throw new AppError(`Estoque insuficiente. Quantidade disponível para saída: ${stockQuantityLabel(product.quantity, product.unitType)}.`, 400);
    }
    const unitPrice = data.type === 'out' ? product.unitPrice : incomingCost;
    if (unitPrice === null || (positive.hasStock && product.unitPrice === null)) {
        throw new AppError('No valid stock cost basis', 409);
    }
    const [inserted] = await tx.insert(moves).values({
        ...data, id: requestId, userId: actor.id, unitPrice,
        createdAt: demo?.createdAt ?? currentEventTime(data.productId), isDemo: demo?.isDemo,
    })
        .onConflictDoNothing({ target: moves.id }).returning({ id: moves.id });
    if (!inserted) throw new AppError('Movement request already used', 409);
    await tx.insert(moveValuations).values({ moveId: inserted.id, quantity: data.quantity, unitPrice });
    const balance = data.type === 'in'
        ? sql`${products.quantity} + ${amount}`
        : sql`${products.quantity} - ${amount}`;
    const cost = data.type === 'in'
        ? sql`stock_weighted_cost(${products.quantity}, ${products.unitPrice}, ${amount}, ${unitPrice}::numeric)`
        : sql`case when ${balance} = 0 then null else ${products.unitPrice} end`;
    const [stock] = await tx.update(products)
        .set({ quantity: balance, unitPrice: cost, updatedAt: new Date(), updatedBy: actor.id })
        .where(eq(products.id, data.productId))
        .returning({ quantity: products.quantity, updatedAt: products.updatedAt, unitPrice: products.unitPrice });
    await audit(tx, actor.id, 'create', 'moves', inserted.id, ['quantity', 'nature', 'price']);
    return { move: await presentRecordedMove(tx, actor, inserted.id), stock };
}

async function presentRecordedMove(tx: Transaction, actor: Account, id: string) {
    const [row] = await readMoves(tx, { id, limit: 1, offset: 0 });
    return presentMove(actor, row, await movementActions(tx, actor));
}

export async function recordMove(tx: Transaction, actor: Account,
    { requestId, ...data }: UnlinkedMove & { requestId?: string }, demo?: DemoEvent) {
    await requireOperation(tx, actor, 'moves', data.nature === 'normal' ? directionOperation(data.type) : 'adjust');
    if (requestId) {
        const [existing] = await readMoves(tx, { id: requestId, limit: 1, offset: 0 });
        if (existing) {
            const expectedReason = data.nature === 'adjustment' ? data.justification : null;
            const [sameInput] = await tx.select({ id: moves.id }).from(moves)
                .where(and(eq(moves.id, requestId), eq(moves.quantity, data.quantity),
                    'unitPrice' in data ? eq(moves.unitPrice, data.unitPrice) : undefined));
            if (existing.userId !== actor.id || existing.productId !== data.productId || existing.type !== data.type ||
                existing.nature !== data.nature || existing.originalMoveId || existing.justification !== expectedReason || !sameInput) {
                throw new AppError('Movement request already used', 409);
            }
            const [stock] = await tx.select({ quantity: products.quantity, updatedAt: products.updatedAt, unitPrice: products.unitPrice })
                .from(products).where(eq(products.id, data.productId));
            return { move: presentMove(actor, existing, await movementActions(tx, actor)), stock };
        }
    }
    const product = await lockActiveProduct(tx, data.productId);
    // The category lock serializes the first movement with category renaming.
    await requireActiveCategory(tx, product.categoryId);
    return appendMove(tx, actor, data, product, 'unitPrice' in data ? data.unitPrice : product.unitPrice, requestId, demo);
}

async function linkedOriginal(tx: Transaction, actor: Account, originalMoveId: string) {
    requireAdministrator(actor);
    const [reference] = await tx.select({ productId: moves.productId }).from(moves).where(eq(moves.id, originalMoveId));
    if (!reference) throw new AppError('Original movement not found', 404);
    // Read links after acquiring the stock lock so a waiting writer sees the preceding commit.
    const product = await lockActiveProduct(tx, reference.productId);
    const [original] = await readMoves(tx, { id: originalMoveId, offset: 0, limit: 1 });
    if (original.nature === 'adjustment' && original.originalMoveId) throw new AppError('Use the original movement for linked changes', 409);
    if (original.isReversed) throw new AppError('Movement already reversed', 409);
    return { original, product };
}

export async function reverseMove(tx: Transaction, actor: Account, originalMoveId: string, justification: string, demo?: DemoEvent) {
    const { original, product } = await linkedOriginal(tx, actor, originalMoveId);
    if (original.nature === 'reversal') throw new AppError('A reversal cannot be reversed');
    if (!original.correctionsCancel) throw new AppError('Corrected quantity differs from the original quantity', 409);
    return appendMove(tx, actor, {
        nature: 'reversal', originalMoveId, justification, productId: original.productId,
        quantity: original.quantity, type: original.type === 'in' ? 'out' : 'in',
    }, product, original.effectiveUnitPrice, undefined, demo);
}

export async function correctMove(tx: Transaction, actor: Account, input: CorrectionInput, demo?: DemoEvent) {
    const { original, product } = await linkedOriginal(tx, actor, input.originalMoveId);
    if (original.nature !== 'normal') throw new AppError('Only normal movements accept corrections');
    if (input.correctedUnitPrice !== undefined && original.type !== 'in') throw new AppError('Only entries accept cost corrections');
    if (input.expectedCorrectionCount !== original.correctionCount) throw new AppError('Movement corrections have changed', 409);
    if (original.effectiveQuantity === null) throw new AppError('Legacy movement history cannot be reconciled', 409);
    const delta = sql`${input.correctedQuantity ?? original.effectiveQuantity}::numeric - ${original.effectiveQuantity}::numeric`;
    const signed = original.type === 'in' ? delta : sql`-(${delta})`;
    const [change] = await tx.execute<{ quantity: string; direction: number; balance: string; costChanged: boolean }>(sql`
        select abs(${delta})::text as quantity, sign(${delta})::int as direction,
            (${product.quantity}::numeric + ${signed})::text as balance,
            ${input.correctedUnitPrice ?? null}::numeric is distinct from ${original.effectiveUnitPrice}::numeric as "costChanged"`);
    const costChanged = input.correctedUnitPrice !== undefined && change.costChanged;
    if (!change.direction && !costChanged) throw new AppError('Movement correction is unchanged', 409);
    const auditCost = input.correctedUnitPrice ?? original.effectiveUnitPrice;
    if (auditCost === null) throw new AppError('No valid stock cost basis', 409);
    const opposite = original.type === 'in' ? 'out' : 'in';
    const [event] = await tx.insert(moves).values({
        nature: 'adjustment', originalMoveId: original.id, productId: original.productId,
        justification: input.justification, quantity: change.quantity, type: change.direction < 0 ? opposite : original.type,
        correctedQuantity: input.correctedQuantity, correctedUnitPrice: input.correctedUnitPrice, unitPrice: auditCost,
        userId: actor.id, createdAt: demo?.createdAt ?? currentEventTime(original.productId), isDemo: demo?.isDemo,
    }).returning({ id: moves.id });
    await tx.update(products).set({
        quantity: change.balance, unitPrice: sql`stock_replay_product(${original.productId}::uuid, ${change.balance}::numeric)`,
        updatedAt: new Date(), updatedBy: actor.id,
    }).where(eq(products.id, original.productId));
    await audit(tx, actor.id, 'create', 'moves', event.id, ['nature', ...(change.direction ? ['quantity' as const] : []),
        ...(costChanged ? ['price' as const] : [])]);
    return { move: await presentRecordedMove(tx, actor, event.id) };
}

export async function listMoves(tx: Transaction, actor: Account, filters: ListMovesInput) {
    const actions = await movementActions(tx, actor);
    const matching = tx.select({ total: count().as('total') }).from(moves).where(moveCriteria(filters)).as('matching');
    const page = readMoves(tx, filters).as('page');
    const rows = await tx.select().from(matching).leftJoin(page, sql`true`)
        .orderBy(desc(page.createdAt), sql`${page.sortPosition} desc nulls last`, desc(page.id));
    return { total: rows[0].matching.total, data: rows.flatMap(({ page }) => page ? [presentMove(actor, page, actions)] : []) };
}
