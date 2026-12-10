import z from 'zod';

// Keep decimal strings intact so PostgreSQL can calculate without binary rounding.
export const quantitySchema = z.union([z.string(), z.number()]).transform(String).refine(
    value => /^\d{1,40}(?:\.\d{1,40})?(?:e[+-]?\d{1,3})?$/i.test(value) && value === value.trim(),
    'Invalid quantity',
);

export const positiveQuantitySchema = quantitySchema.refine(
    value => /[1-9]/.test(value.split(/e/i)[0]), 'Quantity must be positive',
);
