import { useState } from 'react'
import {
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
import { money, type Currency, type Operation } from '@veyra/api-client'

const entries = {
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

export function Spending({
  items,
  hidden,
  currency,
}: {
  items: Operation[]
  hidden: boolean
  currency: Currency
}) {
  const [days, setDays] = useState('7')
  const groups = new Map<string, { color: string; sum: number }>()
  for (const op of items) {
    if (
      !op.amount.startsWith('-') ||
      ['Между своими счетами', 'Открытие вклада', 'Пополнение цели'].includes(op.description) ||
      op.description.startsWith('Обмен ') ||
      Date.now() - Date.parse(op.bookedAt) > Number(days) * 86400000
    )
      continue
    const [, label, color] = category(op.description)
    groups.set(label, { color, sum: (groups.get(label)?.sum || 0) - Number(op.amount.replace('.', '')) })
  }
  const lines = Array.from(groups.entries()).sort((a, b) => b[1].sum - a[1].sum)
  const total = lines.reduce((acc, [, v]) => acc + v.sum, 0)
  const fmt = (n: number) => (hidden ? '••••' : money((n / 100).toFixed(2), false, currency))
  let offset = 0
  return (
    <section className="panel spend">
      <div className="panel-head">
        <h2>Расходы</h2>
        <label className="period">
          {days} дн.
          <ChevronDown size={16} />
          <select aria-label="Период расходов" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="1">За сутки</option>
            <option value="7">За 7 дней</option>
            <option value="30">За 30 дней</option>
          </select>
        </label>
      </div>
      <div className="ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" stroke="var(--line)" strokeWidth="10" fill="none" />
          {!hidden &&
            lines.map(([title, { sum, color }]) => {
              const part = (sum * 100) / total
              const start = offset
              offset += part
              return (
                <circle
                  key={title}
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
      </div>
      {lines.map(([label, group]) => (
        <div key={label} className="legend">
          <i style={{ background: group.color }} />
          {label}
          <b>{fmt(group.sum)}</b>
        </div>
      ))}
      {!lines.length && <p className="muted">Расходов за этот период нет</p>}
      {items.length === 20 && <small className="notice">По последним 20 операциям счёта</small>}
    </section>
  )
}
