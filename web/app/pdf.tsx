import { useState } from 'react'
import { FileDown } from 'lucide-react'
import { pdfPath } from '@veyra/api-client'

export function PdfButton({ accountId, id, label }: { accountId: string; id?: string; label?: string }) {
  const [busy, wait] = useState(false)
  const [error, warn] = useState(false)
  async function save() {
    wait(true)
    warn(false)
    try {
      const response = await fetch('/api/v1' + pdfPath(accountId, id), {
        headers: { 'X-Veyra-Client': '1' },
      })
      if (!response.ok || !response.headers.get('content-type')?.includes('application/pdf'))
        throw new Error()
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = id ? 'Veyra-receipt-' + id + '.pdf' : 'Veyra-statement.pdf'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      warn(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <button type="button" className="all pdf" disabled={busy} onClick={save}>
        <FileDown size={17} />
        {busy ? 'Подготовка PDF…' : (label ?? (id ? 'Скачать чек PDF' : 'Скачать выписку PDF'))}
      </button>
      {error && <p role="alert">Не удалось скачать документ. Обновите страницу и повторите попытку.</p>}
    </>
  )
}
