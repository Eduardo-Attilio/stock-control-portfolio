import { forbidden, notFound } from 'next/navigation';
import Link from 'next/link';
import { CategoryForm } from '@/components/categories/category-form';
import { ProductForm } from '@/components/products/product-form';
import { CatalogDeactivationForm } from '@/components/catalog-deactivation-form';
import { PageTitle } from '@/components/page-title';
import { Button } from '@/components/ui/button';
import { can } from '@/lib/access';
import { getCurrentUser } from '@/services/auth';
import { productService } from '@/services/product';

export default async function CatalogOperationsPage({ params }: { params: Promise<{ resource: string }> }) {
    const user = await getCurrentUser();
    const { resource } = await params;
    if (resource !== 'products' && resource !== 'categories') notFound();
    const update = can(user, resource, 'update');
    const deactivate = can(user, resource, 'deactivate');
    if (!update && !deactivate) forbidden();

    return (
        <div className="max-w-2xl space-y-4">
            <PageTitle title={resource === 'products' ? 'Operações de produtos' : 'Operações de categorias'}
                rightSide={can(user, resource, 'create') && <Button asChild><Link href={`/${resource}/add`}>
                    {resource === 'products' ? 'Novo produto' : 'Nova categoria'}
                </Link></Button>} />
            {update && <section className="space-y-3 surface p-4">
                <h2 className="font-semibold">Editar por identificador</h2>
                {resource === 'products'
                    ? <ProductForm categories={await productService.getCategoryOptions('update')} byId />
                    : <CategoryForm byId />}
            </section>}
            {deactivate && <section className="space-y-3 surface p-4">
                <h2 className="font-semibold">Inativar por identificador</h2>
                <CatalogDeactivationForm resource={resource} />
            </section>}
            {deactivate && <section className="space-y-3 surface p-4">
                <h2 className="font-semibold">Reativar por identificador</h2>
                <CatalogDeactivationForm resource={resource} intent="reactivate" />
            </section>}
        </div>
    );
}
