import { and, count, eq, sql } from 'drizzle-orm';
import { auditEvents, categories, moves, moveValuations, products } from '../db/schema';
import { AppError } from '../utils/apperror';
import type { createProductSchema, updateProductSchema } from '../validators/product.validator';
import type { z } from 'zod';
import { audit, requireMaster, type Account, type Transaction } from './account-policy';
import { allowsOperation, requireOperation } from './operation-policy';
import { requireActiveCategory } from './category.service';
import { visiblePrice } from './financial-policy';
import { recordMove } from './move.service';
import { stockQuantityLabel } from './product-stock';
import { catalogNameKey } from '../utils/catalog-name';
import { catalogStatus } from './catalog-status';
import { requireAvailableCatalogName } from './catalog-registration';
import type { CatalogStatus } from '../validators/catalog-status.validator';

export const productFields = {
    id: products.id,
    name: products.name,
    categoryId: products.categoryId,
    unitType: products.unitType,
    unitPrice: products.unitPrice,
    referenceUnitPrice: products.referenceUnitPrice,
    quantity: products.quantity,
    minimumQuantity: products.minimumQuantity,
    maximumQuantity: products.maximumQuantity,
    createdAt: products.createdAt,
    updatedAt: products.updatedAt,
    deletedAt: products.deletedAt,
};

export const costHistoryField = {
    hasCostHistory: sql<boolean>`exists (
        select 1 from ${moves} as history_move
        join ${moveValuations} as history_value on history_value.move_id = history_move.id
        where history_move.product_id = products.id and history_value.unit_price is not null
    )`,
};

const hasMovementHistory = sql<boolean>`exists (
    select 1 from ${moves} as product_move where product_move.product_id = products.id
)`;
const productDetails = {
    ...productFields,
    categoryName: categories.name,
    hasMovementHistory,
};
type ProductInput = z.infer<typeof updateProductSchema>;
const editableFields = ['name', 'categoryId', 'unitType', 'minimumQuantity', 'maximumQuantity'] as const;
const comparableQuantity = (value: string) => value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

type AuditFields = NonNullable<typeof auditEvents.$inferInsert.changedFields>;

function changedFields(data: ProductInput): AuditFields {
    const fields: AuditFields = [];
    if (data.name !== undefined) fields.push('name');
    if (data.categoryId !== undefined) fields.push('category');
    if (data.unitType !== undefined) fields.push('unit');
    if (data.minimumQuantity !== undefined || data.maximumQuantity !== undefined) fields.push('limits');
    return fields;
}

type ProductRegistration = z.infer<typeof createProductSchema>;

async function requireProductCreationConditions(tx: Transaction, actor: Account, data: ProductRegistration) {
    if (data.unitPrice !== undefined) await requireOperation(tx, actor, 'moves', 'create_in');
    await requireActiveCategory(tx, data.categoryId);
}

export async function validateProductCreation(tx: Transaction, actor: Account, data: ProductRegistration) {
    await requireProductCreationConditions(tx, actor, data);
    const [limits] = await tx.execute<{ valid: boolean }>(sql`select ${data.maximumQuantity}::numeric >= ${data.minimumQuantity}::numeric as valid`);
    if (!limits.valid) throw new AppError('Maximum stock must be at least the minimum stock', 400);
    await requireAvailableCatalogName(tx, 'products', data.name);
}

export async function createProduct(tx: Transaction, actor: Account, data: ProductRegistration) {
    const { quantity, unitPrice, ...details } = data;
    await requireProductCreationConditions(tx, actor, data);
    const [product] = await tx.insert(products).values({ ...details, createdBy: actor.id }).returning(productFields);
    await audit(tx, actor.id, 'create', 'products', product.id, changedFields(details));
    if (unitPrice !== undefined) {
        const { stock } = await recordMove(tx, actor, { productId: product.id, quantity, type: 'in', nature: 'normal', unitPrice });
        return visiblePrice(actor, { ...product, ...stock, hasCostHistory: true });
    }
    return visiblePrice(actor, { ...product, hasCostHistory: false });
}

const productNotFound = () => new AppError('Produto não encontrado.', 404);
const zeroStock = (quantity: string) => /^0(?:\.0+)?$/.test(quantity);

async function lockProduct(tx: Transaction, id: string) {
    const [product] = await tx.select(productFields).from(products).where(eq(products.id, id)).for('update');
    if (!product) throw productNotFound();
    return product;
}

async function productHasMovements(tx: Transaction, id: string) {
    const [movement] = await tx.select({ id: moves.id }).from(moves).where(eq(moves.productId, id)).limit(1);
    return Boolean(movement);
}

