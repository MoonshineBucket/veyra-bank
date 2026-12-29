import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import {
  message,
  money,
  staffLabels,
  type StaffAction,
  type StaffClient,
  type StaffFile,
} from '@veyra/api-client'
import { api } from './actions'
import { Messages } from './services'

export function Admin() {
  const [clients, list] = useState<StaffClient[]>([])
  const [file, select] = useState<StaffFile>()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [query, filter] = useState('')
  const [reply, edit] = useState('')
  const [pending, confirm] = useState<{ action: StaffAction; target?: string; name: string }>()
  async function load(id?: string) {
    wait(true)
    warn('')
    try {
      if (id) select(await api.inspect(id))
      else {
        list(await api.clients())
        select(undefined)
      }
      edit('')
      confirm(undefined)
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  async function apply(action: StaffAction, target?: string) {
    if (!file || busy) return
    wait(true)
    warn('')
    try {
      await api.manage(file.client.id, action, target, action === 'REPLY' ? reply : undefined)
      confirm(undefined)
      edit('')
      await load(file.client.id)
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  const customer = file?.client
  function control(action: StaffAction, name: string, target?: string) {
    return (
      <button
        className="secondary full"
        disabled={busy}
        onClick={() => confirm({ action, name, target })}
      >
        {staffLabels[action]}
      </button>
    )
  }
  return (
    <>
      <ShieldCheck className="title-icon" />
      <h2>Панель оператора</h2>
      {error && <p role="alert">{error}</p>}
      {pending && customer ? (
        <>
          <p className="muted">
            {customer.displayName} · {pending.name}
          </p>
          <h3>{staffLabels[pending.action]}</h3>
          <button
            disabled={busy}
            className="primary full"
            onClick={() => void apply(pending.action, pending.target)}
          >
            Подтвердить
          </button>
          <button disabled={busy} className="quiet full" onClick={() => confirm(undefined)}>
            Назад
          </button>
        </>
      ) : file && customer ? (
        <>
          <button className="quiet full" disabled={busy} onClick={() => void load()}>
            К списку клиентов
          </button>
          <h3>
            {customer.displayName} · {customer.username ? '@' + customer.username : 'Гость'}
          </h3>
          <p className="muted">
            {customer.paymentsPaused ? 'Операции приостановлены' : 'Операции разрешены'} · {customer.id}
          </p>
          {control(customer.paymentsPaused ? 'RESUME' : 'PAUSE', 'Все счета клиента')}
          {file.claims
            .filter((c) => c.status === 'OPEN')
            .map((c) => (
              <div key={c.purchaseId} className="finance-box">
                <h3>Спор · {c.description}</h3>
                <b>{money(c.amount, false, c.currency)}</b>
                <p className="muted">{c.reason}</p>
                {control(
                  'APPROVE',
                  c.description + ' · ' + money(c.amount, false, c.currency),
                  c.purchaseId,
                )}
                {control('DECLINE', c.description, c.purchaseId)}
              </div>
            ))}
          <h3>Чат поддержки</h3>
          <Messages messages={file.messages} staff />
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void apply('REPLY')
            }}
          >
            <label>
              Ответ клиенту
              <input
                maxLength={600}
                value={reply}
                disabled={busy}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <button disabled={busy || !reply.trim()} className="primary full">
              Ответить
            </button>
          </form>
          <h3>Счета и операции</h3>
          {file.accounts.map(({ account: a, balance, bankHold, operations }) => (
            <details className="loan-schedule" key={a.id}>
              <summary>
                {a.name} · {money(balance, false, a.currency)}
                {bankHold ? ' · Блокировка' : ''}
              </summary>
              {control(bankHold ? 'RELEASE' : 'HOLD', a.name, a.id)}
              {operations.map((op) => (
                <div key={op.id} className="field">
                  <span>
                    {op.description}
                    <small>{new Date(op.bookedAt).toLocaleString('ru-RU')}</small>
                  </span>
                  <b>
                    {money(op.amount, true, a.currency)}
                    <button
                      className="quiet full"
                      disabled={busy}
                      onClick={() =>
                        confirm({
                          action: 'REVIEW',
                          target: op.id,
                          name: op.description + ' · ' + op.id,
                        })
                      }
                    >
                      Проверить
                    </button>
                  </b>
                </div>
              ))}
            </details>
          ))}
          <h3>Журнал действий</h3>
          {file.audit.map((a, i) => (
            <div className="field" key={i}>
              <span>
                @{a.username}
                <small>{new Date(a.createdAt).toLocaleString('ru-RU')}</small>
              </span>
              <b>
                {a.action === 'REVIEW' ? 'Операция проверена' : staffLabels[a.action]}
                <small>{a.target}</small>
              </b>
            </div>
          ))}
        </>
      ) : (
        <>
          <p className="muted">До 100 клиентов. Обращения без ответа в начале списка.</p>
          <input
            aria-label="Поиск клиентов"
            placeholder="Имя или логин"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          {clients
            .filter((c) =>
              (c.displayName + ' @' + (c.username ?? '')).toLowerCase().includes(query.toLowerCase()),
            )
            .map((c) => (
              <button key={c.id} disabled={busy} className="stock-row" onClick={() => void load(c.id)}>
                <span>
                  <b>{c.displayName}</b>
                  <small>
                    {c.username ? '@' + c.username : 'Гость'} · {c.id.slice(0, 8)}
                  </small>
                </span>
                <span>{c.waiting ? 'Обращение' : c.paymentsPaused ? 'Пауза' : 'Открыть'} ›</span>
              </button>
            ))}
          <button className="quiet full" disabled={busy} onClick={() => void load()}>
            Обновить
          </button>
        </>
      )}
    </>
  )
}
