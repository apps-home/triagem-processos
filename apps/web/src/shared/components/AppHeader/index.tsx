'use client'

import { Button } from '@lib/ui/components/button'
import { ModeToggle } from '@lib/ui/components/ModeToggle'
import { LogOut, Scale } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { useSignOut } from '@/features/session/hooks/use-session'
import { getErrorMessage } from '@/shared/utils/api-error'

export function AppHeader() {
  const router = useRouter()
  const signOutMutation = useSignOut()

  async function handleSignOut() {
    try {
      await signOutMutation.mutateAsync()
      router.replace('/entrar')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <header
      data-print="hide"
      className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur"
    >
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-2">
          <Scale className="size-5 text-primary" />
          <span className="font-semibold text-sm">Triagem de processos</span>
        </div>

        <div className="flex items-center gap-2">
          <ModeToggle />
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            disabled={signOutMutation.isPending}
          >
            <LogOut data-icon="inline-start" />
            Sair
          </Button>
        </div>
      </div>
    </header>
  )
}
