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
  destinationsFor,
  type Template,
  type Details,
  type Kind,
  estimate,
  symbols,
  type Wallet,
  type Order,
  type Mode,
} from '@veyra/api-client'

export const api = client('/api/v1')
const icons = {
  EXCHANGE: ArrowLeftRight,
  OWN: ArrowLeftRight,
  USER: UserRound,
  TOP_UP: ArrowDownLeft,
  PURCHASE: CreditCard,
}

export function ActionForm({
  template,
  creating,
  templates,
  initial,
  current,
  accounts,
  rates,
  guest,
  hidden,
  onDone,
  close,
  login,
}: {
  template?: Template
  creating: boolean
  templates: () => void
  initial: Kind
  current: Details
  accounts: Details[]
  rates: Wallet['rates']
  guest: boolean
  hidden: boolean
  onDone: () => void
  close: () => void
  login: () => void
}) {
  const [kind, pick] = useState<Kind>(initial)
  const currency = current.account.currency
  const currencySymbol = symbols[currency]
  const [destinationId, target] = useState(template?.destinationId ?? '')
  const destinations = destinationsFor(accounts, current, initial === 'EXCHANGE')
  const other = destinations.find((d) => d.account.id === destinationId) ?? destinations[0]
  const fx = (kind === 'OWN' || kind === 'EXCHANGE') && other.account.currency !== currency
  const [value, setValue] = useState(template?.amount.replace('.', ',') ?? '')
  let preview = ''
  if (fx && value) {
    try {
      preview = money(
        estimate(value, currency, other.account.currency, rates),
        false,
        other.account.currency,
      )
    } catch {}
  }
  const [payee, setPayee] = useState(template?.username ?? '')
  const [saving, save] = useState(creating)
  const [title, name] = useState(template?.title ?? '')
  const [id] = useState(() => template?.id ?? crypto.randomUUID())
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
        if (fx) estimate(value, currency, other.account.currency, rates)
        const requested = kind === 'OWN' || kind === 'EXCHANGE' ? (fx ? 'EXCHANGE' : 'OWN') : kind
        const data = prepare(requested, current, other, value, payee, saving)
        if (saving) {
          setBusy(true)
          await api.saveTemplate(id, title, data)
          onDone()
          templates()
          return
        }
        setOrder({ data, key: crypto.randomUUID() })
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
        <h2>
          {topup
            ? 'Счёт пополнен'
            : payment
              ? 'Покупка оплачена'
              : fx
                ? 'Валюта обменена'
                : 'Перевод выполнен'}
        </h2>
        <p>
          {money(order.data.amount, false, currency)} · {destination}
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
        {saving
          ? template
            ? 'Изменить шаблон'
            : 'Новый шаблон'
          : order
            ? 'Подтверждение'
            : payment
              ? 'Оплатить покупку'
              : topup
                ? 'Пополнить счёт'
                : fx
                  ? 'Обмен валют'
                  : 'Перевести'}
      </h2>
      {saving && (
        <>
          <label>
            Название шаблона
            <input
              required
              maxLength={40}
              value={title}
              onChange={(e) => name(e.target.value)}
              placeholder="Например, на отпуск"
            />
          </label>
          <small>Сохранение не списывает деньги.</small>
        </>
      )}
      {!saving && !order && template && <p className="muted">Шаблон · {template.title}</p>}
      {order ? (
        <>
          <strong className="confirm-sum">{money(order.data.amount, false, currency)}</strong>
          <div className="field">
            {topup ? 'Источник' : 'Счёт списания'}
            <b>{topup ? 'Демо-банк' : current.account.name}</b>
          </div>
          <div className="field">
            Получатель<b>{destination}</b>
          </div>
          <div className="field">
            Комиссия<b>0 {currencySymbol}</b>
          </div>
          {fx && (
            <div className="field">
              Зачисление<b>{preview}</b>
            </div>
          )}
          <p className="muted">Операция с виртуальными средствами</p>
        </>
      ) : (
        <>
          {!payment && !topup && currency === 'RUB' && initial !== 'EXCHANGE' && (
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
                  {current.account.name} · {hidden ? '••••' : money(current.balance, false, currency)}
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
                !topup &&
                (payment ? (
                  <div className="field">
                    Куда<b>{destination}</b>
                  </div>
                ) : (
                  <label>
                    Счёт зачисления
                    <select
                      value={other.account.id}
                      onChange={(e) => {
                        target(e.target.value)
                        setError('')
                      }}
                    >
                      {destinations.map((a) => (
                        <option key={a.account.id} value={a.account.id}>
                          {a.account.name} · {a.account.currency}
                        </option>
                      ))}
                    </select>
                  </label>
                ))
              )}
              <label>
                Сумма, {currencySymbol}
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
                {(currency === 'RUB' ? [500, 1000, 5000] : [10, 50, 100]).map((n) => (
                  <button type="button" key={n} onClick={() => setValue(String(n))}>
                    {n.toLocaleString('ru-RU')} {currencySymbol}
                  </button>
                ))}
              </div>
              {fx && (
                <>
                  <p className="muted">
                    Учебный курс · 1 {currency} ≈{' '}
                    {(rates[currency] / rates[other.account.currency]).toLocaleString('ru-RU', {
                      maximumFractionDigits: 6,
                    })}{' '}
                    {other.account.currency}
                  </p>
                  {preview && (
                    <div className="field">
                      К зачислению<b>{preview}</b>
                    </div>
                  )}
                </>
              )}
              {payment && <p className="muted">Кешбэк 1% в бонусных рублях</p>}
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
          {busy ? 'Обработка…' : saving ? 'Сохранить шаблон' : order ? 'Подтвердить' : 'Продолжить'}
          <ArrowUpRight size={19} />
        </button>
      )}
      {!order && !saving && !payment && !topup && (
        <>
          {!needsLogin && (
            <button
              type="button"
              className="quiet full"
              onClick={() => {
                save(true)
                setError('')
              }}
            >
              {template ? 'Изменить шаблон' : 'Сохранить как шаблон'}
            </button>
          )}
          <button type="button" className="quiet full" onClick={templates}>
            Все шаблоны
          </button>
        </>
      )}
      {saving && (
        <button type="button" className="quiet full" disabled={busy} onClick={templates}>
          К шаблонам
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
