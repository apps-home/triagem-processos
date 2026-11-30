import type { Metadata } from 'next'

import { SignInForm } from '@/features/session/components/SignInForm'

export const metadata: Metadata = {
  title: 'Entrar | Triagem de Processos'
}

export default function EntrarPage() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-4">
      <SignInForm />
    </div>
  )
}
