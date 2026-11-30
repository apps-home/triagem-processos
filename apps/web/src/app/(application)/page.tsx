import type { Metadata } from 'next'
import { Suspense } from 'react'

import TriagemClient from './TriagemClient'

export const metadata: Metadata = {
  title: 'Triagem | Triagem de Processos'
}

export default function TriagemPage() {
  return (
    <Suspense>
      <TriagemClient />
    </Suspense>
  )
}
