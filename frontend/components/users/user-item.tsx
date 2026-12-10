import Link from 'next/link';
import { User as UserIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { formatAccountCode } from '@/lib/account-code';
import { type User, roleLabels } from '@/types/user';

export function UserItem({ user, sectors }: { user: User; sectors: string[] }) {
    return (
        <TableRow>
            <TableCell>
                <div className="flex items-center gap-2">
                    {user.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={user.avatar} alt="" className="size-6 shrink-0 rounded-full object-cover" />
                    ) : <UserIcon className="size-6 shrink-0" aria-hidden="true" />}
                    <span className="min-w-0 whitespace-normal break-words">{user.name}{' '}
                        <span className="whitespace-nowrap text-xs text-muted-foreground">ID ({formatAccountCode(user.code)})</span>
                    </span>
                </div>
            </TableCell>
            <TableCell>{user.email}</TableCell>
            <TableCell className={user.role !== 'user' ? 'font-medium text-administration' : undefined}>{roleLabels[user.role]}</TableCell>
            <TableCell>{sectors.join(', ') || '—'}</TableCell>
            <TableCell className={user.deletedAt ? 'text-muted-foreground' : user.mustChangePassword ? 'text-warning' : 'text-success'}>
                {user.deletedAt ? 'Inativo' : user.mustChangePassword ? 'Aguardando ativação' : 'Ativo'}
            </TableCell>
            <TableCell>
                <Button asChild variant="outline" size="sm"><Link href={`/users/${user.id}`}>{user.deletedAt ? 'Consultar' : 'Editar'}</Link></Button>
            </TableCell>
        </TableRow>
    );
}
