import type { Operation, Profile, Resource } from '@/types/user';
import type { MoveType } from '@/types/move';

export function can(user: Profile, resource: Resource, operation: Operation = 'read') {
    return user.role === 'master' || user.permissions.some(permission =>
        permission.resource === resource && permission.operation === operation);
}

export function catalogPath(user: Profile, resource: 'products' | 'categories') {
    if (can(user, resource)) return `/${resource}`;
    if (can(user, resource, 'update') || can(user, resource, 'deactivate')) return `/operacoes/${resource}`;
    if (can(user, resource, 'create')) return `/${resource}/add`;
    return null;
}

export function movementsPath(user: Profile) {
    if (can(user, 'moves')) return '/moves';
    if (movementDirections(user).length) return '/moves/add';
    if (can(user, 'moves', 'adjust')) return '/moves/adjustment';
    return null;
}

export const directionOperation = (type: MoveType) => type === 'in' ? 'create_in' : 'create_out';
export const movementDirections = (user: Profile) =>
    (['in', 'out'] as const).filter(type => can(user, 'moves', directionOperation(type)));

export function landingPath(user: Profile) {
    if (can(user, 'dashboard')) return '/dashboard';
    if (can(user, 'products')) return '/products';
    if (can(user, 'categories')) return '/categories';
    if (can(user, 'moves')) return '/moves';
    return catalogPath(user, 'products') ?? catalogPath(user, 'categories')
        ?? movementsPath(user) ?? '/conta';
}
