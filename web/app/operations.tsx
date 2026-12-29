import { useState } from 'react'
import {
  ChartCandlestick,
  ReceiptText,
  HeartPulse,
  PiggyBank,
  Landmark,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CarFront,
  ChevronDown,
  ChevronRight,
  Coffee,
  CreditCard,
  Search,
  ShoppingBag,
  ShoppingCart,
  TvMinimalPlay,
} from 'lucide-react'
import {
  money,
  points,
  dayLabel,
  minorMoney,
  periods,
  expensesFor,
  type Details,
  type Expense,
  type Period,
  type Currency,
  type Operation,
} from '@veyra/api-client'

const entries = {
  'Мобильная связь': [ReceiptText, 'Услуги', '#6db9d6'],
  Интернет: [ReceiptText, 'Услуги', '#6db9d6'],
  ЖКХ: [ReceiptText, 'Услуги', '#6db9d6'],
  'Выдача кредита': [Landmark, 'Кредиты', '#a88afa'],
  'Платёж по кредиту': [Landmark, 'Кредиты', '#a88afa'],
  'Погашение кредитной карты': [CreditCard, 'Кредиты', '#a88afa'],
  Кинотеатр: [TvMinimalPlay, 'Развлечения', '#679bff'],
  Аптека: [HeartPulse, 'Здоровье', '#71dac5'],
  'Магазин одежды': [ShoppingBag, 'Покупки', '#f9878c'],
  'Пополнение цели': [PiggyBank, 'Сбережения', '#54d7bb'],
  'Закрытие цели': [PiggyBank, 'Сбережения', '#54d7bb'],
  'Открытие вклада': [Landmark, 'Вклады', '#a88afa'],
  'Закрытие вклада': [Landmark, 'Вклады', '#a88afa'],
  'Проценты по вкладу': [Landmark, 'Доходы', '#57d799'],
  Кешбэк: [ArrowDownLeft, 'Бонусы', '#61e8a7'],
  Супермаркет: [ShoppingCart, 'Продукты', '#a88afa'],
  Кофейня: [Coffee, 'Кафе и рестораны', '#f7ad65'],
  Такси: [CarFront, 'Транспорт', '#54d7bb'],
  Подписки: [TvMinimalPlay, 'Развлечения', '#679bff'],
  Зарплата: [BriefcaseBusiness, 'Доходы', '#57d799'],
  Пополнение: [ArrowDownLeft, 'Пополнения', '#57d799'],
  'Между своими счетами': [ArrowLeftRight, 'Переводы', '#ab93ff'],
  'Перевод Veyra': [ArrowUpRight, 'Переводы', '#e17dbe'],
  'Покупка по карте': [CreditCard, 'Покупки', '#f9878c'],
} as const

