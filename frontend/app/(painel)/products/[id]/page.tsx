import { notFound } from 'next/navigation';
import { z } from 'zod';
import { can } from '@/lib/access';
import { BackButton } from '@/components/back-button';
import { PageTitle } from '@/components/page-title';
import { ProductForm } from '@/components/products/product-form';
import { productService } from '@/services/product';
import { requireCapability } from '@/services/auth';

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
    const actor = await requireCapability('products');
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) notFound();
    const product = await productService.getProductById(id);
    const editing = !product.deletedAt && can(actor, 'products', 'update');
    const master = actor.role === 'master';
    const categories = editing && (master || !product.hasMovementHistory) ? await productService.getCategoryOptions('update') : [];

    return (
        <div>
            <PageTitle title={editing ? "Editar produto" : "Consultar produto"} leftSide={<BackButton fallbackUrl="/products" />} />
            <ProductForm canCorrectIdentity={master} readOnly={!editing} product={product} categories={categories} />
        </div>
    );
}
