import type { ReactNode } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/logo';

export function AccessCard({ title, titleId = 'access-title', description, footer, children }: {
    title: string;
    titleId?: string;
    description?: string;
    footer?: ReactNode;
    children: ReactNode;
}) {
    return (
        <main className="grid min-h-dvh place-items-center px-4 py-6 sm:p-8">
            <section aria-labelledby={titleId} className="surface w-full max-w-[27rem] p-5 sm:p-7">
                <div className="mb-5 border-b border-border pb-4">
                    <Logo subtitle />
                </div>
                <header className="mb-5">
                    <h1 id={titleId} className="text-2xl font-semibold tracking-tight text-heading">{title}</h1>
                    {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
                </header>
                {children}
                <footer className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-4 text-sm">
                    {footer ?? <Link href="/login" className="content-link">Voltar ao login</Link>}
                </footer>
            </section>
        </main>
    );
}
