import { redirect } from 'next/navigation';
import { AccessCard } from '@/components/users/access-card';
import { AccountAccessForm, LogoutForm } from '@/components/users/account-access-form';
import { getSessionProfile } from '@/services/auth';

export default async function ActivationPasswordPage() {
    if (!(await getSessionProfile()).mustChangePassword) redirect('/');
    return (
        <AccessCard title="Defina sua senha pessoal">
            <AccountAccessForm mode="finish" />
            <LogoutForm />
        </AccessCard>
    );
}
