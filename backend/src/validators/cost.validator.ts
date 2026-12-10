import z from 'zod';

export const acquisitionCostErrors = {
    required: 'Acquisition unit cost is required',
    negative: 'Acquisition unit cost cannot be negative',
    invalid: 'Invalid acquisition cost',
    limit: 'Acquisition unit cost exceeds the allowed limit',
} as const;

// Costs are decimal cents. Keep decimal strings intact for PostgreSQL numeric.
export const acquisitionCostSchema = z.unknown().transform((input, ctx) => {
    const value = typeof input === 'string' || typeof input === 'number' ? String(input) : '';
    const numeric = /^\d+(?:\.\d{1,4})?$/.test(value);
    const aboveLimit = numeric && Number(value) > 2147483647;
    if (!aboveLimit && /^\d{1,10}(?:\.\d{1,4})?$/.test(value)) return value;
    const message = input === undefined || (typeof input === 'string' && !input.trim())
        ? acquisitionCostErrors.required
        : /^-(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? acquisitionCostErrors.negative
        : aboveLimit ? acquisitionCostErrors.limit : acquisitionCostErrors.invalid;
    ctx.addIssue({ code: 'custom', message });
    return z.NEVER;
});
