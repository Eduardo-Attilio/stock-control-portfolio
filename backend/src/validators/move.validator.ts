import z from 'zod';
import { positiveQuantitySchema } from './quantity.validator';
import { dateRangeFields, isOrderedDateRange } from './date-range.validator';
import { acquisitionCostSchema } from './cost.validator';
import { catalogNameSchema } from './catalog-name.validator';

const moveFields = {
    productId: z.uuid(),
    type: z.enum(['in', 'out']),
    quantity: positiveQuantitySchema,
    requestId: z.uuid({ version: 'v4' }).optional(),
};

const justification = z.string().trim().max(2000).refine(value => {
    const length = [...value].length;
    return length >= 10 && length <= 1000 && !value.includes('\0');
});

export const createMoveSchema = z.discriminatedUnion('type', [
    z.strictObject({ ...moveFields, type: z.literal('in'), unitPrice: acquisitionCostSchema }),
    z.strictObject({ ...moveFields, type: z.literal('out') }),
]);
export const adjustmentSchema = z.strictObject({ ...moveFields, justification });
export const correctionSchema = z.strictObject({
    originalMoveId: z.uuid(), correctedQuantity: positiveQuantitySchema.optional(),
    correctedUnitPrice: acquisitionCostSchema.optional(),
    expectedCorrectionCount: z.number().int().nonnegative(), justification,
}).refine(data => data.correctedQuantity !== undefined || data.correctedUnitPrice !== undefined);
export type CorrectionInput = z.infer<typeof correctionSchema>;
export const reversalSchema = z.strictObject({ originalMoveId: z.uuid(), justification });

export const productOptionsSchema = z.object({ name: catalogNameSchema.min(2) });

export const listMovesSchema = z.object({
    ...dateRangeFields,
    id: z.uuid().optional(),
    productId: z.uuid().optional(),
    originalMoveId: z.uuid().optional(),
    type: z.enum(['in', 'out']).optional(),
    nature: z.enum(['normal', 'adjustment', 'reversal']).optional(),
    offset: z.coerce.number().int().min(0).optional().default(0),
    limit: z.coerce.number().int().min(1).max(100).optional().default(10),
}).refine(isOrderedDateRange, 'Invalid date range');
export type ListMovesInput = z.infer<typeof listMovesSchema>;
