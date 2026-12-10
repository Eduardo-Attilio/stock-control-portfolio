import { AccessCard } from '@/components/users/access-card';
import { AccountAccessForm } from '@/components/users/account-access-form';

export default function ResetPage() {
    return (
        <AccessCard title="Redefinir senha">
            <AccountAccessForm mode="reset" />
        </AccessCard>
    );
}
