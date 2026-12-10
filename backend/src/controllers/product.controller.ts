import type { RequestHandler } from 'express';
import { confirmPurgeSchema } from '../validators/catalog-status.validator';
import * as service from '../services/product.service';
import * as schema from '../validators/product.validator';
import { withOperation } from '../services/operation-policy';

import { categoryOptions } from '../services/category.service';

export const listCategoryOptions: RequestHandler = async (req, res) => {
    const { operation, status } = schema.categoryOptionsSchema.parse(req.query);
    const data = await withOperation(req.identity!, 'products', operation, tx => categoryOptions(tx, operation === 'read' ? status : 'active'));
    res.json({ error: null, data });
};

export const createProduct: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'products', 'create', (tx, actor) =>
        service.createProduct(tx, actor, schema.createProductSchema.parse(req.body)));
    res.status(201).json({ error: null, data });
};

export const validateProductCreation: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'products', 'create', (tx, actor) =>
        service.validateProductCreation(tx, actor, schema.createProductSchema.parse(req.body)));
    res.json({ error: null, data: null });
};

export const listProducts: RequestHandler = async (req, res) => {
    const result = await withOperation(req.identity!, 'products', 'read', (tx, actor) => {
        const { offset, limit, name, categoryId, status } = schema.listProductsSchema.parse(req.query);
        return service.listProducts(tx, actor, offset, limit, name, categoryId, status);
    });
    res.json({ error: null, ...result });
};

export const listProductNameOptions: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'products', 'read', (tx) => {
        const { name, categoryId, status } = schema.productNameOptionsSchema.parse(req.query);
        return service.productOptions(tx, name, categoryId, status);
    });
    res.json({ error: null, data });
};

export const getProduct: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'products', 'read', (tx, actor) =>
        service.getProductByIdWithDetails(tx, actor, schema.productIdSchema.parse(req.params).id));
    res.json({ error: null, data });
};

export const updateProduct: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'products', 'update', (tx, actor) =>
        service.updateProduct(tx, actor, schema.productIdSchema.parse(req.params).id, schema.updateProductSchema.parse(req.body)));
    res.json({ error: null, data });
};

export const deleteProduct: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'products', 'deactivate', (tx, actor) =>
        service.setProductActive(tx, actor, schema.productIdSchema.parse(req.params).id, false));
    res.json({ error: null, data: null });
};

export const reactivateProduct: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'products', 'deactivate', (tx, actor) =>
        service.setProductActive(tx, actor, schema.productIdSchema.parse(req.params).id, true));
    res.json({ error: null, data: null });
};

export const purgeProduct: RequestHandler = async (req, res) => {
    await withOperation(req.identity!, 'products', 'deactivate', (tx, actor) => {
        confirmPurgeSchema.parse(req.body);
        return service.purgeProduct(tx, actor, schema.productIdSchema.parse(req.params).id);
    });
    res.json({ error: null, data: null });
};
