import { BackButton } from '@/components/back-button';
import { PageTitle } from '@/components/page-title';
import { ProductForm } from '@/components/products/product-form';
import { productService } from '@/services/product';
import { requireCapability } from '@/services/auth';
import { can } from '@/lib/access';

export default async function NewProductPage() {
    const user = await requireCapability('products', 'create');
    const categories = await productService.getCategoryOptions('create');
    return (
        <div>
            <PageTitle title="Novo produto" leftSide={<BackButton fallbackUrl={can(user, 'products') ? '/products' : '/conta'} />} />
            {categories.length === 0 && <p className="mb-4 text-sm text-muted-foreground">Cadastre uma categoria ativa para criar um produto.</p>}
            <ProductForm categories={categories} canCreateEntry={can(user, 'moves', 'create_in')} />
        </div>
    );
}
