import { useMutation } from '@tanstack/react-query'

import { queryClient } from '@/shared/providers/query-client'

import { signIn, signOut } from '../api'

export function useSignIn() {
  return useMutation({
    mutationFn: (password: string) => signIn(password)
  })
}

export function useSignOut() {
  return useMutation({
    mutationFn: () => signOut(),
    onSuccess: () => queryClient.clear()
  })
}
