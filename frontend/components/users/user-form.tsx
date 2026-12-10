'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRegistrationConfirmation } from '@/components/registration-confirmation';
import { LockedFieldNote } from '@/components/locked-field-note';
import { accountIdentitySchema } from '@/schemas/user';
import { formatAccountCode } from '@/lib/account-code';
import { accountAction, validateUserRegistration } from '@/actions/user';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { type Operation, type Permission, type Profile, type Resource, type Sector, roleLabels } from '@/types/user';

type Intent = Parameters<typeof accountAction>[0];
const operations: { value: Operation; label: string }[] = [
    { value: 'read', label: 'Visualizar' }, { value: 'create', label: 'Criar' },
    { value: 'update', label: 'Editar' }, { value: 'deactivate', label: 'Inativar' },
    { value: 'adjust', label: 'Ajustar estoque' }, { value: 'correct', label: 'Corrigir lançamento' },
    { value: 'reverse', label: 'Estornar lançamento' },
    { value: 'create_in', label: 'Criar entrada' }, { value: 'create_out', label: 'Criar saída' },
];
const resources: { value: Resource; label: string; allowed: Operation[] }[] = [
    { value: 'dashboard', label: 'Dashboard', allowed: ['read'] },
    { value: 'categories', label: 'Categorias', allowed: ['read', 'create', 'update', 'deactivate'] },
    { value: 'products', label: 'Produtos', allowed: ['read', 'create', 'update', 'deactivate'] },
    { value: 'moves', label: 'Movimentações', allowed: ['read', 'create_in', 'create_out', 'adjust', 'correct', 'reverse'] },
];

