import z from 'zod';

export const catalogStatusSchema = z.enum(['all', 'active', 'inactive']);
export const confirmPurgeSchema = z.strictObject({ confirm: z.literal(true) });
export type CatalogStatus = z.infer<typeof catalogStatusSchema>;
