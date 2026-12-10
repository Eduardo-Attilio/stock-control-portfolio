import type { RequestHandler } from 'express';
import { confirmPurgeSchema } from '../validators/catalog-status.validator';
import * as service from '../services/category.service';
import * as schema from '../validators/category.validator';
import { allowsOperation, requireOperation, withOperation } from '../services/operation-policy';
import { requireAvailableCatalogName } from '../services/catalog-registration';

export const createCategory: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'categories', 'create', (tx, actor) =>
        service.createCategory(tx, actor, schema.createCategorySchema.parse(req.body)));
    res.status(201).json({ error: null, data });
};

export const validateCategoryCreation: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'categories', 'create', tx =>
        requireAvailableCatalogName(tx, 'categories', schema.createCategorySchema.parse(req.body).name));
    res.json({ error: null, data: null });
};

export const listCategories: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'categories', 'read', async (tx, actor) => {
        const { includeProductCount, status } = schema.listCategoriesSchema.parse(req.query);
        if (includeProductCount) await requireOperation(tx, actor, 'products', 'read');
        const includeDeactivationState = !includeProductCount && await allowsOperation(tx, actor, 'categories', 'deactivate');
        return service.listCategories(tx, actor, includeProductCount, includeDeactivationState, status);
    });
    res.json({ error: null, data });
};

export const getCategory: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'categories', 'read', tx =>
        service.getCategoryById(tx, schema.categoryIdSchema.parse(req.params).id));
    res.json({ error: null, data });
};

export const updateCategory: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'categories', 'update', (tx, actor) =>
        service.updateCategory(tx, actor, schema.categoryIdSchema.parse(req.params).id, schema.updateCategorySchema.parse(req.body)));
    res.json({ error: null, data });
};

export const deleteCategory: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'categories', 'deactivate', (tx, actor) =>
        service.setCategoryActive(tx, actor, schema.categoryIdSchema.parse(req.params).id, false));
    res.json({ error: null, data: null });
};

export const reactivateCategory: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'categories', 'deactivate', (tx, actor) =>
        service.setCategoryActive(tx, actor, schema.categoryIdSchema.parse(req.params).id, true));
    res.json({ error: null, data: null });
};

export const purgeCategory: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'categories', 'deactivate', (tx, actor) => {
        confirmPurgeSchema.parse(req.body);
        return service.purgeCategory(tx, actor, schema.categoryIdSchema.parse(req.params).id);
    });
    res.json({ error: null, data: null });
};
