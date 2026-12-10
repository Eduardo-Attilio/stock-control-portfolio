import Link from 'next/link';
import { PageTitle } from '@/components/page-title';
import { Button } from '@/components/ui/button';

export default function NotFoundPage() {
    return (
        <main className="mx-auto max-w-xl p-6 pt-12">
            <PageTitle title="Página não encontrada" />
            <p className="mb-6 text-muted-foreground">Confira o endereço ou volte ao início.</p>
            <Button asChild><Link href="/">Voltar ao início</Link></Button>
        </main>
    );
}
