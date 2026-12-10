import Link from "next/link";
import { PageTitle } from "@/components/page-title";
import { Button } from "@/components/ui/button";

export default function AccessDeniedPage() {
    return (
        <main className="mx-auto max-w-xl p-6 pt-12">
            <PageTitle title="Acesso negado — 403" />
            <p className="mb-6 text-muted-foreground">
                Sua conta não tem permissão para acessar este recurso.
            </p>
            <Button asChild>
                <Link href="/">Voltar ao início</Link>
            </Button>
        </main>
    );
}
