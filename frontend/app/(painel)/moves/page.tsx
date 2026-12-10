import Link from 'next/link';
import { Pagination } from '@/components/pagination';
import { PageTitle } from '@/components/page-title';
import { RecordCount } from '@/components/record-count';
import { recordEntities } from '@/lib/record-count';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { moveService } from '@/services/move';
import { MoveItem } from '@/components/moves/move-item';
import { moveNatureLabels } from '@/types/move';
import { requireCapability } from '@/services/auth';
import { z } from 'zod';
import { can, movementDirections } from '@/lib/access';
import { resolveMovePeriod, type PeriodParams } from '@/lib/move-period';
import { PeriodFilterForm } from '@/components/period-filter-form';

type SearchParams = PeriodParams & { page?: string; type?: string; nature?: string; id?: string; originalMoveId?: string };

export default async function MovesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
    const user = await requireCapability('moves');
    const params = await searchParams;
    const page = Math.min(1000000, Math.max(1, Number.parseInt(params.page ?? '', 10) || 1));
    const limit = 10;
    const type = params.type === 'in' || params.type === 'out' ? params.type : undefined;
    const nature = params.nature === 'normal' || params.nature === 'adjustment' || params.nature === 'reversal' ? params.nature : undefined;
    const id = z.uuid().safeParse(params.id).data;
    const originalMoveId = z.uuid().safeParse(params.originalMoveId).data;
    const applied = resolveMovePeriod(params, '');
    const { startDate, endDate, error } = applied;
    const result = error ? null : await moveService.getMoves({
        offset: (page - 1) * limit, limit, type, nature, id, originalMoveId, startDate, endDate,
    });
    const moves = result?.data ?? [];
    const showPrice = user.role === 'master';
    const canCreate = movementDirections(user).length > 0;
    const canAdjust = can(user, 'moves', 'adjust');

    return (
        <div className="space-y-4">
            <PageTitle title="Movimentações" section="Controle de estoque"
                count={result && <RecordCount total={result.total} entity={recordEntities.moves} />} rightSide={(canCreate || canAdjust) &&
                <div className="flex flex-wrap gap-2">
                    {canCreate && <Button asChild><Link href="/moves/add">Nova movimentação</Link></Button>}
                    {canAdjust && <Button asChild variant="outline"><Link href="/moves/adjustment">Ajuste físico</Link></Button>}
                </div>
            } />
            <PeriodFilterForm key={JSON.stringify([page, type, nature, id, originalMoveId, applied])}
                action="/moves" applied={applied}>
                {id && <input type="hidden" name="id" value={id} />}
                {originalMoveId && <input type="hidden" name="originalMoveId" value={originalMoveId} />}
                <label className="grid gap-1 text-sm">Tipo
                    <select name="type" defaultValue={type ?? ''} className="h-9 rounded-md border border-input bg-background px-2">
                        <option value="">Entradas e saídas</option><option value="in">Entradas</option><option value="out">Saídas</option>
                    </select>
                </label>
                <label className="grid gap-1 text-sm">Natureza
                    <select name="nature" defaultValue={nature ?? ''} className="h-9 rounded-md border border-input bg-background px-2">
                        <option value="">Todas as movimentações</option>
                        {Object.entries(moveNatureLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </label>
            </PeriodFilterForm>
            {id && <p className="text-sm">Movimentação {id}</p>}
            {originalMoveId && <p className="text-sm">Registros vinculados a <Link className="underline" href={'/moves?id=' + originalMoveId}>{originalMoveId}</Link></p>}
            {moves.length ? (
                <Table scrollLabel="Tabela de movimentações">
                    <TableHeader><TableRow>
                        <TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Produto</TableHead><TableHead className="text-right">Qtd.</TableHead>
                        {showPrice && <TableHead className="text-right">Custo unitário</TableHead>}
                        <TableHead>Responsável</TableHead><TableHead>Natureza</TableHead><TableHead>Ações</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{moves.map(move => (
                        <MoveItem key={move.id} move={move} showPrice={showPrice} />
                    ))}</TableBody>
                </Table>
            ) : !error && <p className="surface px-4 py-6 text-sm text-muted-foreground">Nenhuma movimentação encontrada.</p>}
            {result && <Pagination page={page} limit={limit} total={result.total} entity={recordEntities.moves} />}
        </div>
    );
}
