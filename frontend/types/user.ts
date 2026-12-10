export type Role = 'master' | 'admin' | 'user';
export type Resource = 'dashboard' | 'categories' | 'products' | 'moves';
export type Operation = 'read' | 'create' | 'update' | 'deactivate' | 'adjust' | 'correct' | 'reverse' | 'create_in' | 'create_out';
export type Permission = { resource: Resource; operation: Operation };

export type User = {
    id: string;
    code: number;
    name: string;
    email: string;
    role: Role;
    sectorId: string | null;
    deletedAt: string | null;
    mustChangePassword: false | true;
    avatar: string | null;
};

export type Profile = User & { sectorIds: string[]; permissions: Permission[] };
export type Sector = { id: string; name: string; deletedAt: string | null; adminId: string | null; employeePermissions: Permission[]; directManagement?: boolean; hasHistory?: boolean; hasUsers?: boolean };
export type DeliveryCode = { code: string; expiresAt: string };

export const roleLabels: Record<Role, string> = {
    master: 'Master',
    admin: 'Administrador',
    user: 'Funcionário',
};
