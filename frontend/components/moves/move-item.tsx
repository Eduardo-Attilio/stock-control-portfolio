'use client';

import { useState } from 'react';
import Link from 'next/link';
import { formatAccountCode } from '@/lib/account-code';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { formatCurrency } from '@/lib/utils';
import { moveNatureLabels, type Move } from '@/types/move';

export function MoveItem({ move, showPrice }: { move: Move; showPrice: boolean }) {
    const [expanded, setExpanded] = useState(false);
    const reasonId = `justification-${move.id}`;
    const costOnly = move.adjustmentKind === 'correction' && /^0(?:\.0+)?$/.test(move.quantity);
    const natureStyle = move.nature === 'adjustment' ? 'bg-warning/10 text-warning'
        : move.nature === 'reversal' ? 'bg-info/10 text-info' : '';

    return (
        <>
            <TableRow className={move.nature === 'adjustment' ? 'bg-warning/5' : undefined}>
                <TableCell>{new Date(move.createdAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</TableCell>
                <TableCell>
                    <span className={move.type === 'in' ? 'status-badge text-info' : 'status-badge text-[var(--dashboard-outgoing)]'}>
                        {costOnly ? 'Correção de custo' : move.type === 'in' ? 'Entrada' : 'Saída'}
                    </span>
                </TableCell>
                <TableCell className={move.isReversed ? "line-through" : undefined}><Link className="content-link" href={'/moves?id=' + move.id}>{move.productName}</Link></TableCell>
                <TableCell className="text-right">{costOnly ? '—' : move.quantity}{move.correctionCount > 0 && move.effectiveQuantity && <p className="text-xs text-muted-foreground">Efetiva: {move.effectiveQuantity}</p>}</TableCell>
                {showPrice && <TableCell className={move.unitPrice == null ? "text-right text-warning" : "text-right font-medium text-dashboard-finance"}>
                    {move.unitPrice == null ? 'Indisponível no legado' : formatCurrency(move.unitPrice)}
                    {move.effectiveUnitPrice != null && move.effectiveUnitPrice !== move.unitPrice &&
                        <p className="text-xs text-muted-foreground">Efetivo {formatCurrency(move.effectiveUnitPrice)}</p>}
                </TableCell>}
                <TableCell>{move.userName} <span className="whitespace-nowrap text-muted-foreground">#{formatAccountCode(move.userCode)}</span></TableCell>
                <TableCell>
                    <span className={natureStyle ? `status-badge ${natureStyle}` : ''}>
                        {move.adjustmentKind === 'physical' ? 'Ajuste físico' : move.adjustmentKind === 'correction' ? 'Correção vinculada' : moveNatureLabels[move.nature]}
                    </span>
                    {move.isReversed && <span className="ml-2 status-badge text-muted-foreground">Estornada</span>}
                    {move.correctionCount > 0 && <span className="ml-2 status-badge text-muted-foreground">Corrigida</span>}
                </TableCell>
                <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                        {move.justification && <Button type="button" size="sm" variant="outline" aria-expanded={expanded}
                            aria-controls={reasonId} onClick={() => setExpanded(!expanded)}>
                            {expanded ? 'Recolher justificativa' : 'Ver justificativa'}
                        </Button>}
                        {move.originalMoveId && <Button asChild size="sm" variant="outline"><Link href={'/moves?id=' + move.originalMoveId}>Ver original</Link></Button>}
                        {(move.correctionCount > 0 || move.isReversed) && <Button asChild size="sm" variant="outline"><Link href={'/moves?originalMoveId=' + move.id}>Ver vínculos</Link></Button>}
                        {move.canCorrect && <Button asChild size="sm" variant="outline"><Link href={'/moves/correction?id=' + move.id}>Corrigir movimentação</Link></Button>}
                        {move.canReverse && (
                            <Button asChild size="sm" variant="outline"><Link href={`/moves/reversal?id=${move.id}`}>Estornar</Link></Button>
                        )}
                    </div>
                </TableCell>
            </TableRow>
            {move.justification && (
                <TableRow id={reasonId} hidden={!expanded} className="bg-muted/30">
                    <TableCell colSpan={showPrice ? 8 : 7} className="whitespace-normal">
                        {expanded && <div className="p-2">
                            <p className="mb-1 font-medium">Justificativa</p>
                            <p className="whitespace-pre-wrap wrap-anywhere">{move.justification}</p>
                        </div>}
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}
