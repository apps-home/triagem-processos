'use client'

import { Button } from '@lib/ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from '@lib/ui/components/card'
import { Input } from '@lib/ui/components/input'
import { Scale } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/shared/components/FormField'
import { getErrorMessage } from '@/shared/utils/api-error'

import { useSignIn } from '../../hooks/use-session'

export function SignInForm() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const signInMutation = useSignIn()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (!password) {
      toast.error('Informe a senha')

      return
    }

    try {
      await signInMutation.mutateAsync(password)
      router.replace('/')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="space-y-4 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary/10">
          <Scale className="size-6 text-primary" />
        </div>
        <div>
          <CardTitle className="text-xl">Triagem de processos</CardTitle>
          <CardDescription className="mt-1">
            Informe a senha de acesso do escritório
          </CardDescription>
        </div>
      </CardHeader>

      <form onSubmit={handleSubmit}>
        <CardContent className="py-4">
          <FormField id="password" label="Senha">
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={signInMutation.isPending}
            />
          </FormField>
        </CardContent>

        <CardFooter>
          <Button
            type="submit"
            className="w-full"
            disabled={signInMutation.isPending}
          >
            {signInMutation.isPending ? 'Entrando...' : 'Entrar'}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
