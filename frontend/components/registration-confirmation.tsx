'use client';

import { startTransition, useRef, useState, type FormEvent } from 'react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

type Review = { details: [label: string, value: string][]; warning: string };
type Validation = { validated?: true; error?: string };
const unavailable = 'Não foi possível validar o cadastro. Tente novamente em instantes.';

export function useRegistrationConfirmation<T extends Validation>(action: (fields: FormData) => void,
    validate: (fields: FormData) => Promise<T>) {
    const fields = useRef<FormData | null>(null);
    const trigger = useRef<HTMLElement | null>(null);
    const validating = useRef(false);
    const draftVersion = useRef(0);
    const [review, setReview] = useState<Review | null>(null);
    const [checked, setChecked] = useState(false);
    const [pending, setPending] = useState(false);
    const [result, setResult] = useState<T | null>(null);
    const [failed, setFailed] = useState(false);

    async function prepare(event: FormEvent<HTMLFormElement>, data: FormData, review: Review) {
        if (validating.current || fields.current) return;
        validating.current = true;
        setPending(true);
        setFailed(false);
        const submittedVersion = draftVersion.current;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        trigger.current = submitter instanceof HTMLElement ? submitter : null;
        try {
            const validation = await validate(data);
            if (submittedVersion !== draftVersion.current) return;
            setResult(validation);
            if (validation.validated) {
                fields.current = data;
                setChecked(false);
                setReview(review);
            }
        } catch {
            if (submittedVersion === draftVersion.current) setFailed(true);
        } finally {
            validating.current = false;
            setPending(false);
        }
    }

    function close() {
        fields.current = null;
        setReview(null);
    }

    return {
        prepare,
        pending,
        result,
        error: pending ? undefined : failed ? unavailable : result?.error,
        onChange: () => { draftVersion.current += 1; },
        dialog: <Dialog open={Boolean(review)} onOpenChange={open => { if (!open) close(); }}>
            <DialogContent onCloseAutoFocus={event => {
                if (trigger.current) {
                    event.preventDefault();
                    trigger.current.focus();
                }
            }}>
                <DialogHeader>
                    <DialogTitle>Confirme o cadastro</DialogTitle>
                    <DialogDescription>{review?.warning}</DialogDescription>
                </DialogHeader>
                <dl className="space-y-2 rounded-md border bg-muted/65 p-3 text-sm">
                    {review?.details.map(([label, value]) => <div key={label} className="grid gap-1 sm:grid-cols-2">
                        <dt className="font-medium">{label}</dt><dd className="break-words">{value}</dd>
                    </div>)}
                </dl>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm font-medium">
                    <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} className="mt-0.5 size-4 shrink-0" />
                    Confirmo que conferi os dados informados.
                </label>
                <DialogFooter>
                    <DialogClose asChild><Button type="button" variant="outline">Voltar</Button></DialogClose>
                    <Button type="button" disabled={!checked} onClick={() => {
                        const data = fields.current;
                        if (!checked || !data) return;
                        close();
                        setResult(null);
                        data.set('registrationConfirmed', 'yes');
                        startTransition(() => action(data));
                    }}>Confirmar cadastro</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>,
    };
}
