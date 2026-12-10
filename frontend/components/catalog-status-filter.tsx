import type { ComponentProps } from 'react';
import type { CatalogStatus } from '@/lib/catalog-status';

type Props = Omit<ComponentProps<'select'>, 'children' | 'name' | 'className' | 'value' | 'defaultValue'> & {
    value?: CatalogStatus;
    defaultValue?: CatalogStatus;
};

export function CatalogStatusFilter(props: Props) {
    return <label className="grid gap-1 text-sm">Situação
        <select name="status" className="h-9 rounded-md border border-input bg-background px-2" {...props}>
            <option value="all">Todos</option>
            <option value="active">Ativos</option>
            <option value="inactive">Inativos</option>
        </select>
    </label>;
}

export function CatalogStatusLabel({ inactive }: { inactive: boolean }) {
    return <span className={inactive ? 'status-badge text-muted-foreground' : 'status-badge text-success'}>
        {inactive ? 'Inativo' : 'Ativo'}
    </span>;
}
