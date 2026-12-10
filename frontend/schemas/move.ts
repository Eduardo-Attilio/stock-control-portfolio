import { z } from 'zod';
import { stockQuantity } from './product';

export const positiveQuantity = stockQuantity.refine(value => /[1-9]/.test(value), 'Informe uma quantidade maior que zero');

export const moveSchema = z.object({
    productId: z.uuid('Selecione um produto'),
    type: z.enum(['in', 'out']),
    quantity: positiveQuantity,
});

export const justificationSchema = z.string().trim().refine(value => {
    const length = [...value].length;
    return length >= 10 && length <= 1000 && !value.includes('\0');
}, 'Informe uma justificativa de 10 a 1.000 caracteres.');
