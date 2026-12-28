import { useState } from 'react'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CreditCard,
  UserRound,
} from 'lucide-react'
import {
  client,
  message,
  money,
  prepare,
  titles,
  type Details,
  type Kind,
  type Order,
  type Mode,
} from '@veyra/api-client'

export const api = client('/api/v1')
const icons = { OWN: ArrowLeftRight, USER: UserRound, TOP_UP: ArrowDownLeft, PURCHASE: CreditCard }

export function ActionForm({
  initial,
  current,
  other,
  guest,
  hidden,
  onDone,
  close,
  login,
}: {
  initial: Kind
  current: Details
  other: Details
  guest: boolean
  hidden: boolean
  onDone: () => void
  close: () => void
  login: () => void
}) {
  const [kind, pick] = useState<Kind>(initial)
  const [value, setValue] = useState('')
  const [payee, setPayee] = useState('')
  const [error, setError] = useState('')
  const [order, setOrder] = useState<{ data: Order; key: string }>()
  const [busy, setBusy] = useState(false)
  const [complete, finish] = useState(false)
  const Icon = icons[kind]
  const payment = kind === 'PURCHASE'
  const topup = kind === 'TOP_UP'
  const destination = topup
    ? current.account.name
    : payment
      ? 'Демо-магазин'
      : kind === 'USER'
        ? '@' + payee.trim()
        : other.account.name
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    try {
      if (!order) {
        setOrder({ data: prepare(kind, current, other, value, payee), key: crypto.randomUUID() })
        return
      }
      setBusy(true)
      await api.transfer(order.data, order.key)
      finish(true)
      onDone()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  if (complete && order)
    return (
      <div className="success">
        <i>
          <Check size={35} />
        </i>
        <h2>{topup ? 'Счёт пополнен' : payment ? 'Покупка оплачена' : 'Перевод выполнен'}</h2>
        <p>
          {money(order.data.amount)} · {destination}
        </p>
        <button className="primary full" onClick={close}>
          Готово
        </button>
      </div>
    )
  const needsLogin = kind === 'USER' && guest
  return (
    <form onSubmit={submit}>
      <Icon className="title-icon" />
      <h2>
        {order ? 'Подтверждение' : payment ? 'Оплатить покупку' : topup ? 'Пополнить счёт' : 'Перевести'}
      </h2>
      {order ? (
        <>
          <strong className="confirm-sum">{money(order.data.amount)}</strong>
          <div className="field">
            {topup ? 'Источник' : 'Счёт списания'}
            <b>{topup ? 'Демо-банк' : current.account.name}</b>
          </div>
          <div className="field">
            Получатель<b>{destination}</b>
          </div>
          <div className="field">
            Комиссия<b>0 ₽</b>
          </div>
          <p className="muted">Операция с виртуальными средствами</p>
        </>
      ) : (
        <>
          {!payment && !topup && (
            <div className="tabs">
              <button
                type="button"
                className={kind === 'OWN' ? 'active' : ''}
                onClick={() => {
                  pick('OWN')
                  setError('')
                }}
              >
                Себе
              </button>
              <button
                type="button"
                className={kind === 'USER' ? 'active' : ''}
                onClick={() => {
                  pick('USER')
                  setError('')
                }}
              >
                Клиенту Veyra
              </button>
            </div>
          )}
          {needsLogin ? (
            <p className="muted">
              Для перевода другому клиенту войдите в свой демопрофиль или создайте его.
            </p>
          ) : (
            <>
              <div className="field">
                {topup ? 'Куда' : 'Откуда'}
                <b>
                  {current.account.name} · {hidden ? '••••' : money(current.balance)}
                </b>
              </div>
              {kind === 'USER' ? (
                <label>
                  Логин получателя
                  <input
                    required
                    value={payee}
                    maxLength={24}
                    placeholder="Логин Veyra"
                    onChange={(e) => setPayee(e.target.value)}
                  />
                </label>
              ) : (
                !topup && (
                  <div className="field">
                    Куда<b>{destination}</b>
                  </div>
                )
              )}
              <label>
                Сумма, ₽
                <input
                  inputMode="decimal"
                  placeholder="0,00"
                  required
                  maxLength={11}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <div className="chips">
                {[500, 1000, 5000].map((n) => (
                  <button type="button" key={n} onClick={() => setValue(String(n))}>
                    {n.toLocaleString('ru-RU')} ₽
                  </button>
                ))}
              </div>
              {topup && <p className="muted">Тестовое пополнение без списания реальных денег.</p>}
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {needsLogin ? (
        <button className="primary full" type="button" onClick={login}>
          Войти в профиль
        </button>
      ) : (
        <button className="primary full" type="submit" disabled={busy}>
          {busy ? 'Обработка…' : order ? 'Подтвердить' : 'Продолжить'}
          <ArrowUpRight size={19} />
        </button>
      )}
      {order && (
        <button
          className="quiet full"
          type="button"
          disabled={busy}
          onClick={() => {
            setOrder(undefined)
            setError('')
          }}
        >
          Изменить
        </button>
      )}
    </form>
  )
}

export function Auth({ onDone, guest = false }: { onDone: () => void; guest?: boolean }) {
  const [mode, pick] = useState<Mode>('login')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(selected: Mode, form?: FormData) {
    if (busy) return
    setBusy(true)
    try {
      await api.session(
        selected,
        String(form?.get('username') || ''),
        String(form?.get('password') || ''),
      )
      onDone()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit(mode, new FormData(e.currentTarget))
      }}
    >
      <h2>{mode === 'login' ? 'Вход в Veyra' : 'Новый демопрофиль'}</h2>
      <p className="muted">
        Используйте вымышленный логин и отдельный тестовый пароль.{' '}
        {guest ? 'При смене профиля откроются другие счета.' : ''}
      </p>
      <label>
        Логин
        <input
          name="username"
          required
          autoComplete="username"
          placeholder="Латиница, от 3 символов"
          pattern="[a-zA-Z][a-zA-Z0-9_]{2,23}"
        />
      </label>
      <label>
        Пароль
        <input
          name="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          type="password"
          placeholder="Минимум 8 символов"
          required
          minLength={8}
          maxLength={72}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary full" disabled={busy}>
        {mode === 'login' ? 'Войти' : 'Зарегистрироваться'}
        <ChevronRight size={18} />
      </button>
      <button
        type="button"
        className="quiet full"
        disabled={busy}
        onClick={() => {
          pick(mode === 'login' ? 'register' : 'login')
          setError('')
        }}
      >
        {mode === 'login' ? 'Создать демопрофиль' : 'Уже есть профиль'}
      </button>
      {!guest && (
        <button type="button" className="secondary full" disabled={busy} onClick={() => submit('demo')}>
          Открыть демо без регистрации
        </button>
      )}
    </form>
  )
}
