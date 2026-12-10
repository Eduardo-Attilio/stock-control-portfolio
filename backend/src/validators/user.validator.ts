import z from 'zod';
import { catalogStatusSchema } from './catalog-status.validator';
import { permissionResource, permissionOperation } from '../db/schema';
import { catalogNameSchema } from './catalog-name.validator';

export const profileSchema = z.strictObject({ name: z.string().trim().min(2).max(255), email: z.email() });
export const updateUserSchema = profileSchema.partial().extend({
    removeAvatar: z.union([z.literal(true), z.literal('true')]).transform(() => true as const).optional(),
});
export const editOwnProfileSchema = updateUserSchema.extend({
    currentPassword: z.string().max(1024).optional(),
});
const permission = z.strictObject({ resource: z.enum(permissionResource.enumValues), operation: z.enum(permissionOperation.enumValues) })
    .refine(({ resource, operation }) => {
        if (resource === 'dashboard') return operation === 'read';
        if (resource === 'moves') return ['read', 'create_in', 'create_out', 'adjust', 'correct', 'reverse'].includes(operation);
        return ['read', 'create', 'update', 'deactivate'].includes(operation);
    }, 'Invalid permission');
export const permissionsSchema = z.strictObject({ permissions: z.array(permission).max(16) });
export const createUserSchema = profileSchema.extend({
    role: z.enum(['admin', 'user']).default('user'),
    sectorIds: z.array(z.uuid()).max(500).optional(),
    sectorId: z.uuid().optional(),
    permissions: permissionsSchema.shape.permissions.optional(),
});
export const roleSchema = z.strictObject({
    role: z.enum(['admin', 'user']), sectorId: z.uuid().optional(), sectorIds: createUserSchema.shape.sectorIds,
});
export const sectorSchema = z.strictObject({ name: catalogNameSchema });
export const sectorIdSchema = z.strictObject({ sectorId: z.uuid() });
export const sectorTransferSchema = z.strictObject({ fromAdminId: z.uuid(), toAdminId: z.uuid() })
    .refine(data => data.fromAdminId !== data.toAdminId, 'Choose a different administrator');
export const assignmentsSchema = z.strictObject({ sectorIds: z.array(z.uuid()).max(500) });
export const updateAccessSchema = z.strictObject({
    role: roleSchema.shape.role.optional(),
    sectorId: sectorIdSchema.shape.sectorId.optional(),
    sectorIds: assignmentsSchema.shape.sectorIds.optional(),
    permissions: permissionsSchema.shape.permissions.optional(),
});
export type UpdateAccess = z.infer<typeof updateAccessSchema>;
export type Permission = z.infer<typeof permission>;
export type CreateAccount = z.infer<typeof createUserSchema>;
export const listUsersSchema = z.strictObject({
    offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(100).default(10),
    status: catalogStatusSchema.default('active'),
    name: z.string().trim().min(1).max(255).optional(),
    role: z.enum(['master', 'admin', 'user']).optional(),
    sectorId: z.uuid().optional(),
});
export type ListUsersInput = z.infer<typeof listUsersSchema>;
export const userIdSchema = z.object({ id: z.uuid() });