export async function updateProduct(tx: Transaction, actor: Account, id: string, data: ProductInput) {
    const current = await lockProduct(tx, id);
    if (current.deletedAt) throw new AppError('Reative o produto antes de editá-lo.', 409);
    const changes = editableFields.filter(field => {
        const proposed = data[field];
        if (proposed === undefined) return false;
        if (field === 'minimumQuantity' || field === 'maximumQuantity') {
            return comparableQuantity(proposed) !== comparableQuantity(current[field]);
        }
        return proposed !== current[field];
    });
    if (!changes.length) return visiblePrice(actor, current);

    const unitChanged = changes.includes('unitType');
    const identityChanged = unitChanged || changes.includes('name') || changes.includes('categoryId');
    if ((unitChanged || (actor.role !== 'master' && identityChanged)) &&
        (!zeroStock(current.quantity) || await productHasMovements(tx, id))) {
        throw new AppError(actor.role === 'master'
            ? 'A unidade de medida do produto está protegida pelo histórico de estoque.'
            : 'O nome, a categoria e a unidade de medida do produto estão protegidos pelo histórico de estoque.', 409);
    }
    if (data.categoryId && changes.includes('categoryId')) await requireActiveCategory(tx, data.categoryId);
    const patch = Object.fromEntries(changes.map(field => [field, data[field]])) as ProductInput;
    const [product] = await tx.update(products).set({ ...patch, updatedAt: new Date(), updatedBy: actor.id })
        .where(eq(products.id, id)).returning(productFields);

    await audit(tx, actor.id, 'update', 'products', id, changedFields(patch), {
        corrections: actor.role === 'master'
            ? changes.map(field => ({ field, before: current[field], after: product[field] }))
            : undefined,
    });
    return visiblePrice(actor, product);
}

export async function setProductActive(tx: Transaction, actor: Account, id: string, active: boolean) {
    const product = await lockProduct(tx, id);
    if (active === !product.deletedAt) return;
    if (active) {
        await requireActiveCategory(tx, product.categoryId, 'Reative a categoria antes de reativar este produto.');
    } else if (!zeroStock(product.quantity)) {
        const message = 'Não é possível inativar este produto enquanto houver saldo em estoque.';
        const canRead = await allowsOperation(tx, actor, 'products', 'read');
        throw new AppError(canRead ? `${message} Estoque disponível: ${stockQuantityLabel(product.quantity, product.unitType)}.` : message, 409);
    }
    const now = new Date();
    await tx.update(products).set({ deletedAt: active ? null : now, updatedAt: now, updatedBy: actor.id }).where(eq(products.id, id));
    await audit(tx, actor.id, active ? 'reactivate' : 'deactivate', 'products', id, ['status']);
}

export async function purgeProduct(tx: Transaction, actor: Account, id: string) {
    requireMaster(actor);
    const product = await lockProduct(tx, id);
    if (!product.deletedAt || !zeroStock(product.quantity) || await productHasMovements(tx, id)) {
        throw new AppError('Só é possível excluir definitivamente um produto inativo, sem saldo e sem movimentações.', 409);
    }
    await tx.delete(products).where(eq(products.id, id));
    await audit(tx, actor.id, 'purge', 'products', id, [], { recordName: product.name });
}

function productNameMatch(name: string) {
    const pattern = '%' + name.replace(/[\\%_]/g, '\\$&') + '%';
    return sql`${catalogNameKey(products.name)} like ${catalogNameKey(sql`${pattern}::text`)}`;
}

const productNameOrder = sql`${products.name} collate public.stock_pt_br`;

export function productOptions(tx: Transaction, name: string, categoryId?: string, status: CatalogStatus = 'active') {
    return tx.select({ id: products.id, name: products.name, unitType: products.unitType }).from(products)
        .where(and(catalogStatus(products.deletedAt, status), productNameMatch(name), categoryId ? eq(products.categoryId, categoryId) : undefined))
        .orderBy(productNameOrder, products.id).limit(20);
}

export async function listProducts(tx: Transaction, actor: Account, offset: number, limit: number, name?: string, categoryId?: string, status: CatalogStatus = 'active') {
    const criteria = and(catalogStatus(products.deletedAt, status), name ? productNameMatch(name) : undefined,
        categoryId ? eq(products.categoryId, categoryId) : undefined);
    const matching = tx.select({ total: count().as('total') }).from(products).where(criteria).as('matching');
    const page = tx.select({
        ...productFields,
        categoryName: sql<string | null>`${categories.name}`.as('category_name'),
        hasMovementHistory: hasMovementHistory.as('has_movement_history'),
        hasCostHistory: (actor.role === 'master' ? costHistoryField.hasCostHistory : sql<boolean>`false`).as('has_cost_history'),
    }).from(products)
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .where(criteria)
        .orderBy(productNameOrder, products.id)
        .offset(offset).limit(limit).as('page');
    const rows = await tx.select().from(matching).leftJoin(page, sql`true`)
        .orderBy(sql`${page.name} collate public.stock_pt_br`, page.id);
    return { total: rows[0].matching.total, data: rows.flatMap(({ page }) => page ? [visiblePrice(actor, page)] : []) };
}

export async function getProductByIdWithDetails(tx: Transaction, actor: Account, id: string) {
    const [product] = await tx.select({ ...productDetails, ...(actor.role === 'master' && costHistoryField) }).from(products)
        .leftJoin(categories, eq(products.categoryId, categories.id)).where(eq(products.id, id));
    if (!product) throw productNotFound();
    return visiblePrice(actor, product);
}
