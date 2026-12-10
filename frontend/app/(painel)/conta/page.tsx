import { PageTitle } from '@/components/page-title';
import Link from 'next/link';
import { AccountAccessForm } from '@/components/users/account-access-form';
import { SelfProfileForm } from '@/components/users/user-form';
import { Button } from '@/components/ui/button';
import { getCurrentUser } from '@/services/auth';
import { roleLabels } from '@/types/user';

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ alterar?: string }> }) {
    const user = await getCurrentUser();
    const changingPassword = (await searchParams).alterar === 'senha';
    return (
        <div className="max-w-md space-y-4">
            <PageTitle title="Minha conta" section="Preferências" />
            <div>
                <p className="wrap-break-word">{user.name} · {user.email}</p>
                <p className={user.role === 'user' ? 'text-sm text-muted-foreground' : 'text-sm font-medium text-administration'}>{roleLabels[user.role]}</p>
            </div>
            <SelfProfileForm user={user} />
            <section aria-label="Senha" className="space-y-4 surface p-4">
                {changingPassword ? <>
                    <AccountAccessForm mode="change" />
                    <Button asChild variant="ghost"><Link href="/conta">Cancelar troca de senha</Link></Button>
                </> : <Button asChild variant="outline"><Link href="/conta?alterar=senha">Alterar senha</Link></Button>}
            </section>
        </div>
    );
}
