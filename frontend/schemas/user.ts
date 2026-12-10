import { z } from 'zod'

export const accountIdentitySchema = z.object({
    name: z.string().trim().min(2).max(255),
    email: z.email(),
});

export const userSchema = z.object({
    name: z.string().min(2, "Nome deve ter pelo menos 2 caracteres"),
    email: z.email("Email inválido"),
    password: z.string().optional(),
})
