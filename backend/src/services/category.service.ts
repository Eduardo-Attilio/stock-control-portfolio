import { and, eq, isNull, sql } from 'drizzle-orm';
import { categories, moves, products } from '../db/schema';
import { AppError } from '../utils/apperror';
import { audit, requireMaster, type Account, type Transaction } from './account-policy';
import { catalogStatus } from './catalog-status';
import type { CatalogStatus } from '../validators/catalog-status.validator';

const categoryFields = {
    id: categories.id,
    name: categories.name,
    createdAt: categories.createdAt,
    updatedAt: categories.updatedAt,
    deletedAt: categories.deletedAt,
};

const hasMovementHistory = sql<boolean>`exists (
    select 1 from ${products} as category_product
    join ${moves} as product_move on product_move.product_id = category_product.id
    where category_product.category_id = categories.id
)`;
const hasLinkedProducts = sql<boolean>`exists (
    select 1 from ${products} as category_product where category_product.category_id = categories.id
)`;

const activeCategory = (id: string) => and(eq(categories.id, id), isNull(categories.deletedAt));
const categoryNotFound = () => new AppError('Category not found', 404);

async function lockCategory(tx: Transaction, id: string) {
    const [category] = await tx.select(categoryFields).from(categories).where(eq(categories.id, id)).for('update');
    if (!category) throw categoryNotFound();
    return category;
}

export async function createCategory(tx: Transaction, actor: Account, data: { name: string }) {
    const [category] = await tx.insert(categories).values({ name: data.name, createdBy: actor.id }).returning(categoryFields);
    await audit(tx, actor.id, 'create', 'categories', category.id, ['name']);
    return category;
}

export function categoryOptions(tx: Transaction, status: CatalogStatus) {
    return tx.select({ id: categories.id, name: categories.name }).from(categories)
        .where(catalogStatus(categories.deletedAt, status)).orderBy(sql`${categories.name} collate public.stock_pt_br`, categories.id);
}

export function listCategories(tx: Transaction, actor: Account, includeProductCount: boolean, includeDeactivationState: boolean, status: CatalogStatus) {
    const fields = { ...categoryFields, hasMovementHistory, ...(actor.role === 'master' && { hasLinkedProducts }) };
    const base = tx.select({
        ...fields,
        ...(includeDeactivationState && {
            hasActiveProducts: sql<boolean>`exists (select 1 from ${products} as category_product
                where category_product.category_id = categories.id and category_product.deleted_at is null)`,
        }),
        ...(includeProductCount && {
            productCount: sql<number>`(select count(*)::int from ${products} as category_product
                where category_product.category_id = categories.id and category_product.deleted_at is null)`,
        }),
    }).from(categories);
    return base.where(catalogStatus(categories.deletedAt, status))
        .orderBy(sql`${categories.name} collate public.stock_pt_br`, categories.id);
}

export async function getCategoryById(tx: Transaction, id: string) {
    const [category] = await tx.select({ ...categoryFields, hasMovementHistory }).from(categories).where(eq(categories.id, id));
    if (!category) throw categoryNotFound();
    return category;
}

export async function requireActiveCategory(tx: Transaction, id: string, inactiveMessage?: string) {
    const [category] = await tx.select({ id: categories.id }).from(categories).where(activeCategory(id)).for('share');
    if (!category) throw inactiveMessage ? new AppError(inactiveMessage, 409) : categoryNotFound();
}

export async function updateCategory(tx: Transaction, actor: Account, id: string, data: { name: string }) {
    const current = await lockCategory(tx, id);
    if (current.deletedAt) throw new AppError('Reative a categoria antes de editá-la.', 409);
    if (data.name === current.name) return current;

    if (actor.role !== 'master') {
        // Read history in a separate statement after locking the category.
        const [history] = await tx.select({ hasMovementHistory }).from(categories).where(eq(categories.id, id));
        if (history.hasMovementHistory) throw new AppError('O nome da categoria está protegido pelo histórico de estoque.', 409);
    }
    const [category] = await tx.update(categories)
        .set({ name: data.name, updatedAt: new Date(), updatedBy: actor.id })
        .where(eq(categories.id, id)).returning(categoryFields);
    await audit(tx, actor.id, 'update', 'categories', id, ['name'], {
        corrections: actor.role === 'master' ? [{ field: 'name', before: current.name, after: category.name }] : undefined,
    });
    return category;
}

export async function setCategoryActive(tx: Transaction, actor: Account, id: string, active: boolean) {
    const category = await lockCategory(tx, id);
    if (active === !category.deletedAt) return;
    if (!active) {
        const [product] = await tx.select({ id: products.id }).from(products)
            .where(and(eq(products.categoryId, id), isNull(products.deletedAt))).limit(1);
        if (product) throw new AppError('Category still has active products', 400);
    }
    const now = new Date();
    await tx.update(categories).set({ deletedAt: active ? null : now, updatedAt: now, updatedBy: actor.id })
        .where(eq(categories.id, id));
    await audit(tx, actor.id, active ? 'reactivate' : 'deactivate', 'categories', id, ['status']);
}

export async function purgeCategory(tx: Transaction, actor: Account, id: string) {
    requireMaster(actor);
    const category = await lockCategory(tx, id);
    const [links] = await tx.select({ hasLinkedProducts }).from(categories).where(eq(categories.id, id));
    if (!category.deletedAt || links.hasLinkedProducts) {
        throw new AppError('Só é possível excluir definitivamente uma categoria inativa e sem produtos vinculados.', 409);
    }
    await tx.delete(categories).where(eq(categories.id, id));
    await audit(tx, actor.id, 'purge', 'categories', id, [], { recordName: category.name });
}
