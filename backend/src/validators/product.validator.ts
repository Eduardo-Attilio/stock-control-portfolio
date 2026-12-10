import z from 'zod';
import { catalogStatusSchema } from './catalog-status.validator';
import { positiveQuantitySchema, quantitySchema } from './quantity.validator';
import { acquisitionCostSchema } from './cost.validator';
import { catalogNameSchema } from './catalog-name.validator';

const productFields = {
    name: catalogNameSchema,
    categoryId: z.uuid(),
    unitType: z.enum(['kg', 'g', 'l', 'ml', 'un']),
    minimumQuantity: quantitySchema,
    maximumQuantity: quantitySchema,
};

export const createProductSchema = z.strictObject({
    ...productFields,
    unitPrice: z.unknown().optional(),
    quantity: quantitySchema.default('0'),
    minimumQuantity: quantitySchema.default('0'),
    maximumQuantity: quantitySchema.default('0'),
}).transform(({ quantity, unitPrice, ...details }, ctx) => {
    if (!positiveQuantitySchema.safeParse(quantity).success) return { ...details, quantity, unitPrice: undefined };
    const cost = acquisitionCostSchema.safeParse(unitPrice);
    if (cost.success) return { ...details, quantity, unitPrice: cost.data };
    ctx.addIssue({ code: 'custom', path: ['unitPrice'], message: cost.error.issues[0].message });
    return z.NEVER;
});

export const updateProductSchema = z.strictObject(productFields).partial()
    .refine(data => Object.keys(data).length > 0, 'At least one product field is required');

export const productNameOptionsSchema = z.object({
    name: catalogNameSchema.min(2),
    categoryId: z.uuid().optional(),
    status: catalogStatusSchema.default('active'),
});

export const listProductsSchema = productNameOptionsSchema.partial().extend({
    status: catalogStatusSchema.default('active'),
    offset: z.coerce.number().int().min(0).optional().default(0),
    limit: z.coerce.number().int().min(1).max(100).optional().default(10),
});

export const categoryOptionsSchema = z.object({ operation: z.enum(['read', 'create', 'update']), status: catalogStatusSchema.default('active') });

export const productIdSchema = z.object({ id: z.uuid() });
