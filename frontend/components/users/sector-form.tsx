'use client';

import { startTransition, useActionState, useState } from 'react';
import { sectorAction, validateSectorRegistration } from '@/actions/user';
import { LockedFieldNote } from '@/components/locked-field-note';
import { useRegistrationConfirmation } from '@/components/registration-confirmation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { categorySchema } from '@/schemas/category';
import type { Sector } from '@/types/user';

export function SectorForm({ sector, lockedReason }: { sector?: Sector; lockedReason?: string }) {
    const [state, action, pending] = useActionState(sectorAction.bind(null, sector?.id ?? null), {});
    const [validation, setValidation] = useState<string>();
    const confirmation = useRegistrationConfirmation(action, validateSectorRegistration);
    const error = validation || confirmation.error || state.error;
    return (
        <form action={action} onChangeCapture={confirmation.onChange} onSubmit={event => {
            event.preventDefault();
            if (pending || confirmation.pending || lockedReason) return;
            const fields = new FormData(event.currentTarget);
            setValidation(undefined);
            if (sector) {
                startTransition(() => action(fields));
                return;
            }
            const result = categorySchema.safeParse({ name: fields.get('name') });
            if (!result.success) {
                setValidation('Informe um nome de setor com até 255 caracteres.');
                return;
            }
            void confirmation.prepare(event, fields, {
                details: [['Setor', result.data.name]],
                warning: 'O uso do setor e os registros históricos poderão bloquear alterações futuras em seu nome.',
            });
        }} className="space-y-2">
            <div className={sector ? "grid justify-items-start gap-2" : "flex flex-wrap items-end gap-2"}>
                <label className="grid w-full min-w-0 flex-[1_1_10rem] gap-1 text-sm">Nome do setor
                    <Input name="name" defaultValue={sector?.name} maxLength={255} required readOnly={Boolean(lockedReason)} />
                </label>
                {lockedReason ? <div className="flex min-h-9 items-center"><LockedFieldNote>{lockedReason}</LockedFieldNote></div> :
                    <Button type="submit" variant={sector ? 'outline' : 'default'} disabled={pending || confirmation.pending}>
                        {confirmation.pending ? 'Validando…' : pending ? 'Salvando…' : sector ? 'Salvar alterações' : 'Criar setor'}
                    </Button>}
            </div>
            {error && <p role="alert" className="feedback text-destructive">{error}</p>}
            {state.success && <p role="status" className="feedback text-success">{state.success}</p>}
            {confirmation.dialog}
        </form>
    );
}
