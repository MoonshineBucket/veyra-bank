import { useEffect, useRef, useState } from 'react'
import { Check, ChartCandlestick, MessagesSquare, ReceiptText, Repeat2 } from 'lucide-react'
import {
  type BillCode,
  type Wallet,
  type ServiceScreen,
  type Proposal,
  type Position,
  type ChatMessage,
  dayText,
  money,
  message,
  serviceLabels,
  billLabels,
  billStatus,
  billOrder,
  editBill,
  stockOrder,
  profitBars,
  senders,
} from '@veyra/api-client'
import { api } from './actions'
import { PdfButton } from './pdf'

const icons = {
  market: ChartCandlestick,
  bill: ReceiptText,
  subscriptions: Repeat2,
  support: MessagesSquare,
}

export function ServiceLinks({ open }: { open: (k: ServiceScreen) => void }) {
  return (
    <div role="group" className="finance-links services" aria-label="Сервисы">
      {(Object.keys(icons) as ServiceScreen[]).map((k) => {
        const Icon = icons[k]
        return (
          <button key={k} onClick={() => open(k)}>
            <Icon size={18} />
            {serviceLabels[k]}
          </button>
        )
      })}
    </div>
  )
}

export function Messages({ messages, staff = false }: { messages: ChatMessage[]; staff?: boolean }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = end.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.at(-1)?.id])
  return (
    <div ref={end} role="log" className="conversation">
      {messages.map((m) => (
        <div key={m.id} data-own={m.sender === (staff ? 'OPERATOR' : 'CUSTOMER')}>
          <small>
            {staff && m.sender === 'CUSTOMER' ? 'Клиент' : senders[m.sender]} ·{' '}
            {new Date(m.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}
          </small>
          {m.body}
        </div>
      ))}
    </div>
  )
}

function Support({ notice }: { notice?: string }) {
  const [messages, show] = useState<ChatMessage[]>([])
  const [text, edit] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    let active = true
    api
      .history()
      .then((data) => {
        if (active)
          show((current) => ((current.at(-1)?.id ?? 0) > (data.at(-1)?.id ?? 0) ? current : data))
      })
      .catch((e) => {
        if (active) warn(message(e))
      })
    return () => {
      active = false
    }
  }, [notice])
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!text.trim() || busy) return
        wait(true)
        warn('')
        try {
          show(await api.ask(text))
          edit('')
        } catch (e) {
          warn(message(e))
        } finally {
          wait(false)
        }
      }}
    >
      <p className="muted">
        Спросите бота о картах, переводах или подписках. История доступна оператору демобанка. Не
        отправляйте пароли и личные данные.
      </p>
      <Messages messages={messages} />
      <label>
        Сообщение
        <input
          disabled={busy}
          placeholder="Как изменить лимит карты?"
          maxLength={600}
          value={text}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary full" disabled={busy || !text.trim()}>
        Отправить
      </button>
    </form>
  )
}

function Market({
  wallet,
  hidden,
  trade,
}: {
  wallet: Wallet
  hidden: boolean
  trade: (stock: Position) => void
}) {
  const { portfolio } = wallet
  const [day, pick] = useState(29)
  const values = profitBars(portfolio)
  const point = values[day]
  return (
    <>
      <div className="finance-box">
        Стоимость портфеля
        <strong>{hidden ? '••••' : money(portfolio.value)}</strong>
        <div>Прибыль за всё время · {hidden ? '••••' : money(portfolio.profit, true)}</div>
        {!hidden && (
          <>
            <div className="profit-chart" aria-label="Динамика прибыли за 30 дней">
              {values.map((p, i) => (
                <button
                  key={p.day}
                  aria-label={dayText(p.day) + ' · ' + money(p.profit, true)}
                  aria-pressed={day === i}
                  onMouseEnter={() => pick(i)}
                  onClick={() => pick(i)}
                  onFocus={() => pick(i)}
                >
                  <i
                    style={{
                      height: p.height,
                      top: p.loss ? 46 : 46 - p.height,
                      background: p.loss ? '#e78286' : undefined,
                    }}
                  />
                </button>
              ))}
            </div>
            <div className="bar-axis">
              <span>{dayText(point.day)}</span>
              <b>{money(point.profit, true)}</b>
            </div>
          </>
        )}
      </div>
      <p className="muted">
        Учебные акции · Цена меняется раз в день. График показывает накопленную прибыль за последние 30
        дней с учётом продаж.
      </p>
      {portfolio.positions.map((p) => (
        <button key={p.symbol} className="stock-row" onClick={() => trade(p)}>
          <span>
            <b>{p.name}</b>
            <small>
              {p.symbol} · {hidden ? '••••' : p.units + ' шт.'}
            </small>
          </span>
          <span>
            <b>{money(p.price)}</b>
            <small>{p.units && !hidden ? 'В портфеле ' + money(p.value) : 'Купить'} ›</small>
          </span>
        </button>
      ))}
    </>
  )
}

