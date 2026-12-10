'use client'

import { useActionState } from 'react'
import { loginAction } from '@/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function LoginForm() {
  const [state, action, isPending] = useActionState(loginAction, null)

  return (
    <form action={action} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="userCode">ID do usuário</Label>
        <Input
          id="userCode"
          name="userCode"
          type="text"
          inputMode="numeric"
          pattern="[0-9]+"
          maxLength={32}
          className="h-11"
          autoComplete="username"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Senha</Label>
        <Input
          id="password"
          name="password"
          type="password"
          className="h-11"
          autoComplete="current-password"
          required
        />
      </div>

      {state?.error && (
        <p role="alert" className="feedback text-destructive">{state.error}</p>
      )}

      <Button type="submit" className="h-11 w-full font-semibold" disabled={isPending}>
        {isPending ? 'Entrando...' : 'Entrar'}
      </Button>
    </form>
  )
}
