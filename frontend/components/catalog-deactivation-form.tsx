'use client';

import { useActionState } from 'react';
import { catalogLifecycleAction } from '@/actions/catalog-lifecycle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type State = { error?: string; success?: string };

export function CatalogDeactivationForm({ resource, intent = 'deactivate' }: { resource: 'categories' | 'products'; intent?: 'deactivate' | 'reactivate' }) {
    const deactivating = intent === 'deactivate';
    const verb = deactivating ? 'Inativar' : 'Reativar';
    const operation = deactivating ? 'inativação' : 'reativação';
    const [state, action, pending] = useActionState(async (_state: State, form: FormData): Promise<State> => {
        if (form.get('confirm') !== 'on') return { error: 'Confirme a ' + operation + '.' };
        const id = String(form.get('id') ?? '').trim();
        const { error } = await catalogLifecycleAction(resource, id, intent);
        return error ? { error } : { success: deactivating ? 'Inativação concluída.' : 'Reativação concluída.' };
    }, {});
    return (
        <form action={action} className="space-y-3">
            <label className="grid gap-2 text-sm font-medium">Identificador (UUID)<Input name="id" required /></label>
            <label className="flex items-center gap-2 text-sm"><input name="confirm" type="checkbox" required /> Confirmo a {operation}</label>
            {state.error && <p role="alert" className="feedback text-destructive">{state.error}</p>}
            {state.success && <p role="status" className="feedback text-success">{state.success}</p>}
            <Button type="submit" variant={deactivating ? 'destructive' : 'outline'} disabled={pending}>{verb}</Button>
        </form>
    );
}
