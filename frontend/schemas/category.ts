import { z } from 'zod';

export const categorySchema = z.object({
    name: z.string('Informe o nome da categoria').trim().min(1, 'Informe o nome da categoria')
        .max(255, 'O nome da categoria deve ter até 255 caracteres'),
});
