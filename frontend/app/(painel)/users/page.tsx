import { CatalogStatusFilter } from '@/components/catalog-status-filter';
import { getCatalogStatus } from '@/lib/catalog-status';
import { PageTitle } from '@/components/page-title';
import { Pagination } from '@/components/pagination';
import { RecordCount } from '@/components/record-count';
import { recordEntities } from '@/lib/record-count';
import { UserItem } from '@/components/users/user-item';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { requireAdmin } from '@/services/auth';
import { userService } from '@/services/user';
import { roleLabels } from '@/types/user';
import Link from 'next/link';

export default async function UsersPage({ searchParams }: {
    searchParams: Promise<{ name?: string; role?: string; sectorId?: string; status?: string; page?: string; salvo?: string }>;
}) {
    const actor = await requireAdmin();
    const params = await searchParams;
    const page = Math.min(1000000, Math.max(1, Number.parseInt(params.page ?? '', 10) || 1));
    const name = typeof params.name === 'string' ? params.name.trim().slice(0, 255) : '';
    const status = getCatalogStatus(params.status);
    const role = params.role === 'user' || (actor.role === 'master' && (params.role === 'admin' || params.role === 'master'))
        ? params.role : undefined;
    const sectors = await userService.getSectors();
    const sectorId = sectors.find(sector => sector.id === params.sectorId)?.id;
    const limit = 10;
    const { data: users, total } = await userService.getUsers({ offset: (page - 1) * limit, limit, status, name: name || undefined, role, sectorId });
    const sectorNames = new Map(sectors.map(sector => [sector.id, sector.name]));
    const canCreate = actor.role === 'master' || sectors.some(sector => !sector.deletedAt);

    return (
        <div className="space-y-4">
            <PageTitle title="Usuários" section="Administração" count={<RecordCount total={total} entity={recordEntities.users} />}
                rightSide={canCreate && <Button asChild><Link href="/users/add">Novo usuário</Link></Button>} />
            {params.salvo === '1' && <p role="status" className="text-sm text-success">Alterações salvas.</p>}
            <form key={JSON.stringify([name, sectorId, role, status])} className="filter-bar">
                <label className="grid gap-1 text-sm">Nome<Input name="name" defaultValue={name} maxLength={255} /></label>
                <label className="grid gap-1 text-sm">Setor
                    <select name="sectorId" defaultValue={sectorId ?? ''} className="h-9 rounded-md border border-input bg-background px-2">
                        <option value="">Todos</option>
                        {sectors.map(sector => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
                    </select>
                </label>
                <label className="grid gap-1 text-sm">Perfil
                    <select name="role" defaultValue={role ?? ''} className="h-9 rounded-md border border-input bg-background px-2">
                        <option value="">Todos</option>
                        {(actor.role === 'master' ? (['user', 'admin', 'master'] as const) : (['user'] as const)).map(value =>
                            <option key={value} value={value}>{roleLabels[value]}</option>
                        )}
                    </select>
                </label>
                <CatalogStatusFilter defaultValue={status} />
                <Button type="submit" variant="outline">Filtrar</Button>
                {(name || sectorId || role || status !== 'all') && <Button asChild variant="ghost"><Link href="/users">Limpar filtros</Link></Button>}
            </form>
            {users.length ? (
                <Table scrollLabel="Tabela de usuários">
                    <TableHeader><TableRow>
                        <TableHead>Nome</TableHead><TableHead>E-mail</TableHead><TableHead>Perfil</TableHead>
                        <TableHead>Setor</TableHead><TableHead>Situação</TableHead><TableHead>Ações</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{users.map(user => (
                        <UserItem key={user.id} user={user} sectors={(user.sectorId ? [user.sectorId] : user.sectorIds)
                            .flatMap(id => sectorNames.get(id) ?? [])} />
                    ))}</TableBody>
                </Table>
            ) : <p className="surface px-4 py-6 text-sm text-muted-foreground">{canCreate ? 'Nenhuma conta encontrada.' : 'Nenhum setor foi atribuído à sua conta.'}</p>}
            <Pagination page={page} limit={limit} total={total} entity={recordEntities.users} />
        </div>
    );
}
