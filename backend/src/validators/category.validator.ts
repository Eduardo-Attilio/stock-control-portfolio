import z from 'zod';
import { catalogStatusSchema } from './catalog-status.validator';
import { catalogNameSchema } from './catalog-name.validator';

export const createCategorySchema = z.strictObject({ name: catalogNameSchema });
export const updateCategorySchema = createCategorySchema;

export const listCategoriesSchema = z.object({
    status: catalogStatusSchema.default('active'),
    includeProductCount: z.enum(['true', 'false']).transform(value => value === 'true').default(false),
});

export const categoryIdSchema = z.object({ id: z.uuid() });
