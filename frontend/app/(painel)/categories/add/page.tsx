import { BackButton } from "@/components/back-button";
import { PageTitle } from "@/components/page-title";
import { CategoryForm } from "@/components/categories/category-form";

import { requireCapability } from '@/services/auth';
import { can } from '@/lib/access';

export default async function Page() {
    const user = await requireCapability('categories', 'create');
    return (
        <div>
            <PageTitle
                title="Nova Categoria"
                leftSide={
                    <BackButton fallbackUrl={can(user, 'categories') ? '/categories' : '/conta'} />
                }
            />

            <CategoryForm />
        </div>
    );
}
