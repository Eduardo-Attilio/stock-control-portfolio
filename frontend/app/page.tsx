import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/services/auth';
import { landingPath } from '@/lib/access';

export default async function Home() {
    redirect(landingPath(await getCurrentUser()));
}
