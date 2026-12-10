'use client';

import { PageTitle } from '@/components/page-title';
import { Button } from '@/components/ui/button';

export default function ErrorPage() {
    return (
        <main className="mx-auto max-w-xl p-6 pt-12">
            <PageTitle title="Serviço temporariamente indisponível" />
            <p role="alert" className="mb-6 text-muted-foreground">
                Não foi possível carregar esta página. Tente novamente mais tarde.
            </p>
            <Button onClick={() => window.location.reload()}>Tentar novamente</Button>
        </main>
    );
}
