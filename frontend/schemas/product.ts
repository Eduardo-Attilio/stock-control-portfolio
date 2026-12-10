import { z } from 'zod';

export function normalizeQuantity(value: string) {
    if (!/^\d+(?:[.,]\d+)?$/.test(value)) return value;
    return value.replace(/^0+(?=\d)/, '').replace(',', '.');
}

export const stockQuantity = z.string('Informe uma quantidade válida')
    .overwrite(normalizeQuantity)
    .regex(/^\d{1,40}(?:\.\d{1,40})?$/, 'Informe uma quantidade válida');

const requiredCost = 'Informe o custo unitário de aquisição do produto.';
const negativeCost = 'O custo unitário não pode ser negativo.';
const invalidCost = 'Informe um custo unitário válido, com até seis casas decimais.';
const costLimit = 'O custo unitário ultrapassa o limite permitido.';
const maximumCostInCents = 2147483647;

export function acquisitionCostApiError(message: string | undefined) {
    switch (message) {
        case 'Acquisition unit cost is required': return requiredCost;
        case 'Acquisition unit cost cannot be negative': return negativeCost;
        case 'Invalid acquisition cost': return invalidCost;
        case 'Acquisition unit cost exceeds the allowed limit': return costLimit;
    }
}

export const acquisitionCost = z.string(requiredCost).trim().overwrite(value => value.replace(',', '.')).check(ctx => {
    const value = ctx.value;
    const message = !value ? requiredCost
        : /^-(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? negativeCost
        : /^\d+(?:\.\d{1,6})?$/.test(value) && Number(value) > maximumCostInCents / 100 ? costLimit
        : !/^\d{1,8}(?:\.\d{1,6})?$/.test(value) ? invalidCost
        : undefined;
    if (message) ctx.issues.push({ code: 'custom', message, input: value });
})
    .transform(value => {
        const [whole, fraction = ''] = value.split('.');
        const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.slice(0, 2).padEnd(2, '0'));
        const decimal = fraction.slice(2).replace(/0+$/, '');
        return decimal ? `${cents}.${decimal}` : String(cents);
    });

export function validStockLimits(minimum: string, maximum: string) {
    const scaled = (value: string) => {
        const [whole, fraction = ''] = value.split('.');
        return BigInt(whole + fraction.padEnd(40, '0'));
    };
    return scaled(minimum) <= scaled(maximum);
}

export const productSchema = z.object({
    name: z.string('Informe o nome').trim().min(1, 'Informe o nome').max(255, 'O nome deve ter até 255 caracteres'),
    categoryId: z.uuid('Selecione uma categoria'),
    unitType: z.enum(['kg', 'g', 'l', 'ml', 'un'], 'Selecione uma unidade válida'),
    quantity: stockQuantity.optional(),
    minimumQuantity: stockQuantity,
    maximumQuantity: stockQuantity,
});
