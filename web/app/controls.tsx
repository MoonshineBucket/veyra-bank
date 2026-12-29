import { useEffect, useRef, useState } from 'react'
import { CreditCard, UsersRound } from 'lucide-react'
import {
  type CardData,
  type Details,
  type Wallet,
  type Operation,
  type FamilyOrder,
  type FamilyAction,
  familyAmount,
  familyCommand,
  familyDescription,
  familyLabels,
  familyHint,
  householdCategories,
  claimLabels,
  checkPin,
  message,
  money,
  points,
} from '@veyra/api-client'
import { api } from './actions'
import { PdfButton } from './pdf'

export function Credentials({ current, refresh }: { current: Details; refresh: () => void }) {
  const [data, show] = useState<CardData>()
  const [change, toggle] = useState(false)
  const [pin, edit] = useState('')
  const [next, choose] = useState('')
  const [repeat, verify] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [saved, finish] = useState(false)
  const version = useRef(0)
  const required = current.card.pinSet || saved
  function clear() {
    version.current++
    edit('')
    choose('')
    verify('')
    show(undefined)
  }
  useEffect(() => {
    const away = () => {
      if (document.hidden) clear()
    }
    document.addEventListener('visibilitychange', away)
    return () => document.removeEventListener('visibilitychange', away)
  }, [])
  useEffect(() => {
    if (data) {
      const timer = setTimeout(clear, 30000)
      return () => clearTimeout(timer)
    }
  }, [data])
  async function submit() {
    if (busy) return
    wait(true)
    warn('')
    clear()
    const request = version.current
    try {
      if (change) {
        checkPin(next, repeat)
        await api.setPin(current.account.id, next, pin)
        finish(true)
        toggle(false)
        refresh()
      } else {
        const result = await api.cardDetails(current.account.id, pin)
        if (request === version.current && !document.hidden) show(result)
      }
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  const input = (label: string, value: string, set: (s: string) => void) => (
    <label>
      {label}
      <input
        type="password"
        autoComplete="off"
        inputMode="numeric"
        pattern="[0-9]{4}"
        maxLength={4}
        required
        disabled={busy}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <CreditCard className="title-icon" />
      <h2>Карта •••• {current.card.lastFour}</h2>
      <p className="muted">
        Реквизиты учебные. Используйте отдельный тестовый PIN из четырёх цифр для покупок и просмотра
        реквизитов.
      </p>
      {saved && !change && <p role="status">PIN карты сохранён</p>}
      {data ? (
        <>
          <div className="finance-box">
            <small>Номер виртуальной карты</small>
            <h3>{data.number.match(/.{4}/g)?.join(' ')}</h3>
            <div className="field">
              Действует до<b>{data.expiry}</b>
            </div>
            <div className="field">
              Код безопасности<b>{data.code}</b>
            </div>
            <small>Реквизиты скроются через 30 секунд</small>
          </div>
          <button type="button" className="secondary full" onClick={clear}>
            Скрыть реквизиты
          </button>
        </>
      ) : (
        <>
          {required && input(change ? 'Текущий PIN' : 'PIN карты', pin, edit)}
          {change && (
            <>
              {input('Новый PIN', next, choose)}
              {input('Повторите PIN', repeat, verify)}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary full" disabled={busy}>
            {change ? 'Сохранить PIN' : 'Показать реквизиты'}
          </button>
          <button
            type="button"
            className="quiet full"
            disabled={busy}
            onClick={() => {
              clear()
              warn('')
              toggle(!change)
            }}
          >
            {change ? 'Назад' : required ? 'Изменить PIN' : 'Установить PIN'}
          </button>
        </>
      )}
    </form>
  )
}

export function PurchaseTools({
  op,
  wallet,
  current,
  refresh,
}: {
  op: Operation
  wallet: Wallet
  current: Details
  refresh: () => void
}) {
  const [action, pick] = useState<'REFUND' | 'DISPUTE'>()
  const [reason, write] = useState('')
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const claim = wallet.claims.find((c) => c.purchaseId === op.id)
  if (op.cashback == null) return null
  if (claim)
    return (
      <div className="finance-box">
        <b>{claimLabels[claim.status]}</b>
        {claim.reason && <p className="muted">{claim.reason}</p>}
        {claim.refundId && (
          <>
            <p className="muted">Кешбэк за эту покупку отменён.</p>
            <PdfButton
              accountId={current.account.id}
              id={claim.refundId}
              label="Скачать чек возврата PDF"
            />
          </>
        )}
      </div>
    )
  if (!action)
    return (
      <div className="claim-buttons">
        <button className="secondary" onClick={() => pick('REFUND')}>
          Вернуть покупку
        </button>
        <button className="secondary" onClick={() => pick('DISPUTE')}>
          Оспорить
        </button>
      </div>
    )
  return (
    <form
      className="finance-box"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        wait(true)
        warn('')
        try {
          await api.purchaseCase(op.id, action, action === 'DISPUTE' ? reason.trim() : undefined)
          await refresh()
        } catch (e) {
          warn(message(e))
        } finally {
          wait(false)
        }
      }}
    >
      <h3>{action === 'REFUND' ? 'Возврат покупки' : 'Открыть спор'}</h3>
      {action === 'DISPUTE' && (
        <label>
          Причина спора
          <input
            required
            maxLength={250}
            placeholder="Не указывайте личные данные"
            value={reason}
            onChange={(e) => write(e.target.value)}
          />
        </label>
      )}
      <p className="muted">
        {action === 'DISPUTE' ? 'Решение примет оператор. При одобрении вернём ' : 'Вернём '}
        {money(op.amount.replace('-', ''), false, current.account.currency)} на эту карту и отменим{' '}
        {points(op.cashback, false)}. Если баллы уже потрачены, баланс баллов может стать отрицательным.
      </p>
      {error && <p role="alert">{error}</p>}
      <button className="primary full" disabled={busy || (action === 'DISPUTE' && !reason.trim())}>
        {action === 'REFUND' ? 'Подтвердить возврат' : 'Отправить спор'}
      </button>
      <button
        type="button"
        className="quiet full"
        disabled={busy}
        onClick={() => {
          pick(undefined)
          warn('')
        }}
      >
        Отмена
      </button>
    </form>
  )
}

export function Family({
  wallet,
  hidden,
  login,
  refresh,
}: {
  wallet: Wallet
  hidden: boolean
  login: () => void
  refresh: () => Promise<unknown>
}) {
  const { account: a, invites } = wallet.family
  const [draft, set] = useState<FamilyOrder>()
  const [pending, ask] = useState<{ data: FamilyOrder; key: string }>()
  const [value, edit] = useState('')
  const [name, type] = useState('')
  const [category, choose] = useState(householdCategories[0])
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [notice, show] = useState('')
  function begin(action: FamilyAction, username?: string, id = a?.id) {
    set({ action, username, id })
    edit('')
    type('')
    warn('')
    show('')
  }
  async function submit() {
    if (busy || !draft) return
    warn('')
    try {
      if (!pending) {
        ask({ data: familyCommand(draft, value, name, category), key: crypto.randomUUID() })
        return
      }
      wait(true)
      await api.family(pending.data, pending.key)
      await refresh()
      set(undefined)
      ask(undefined)
      show('Готово')
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  const button = (action: FamilyAction, main = false) => (
    <button className={(main ? 'primary' : 'secondary') + ' full'} onClick={() => begin(action)}>
      {familyLabels[action]}
    </button>
  )
  const amount = (value: string) => (hidden ? '••••' : money(value))
  return (
    <>
      <UsersRound className="title-icon" />
      <h2>Общий счёт</h2>
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      {!wallet.customer.username ? (
        <>
          <p className="muted">Войдите в демопрофиль, чтобы пригласить близких и вести общий бюджет.</p>
          <button className="primary full" onClick={login}>
            Войти в профиль
          </button>
        </>
      ) : draft ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {pending ? (
            <div className="finance-box">
              <small>Подтверждение</small>
              <h3>{familyDescription(pending.data)}</h3>
            </div>
          ) : (
            <>
              <h3>
                {familyLabels[draft.action]} {draft.username && '@' + draft.username}
              </h3>
              {draft.action === 'INVITE' && (
                <label>
                  Логин участника
                  <input
                    required
                    maxLength={25}
                    autoComplete="off"
                    value={name}
                    onChange={(e) => type(e.target.value)}
                  />
                </label>
              )}
              {draft.action === 'SPEND' && (
                <label>
                  Категория расхода
                  <select value={category} onChange={(e) => choose(e.target.value)}>
                    {householdCategories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}
              {familyAmount(draft.action) && (
                <label>
                  {familyAmount(draft.action)}
                  <input
                    required
                    maxLength={10}
                    inputMode="decimal"
                    value={value}
                    onChange={(e) => edit(e.target.value)}
                    placeholder="0,00"
                  />
                </label>
              )}
            </>
          )}
          <p className="muted">
            {draft.action === 'FUND'
              ? 'С основного счёта · ' + amount(wallet.accounts[0].balance)
              : draft.action === 'SPEND'
                ? 'Демо-оплата из семейного бюджета'
                : familyHint}
          </p>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary full">
            {pending ? 'Подтвердить' : 'Продолжить'}
          </button>
          <button
            disabled={busy}
            className="quiet full"
            type="button"
            onClick={() => {
              if (pending) ask(undefined)
              else set(undefined)
              warn('')
            }}
          >
            Назад
          </button>
        </form>
      ) : (
        <>
          {a ? (
            <>
              <div className="finance-box">
                Баланс семьи<strong>{amount(a.balance)}</strong>
                <div className="field">
                  За месяц
                  <b>
                    {amount(a.spent)} из {amount(a.budget)}
                  </b>
                </div>
                {!hidden && (
                  <progress
                    className="budget-fill"
                    value={Number(a.spent)}
                    max={Number(a.budget)}
                    aria-label="Использовано за месяц"
                  />
                )}
                <small>Бюджет обновляется первого числа по UTC</small>
              </div>
              {button('FUND', true)}
              {button('SPEND')}
              {a.owner && (
                <>
                  {button('LIMIT')}
                  {button('WITHDRAW')}
                </>
              )}
              <h3>Участники</h3>
              {a.members.map((m) => (
                <div key={m.username} className="field">
                  <b>@{m.username}</b>
                  {m.owner ? 'Владелец' : m.accepted ? 'Участник' : 'Приглашение'}
                  {a.owner && !m.owner && (
                    <button className="all" onClick={() => begin('REMOVE', m.username)}>
                      Удалить
                    </button>
                  )}
                </div>
              ))}
              {a.owner ? button('INVITE') : button('LEAVE')}
              <h3>Операции семьи</h3>
              {!a.history.length && <p className="muted">Операций пока нет</p>}
              {a.history.map((e, i) => (
                <div key={i} className="field">
                  <span>
                    {e.category}
                    <small>
                      @{e.username} · {new Date(e.bookedAt).toLocaleDateString('ru-RU')}
                    </small>
                  </span>
                  <b>{hidden ? '••••' : money((e.kind === 'FUND' ? '' : '-') + e.amount, true)}</b>
                </div>
              ))}
            </>
          ) : (
            <>
              <p className="muted">Создайте общий счёт с месячным бюджетом или примите приглашение.</p>
              {button('CREATE', true)}
            </>
          )}
          {invites.map((i) => (
            <div key={i.id} className="finance-box">
              Приглашение от @{i.username}
              {!a && (
                <button className="primary full" onClick={() => begin('ACCEPT', i.username, i.id)}>
                  Принять приглашение
                </button>
              )}
              <button className="quiet full" onClick={() => begin('DECLINE', i.username, i.id)}>
                Отклонить приглашение
              </button>
            </div>
          ))}
          <p className="muted">{familyHint}</p>
        </>
      )}
    </>
  )
}
