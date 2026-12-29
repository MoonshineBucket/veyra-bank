import { useEffect, useRef, useState } from 'react'
import { ArrowUpDown, Check, ChevronDown, SlidersHorizontal, Search } from 'lucide-react'
import {
  blankHistory,
  chooseAction,
  defaultLayout,
  emptyFeed,
  filterFields,
  historyFeed,
  historyTypes,
  message,
  minorMoney,
  monthNote,
  monthStats,
  money,
  shortcuts,
  toggleWidget,
  widgets,
  type Details,
  type Feed,
  type FilterField,
  type HistoryFilter,
  type Layout,
  type Operation,
  type Shortcut,
  type Widget,
} from '@veyra/api-client'
import { api } from './actions'
import { List } from './operations'
import { PdfButton } from './pdf'

export function HomeEditor({ initial, done }: { initial: Layout; done: () => Promise<void> }) {
  const [layout, set] = useState(initial)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  return (
    <>
      <SlidersHorizontal className="title-icon" />
      <h2>Настроить главную</h2>
      <h3>Быстрые действия</h3>
      <p className="muted">
        Выберите три кнопки для дебетовых карт. Повторный выбор поменяет их местами.
      </p>
      {layout.actions.map((k, i) => (
        <label className="layout-field" key={i}>
          <span>{i + 1}</span>
          <select
            aria-label={'Действие ' + (i + 1)}
            value={k}
            onChange={(e) => set(chooseAction(layout, i, e.target.value as Shortcut))}
          >
            {(Object.keys(shortcuts) as Shortcut[]).map((key) => (
              <option key={key} value={key}>
                {shortcuts[key]}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="panel-head">
        <h3>Виджеты</h3>
        {layout.widgets.length === 2 && (
          <button
            className="all"
            onClick={() => set({ ...layout, widgets: [...layout.widgets].reverse() })}
          >
            <ArrowUpDown size={16} />
            Поменять местами
          </button>
        )}
      </div>
      {[
        ...layout.widgets,
        ...(Object.keys(widgets) as Widget[]).filter((w) => !layout.widgets.includes(w)),
      ].map((w) => (
        <button
          key={w}
          className="widget-option"
          aria-pressed={layout.widgets.includes(w)}
          onClick={() => set(toggleWidget(layout, w))}
        >
          {widgets[w]}
          <span>{layout.widgets.includes(w) && <Check size={17} />}</span>
        </button>
      ))}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary full"
        disabled={busy}
        onClick={async () => {
          wait(true)
          try {
            await api.saveHome(layout)
            await done()
          } catch (e) {
            warn(message(e))
          } finally {
            wait(false)
          }
        }}
      >
        Сохранить главную
      </button>
      <button className="quiet full" disabled={busy} onClick={() => set(defaultLayout)}>
        Вернуть стандартные настройки
      </button>
    </>
  )
}

export function History({
  current,
  hidden,
  onOpen,
  filter,
  set,
}: {
  current: Details
  hidden: boolean
  onOpen: (item: Operation) => void
  filter: HistoryFilter
  set: (filter: HistoryFilter) => void
}) {
  const [feed, show] = useState<Feed>(emptyFeed)
  const [advanced, expand] = useState(!!(filter.from || filter.to || filter.min || filter.max))
  const reader = useRef<ReturnType<typeof historyFeed> | null>(null)
  const id = current.account.id,
    latest = current.operations[0]?.id
  useEffect(() => {
    const connection = historyFeed(api, id, filter, show)
    reader.current = connection
    return connection.stop
  }, [filter, id, latest])
  return (
    <>
      <h2>История операций</h2>
      <div className="history-top">
        <small>
          {current.account.name} · {current.account.currency} · UTC
        </small>
        <PdfButton accountId={id} />
      </div>
      <label className="search">
        <Search size={18} />
        <input
          aria-label="Поиск операций"
          maxLength={80}
          placeholder="Название, категория или сумма"
          value={filter.query}
          onChange={(e) => set({ ...filter, query: e.target.value })}
        />
      </label>
      <div className="kind-filter">
        {(Object.keys(historyTypes) as HistoryFilter['type'][]).map((k) => (
          <button key={k} aria-pressed={filter.type === k} onClick={() => set({ ...filter, type: k })}>
            {historyTypes[k]}
          </button>
        ))}
      </div>
      <div className="history-top">
        <button className="all" aria-expanded={advanced} onClick={() => expand(!advanced)}>
          <SlidersHorizontal size={15} />
          Даты и сумма
          <ChevronDown size={15} />
        </button>
        <button
          className="all"
          onClick={() => {
            set(blankHistory)
            expand(false)
          }}
        >
          Сбросить
        </button>
      </div>
      {advanced && (
        <div className="range-fields">
          {(Object.keys(filterFields) as FilterField[]).map((key) => {
            const date = key === 'from' || key === 'to'
            return (
              <label key={key}>
                {filterFields[key]}
                <input
                  type={date ? 'date' : 'text'}
                  maxLength={15}
                  inputMode={date ? undefined : 'decimal'}
                  placeholder="0,00"
                  value={filter[key]}
                  onChange={(e) => set({ ...filter, [key]: e.target.value })}
                />
              </label>
            )
          })}
        </div>
      )}
      {((!feed.busy && !feed.error) || feed.items.length > 0) && (
        <List
          currency={current.account.currency}
          items={feed.items}
          history
          hidden={hidden}
          onOpen={onOpen}
        />
      )}
      {feed.busy && (
        <p role="status" className="muted">
          Ищем операции…
        </p>
      )}
      {feed.error && <p role="alert">{feed.error}</p>}
      {!feed.busy && (feed.next || feed.error) && (
        <button className="secondary full" onClick={() => reader.current?.load()}>
          {feed.error ? 'Повторить' : 'Показать ещё'}
        </button>
      )}
    </>
  )
}

export function Months({ current, hidden }: { current: Details; hidden: boolean }) {
  const [index, select] = useState(current.months.length - 1)
  const m = monthStats(current.months, index)
  const fmt = (n: string) => (hidden ? '••••' : money(n, false, current.account.currency))
  const minor = (n: number) => (hidden ? '••••' : minorMoney(n, current.account.currency))
  return (
    <section className="monthly">
      <h2>По месяцам</h2>
      <p className="muted">
        {current.account.name} · {current.account.currency} · UTC
      </p>
      <div className="month-key">
        <span>Поступления</span>
        <span>Расходы</span>
      </div>
      <div className="month-columns">
        {m.columns.map((c, i) => (
          <button
            key={c.title}
            aria-label={c.title}
            aria-pressed={index === i + 1}
            onClick={() => select(i + 1)}
          >
            {!hidden && (
              <span>
                <i style={{ height: c.income + '%' }} />
                <i style={{ height: c.spent + '%' }} />
              </span>
            )}
            <small>{c.label}</small>
          </button>
        ))}
      </div>
      <h3>{m.title}</h3>
      <div className="stats">
        <div>
          <small>Поступило</small>
          <b className="positive">{fmt(m.selected.income)}</b>
        </div>
        <div>
          <small>Потрачено</small>
          <b>{fmt(m.selected.spent)}</b>
        </div>
        <div>
          <small>Разница</small>
          <b>{minor(m.net)}</b>
        </div>
      </div>
      <div className="field">
        Расходы за {m.priorTitle}
        <b>{fmt(m.previous.spent)}</b>
      </div>
      <div className="field">
        Изменение расходов
        <b className={hidden ? '' : m.difference > 0 ? 'danger' : 'positive'}>
          {!hidden && m.difference > 0 ? '+' : ''}
          {minor(m.difference)}
          {!hidden && m.change !== null ? ' · ' + (m.change > 0 ? '+' : '') + m.change + '%' : ''}
        </b>
      </div>
      <small className="notice">{monthNote}</small>
    </section>
  )
}
