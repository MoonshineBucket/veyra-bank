import type { Metadata } from 'next'
import '@fontsource-variable/manrope'
import './style.css'

export const metadata: Metadata = {
  title: 'Veyra — Демо-банк',
  description: 'Демонстрационные счета, карты и операции Veyra Bank',
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}