export function category(text: string) {
  if (/^(Покупка|Продажа) [A-Z]+ × /.test(text))
    return [ChartCandlestick, 'Инвестиции', '#71dac5'] as const
  if (text.startsWith('СБП ·')) return [ArrowUpRight, 'Переводы', '#e17dbe'] as const
  if (text.startsWith('Возврат ·')) return [ArrowDownLeft, 'Возврат', '#57d799'] as const
  if (text.endsWith('общего счёта')) return [ArrowLeftRight, 'Семья', '#71dac5'] as const
  if (text.startsWith('Обмен ')) return [ArrowLeftRight, 'Обмен валют', '#ab93ff'] as const
  return entries[text as keyof typeof entries] ?? ([ShoppingBag, 'Другое', '#96a1bf'] as const)
}
export function date(text: string, full = false) {
  const d = new Date(text)
  const day = new Date()
  const yesterday = new Date()
  yesterday.setDate(day.getDate() - 1)
  const label =
    !full && day.toDateString() === d.toDateString()
      ? 'Сегодня'
      : !full && yesterday.toDateString() === d.toDateString()
        ? 'Вчера'
        : d.toLocaleDateString('ru-RU', {
            day: 'numeric',
            month: 'short',
            year: full ? 'numeric' : undefined,
          })
  return label + ', ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

export function List({
  items,
  currency,
  hidden,
  history,
  onOpen,
}: {
  items: Operation[]
  currency: Currency
  hidden: boolean
  history?: boolean
  onOpen: (item: Operation) => void
}) {
  const [query, search] = useState('')
  const shown = history
    ? items.filter((o) =>
        [o.description, category(o.description)[1], o.amount]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      )
    : items.slice(0, 5)
  return (
    <>
      {history && (
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Поиск операций"
            placeholder="Поиск по названию, категории или сумме"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      {!shown.length && <p className="muted">Операций не найдено</p>}
      {shown.map((item) => {
        const [Icon, label, color] = category(item.description)
        return (
          <button className="row" key={item.id} onClick={() => onOpen(item)}>
            <span className="op-icon" style={{ background: color + '1c', color }}>
              <Icon size={21} />
            </span>
            <span className="op-label">
              <b>{item.description}</b>
              <small>{label}</small>
              {item.cashback != null && (
                <span className="earned">
                  {hidden ? '••••' : points(item.cashback)} · {item.rate}%
                </span>
              )}
            </span>
            <span className="op-date">{date(item.bookedAt)}</span>
            <span className={'op-sum ' + (!item.amount.startsWith('-') ? 'positive' : '')}>
              {hidden ? '••••' : money(item.amount, true, currency)}
              <small>{date(item.bookedAt)}</small>
            </span>
            <ChevronRight className="row-chevron" size={16} />
          </button>
        )
      })}
    </>
  )
}

type PeriodProps = { days: Period; setDays: (days: Period) => void; hidden: boolean }
export function Spending({
  items,
  currency,
  hidden,
  days,
  setDays,
  open,
}: PeriodProps & {
  items: Expense[]
  currency: Currency
  open: () => void
}) {
  const { lines, total } = expensesFor(items, days)
  const fmt = (value: number) => (hidden ? '••••' : minorMoney(value, currency))
  let offset = 0
  return (
    <section className="panel spend">
      <div className="panel-head">
        <h2>Расходы</h2>
        <label className="period">
          {days} дн.
          <ChevronDown size={16} />
          <select
            aria-label="Период расходов"
            value={days}
            onChange={(e) => setDays(Number(e.target.value) as Period)}
          >
            <option value="1">За сегодня</option>
            <option value="7">За 7 дней</option>
            <option value="30">За 30 дней</option>
          </select>
        </label>
      </div>
      <button className="ring" aria-label="Открыть аналитику расходов" onClick={open}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" stroke="var(--line)" strokeWidth="10" fill="none" />
          {!hidden &&
            lines.map(({ label, sum, color }) => {
              const part = (sum * 100) / total
              const start = offset
              offset += part
              return (
                <circle
                  key={label}
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  stroke={color}
                  strokeWidth="10"
                  pathLength="100"
                  strokeDasharray={Math.max(part - Math.min(0.85, part * 0.15), 0.005) + ' 100'}
                  strokeDashoffset={-start}
                />
              )
            })}
        </svg>
        <span>
          <small>Потрачено</small>
          <strong>{fmt(total)}</strong>
        </span>
      </button>
      {lines.map(({ label, color, sum }) => (
        <div key={label} className="legend">
          <i style={{ background: color }} />
          {label}
          <b>{fmt(sum)}</b>
        </div>
      ))}
      {!lines.length && <p className="muted">Расходов за этот период нет</p>}
      <button className="all deeper" onClick={open}>
        Аналитика расходов
        <ChevronRight size={16} />
      </button>
    </section>
  )
}

export function Analytics({ current, hidden, days, setDays }: PeriodProps & { current: Details }) {
  const [selected, select] = useState<number>()
  const { total, timeline, count, average, previous, change, lines } = expensesFor(
    current.expenses,
    days,
  )
  const max = Math.max(...timeline, 1)
  const fmt = (n: number) => (hidden ? '••••' : minorMoney(n, current.account.currency))
  const groups =
    selected === undefined
      ? lines
      : expensesFor(
          current.expenses.filter((row) => row.age === selected),
          days,
        ).lines
  const subtotal = selected === undefined ? total : timeline[days - selected - 1]
  return (
    <>
      <h2>Аналитика расходов</h2>
      <p className="muted">
        {current.account.name} · {current.account.currency} · по UTC
      </p>
      <div className="tabs">
        {periods.map((p) => (
          <button
            key={p}
            className={p === days ? 'active' : ''}
            onClick={() => {
              setDays(p)
              select(undefined)
            }}
          >
            {p === 1 ? 'Сегодня' : p + ' дней'}
          </button>
        ))}
      </div>
      <div className="stats">
        <div>
          <small>Потрачено</small>
          <b>{fmt(total)}</b>
        </div>
        <div>
          <small>В среднем в день</small>
          <b>{fmt(average)}</b>
        </div>
        <div>
          <small>Операций</small>
          <b>{hidden ? '••' : count}</b>
        </div>
      </div>
      <p className="muted">
        {days === 1 ? 'Вчера' : 'Предыдущие ' + days + ' дней'} · {fmt(previous)}
        {!hidden && change !== null && (
          <b className={change <= 0 ? 'positive' : 'danger'}>
            {' '}
            · {change > 0 ? '+' : ''}
            {change}%
          </b>
        )}
      </p>
      {!hidden && days > 1 && total > 0 && (
        <>
          <div className="bars">
            {timeline.map((n, i) => {
              const age = days - i - 1
              const title = dayLabel(age) + ' · ' + fmt(n)
              return (
                <button
                  aria-pressed={selected === age}
                  aria-label={title}
                  title={title}
                  key={age}
                  onClick={() => select(age === selected ? undefined : age)}
                >
                  <i
                    style={{ height: Math.max((n / max) * 100, n ? 5 : 2) + '%', opacity: n ? 1 : 0.22 }}
                  />
                </button>
              )
            })}
          </div>
          <div className="axis">
            <small>{dayLabel(days - 1)}</small>
            <small>Сегодня</small>
          </div>
        </>
      )}
      <div className="panel-head">
        <h3>{selected === undefined ? 'По категориям' : dayLabel(selected) + ' · ' + fmt(subtotal)}</h3>
        {selected !== undefined && (
          <button className="all" onClick={() => select(undefined)}>
            Весь период
          </button>
        )}
      </div>
      {groups.map(({ label, sum, color }) => (
        <div key={label} className="legend">
          <i style={{ background: color }} />
          {label}
          {!hidden && <small>{Math.round((sum * 100) / subtotal)}%</small>}
          <b>{fmt(sum)}</b>
        </div>
      ))}
      {!groups.length && <p className="muted">Расходов нет</p>}
      <small className="notice">
        Учитываются покупки и переводы другим клиентам. Перемещения между своими счетами исключены.
      </small>
    </>
  )
}
