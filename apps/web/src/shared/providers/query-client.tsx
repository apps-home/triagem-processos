'use client'

import {
  QueryClientProvider as Provider,
  QueryClient
} from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: false }
  }
})

export function QueryClientProvider({ children }: React.PropsWithChildren) {
  return <Provider client={queryClient}>{children}</Provider>
}
