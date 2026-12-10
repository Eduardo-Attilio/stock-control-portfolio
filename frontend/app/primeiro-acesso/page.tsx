import { AccessCard } from '@/components/users/access-card';
import { AccountAccessForm } from '@/components/users/account-access-form';

export default function ActivationPage() {
    return (
        <AccessCard title="Ativar conta">
            <AccountAccessForm mode="activate" />
        </AccessCard>
    );
}
