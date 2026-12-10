'use client';

import { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { catalogLifecycleAction } from '@/actions/catalog-lifecycle';
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import { Button } from '@/components/ui/button';

export function CatalogLifecycleActions({ resource, id, name, inactive, canChangeStatus, canPurge, inactiveReason, children }: {
    resource: 'products' | 'categories' | 'sectors';
    id: string;
    name: string;
    inactive: boolean;
    canChangeStatus: boolean;
    canPurge?: boolean;
    inactiveReason?: string;
    children?: React.ReactNode;
}) {
    const inFlight = useRef(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function change(intent: 'deactivate' | 'reactivate' | 'purge') {
        if (inFlight.current) return;
        inFlight.current = true;
        setPending(true);
        setError(null);
        try {
            const result = await catalogLifecycleAction(resource, id, intent);
            setError(result.error);
        } finally {
            inFlight.current = false;
            setPending(false);
        }
    }

    return <>
        <div className="flex flex-wrap items-center gap-2">
            {children}
            {canChangeStatus && (inactive
                ? <Button type="button" variant="outline" disabled={pending} onClick={() => change('reactivate')}
                    aria-label={`Reativar ${name}`} title="Reativar"><RotateCcw /></Button>
                : <ConfirmDeleteDialog name={name} onConfirm={() => change('deactivate')}
                    isDeleting={pending} disabled={Boolean(inactiveReason)} />)}
            {inactive && canPurge && <ConfirmDeleteDialog name={name} onConfirm={() => change('purge')} isDeleting={pending} permanent />}
        </div>
        {!inactive && canChangeStatus && inactiveReason && !error && <p className="mt-1 max-w-52 whitespace-normal text-xs text-muted-foreground">
            {inactiveReason}
        </p>}
        {error && <p role="alert" className="mt-1 max-w-52 whitespace-normal text-sm text-destructive">{error}</p>}
    </>;
}
