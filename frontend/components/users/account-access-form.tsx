'use client';

import { useActionState, useEffect } from 'react';
import { Power } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { activateAction, changePasswordAction, finishActivationAction, logoutAction, resetPasswordAction } from '@/actions/auth';
import { cn } from '@/lib/utils';

const modes = {
    activate: { action: activateAction, submit: 'Validar código' },
    finish: { action: finishActivationAction, submit: 'Definir senha' },
    reset: { action: resetPasswordAction, submit: 'Redefinir senha' },
    change: { action: changePasswordAction, submit: 'Alterar senha' },
};

export function AccountAccessForm({ mode }: { mode: keyof typeof modes }) {
    const [state, action, pending] = useActionState(modes[mode].action, null);
    const router = useRouter();
    useEffect(() => {
        if (mode !== 'finish') return;
        // Another tab can replace the temporary session while this form is open.
        const refresh = () => {
            if (document.visibilityState === 'visible') router.refresh();
        };
        const restore = (event: PageTransitionEvent) => {
            if (event.persisted) refresh();
        };
        window.addEventListener('focus', refresh);
        window.addEventListener('pageshow', restore);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.removeEventListener('focus', refresh);
            window.removeEventListener('pageshow', restore);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [mode, router]);
    const needsCode = mode === 'activate' || mode === 'reset';
    return (
        <form action={action} className="space-y-4">
            {needsCode && <>
                <div className="space-y-2">
                    <Label htmlFor="userCode">ID do usuário</Label>
                    <Input id="userCode" name="userCode" type="text" inputMode="numeric" pattern="[0-9]+" maxLength={32} placeholder="010000" autoComplete="username" required />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="code">Código temporário</Label>
                    <Input id="code" name="code" type="password" autoComplete="off" spellCheck={false} required />
                </div>
            </>}
            {mode === 'change' && <div className="space-y-2">
                <Label htmlFor="currentPassword">Senha atual</Label>
                <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required />
            </div>}
            {mode !== 'activate' && <>
                <div className="space-y-2">
                    <Label htmlFor="newPassword">Nova senha</Label>
                    <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={8} aria-describedby="password-help" required />
                    <p id="password-help" className="text-sm text-muted-foreground">A senha deve conter no mínimo 8 caracteres.</p>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="confirmation">Confirme a nova senha</Label>
                    <Input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={8} required />
                </div>
            </>}
            {state?.error && <p role="alert" className="feedback text-destructive">{state.error}</p>}
            <Button type="submit" disabled={pending}>{pending ? 'Enviando…' : modes[mode].submit}</Button>
        </form>
    );
}

export function LogoutForm({ className }: { className?: string }) {
    const [state, action, pending] = useActionState(logoutAction, null);
    return (
        <form action={action} className="space-y-2">
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button type="submit" variant="outline" disabled={pending} size="icon"
                        aria-label="Encerrar sessão"
                        className={cn("hover:bg-destructive/10", className)}>
                        <Power className="text-destructive" aria-hidden="true" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent side="top">Encerrar sessão</TooltipContent>
            </Tooltip>
            {state?.error && <p role="alert" className="wrap-anywhere text-sm text-destructive group-data-[collapsible=icon]:fixed group-data-[collapsible=icon]:bottom-3 group-data-[collapsible=icon]:left-15 group-data-[collapsible=icon]:w-56 group-data-[collapsible=icon]:rounded-md group-data-[collapsible=icon]:border group-data-[collapsible=icon]:bg-popover group-data-[collapsible=icon]:p-3">{state.error}</p>}
        </form>
    );
}
