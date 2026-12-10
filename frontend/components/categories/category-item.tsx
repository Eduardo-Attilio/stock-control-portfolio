import { Edit, Eye } from 'lucide-react';
import Link from 'next/link';
import type { Category } from '@/types/category';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { CatalogLifecycleActions } from '@/components/catalog-lifecycle-actions';
import { CatalogStatusLabel } from '@/components/catalog-status-filter';

export function CategoryItem({ category, showCounts, canEdit, canDeactivate, master }: {
    category: Category; showCounts: boolean; canEdit: boolean; canDeactivate: boolean; master: boolean;
}) {
    const inactive = Boolean(category.deletedAt);
    const editing = canEdit && !inactive && (master || !category.hasMovementHistory);
    const label = editing ? 'Editar' : 'Consultar';
    const hasActiveProducts = category.hasActiveProducts || (category.productCount ?? 0) > 0;
    return (
        <TableRow>
            <TableCell>{showCounts ? <Link className="content-link" href={'/products?categoryId=' + category.id}>{category.name}</Link> : category.name}</TableCell>
            {showCounts && <TableCell>{category.productCount ?? 0}</TableCell>}
            <TableCell><CatalogStatusLabel inactive={inactive} /></TableCell>
            <TableCell>
                <CatalogLifecycleActions resource="categories" id={category.id} name={category.name} inactive={inactive}
                    canChangeStatus={canDeactivate} canPurge={master && category.hasLinkedProducts === false}
                    inactiveReason={hasActiveProducts ? 'A categoria ainda contém produtos ativos.' : undefined}>
                    <Button asChild variant={editing ? 'default' : 'outline'}><Link href={`/categories/${category.id}`}
                        aria-label={`${label} ${category.name}`} title={label}>{editing ? <Edit /> : <Eye />}</Link></Button>
                </CatalogLifecycleActions>
            </TableCell>
        </TableRow>
    );
}
