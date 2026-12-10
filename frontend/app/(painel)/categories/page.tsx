import Link from 'next/link';
import { CatalogStatusFilter } from '@/components/catalog-status-filter';
import { getCatalogStatus } from '@/lib/catalog-status';
import { PageTitle } from '@/components/page-title';
import { RecordCount } from '@/components/record-count';
import { recordEntities } from '@/lib/record-count';
import { CategoryItem } from '@/components/categories/category-item';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { categoryService } from '@/services/category';
import { requireCapability } from '@/services/auth';
import { can } from '@/lib/access';

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
    const status = getCatalogStatus((await searchParams).status);
    const user = await requireCapability('categories');
    const showCounts = can(user, 'products');
    const canEdit = can(user, 'categories', 'update');
    const canDeactivate = can(user, 'categories', 'deactivate');
    const categories = await categoryService.getAllCategories(showCounts, status);

    return (
        <div className="space-y-4">
            <PageTitle title="Categorias" section="Administração" count={<RecordCount total={categories.length} entity={recordEntities.categories} />}
                rightSide={can(user, 'categories', 'create') &&
                <Button asChild><Link href="/categories/add">Nova categoria</Link></Button>} />
            <form key={status} className="filter-bar">
                <CatalogStatusFilter defaultValue={status} />
                <Button type="submit" variant="outline">Filtrar</Button>
                {status !== 'all' && <Button asChild variant="ghost"><Link href="/categories">Limpar filtros</Link></Button>}
            </form>
            {categories.length ? (
                <Table scrollLabel="Tabela de categorias">
                    <TableHeader><TableRow>
                        <TableHead>Nome</TableHead>
                        {showCounts && <TableHead>Produtos</TableHead>}
                        <TableHead>Situação</TableHead><TableHead>Ações</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{categories.map(category => <CategoryItem key={category.id} category={category}
                        showCounts={showCounts} canEdit={canEdit} canDeactivate={canDeactivate} master={user.role === 'master'} />)}</TableBody>
                </Table>
            ) : <p className="surface px-4 py-6 text-sm text-muted-foreground">Nenhuma categoria encontrada.</p>}
        </div>
    );
}
