"use client"

import { Delete, Trash2 } from "lucide-react"
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

type Props = {
    name: string;
    onConfirm: () => void;
    isDeleting: boolean;
    disabled?: boolean;
    permanent?: boolean;
}

export function ConfirmDeleteDialog({ name, onConfirm, isDeleting, disabled, permanent = false }: Props) {
    const label = permanent ? "Excluir definitivamente" : "Inativar";
    return (
        <Dialog>
            <DialogTrigger asChild>
                <Button variant="destructive" disabled={disabled || isDeleting} aria-label={`${label} ${name}`} title={label}>
                    {permanent ? <Trash2 /> : <Delete />}
                </Button>
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{permanent ? "Confirmar exclusão definitiva" : "Confirmar inativação"}</DialogTitle>
                    <DialogDescription>
                        {permanent ? <>Excluir definitivamente <strong>{name}</strong>? Esta operação é irreversível.</> : <>Deseja inativar {name}?</>}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline">Cancelar</Button>
                    </DialogClose>
                    <DialogClose asChild>
                        <Button variant="destructive" onClick={onConfirm} disabled={isDeleting}>
                            {isDeleting ? "Processando…" : label}
                        </Button>
                    </DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
