"use client"

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Category } from "@/types/category";
import { upsertCategoryAction, validateCategoryRegistration } from "@/actions/category";
import { categorySchema } from "@/schemas/category";
import { useRegistrationConfirmation } from "@/components/registration-confirmation";
import { LockedFieldNote } from "@/components/locked-field-note";
import { FieldError } from "@/components/field-error";

type Props = {
    category?: Category;
    byId?: boolean;
    readOnly?: boolean;
    canCorrectName?: boolean;
}

const initialState = {
  error: '',
  fieldErrors: {} as Record<string, string[]>
}

export const CategoryForm = ({ category, byId = false, readOnly = false, canCorrectName = false }: Props) => {
    const [state, action, isPending] = useActionState(upsertCategoryAction, initialState);

    const confirmation = useRegistrationConfirmation(action, validateCategoryRegistration);
    const [validation, setValidation] = useState<string>();
    const consultation = readOnly || Boolean(category?.deletedAt || (category?.hasMovementHistory && !canCorrectName));
    const error = confirmation.error || state.error;
    return (
        <div className="p-4 max-w-2xl">
            <form action={action} onChangeCapture={confirmation.onChange} onSubmit={event => {
                event.preventDefault();
                if (isPending || confirmation.pending || consultation) return;
                const fields = new FormData(event.currentTarget);
                setValidation(undefined);
                if (byId || category) {
                    startTransition(() => action(fields));
                    return;
                }
                const result = categorySchema.safeParse({ name: fields.get('name') });
                if (!result.success) {
                    setValidation(result.error.issues[0].message);
                    return;
                }
                void confirmation.prepare(event, fields, {
                    details: [['Categoria', result.data.name]],
                    warning: 'Após a vinculação a produtos com histórico de movimentações, somente o Master poderá corrigir o nome da categoria.',
                });
            }} className="surface space-y-5 p-4 sm:p-5">
                {byId && <label className="grid gap-2 text-sm font-medium">Identificador da categoria (UUID)<Input name="id" required /></label>}
                {category?.deletedAt && <LockedFieldNote>Reative a categoria antes de editá-la.</LockedFieldNote>}
                {category?.hasMovementHistory && !canCorrectName && <LockedFieldNote>Somente o Master pode corrigir o nome desta categoria com histórico.</LockedFieldNote>}
                {category && <input type="hidden" name="id" value={category.id} />}
                
                <div className="grid grid-cols-1 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="name">Nome da Categoria</Label>
                        <Input 
                            id="name" 
                            name="name" 
                            maxLength={255}
                            defaultValue={category?.name || ''} 
                            placeholder="Nome da categoria"
                            readOnly={consultation}
                            required
                        />
                        <FieldError errors={validation ? [validation] : confirmation.result?.fieldErrors?.name ?? state.fieldErrors?.name} />
                    </div>
                </div>

                {error && (
                    <div role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
                        {error}
                    </div>
                )}

                {state?.success && <p role="status" className="feedback text-success">{state.success}</p>}
                {!consultation && <Button type="submit" disabled={isPending || confirmation.pending}>
                    {confirmation.pending ? "Validando…" : isPending ? "Salvando…" : (category || byId ? "Salvar alterações" : "Criar categoria")}
                </Button>}
                {confirmation.dialog}
            </form>
        </div>
    );
}
