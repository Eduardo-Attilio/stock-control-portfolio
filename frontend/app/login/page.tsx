import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccessCard } from '@/components/users/access-card';
import { LoginForm } from '@/components/users/login-form';
import { getOptionalSessionProfile, handleUnavailableSession } from '@/services/auth';
import { landingPath } from '@/lib/access';
import { apiUnavailableMessage } from '@/lib/server-api';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
    const [{ senha }, profile] = await Promise.all([searchParams, getOptionalSessionProfile().catch(error => {
        handleUnavailableSession(error);
        return undefined;
    })]);
    if (profile) redirect(profile.mustChangePassword ? '/primeiro-acesso/senha' : landingPath(profile));
    return (
        <AccessCard title="Entrar" titleId="login-title" description="Use seu ID de usuário para acessar o painel."
            footer={<>
                <Link href="/primeiro-acesso" className="content-link">Primeiro acesso</Link>
                <Link href="/redefinir-senha" className="content-link">Esqueci minha senha</Link>
            </>}>
            {senha === 'atualizada' && (
                <p role="status" className="feedback mb-4 text-success">
                    Senha alterada com sucesso. Faça login novamente.
                </p>
            )}
            {profile === undefined
                ? <p role="alert" className="feedback text-warning">{apiUnavailableMessage}</p>
                : <LoginForm />}
        </AccessCard>
    );
}
