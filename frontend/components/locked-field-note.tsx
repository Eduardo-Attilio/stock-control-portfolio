import { LockKeyhole } from 'lucide-react';

export function LockedFieldNote({ children }: { children: React.ReactNode }) {
    return <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{children}
    </p>;
}
