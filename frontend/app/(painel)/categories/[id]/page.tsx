import { notFound } from 'next/navigation';
import { z } from 'zod';
import { can } from '@/lib/access';
import { BackButton } from '@/components/back-button';
import { PageTitle } from '@/components/page-title';
import { CategoryForm } from '@/components/categories/category-form';
import { categoryService } from '@/services/category';
import { requireCapability } from '@/services/auth';

export default async function EditCategoryPage({ params }: { params: Promise<{ id: string }> }) {
    const actor = await requireCapability('categories');
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) notFound();
    const category = await categoryService.getCategoryById(id);
    const editing = !category.deletedAt && (actor.role === 'master' || !category.hasMovementHistory) && can(actor, 'categories', 'update');
    return (
        <div>
            <PageTitle title={editing ? "Editar categoria" : "Consultar categoria"} leftSide={<BackButton fallbackUrl="/categories" />} />
            <CategoryForm canCorrectName={actor.role === 'master'} readOnly={!editing} category={category} />
        </div>
    );
}
