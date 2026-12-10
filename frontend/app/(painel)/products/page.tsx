import Link from 'next/link';
import { Pagination } from '@/components/pagination';
import { PageTitle } from '@/components/page-title';
import { RecordCount } from '@/components/record-count';
import { recordEntities } from '@/lib/record-count';
import { ProductItem } from '@/components/products/product-item';
import { getCatalogStatus } from '@/lib/catalog-status';
import { ProductSearch } from '@/components/products/product-search';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { productService } from '@/services/product';
import { requireCapability } from '@/services/auth';
import { z } from 'zod';
import { can } from '@/lib/access';
import { normalizeProductSearch } from '@/lib/product-search';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ name?: string; page?: string; categoryId?: string; status?: string }> }) {
    const user = await requireCapability('products');
    const params = await searchParams;
    const term = typeof params.name === 'string' ? normalizeProductSearch(params.name).slice(0, 255) : '';
    const name = term.length >= 2 ? term : undefined;
    const page = Math.min(1000000, Math.max(1, Number.parseInt(params.page ?? '', 10) || 1));
    const limit = 10;
    const status = getCatalogStatus(params.status);
    const categoryId = z.uuid().safeParse(params.categoryId).data;
    const [{ data: products, total }, categories] = await Promise.all([
        productService.getProducts((page - 1) * limit, limit, name, categoryId, status),
        productService.getCategoryOptions('read', 'all'),
    ]);
    const canEdit = can(user, 'products', 'update');
    const canDeactivate = can(user, 'products', 'deactivate');
    const showPrice = user.role === 'master';

    return (
        <div className="space-y-4">
            <PageTitle title="Produtos" section="Controle de estoque"
                count={<RecordCount total={total} entity={recordEntities.products} />}
                rightSide={can(user, 'products', 'create') && <Button asChild><Link href="/products/add">Novo produto</Link></Button>} />
            <ProductSearch key={JSON.stringify([name, categoryId, status])} name={name} categoryId={categoryId} status={status} categories={categories} />
            {products.length ? (
                <Table scrollLabel="Tabela de produtos">
                    <TableHeader><TableRow>
                        <TableHead>Nome</TableHead><TableHead>Categoria</TableHead>
                        {showPrice && <TableHead className="text-right">Custo médio</TableHead>}
                        <TableHead className="text-right">Estoque</TableHead>
                        <TableHead>Situação</TableHead><TableHead>Ações</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{products.map(product => (
                        <ProductItem key={product.id} product={product} showPrice={showPrice} canEdit={canEdit} canDeactivate={canDeactivate} />
                    ))}</TableBody>
                </Table>
            ) : <p className="surface px-4 py-6 text-sm text-muted-foreground">Nenhum produto encontrado.</p>}
            <Pagination page={page} limit={limit} total={total} entity={recordEntities.products} />
        </div>
    );
}
