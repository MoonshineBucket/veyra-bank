import { useState } from 'react'
import { Bell, Bookmark, Check, ChevronRight, Trash2, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import {
  avatarColors,
  designs,
  initial,
  message,
  money,
  palettes,
  templateRoute,
  type Template,
  type Wallet,
} from '@veyra/api-client'
import { api } from './actions'
import { date } from './operations'

type Props = { wallet: Wallet; hidden: boolean; refresh: () => void }

export function Preferences({ wallet, saved }: { wallet: Wallet; saved: () => void }) {
  const [name, edit] = useState(wallet.customer.displayName)
  const [avatar, pick] = useState(wallet.customer.avatar)
  const [privateMode, hide] = useState(wallet.customer.privateMode)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        wait(true)
        warn('')
        try {
          await api.profile({ displayName: name.trim(), avatar, privateMode })
          saved()
        } catch (e) {
          warn(message(e))
        } finally {
          wait(false)
        }
      }}
    >
      <h2>Настройки профиля</h2>
      <div className="colors">
        {palettes.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={designs[c]}
            aria-pressed={c === avatar}
            className="avatar"
            style={{ background: avatarColors[c] }}
            onClick={() => pick(c)}
          >
            {initial(name)}
          </button>
        ))}
      </div>
      <label>
        Имя в приложении
        <input required maxLength={32} value={name} onChange={(e) => edit(e.target.value)} />
      </label>
      <small>Логин для входа и переводов останется прежним.</small>
      <label className="check-line">
        <input type="checkbox" checked={privateMode} onChange={(e) => hide(e.target.checked)} />
        Скрывать суммы при входе
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary full" disabled={busy || !name.trim()}>
        Сохранить изменения
      </button>
    </form>
  )
}

export function Templates({
  wallet,
  hidden,
  refresh,
  use,
  create,
}: Props & { use: (t: Template) => void; create: () => void }) {
  const [removing, remove] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  return (
    <>
      <h2>Шаблоны переводов</h2>
      <p className="muted">
        {wallet.templates.length
          ? 'Выберите шаблон. Сумму можно изменить перед подтверждением.'
          : 'Сохраните реквизиты и сумму, чтобы не вводить их при каждом переводе.'}
      </p>
      {wallet.templates.map((t) => {
        const source = wallet.accounts.find((a) => a.account.id === t.accountId)!
        return (
          <div key={t.id} className="preset">
            <div className="inbox-row">
              <button className="use-template" onClick={() => use(t)}>
                <Bookmark size={20} />
                <span>
                  <b>{t.title}</b>
                  <small>{templateRoute(t, wallet.accounts)}</small>
                  <small>{hidden ? '••••' : money(t.amount, false, source.account.currency)}</small>
                </span>
                <ChevronRight size={17} />
              </button>
              <button
                className="icon-btn"
                aria-label={'Удалить ' + t.title}
                onClick={() => remove(t.id)}
              >
                <Trash2 size={17} />
              </button>
            </div>
            {removing === t.id && (
              <div className="tabs">
                <button onClick={() => remove('')}>Отмена</button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={async () => {
                    wait(true)
                    warn('')
                    try {
                      await api.removeTemplate(t.id)
                      remove('')
                      refresh()
                    } catch (e) {
                      warn(message(e))
                    } finally {
                      wait(false)
                    }
                  }}
                >
                  Удалить шаблон
                </button>
              </div>
            )}
          </div>
        )
      })}
      {error && <p role="alert">{error}</p>}
      <button className="primary full" onClick={create}>
        Создать шаблон
      </button>
    </>
  )
}

async function subscription(publicKey: string) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    throw new Error('В этом браузере push недоступны. Уведомления остаются в приложении.')
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Разрешите уведомления в настройках браузера.')
  await navigator.serviceWorker.register('/notifications.js')
  const registration = await navigator.serviceWorker.ready
  const old = await registration.pushManager.getSubscription()
  const key = Uint8Array.from(atob(publicKey.replaceAll('-', '+').replaceAll('_', '/') + '='), (c) =>
    c.charCodeAt(0),
  )
  if (old) {
    const previousKey = old.options.applicationServerKey
    if (previousKey && key.every((b, i) => b === new Uint8Array(previousKey)[i])) return old
    await old.unsubscribe()
  }
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
}

export function Inbox({ wallet, hidden, refresh }: Props) {
  const { push, notices } = wallet
  const unread = notices.filter((n) => !n.seen)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  async function run(task: () => Promise<void>) {
    wait(true)
    warn('')
    try {
      await task()
      refresh()
    } catch (e) {
      warn(
        e instanceof DOMException
          ? 'Не удалось подключить службу push. Проверьте разрешения браузера.'
          : e instanceof Error
            ? e.message
            : message(e),
      )
    } finally {
      wait(false)
    }
  }
  async function toggle() {
    if (push.enabled) {
      await api.unsubscribe()
      const registration = await navigator.serviceWorker?.getRegistration()
      const existing = await registration?.pushManager.getSubscription()
      await existing?.unsubscribe().catch(() => {})
    } else {
      const sub = await subscription(push.publicKey)
      await api.subscribe(sub.endpoint)
    }
  }
  return (
    <>
      <h2>Уведомления</h2>
      <button className="secondary full" disabled={busy} onClick={() => run(toggle)}>
        <Bell size={17} />
        {push.enabled ? 'Отключить push' : 'Включить push'}
      </button>
      <small>Только для этой сессии. Суммы и реквизиты не появятся на экране блокировки.</small>
      {error && <p role="alert">{error}</p>}
      {unread.length > 0 && (
        <button
          className="all mark"
          disabled={busy}
          onClick={() => run(() => api.read(unread.map((n) => n.id)))}
        >
          <Check size={17} />
          Прочитать все
        </button>
      )}
      {!notices.length && (
        <p className="muted empty">Здесь появятся сообщения о новых операциях и картах.</p>
      )}
      {notices.map((n) => {
        const Icon = !n.amount ? Bell : n.amount.startsWith('-') ? ArrowUpRight : ArrowDownLeft
        return (
          <div className="inbox-row" key={n.id}>
            <Icon size={18} />
            <span>
              <b>{n.title}</b>
              <small>{date(n.createdAt, true)}</small>
            </span>
            {n.amount && n.currency && (
              <b className={!n.amount.startsWith('-') ? 'positive' : ''}>
                {hidden ? '••••' : money(n.amount, true, n.currency)}
              </b>
            )}
            {!n.seen && (
              <button
                aria-label={'Прочитать «' + n.title + '»'}
                disabled={busy}
                className="unread"
                onClick={() => run(() => api.read([n.id]))}
              />
            )}
          </div>
        )
      })}
    </>
  )
}
