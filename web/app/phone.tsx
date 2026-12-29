import { useState } from 'react'
import { PhoneCall } from 'lucide-react'
import { demoBanks, type BankCode, message, type PhoneRecipient } from '@veyra/api-client'
import { api } from './actions'

export function Phone({
  settings,
  current,
  done,
  pay,
}: {
  settings: boolean
  current: string | null
  done: () => void
  pay: (recipient: PhoneRecipient) => void
}) {
  const [route, choose] = useState<BankCode>()
  const [number, edit] = useState(settings ? (current ?? '') : '')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  async function save(clear = false) {
    if (busy) return
    wait(true)
    warn('')
    try {
      if (settings) {
        await api.bindPhone(clear ? null : number)
        done()
      } else pay(await api.resolvePhone(number, route))
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <PhoneCall className="title-icon" />
      <h2>{settings ? 'Номер для переводов' : 'По номеру телефона'}</h2>
      {!settings && (
        <label>
          Банк получателя
          <select
            disabled={busy}
            value={route ?? ''}
            onChange={(e) => {
              choose((e.target.value || undefined) as BankCode | undefined)
              warn('')
            }}
          >
            <option value="">Veyra</option>
            {Object.entries(demoBanks).map(([id, b]) => (
              <option key={id} value={id}>
                СБП · {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {route ? (
        <>
          <p className="muted">Симуляция СБП. В этом банке доступен один тестовый получатель.</p>
          <button
            className="secondary full"
            type="button"
            disabled={busy}
            onClick={() => edit(demoBanks[route].phone)}
          >
            Подставить {demoBanks[route].phone}
          </button>
        </>
      ) : (
        <p className="muted">
          {settings
            ? 'Укажите вымышленный номер. Другие клиенты смогут найти ваше имя и логин по нему. Проверки по SMS нет.'
            : 'Введите демономер, привязанный в профиле получателя. Обязательно сверьте имя и логин.'}
        </p>
      )}
      <label>
        Номер телефона
        <input
          type="tel"
          placeholder="+7 000 000-00-00"
          autoComplete="off"
          disabled={busy}
          required
          maxLength={40}
          value={number}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary full" disabled={busy}>
        {settings ? 'Сохранить номер' : 'Найти получателя'}
      </button>
      {settings && current && (
        <button type="button" className="quiet full" disabled={busy} onClick={() => void save(true)}>
          Отвязать номер
        </button>
      )}
    </form>
  )
}