type Props = {
  wallet: Wallet
  hidden: boolean
  screen: ServiceScreen
  refresh: () => void
  done: () => void
}
export function Services({ wallet, hidden, screen, refresh, done }: Props) {
  const Icon = icons[screen]
  const [creating, create] = useState(screen === 'bill')
  const [monthly, repeat] = useState(screen === 'subscriptions')
  const [code, select] = useState<BillCode>('MOBILE')
  const [ref, fill] = useState('')
  const [value, edit] = useState('')
  const [stock, trade] = useState<Position>()
  const [sell, side] = useState(false)
  const [order, confirm] = useState<{ offer: Proposal; key: string }>()
  const [error, warn] = useState('')
  const [result, finish] = useState('')
  const [busy, wait] = useState(false)
  const account = wallet.accounts[0]
  function preview(build: () => Proposal) {
    warn('')
    try {
      confirm({ offer: build(), key: crypto.randomUUID() })
    } catch (e) {
      warn(message(e))
    }
  }
  async function submit() {
    if (!order || busy) return
    wait(true)
    warn('')
    try {
      const receipt = await api.product(order.offer.data, order.key)
      finish(receipt.id)
      refresh()
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  if (order && result)
    return (
      <div className="success">
        <i>
          <Check size={35} />
        </i>
        <h2>{order.offer.success}</h2>
        <p>{order.offer.detail}</p>
        {order.offer.receipt && <PdfButton id={result} accountId={account.account.id} />}
        <button className="primary full" onClick={done}>
          Готово
        </button>
      </div>
    )
  if (order)
    return (
      <>
        <Icon className="title-icon" />
        <h2>{order.offer.title}</h2>
        <p className="muted">{order.offer.detail}</p>
        {order.offer.amount && (
          <>
            <strong className="confirm-sum">{money(order.offer.amount)}</strong>
            <div className="field">
              {order.offer.data.action === 'SELL' ? 'Зачисление' : 'Списание'}
              <b>{account.account.name}</b>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary full" disabled={busy} onClick={submit}>
          Подтвердить
        </button>
        <button
          className="quiet full"
          disabled={busy}
          onClick={() => {
            confirm(undefined)
            warn('')
          }}
        >
          Назад
        </button>
      </>
    )
  return (
    <>
      <Icon className="title-icon" />
      <h2>{stock?.name ?? (creating && monthly ? 'Новая подписка' : serviceLabels[screen])}</h2>
      {screen === 'support' && <Support notice={wallet.notices[0]?.id} />}
      {screen === 'market' && !stock && (
        <Market
          wallet={wallet}
          hidden={hidden}
          trade={(p) => {
            trade(p)
            edit('1')
            side(false)
          }}
        />
      )}
      {stock && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            preview(() => stockOrder(stock, value, sell))
          }}
        >
          <p className="muted">
            {stock.symbol} · {money(stock.price)} за акцию · В портфеле {hidden ? '••••' : stock.units}{' '}
            шт.
          </p>
          <div className="tabs">
            {['Купить', 'Продать'].map((action, i) => (
              <button
                key={action}
                type="button"
                className={sell === !!i ? 'active' : ''}
                onClick={() => side(!!i)}
              >
                {action}
              </button>
            ))}
          </div>
          <label>
            Количество акций
            <input
              inputMode="numeric"
              maxLength={7}
              required
              value={value}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <button className="primary full">Продолжить</button>
          <button
            className="quiet full"
            type="button"
            onClick={() => {
              trade(undefined)
              warn('')
            }}
          >
            К портфелю
          </button>
        </form>
      )}
      {screen === 'subscriptions' && !creating && (
        <>
          <p className="muted">
            Спишем сумму раз в месяц с основного счёта. За день напомним об оплате.
          </p>
          {!wallet.subscriptions.length && <p>Пока нет подписок</p>}
          {wallet.subscriptions.map((b) => (
            <div key={b.id} className="finance-box">
              <h3>
                {billLabels[b.service]} · {hidden ? '••••' : money(b.amount)}
              </h3>
              <div>
                {hidden ? '••••' : b.reference} · {billStatus[b.status]}
              </div>
              {b.status === 'ACTIVE' && <small>Следующее списание · {dayText(b.nextDue)}</small>}
              <button
                className="secondary full"
                onClick={() => preview(() => editBill(b, b.status === 'ACTIVE' ? 'PAUSE' : 'RESUME'))}
              >
                {b.status === 'ACTIVE' ? 'Приостановить' : 'Возобновить'}
              </button>
              <button className="quiet full" onClick={() => preview(() => editBill(b, 'CANCEL'))}>
                Отменить подписку
              </button>
            </div>
          ))}
          <button className="primary full" onClick={() => create(true)}>
            Новая подписка
          </button>
        </>
      )}
      {creating && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            preview(() => billOrder(code, ref, value, monthly))
          }}
        >
          <p className="muted">Используйте вымышленные реквизиты. Все платежи виртуальные.</p>
          <label>
            Услуга
            <select value={code} onChange={(e) => select(e.target.value as BillCode)}>
              {Object.entries(billLabels).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {code === 'MOBILE' ? 'Телефон без знака +' : 'Лицевой счёт'}
            <input
              inputMode="numeric"
              autoComplete="off"
              maxLength={20}
              required
              value={ref}
              onChange={(e) => fill(e.target.value)}
            />
          </label>
          <label>
            Сумма, ₽
            <input
              inputMode="decimal"
              maxLength={10}
              required
              value={value}
              placeholder="0,00"
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {screen === 'bill' && (
            <div className="tabs">
              {['Один раз', 'Ежемесячно'].map((mode, i) => (
                <button
                  key={mode}
                  type="button"
                  className={monthly === !!i ? 'active' : ''}
                  onClick={() => repeat(!!i)}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
          <p className="muted">
            {monthly ? 'Первое списание через месяц. ' : ''}
            {account.account.name} · {hidden ? '••••' : money(account.balance)}
          </p>
          <button className="primary full">Продолжить</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
