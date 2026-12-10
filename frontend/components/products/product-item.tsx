import { Edit, Eye } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { CatalogLifecycleActions } from '@/components/catalog-lifecycle-actions';
import { CatalogStatusLabel } from '@/components/catalog-status-filter';
import { productCostLabel } from '@/lib/utils';
import type { Product } from '@/types/product';

export function ProductItem({ product, showPrice, canEdit, canDeactivate }: {
    product: Product; showPrice: boolean; canEdit: boolean; canDeactivate: boolean;
}) {
    const inactive = Boolean(product.deletedAt);
    const hasStock = !/^0(?:\.0+)?$/.test(product.quantity);
    const editing = canEdit && !inactive;
    const label = editing ? 'Editar' : 'Consultar';

    return (
        <TableRow>
            <TableCell className="min-w-36 max-w-72 wrap-anywhere font-medium whitespace-normal text-heading">{product.name}</TableCell>
            <TableCell>{product.categoryName ?? 'Sem categoria'}</TableCell>
            {showPrice && <TableCell className={product.unitPrice == null ? "text-right text-muted-foreground" : "text-right font-medium text-dashboard-finance"}>
                {productCostLabel(product)}
            </TableCell>}
            <TableCell className="text-right">{product.quantity} {product.unitType}</TableCell>
            <TableCell><CatalogStatusLabel inactive={inactive} /></TableCell>
            <TableCell>
                <CatalogLifecycleActions resource="products" id={product.id} name={product.name} inactive={inactive}
                    canChangeStatus={canDeactivate} canPurge={showPrice && !product.hasMovementHistory && !hasStock}
                    inactiveReason={hasStock ? 'Para inativar, zere o estoque com movimentações autorizadas.' : undefined}>
                    <Button asChild variant={editing ? 'default' : 'outline'}><Link href={`/products/${product.id}`}
                        aria-label={`${label} ${product.name}`} title={label}>{editing ? <Edit /> : <Eye />}</Link></Button>
                </CatalogLifecycleActions>
            </TableCell>
        </TableRow>
    );
}
