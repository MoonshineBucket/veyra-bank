import { useState, useRef } from 'react'
import { Check, Plus, Snowflake, ArrowLeft, Target, Landmark } from 'lucide-react'
import {
  onlineInfo,
  reissueInfo,
  currencies,
  ApiError,
  points,
  monthName,
  designs,
  palettes,
  symbols,
  positive,
  money,
  message,
  type Design,
  type Currency,
  type Product,
  type Details,
  type Wallet,
  type Plan,
} from '@veyra/api-client'
import { api } from './actions'
import { category } from './operations'

type Base = { wallet: Wallet; hidden: boolean; done: (account?: string) => Promise<void> }

function useOperation(done: Base['done']) {
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const retry = useRef<{ key: string; body: string } | null>(null)
  async function submit(make: () => Product) {
    if (busy) return
    wait(true)
    warn('')
    try {
      const payload = make()
      const body = JSON.stringify(payload)
      if (retry.current?.body !== body) retry.current = { body, key: crypto.randomUUID() }
      const result = await api.product(payload, retry.current.key)
      retry.current = null
      await done(payload.action === 'ISSUE' || payload.action === 'ONLINE' ? result.id : undefined)
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  return { busy, submit, alert: error ? <p role="alert">{error}</p> : null }
}

export function Issue({ done }: Base) {
  const [design, pick] = useState<Design>('IRIS')
  const [currency, denominate] = useState<Currency>('RUB')
  const [online, setOnline] = useState(false)
  const [single, setSingle] = useState('5000')
  const { busy, submit, alert } = useOperation(done)
  return (
    <>
      <h2>Новая виртуальная карта</h2>
      <div className="tabs">
        <button className={online ? '' : 'active'} onClick={() => setOnline(false)}>
          Обычная
        </button>
        <button className={online ? 'active' : ''} onClick={() => setOnline(true)}>
          Интернет-карта
        </button>
      </div>
      {online && (
        <>
          <p className="muted">{onlineInfo}</p>
          <label>
            Лимит одной покупки, {symbols[currency]}
            <input
              maxLength={10}
              inputMode="decimal"
              value={single}
              onChange={(e) => setSingle(e.target.value)}
            />
          </label>
        </>
      )}
      <p className="muted">У карты будет отдельный счёт с нулевым балансом. Выпуск бесплатный.</p>
      <div className="tabs">
        {currencies.map((c) => (
          <button key={c} className={c === currency ? 'active' : ''} onClick={() => denominate(c)}>
            {symbols[c]} · {c}
          </button>
        ))}
      </div>
      <div className="designs">
        {palettes.map((d, i) => (
          <button
            key={d}
            aria-pressed={d === design}
            className={'design tone' + i}
            onClick={() => pick(d)}
          >
            {designs[d]}
            {d === design && <Check size={18} />}
          </button>
        ))}
      </div>
      {alert}
      <button
        className="full primary"
        disabled={busy}
        onClick={() =>
          submit(() =>
            online
              ? { action: 'ONLINE', currency, design, amount: positive(single) }
              : { action: 'ISSUE', currency, design },
          )
        }
      >
        Выпустить карту
      </button>
    </>
  )
}

export function ManageCard({
  wallet,
  current,
  hidden,
  select,
  issue,
  credentials,
  refresh,
}: Base & {
  current: Details
  select: (i: number) => void
  issue: () => void
  credentials: () => void
  refresh: () => Promise<unknown>
}) {
  const { card, account } = current
  const [limit, edit] = useState(card.dailyLimit || '')
  const [single, setSingle] = useState(card.singleLimit || '')
  const [reissue, confirm] = useState(false)
  const online = useOperation(async () => {
    await refresh()
    saved(reissue ? 'Карта перевыпущена' : 'Лимит одной покупки сохранён')
    confirm(false)
  })
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [success, saved] = useState('')
  async function change(freeze: boolean) {
    wait(true)
    warn('')
    saved('')
    try {
      if (freeze) await api.freeze(account.id, !card.frozen)
      else await api.limit(account.id, limit)
      await refresh()
      if (!freeze) saved(limit ? 'Лимит сохранён' : 'Лимит снят')
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <h2>Мои карты</h2>
      <select
        aria-label="Выберите карту"
        className="pick"
        value={account.id}
        onChange={(e) => select(e.target.selectedIndex)}
      >
        {wallet.accounts.map((d) => (
          <option key={d.account.id} value={d.account.id}>
            •• {d.card.lastFour} · {d.account.name} · {d.account.currency}
          </option>
        ))}
      </select>
      <div className="field">
        {designs[card.design]}
        <b>{card.bankHold ? 'Блокировка банка' : card.frozen ? 'Заморожена' : 'Активна'}</b>
      </div>
      {card.singleLimit && (
        <div className="finance-box">
          <h3>Интернет-карта · •• {card.lastFour}</h3>
          <p className="muted">{reissue ? reissueInfo : onlineInfo}</p>
          {online.alert}
          {reissue ? (
            <>
              <button
                disabled={online.busy}
                className="primary full"
                onClick={() => online.submit(() => ({ action: 'REISSUE', planId: card.id }))}
              >
                Подтвердить перевыпуск
              </button>
              <button disabled={online.busy} className="quiet full" onClick={() => confirm(false)}>
                Отмена
              </button>
            </>
          ) : (
            <>
              <label>
                Лимит одной покупки, {symbols[account.currency]}
                <input
                  value={single}
                  inputMode="decimal"
                  maxLength={10}
                  onChange={(e) => setSingle(e.target.value)}
                />
              </label>
              <button
                className="secondary full"
                disabled={online.busy}
                onClick={() =>
                  online.submit(() => ({
                    action: 'ONLINE_LIMIT',
                    planId: card.id,
                    amount: positive(single),
                  }))
                }
              >
                Сохранить разовый лимит
              </button>
              <button
                className="quiet full"
                disabled={online.busy}
                onClick={() => {
                  saved('')
                  confirm(true)
                }}
              >
                Перевыпустить карту
              </button>
            </>
          )}
        </div>
      )}
      <button disabled={busy} className="secondary full" onClick={credentials}>
        Реквизиты и PIN
      </button>
      <button disabled={busy} className="secondary full" onClick={() => change(true)}>
        <Snowflake size={18} />
        {card.frozen ? 'Разморозить карту' : 'Заморозить карту'}
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          change(false)
        }}
      >
        <label>
          Дневной лимит покупок, {symbols[account.currency]}
          <input
            inputMode="decimal"
            maxLength={12}
            placeholder="Без лимита"
            value={limit}
            onChange={(e) => {
              edit(e.target.value)
              saved('')
            }}
          />
        </label>
        <small>
          Сегодня · {hidden ? '••••' : money(current.spentToday, false, account.currency)}. Лимит
          обновляется в 00:00 UTC. Для снятия лимита очистите поле.
        </small>
        {success && (
          <p className="positive" role="status">
            {success}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary full" disabled={busy}>
          Сохранить лимит
        </button>
      </form>
      <button className="quiet full" onClick={issue}>
        <Plus size={18} />
        Выпустить новую карту
      </button>
    </>
  )
}

export function Rewards({ wallet, hidden, done, refresh }: Base & { refresh: () => void }) {
  const { busy, submit, alert } = useOperation(done)
  const program = wallet.cashback
  const original = program.offers.filter((o) => o.selected).map((o) => o.id)
  const [picked, pick] = useState(original)
  const [saving, wait] = useState(false)
  const [error, warn] = useState('')
  const dirty = program.offers.some((o) => o.selected !== picked.includes(o.id))
  async function save() {
    wait(true)
    try {
      await api.cashback(program.month, picked)
      await done()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'cashback_changed') {
        refresh()
        return
      }
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <h2>Кешбэк</h2>
      <div className="reward-total">
        <div>
          <small>Доступно</small>
          <strong>{hidden ? '••••' : points(wallet.rewards, false)}</strong>
          <small>{hidden ? '••••' : money(wallet.rewards)} · 1 балл = 1 ₽</small>
        </div>
        <button
          disabled={busy || saving || dirty || Number(wallet.rewards) === 0}
          className="secondary"
          onClick={() => submit(() => ({ action: 'REDEEM' }))}
        >
          Зачислить на основной счёт
        </button>
      </div>
      <div className="panel-head">
        <h3>Категории · {monthName(program)}</h3>
        <span>
          {picked.length} / {program.maximum}
        </span>
      </div>
      <p className="muted">
        Выберите до {program.maximum} категорий. Базовая ставка — {program.base}%. Акция партнёра
        суммируется с ней или с выбранной ставкой. Выбор можно менять до конца месяца по UTC. Изменения
        действуют только на новые покупки.
      </p>
      <div className="offers">
        {program.offers.map((o) => {
          const selected = picked.includes(o.id)
          const [Icon, , color] = category(o.merchant)
          return (
            <button
              key={o.id}
              aria-pressed={selected}
              disabled={saving || (!selected && picked.length >= program.maximum)}
              onClick={() => pick(selected ? picked.filter((c) => c !== o.id) : [...picked, o.id])}
            >
              <Icon color={color} size={22} />
              <span>
                {o.title}
                <small>
                  {o.merchant}
                  {program.partner === o.id && ' · акция'}
                </small>
              </span>
              <b>{o.rate + (program.partner === o.id ? program.boost : 0)}%</b>
              {selected && <Check size={16} />}
            </button>
          )
        })}
      </div>
      {alert}
      {error && <p role="alert">{error}</p>}
      <button className="primary full" disabled={!dirty || busy || saving} onClick={save}>
        Сохранить категории
      </button>
      <small>
        В следующем месяце категории нужно выбрать заново. Для валютных покупок используем учебный курс.
      </small>
    </>
  )
}

function PlanRow({ plan, hidden, onClick }: { plan: Plan; hidden: boolean; onClick: () => void }) {
  return (
    <button className="plan-row" onClick={onClick}>
      {plan.maturity ? <Landmark /> : <Target />}
      <span>
        {plan.title}
        <small>
          {plan.maturity
            ? plan.matured
              ? 'Срок истёк'
              : 'До ' + new Date(plan.maturity).toLocaleDateString('ru-RU')
            : hidden
              ? '••••'
              : money(plan.balance) + ' из ' + money(plan.target)}
        </small>
        {!plan.maturity && <progress value={Number(plan.balance)} max={Number(plan.target)} />}
      </span>
      {plan.maturity && <b>{hidden ? '••••' : money(plan.balance)}</b>}
    </button>
  )
}

export function Savings({ wallet, done, hidden }: Base) {
  const [step, view] = useState<'GOAL' | 'DEPOSIT' | 'LIST' | 'PLAN'>('LIST')
  const [id, choose] = useState('')
  const [title, name] = useState('')
  const [value, edit] = useState('')
  const [closing, close] = useState(false)
  const { busy, submit, alert } = useOperation(done)
  const plan = wallet.plans.find((p) => p.id === id)
  const deposit = step === 'DEPOSIT'
  const amount = (s: string) => (hidden ? '••••' : money(s))
  if (step === 'LIST')
    return (
      <>
        <h2>Сбережения</h2>
        <p className="muted">
          Пополнение и возврат средств через основной счёт · {amount(wallet.accounts[0].balance)}
        </p>
        {wallet.plans.map((p) => (
          <PlanRow
            key={p.id}
            plan={p}
            hidden={hidden}
            onClick={() => {
              view('PLAN')
              choose(p.id)
            }}
          />
        ))}
        <button className="primary full" onClick={() => view('GOAL')}>
          <Target size={19} />
          Создать цель
        </button>
        <button className="secondary full" onClick={() => view('DEPOSIT')}>
          <Landmark size={19} />
          Открыть вклад
        </button>
      </>
    )
  return (
    <>
      <button
        className="quiet back"
        onClick={() => {
          view('LIST')
          choose('')
          edit('')
          close(false)
        }}
      >
        <ArrowLeft size={17} /> Сбережения
      </button>
      {step === 'PLAN' ? (
        plan ? (
          <>
            <h2>{plan.title}</h2>
            <p className="muted">
              {plan.maturity ? 'Вклад' : 'Накоплено'} · {amount(plan.balance)}
            </p>
            {plan.maturity ? (
              <p className="muted">
                Проценты {amount(plan.interest)} начисляются при закрытии с{' '}
                {new Date(plan.maturity).toLocaleString('ru-RU')}. Досрочно возвращается только сумма
                вклада.
              </p>
            ) : (
              <>
                <progress value={Number(plan.balance)} max={Number(plan.target)} />
                <small>Цель · {amount(plan.target)}</small>
              </>
            )}
            {!plan.maturity && !closing && Number(plan.balance) < Number(plan.target) && (
              <>
                <label>
                  Взнос, ₽
                  <input inputMode="decimal" value={value} onChange={(e) => edit(e.target.value)} />
                </label>
                <button
                  disabled={busy}
                  className="primary full"
                  onClick={() => submit(() => ({ action: 'SAVE', planId: id, amount: positive(value) }))}
                >
                  Пополнить с основного счёта
                </button>
              </>
            )}
            {closing ? (
              <>
                <p className="muted">
                  Средства вернутся на основной счёт.{' '}
                  {plan.maturity && !plan.matured ? 'При закрытии сейчас проценты сгорят.' : ''}
                </p>
                <button
                  className="primary full"
                  disabled={busy}
                  onClick={() => submit(() => ({ action: 'CLOSE', planId: id }))}
                >
                  Подтвердить закрытие
                </button>
              </>
            ) : (
              <button className="secondary full" disabled={busy} onClick={() => close(true)}>
                Закрыть {plan.maturity ? 'вклад' : 'цель'}
              </button>
            )}
          </>
        ) : (
          <p>План уже закрыт</p>
        )
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit(() =>
              deposit
                ? { action: 'DEPOSIT', amount: positive(value) }
                : { action: 'GOAL', title, amount: positive(value) },
            )
          }}
        >
          <h2>{deposit ? 'Вклад на 30 дней' : 'Новая цель'}</h2>
          {deposit ? (
            <p className="muted">
              12% годовых · 30 дней. Деньги спишутся с основного счёта. При досрочном закрытии проценты
              не начисляются.
            </p>
          ) : (
            <label>
              Название цели
              <input
                placeholder="Например, путешествие"
                value={title}
                onChange={(e) => name(e.target.value)}
                maxLength={40}
                required
              />
            </label>
          )}
          <label>
            {deposit ? 'Сумма вклада' : 'Хочу накопить'}, ₽
            <input
              placeholder="0,00"
              inputMode="decimal"
              value={value}
              onChange={(e) => edit(e.target.value)}
              required
            />
          </label>
          <button className="primary full" disabled={busy}>
            {deposit ? 'Открыть вклад' : 'Создать цель'}
          </button>
        </form>
      )}
      {alert}
    </>
  )
}