function AccountForm({ intent, user, children, submit, registrationSectors = [] }: {
    intent: Intent; user?: Profile; children?: React.ReactNode; submit: string; registrationSectors?: Sector[];
}) {
    const [state, action, pending] = useActionState(accountAction.bind(null, intent, user?.id ?? null), {});
    const formRef = useRef<HTMLFormElement>(null);
    const confirmation = useRegistrationConfirmation(action, validateUserRegistration);
    const [validation, setValidation] = useState<string>();
    const error = validation || confirmation.error || state.error;
    useEffect(() => {
        const photo = formRef.current?.querySelector<HTMLInputElement>('input[type="file"][name="avatar"]');
        if (state.success && photo) photo.value = '';
        const removal = formRef.current?.querySelector<HTMLInputElement>('input[name="removeAvatar"]');
        if (state.success && removal) removal.checked = false;
        const password = formRef.current?.querySelector<HTMLInputElement>('input[name="currentPassword"]');
        if (password) password.value = '';
    }, [state]);
    if (state.delivery) {
        const { code, expiresAt, activation, name, userCode } = state.delivery;
        return (
            <section className="space-y-3 rounded-md bg-secondary p-4" aria-live="polite">
                <p className="font-medium">{activation ? 'Código de ativação' : 'Código de redefinição'}{name && ` de ${name}`}</p>
                <p className="text-sm">ID do usuário <strong>{formatAccountCode(userCode)}</strong></p>
                <p className="text-sm">Guarde seu ID de usuário. Ele será utilizado para acessar sua conta.</p>
                <p className="text-sm">Entregue o código diretamente ao titular por um canal seguro. Ele só é exibido nesta emissão.</p>
                <p className="break-all rounded bg-card p-2 font-mono text-sm select-all">{code}</p>
                <p className="text-sm text-muted-foreground">Válido até {new Date(expiresAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (horário de Brasília).</p>
                <Button asChild variant="outline"><Link href="/users">Concluir e ocultar código</Link></Button>
            </section>
        );
    }

    return (
        <form ref={formRef} action={action} onChangeCapture={confirmation.onChange} onSubmit={event => {
            event.preventDefault();
            if (pending || confirmation.pending) return;
            const fields = new FormData(event.currentTarget);
            setValidation(undefined);
            if (intent !== 'create') {
                startTransition(() => action(fields));
                return;
            }
            const profile = accountIdentitySchema.safeParse({ name: fields.get('name'), email: fields.get('email') });
            if (!profile.success) {
                setValidation('Informe um nome válido e confira o e-mail.');
                return;
            }
            const role = fields.get('role') === 'admin' ? 'admin' : 'user';
            const ids = role === 'admin' ? fields.getAll('sectorIds') : [fields.get('sectorId')];
            const names = registrationSectors.filter(sector => ids.includes(sector.id)).map(sector => sector.name);
            if (!names.length) {
                setValidation(role === 'admin' ? 'Selecione pelo menos um setor disponível.' : 'Selecione um setor ativo.');
                return;
            }
            void confirmation.prepare(event, fields, {
                details: [['Nome completo', profile.data.name], ['E-mail', profile.data.email], ['Perfil', roleLabels[role]],
                    [role === 'admin' ? 'Setores administrados' : 'Setor', names.join(', ')],
                    ['Permissões selecionadas', String(fields.getAll('permission').length)]],
                warning: 'Confira atentamente o nome completo. Somente o Master poderá corrigir o nome após o cadastro.',
            });
        }} className="space-y-4 surface p-4">
            {children}
            {error && <p role="alert" className="feedback text-destructive">{error}</p>}
            {state.success && <p role="status" className="feedback text-success">{state.success}</p>}
            <Button type="submit" variant={intent === 'deactivate' ? 'destructive' : 'default'} disabled={pending || confirmation.pending}>
                {confirmation.pending ? 'Validando…' : pending ? 'Enviando…' : submit}
            </Button>
            {confirmation.dialog}
        </form>
    );
}

function ProfileFields({ user, readOnly = false, canCorrectName = false, onEmailChange }: {
    user?: Profile; readOnly?: boolean; canCorrectName?: boolean; onEmailChange?: (email: string) => void;
}) {
    const nameLocked = readOnly || (Boolean(user) && !canCorrectName);
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            {user && <div className="space-y-2">
                <Label htmlFor="account-id">ID</Label>
                <Input id="account-id" value={formatAccountCode(user.code)} readOnly />
            </div>}
            <div className="space-y-2">
                <Label htmlFor="name">Nome completo</Label>
                <Input id="name" name={nameLocked ? undefined : 'name'} defaultValue={user?.name} readOnly={nameLocked} minLength={2} maxLength={255} required />
                {user && nameLocked && <LockedFieldNote>Somente o Master pode corrigir o nome de uma conta ativa.</LockedFieldNote>}
            </div>
            <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" name="email" type="email" defaultValue={user?.email} onChange={event => onEmailChange?.(event.target.value)} readOnly={readOnly} required />
            </div>
        </div>
    );
}

function AvatarField({ hasAvatar }: { hasAvatar: boolean }) {
    return (
        <div className="space-y-2">
            <Label htmlFor="avatar">Foto de perfil</Label>
            <Input id="avatar" name="avatar" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="avatar-help" />
            <p id="avatar-help" className="text-sm text-muted-foreground">JPEG, PNG ou WebP, até 5 MB.</p>
            {hasAvatar && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="removeAvatar" /> Remover foto atual
            </label>}
        </div>
    );
}

export function SelfProfileForm({ user }: { user: Profile }) {
    const [email, setEmail] = useState(user.email);
    return (
        <AccountForm intent="self" user={user} submit="Salvar alterações">
            <ProfileFields user={user} onEmailChange={setEmail} canCorrectName={user.role === 'master'} />
            {email !== user.email && <div className="space-y-2">
                <Label htmlFor="currentPassword">Senha atual</Label>
                <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
            </div>}
            <AvatarField hasAvatar={Boolean(user.avatar)} />
        </AccountForm>
    );
}

function SectorSelect({ sectors, selected, onSelect }: { sectors: Sector[]; selected: string; onSelect: (id: string) => void }) {
    return (
        <label className="grid gap-2 text-sm font-medium">
            Setor
            <select name="sectorId" value={selected} onChange={event => onSelect(event.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3" required>
                <option value="" disabled>Selecione um setor</option>
                {sectors.filter(sector => !sector.deletedAt).map(sector => (
                    <option key={sector.id} value={sector.id}>{sector.name}</option>
                ))}
            </select>
        </label>
    );
}

function AdminSectors({ sectors, user, required }: { sectors: Sector[]; user?: Profile; required: boolean }) {
    const active = sectors.filter(sector => !sector.deletedAt);
    return (
        <fieldset className="space-y-2">
            <legend className="mb-2 font-semibold">Setores administrados</legend>
            {required && <p className="text-sm text-muted-foreground">Selecione pelo menos um setor disponível.</p>}
            {!active.some(sector => !sector.adminId || sector.adminId === user?.id) &&
                <p className="text-sm text-muted-foreground">Nenhum setor disponível para atribuição.</p>}
            {active.map(sector => {
                const occupied = !!sector.adminId && sector.adminId !== user?.id;
                return <label key={sector.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="sectorIds" value={sector.id} disabled={occupied}
                        defaultChecked={user?.sectorIds.includes(sector.id)} />
                    {sector.name}{occupied && ' · Já tem administrador responsável'}
                </label>;
            })}
        </fieldset>
    );
}

function Permissions({ user, administrator, ceiling, directManagement }: { user?: Profile; administrator: boolean; ceiling: Permission[]; directManagement: boolean }) {
    return (
        <div className="space-y-3">
            <h2 className="font-semibold">Permissões individuais</h2>
            {!administrator && <p className="text-sm text-muted-foreground">
                {directManagement ? 'Este setor está sob gestão direta do Master.' :
                    'As permissões disponíveis dependem do administrador ativo responsável pelo setor.'}
            </p>}
            {resources.map(resource => (
                <fieldset key={resource.value} className="rounded-md border bg-muted/40 p-3">
                    <legend className="px-1 text-sm font-medium">{resource.label}</legend>
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                        {operations.filter(({ value }) => resource.allowed.includes(value) &&
                            (administrator || !['adjust', 'correct', 'reverse'].includes(value))).map(operation => (
                            <label key={operation.value} className="flex items-center gap-2 text-sm">
                                <input type="checkbox" name="permission" value={`${resource.value}:${operation.value}`}
                                    disabled={!administrator && !directManagement && !ceiling.some(permission =>
                                        permission.resource === resource.value && permission.operation === operation.value)}
                                    defaultChecked={user?.permissions.some(permission =>
                                        permission.resource === resource.value && permission.operation === operation.value) &&
                                        (administrator || directManagement || ceiling.some(permission =>
                                            permission.resource === resource.value && permission.operation === operation.value))} />
                                {operation.label}
                            </label>
                        ))}
                    </div>
                </fieldset>
            ))}
        </div>
    );
}

export function UserForm({ user, sectors, master, self = false, editable = true }: {
    user?: Profile; sectors: Sector[]; master: boolean; self?: boolean; editable?: boolean;
}) {
    const [role, setRole] = useState<'user' | 'admin'>(user?.role === 'admin' ? 'admin' : 'user');
    const [sectorId, setSectorId] = useState(user?.sectorId ?? '');
    const selectedSector = sectors.find(sector => sector.id === sectorId);
    const ceiling = selectedSector?.employeePermissions ?? [];
    const directManagement = master && selectedSector?.directManagement === true;
    const editRole = master && !self && user?.role !== 'master';
    const roleChanged = !!user && editRole && role !== user.role;
    const editEmployee = !self && role === 'user';
    const editEmployeePermissions = editEmployee && (directManagement || ceiling.length > 0);
    const editSectors = master && !self && role === 'admin';
    const roleSelect = (
        <label className="grid gap-2 text-sm font-medium">
            Perfil de acesso
            <select value={role} onChange={event => setRole(event.target.value === 'admin' ? 'admin' : 'user')}
                className="h-9 rounded-md border border-input bg-background px-3">
                <option value="user">Usuário</option>
                <option value="admin">Administrador</option>
            </select>
        </label>
    );

    if (!user) return (
        <div className="max-w-2xl">
            <AccountForm intent="create" submit="Criar conta e emitir código" registrationSectors={sectors}>
                <ProfileFields />
                <input name="role" type="hidden" value={role} />
                {master && roleSelect}
                {role === 'user' ? <SectorSelect sectors={sectors} selected={sectorId} onSelect={setSectorId} /> : <AdminSectors sectors={sectors} required />}
                <input type="hidden" name="editPermissions" value="yes" />
                <Permissions key={role + sectorId} administrator={role === 'admin'} ceiling={ceiling} directManagement={directManagement} />
            </AccountForm>
        </div>
    );

    if (self) return (
        <div className="max-w-2xl">
            <SelfProfileForm user={user} />
        </div>
    );

    return (
        <div className="max-w-2xl space-y-4">
            <div className="text-sm text-muted-foreground">
                {roleLabels[user.role]} · {user.deletedAt ? 'Inativo' : user.mustChangePassword ? 'Aguardando ativação' : 'Ativo'}
            </div>
            {(!editable || user.deletedAt) && <div className="space-y-3 surface p-4">
                <ProfileFields user={user} readOnly />
                {user.deletedAt && <LockedFieldNote>Reative a conta antes de editá-la.</LockedFieldNote>}
            </div>}
            {!editable ? null : user.deletedAt ? (
                <AccountForm intent="reactivate" user={user} submit="Reativar conta" />
            ) : <>
                <AccountForm intent="profile" user={user} submit="Salvar alterações">
                    <ProfileFields user={user} canCorrectName={master} />
                    <AvatarField hasAvatar={Boolean(user.avatar)} />
                    {editRole && roleSelect}
                    {roleChanged && <label key={role} className="flex items-start gap-2 text-sm">
                        <input type="hidden" name="roleChanged" value="yes" />
                        <input type="hidden" name="role" value={role} />
                        <input type="checkbox" name="confirmRole" required />
                        Confirmo {role === 'admin' ? 'a promoção para administrador' : 'o rebaixamento para usuário'}.
                        A conta precisará entrar novamente. {role === 'user' && 'Os setores administrados serão liberados.'}
                    </label>}
                    {editEmployee && <SectorSelect sectors={sectors} selected={sectorId} onSelect={setSectorId} />}
                    {(editEmployee || editSectors) && <>
                        {(editEmployeePermissions || editSectors) && <input type="hidden" name="editPermissions" value="yes" />}
                        <Permissions key={role + sectorId} user={roleChanged || (directManagement && user.sectorId !== sectorId) ? undefined : user} administrator={role === 'admin'} ceiling={ceiling} directManagement={directManagement} />
                    </>}
                    {editSectors && <>
                        <input type="hidden" name="editSectors" value="yes" />
                        <AdminSectors sectors={sectors} user={user} required={roleChanged} />
                    </>}
                </AccountForm>
                {!self && <>
                    <AccountForm intent="issue" user={user} submit={user.mustChangePassword ? 'Reemitir código de ativação' : 'Gerar código de redefinição'} />
                    <AccountForm intent="deactivate" user={user} submit="Inativar conta">
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" name="confirm" required /> Confirmo a inativação de {user.name}
                        </label>
                    </AccountForm>
                </>}
            </>}
        </div>
    );
}
