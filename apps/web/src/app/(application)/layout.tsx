import { AppHeader } from '@/shared/components/AppHeader'

export default function Layout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr]">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
