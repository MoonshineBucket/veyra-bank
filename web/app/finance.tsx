import { useState, useRef } from 'react'
import {
  ArrowRight,
  BadgePercent,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Landmark,
  WalletCards,
} from 'lucide-react'
import {
  activeRate,
  available,
  budgetInfo,
  dayText,
  debt,
  financeLabels,
  loanTerms,
  message,
  money,
  monthName,
  partnerOffers,
  points,
  positive,
  rewardStats,
  type FinanceScreen,
  type Loan,
  type Offer,
  type Product,
  type Wallet,
} from '@veyra/api-client'
import { api } from './actions'
import { category } from './operations'

const icons = {
  credit: Landmark,
  budgets: WalletCards,
  partners: BadgePercent,
  earnings: ChartNoAxesColumn,
}

export function FinanceLinks({ open }: { open: (screen: FinanceScreen) => void }) {
  return (
    <div className="finance-links">
      {(Object.keys(icons) as FinanceScreen[]).map((k) => {
        const Icon = icons[k]
        return (
          <button key={k} onClick={() => open(k)}>
            <Icon size={18} />
            {financeLabels[k]}
          </button>
        )
      })}
    </div>
  )
}

type Props = {
  screen: FinanceScreen
  wallet: Wallet
  hidden: boolean
  done: (id?: string) => Promise<void>
  refresh: () => void
}
function Meter({ percent }: { percent: number }) {
  return (
    <div
      className="meter"
      role="meter"
      aria-label="Использовано"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: percent + '%' }} data-limit={percent >= 100} />
    </div>
  )
}

function Earnings({ wallet, hidden }: Pick<Props, 'wallet' | 'hidden'>) {
  const [year, period] = useState(false)
  const [index, focus] = useState<number>()
  const { series, groups, total } = rewardStats(wallet, year)
  const peak = series.reduce(
    (best, row, i) => (Number(row.amount) > Number(series[best].amount) ? i : best),
    0,
  )
  const chosen = index != null && series[index] ? index : peak
  const fmt = (n: string) => (hidden ? '••••' : points(n, false))
  return (
    <>
      <div className="tabs">
        {['Месяц', '12 месяцев'].map((label, i) => (
          <button
            key={label}
            aria-pressed={year === !!i}
            className={year === !!i ? 'active' : ''}
            onClick={() => {
              period(!!i)
              focus(undefined)
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="finance-box">
        <small>Начислено · {year ? 'за 12 месяцев' : monthName(wallet.cashback)}</small>
        <strong>{fmt(total)}</strong>
        {!hidden && groups.length > 0 && (
          <>
            <div className="earning-bars">
              {series.map((row, i) => (
                <button
                  type="button"
                  aria-pressed={chosen === i}
                  key={row.label}
                  aria-label={row.label + ' · ' + fmt(row.amount)}
                  onClick={() => focus(i)}
                >
                  <span style={{ height: Math.max(row.height, 2) + '%' }} />
                </button>
              ))}
            </div>
            <div className="bar-axis">
              <small>{series[0].label}</small>
              <small>{series.at(-1)?.label}</small>
            </div>
            <div className="chart-caption" aria-live="polite">
              {series[chosen].label} · {fmt(series[chosen].amount)}
            </div>
          </>
        )}
      </div>
      {groups.length === 0 ? (
        <p className="muted">
          За этот период начислений пока нет. Оплатите покупку картой, чтобы увидеть первый результат.
        </p>
      ) : (
        <>
          <h3>По категориям</h3>
          {groups.map((g) => (
            <div className="breakdown" key={g.title}>
              <div>
                <span>{g.title}</span>
                <b>{fmt(g.amount)}</b>
              </div>
              {!hidden && <Meter percent={g.percent} />}
            </div>
          ))}
        </>
      )}
      <small>Учитываем начисления по всем картам, включая уже обменянные баллы. Даты по UTC.</small>
    </>
  )
}

function Schedule({ loan, hidden }: { loan: Loan; hidden: boolean }) {
  const fmt = (n: string) => (hidden ? '••••' : money(n))
  return (
    <details className="loan-schedule">
      <summary>График платежей · {loan.months} мес.</summary>
      {loan.schedule.map((p) => (
        <div key={p.number} className="field">
          <span>
            {p.number <= loan.paid ? '✓ ' : ''}
            {dayText(p.due)}
            <small>Проценты · {fmt(p.interest)}</small>
          </span>
          <b>
            {fmt(p.amount)}
            <small>Остаток · {fmt(p.remaining)}</small>
          </b>
        </div>
      ))}
    </details>
  )
}

export function Finance({ screen, wallet, hidden, done, refresh }: Props) {
  const program = wallet.cashback
  const card = wallet.accounts.find((a) => a.card.creditLimit)
  const [tab, select] = useState<'card' | 'loan'>('card')
  const [value, edit] = useState('')
  const [months, term] = useState(12)
  const [quote, calculate] = useState<Loan>()
  const [picked, pick] = useState<string>()
  const [pending, confirm] = useState<{ cmd: Product; label: string; key: string }>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const running = useRef(false)
  const [success, finish] = useState('')
  const fmt = (n: string) => (hidden ? '••••' : money(n))
  const offer = program.offers.find((o) => o.id === picked)
  const loan = wallet.loan ?? quote
  const credit = screen === 'credit'
  function ask(cmd: Product, label: string) {
    warn('')
    confirm({ cmd, label, key: crypto.randomUUID() })
  }
  async function run(task: () => Promise<void>) {
    if (running.current) return
    running.current = true
    wait(true)
    warn('')
    try {
      await task()
    } catch (e) {
      warn(message(e))
      refresh()
    } finally {
      wait(false)
      running.current = false
    }
  }
  function choose(o: Offer) {
    pick(o.id)
    edit(o.budget && !hidden ? o.budget.replace('.', ',') : '')
    warn('')
  }
  if (success)
    return (
      <div className="success">
        <i>
          <Check />
        </i>
        <h2>{success}</h2>
        <button className="primary full" onClick={() => done()}>
          Готово
        </button>
      </div>
    )
  if (screen === 'earnings')
    return (
      <>
        <h2>Динамика баллов</h2>
        <Earnings wallet={wallet} hidden={hidden} />
      </>
    )
  return (
    <>
      <h2>{credit ? 'Кредиты и карты' : financeLabels[screen]}</h2>
      {pending ? (
        <>
          <p className="muted">Подтверждение · демо</p>
          <div className="finance-box">
            <h3>{pending.label}</h3>
            <small>
              {pending.cmd.action === 'LOAN'
                ? 'Сумма поступит на основной счёт. Платежи по графику вносятся вручную.'
                : pending.cmd.action === 'CREDIT'
                  ? 'Лимит 50 000 ₽. Только покупки. 55 дней без процентов с первой покупки.'
                  : 'Спишем с основного счёта. Платёж появится в истории.'}
            </small>
          </div>
          <button
            className="primary full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const result = await api.product(pending.cmd, pending.key)
                if (pending.cmd.action === 'CREDIT') {
                  await done(result.id)
                  return
                }
                refresh()
                finish(pending.cmd.action === 'LOAN' ? 'Кредит зачислен' : 'Платёж внесён')
              })
            }
          >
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
      ) : credit ? (
        <>
          <div className="tabs">
            {(['card', 'loan'] as const).map((t, i) => (
              <button
                key={t}
                className={tab === t ? 'active' : ''}
                aria-pressed={tab === t}
                onClick={() => {
                  select(t)
                  edit('')
                  calculate(undefined)
                  warn('')
                }}
                disabled={busy}
              >
                {i ? 'Кредит' : 'Кредитная карта'}
              </button>
            ))}
          </div>
          {tab === 'card' ? (
            <>
              <div className="finance-box credit-line">
                <small>
                  {card
                    ? 'Доступно для покупок · •• ' + (hidden ? '••••' : card.card.lastFour)
                    : 'Кредитный лимит'}
                </small>
                <strong>{card ? fmt(available(card)) : '50 000 ₽'}</strong>
                {card && !hidden && (
                  <Meter
                    percent={Math.round((Number(debt(card)) / Number(card.card.creditLimit)) * 100)}
                  />
                )}
                {card && (
                  <div className="credit-info">
                    <span>Долг · {fmt(debt(card))}</span>
                    <span>Лимит · {fmt(card.card.creditLimit!)}</span>
                  </div>
                )}
              </div>
              <p className="muted">
                {card?.card.graceUntil
                  ? card.card.overdue
                    ? 'Срок истёк. Для новых покупок полностью погасите долг.'
                    : 'Беспроцентный период до ' +
                      new Date(card.card.graceUntil).toLocaleString('ru-RU') +
                      '. '
                  : '55 дней без процентов с первой покупки. '}
                Только для оплаты покупок. По окончании срока покупки приостанавливаются до полного
                погашения. В демо нет штрафов и процентов за просрочку.
              </p>
              {card ? (
                <>
                  {Number(debt(card)) > 0 && (
                    <>
                      <label>
                        Погасить с основного счёта, ₽
                        <input
                          inputMode="decimal"
                          value={value}
                          onChange={(e) => edit(e.target.value)}
                          placeholder="Сумма взноса"
                        />
                      </label>
                      <button className="all" onClick={() => edit(debt(card).replace('.', ','))}>
                        Весь долг
                      </button>
                      <button
                        className="primary full"
                        onClick={() =>
                          run(async () => {
                            const amount = positive(value)
                            ask(
                              { action: 'PAY_CARD', planId: card.account.id, amount },
                              'Внести ' + money(amount) + ' на карту',
                            )
                          })
                        }
                      >
                        Внести платёж
                      </button>
                    </>
                  )}
                  <button className="secondary full" onClick={() => done(card.account.id)}>
                    Перейти к карте <ArrowRight size={17} />
                  </button>
                </>
              ) : (
                <button
                  className="primary full"
                  onClick={() => ask({ action: 'CREDIT' }, 'Выпустить кредитную карту')}
                >
                  Выпустить кредитную карту
                </button>
              )}
            </>
          ) : (
            <>
              {!wallet.loan && (
                <>
                  <label>
                    Сумма кредита, ₽
                    <input
                      inputMode="decimal"
                      value={value}
                      disabled={busy}
                      placeholder="От 1 000 до 500 000"
                      onChange={(e) => {
                        edit(e.target.value)
                        calculate(undefined)
                      }}
                    />
                  </label>
                  <div className="loan-terms">
                    {loanTerms.map((n) => (
                      <button
                        key={n}
                        disabled={busy}
                        aria-pressed={months === n}
                        onClick={() => {
                          term(n)
                          calculate(undefined)
                        }}
                      >
                        {n} мес.
                      </button>
                    ))}
                  </div>
                  {!quote && (
                    <>
                      <p className="muted">
                        18% годовых. Равные ежемесячные платежи с корректировкой последнего до копеек.
                      </p>
                      <button
                        className="primary full"
                        disabled={busy}
                        onClick={() => run(async () => calculate(await api.quote(value, months)))}
                      >
                        Рассчитать платёж
                      </button>
                    </>
                  )}
                </>
              )}
              {loan && (
                <>
                  <div className="finance-box">
                    <small>
                      {wallet.loan
                        ? 'Ближайший платёж · ' + dayText(loan.schedule[loan.paid].due)
                        : 'Ежемесячный платёж'}
                    </small>
                    <strong>{fmt(loan.schedule[loan.paid].amount)}</strong>
                    <small>
                      {fmt(loan.principal)} · {loan.annualRate}% годовых · {loan.months} мес.
                    </small>
                    {wallet.loan && (
                      <>
                        <Meter percent={(loan.paid / loan.months) * 100} />
                        <small>
                          Погашено платежей · {loan.paid} из {loan.months}
                        </small>
                      </>
                    )}
                  </div>
                  <div className="field">
                    Всего к возврату<b>{fmt(loan.total)}</b>
                  </div>
                  <div className="field">
                    Переплата<b>{fmt(loan.interest)}</b>
                  </div>
                  <Schedule loan={loan} hidden={hidden} />
                  <small>
                    Платежи вносятся вручную. Можно внести следующий платёж заранее по рассчитанному
                    графику.
                  </small>
                  {wallet.loan ? (
                    <button
                      className="primary full"
                      onClick={() =>
                        ask(
                          { action: 'PAY_LOAN', planId: loan.id!, installment: loan.paid + 1 },
                          'Платёж №' + (loan.paid + 1) + ' · ' + money(loan.schedule[loan.paid].amount),
                        )
                      }
                    >
                      Внести следующий платёж
                    </button>
                  ) : (
                    <button
                      className="primary full"
                      onClick={() =>
                        ask(
                          { action: 'LOAN', amount: loan.principal, months: loan.months },
                          money(loan.principal) + ' на ' + loan.months + ' мес. · 18% годовых',
                        )
                      }
                    >
                      Оформить кредит
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </>
      ) : screen === 'budgets' ? (
        <>
          <p className="muted">
            Лимиты на {monthName(program)} для всех карт. Сверх бюджета оплата не пройдёт. Валютные
            покупки считаются в рублях, «Демо-магазин» входит в «Покупки».
          </p>
          {offer ? (
            <>
              <button
                className="all"
                onClick={() => {
                  pick(undefined)
                  warn('')
                }}
              >
                ← Все категории
              </button>
              <div className="finance-box">
                <small>{offer.title} · уже потрачено</small>
                <strong>{fmt(offer.spent)}</strong>
              </div>
              <label>
                Бюджет на месяц, ₽
                <input
                  value={value}
                  inputMode="decimal"
                  placeholder="До 1 000 000"
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
              <button
                className="primary full"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.budget(program.month, offer.id, positive(value))
                    refresh()
                    pick(undefined)
                  })
                }
              >
                Сохранить бюджет
              </button>
              {offer.budget && (
                <button
                  className="secondary full"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api.budget(program.month, offer.id, null)
                      refresh()
                      pick(undefined)
                    })
                  }
                >
                  Снять ограничение
                </button>
              )}
            </>
          ) : (
            program.offers.map((o) => {
              const [Icon, , color] = category(o.merchant)
              const b = budgetInfo(o)
              return (
                <button key={o.id} className="budget-row" onClick={() => choose(o)}>
                  <Icon size={22} color={color} />
                  <span>
                    <b>{o.title}</b>
                    <small>
                      {fmt(o.spent)} {o.budget ? 'из ' + fmt(o.budget) : '· без лимита'}
                    </small>
                    {o.budget && !hidden && <Meter percent={b.percent} />}
                  </span>
                  <b>{o.budget ? 'Осталось ' + fmt(b.left) : 'Задать'}</b>
                  <ChevronRight size={16} />
                </button>
              )
            })
          )}
        </>
      ) : (
        <>
          <p className="muted">
            {program.partner
              ? 'Акция действует до конца месяца.'
              : 'Три предложения по вашим расходам за месяц. Подключите одно до конца месяца без возможности замены.'}{' '}
            При покупке у партнёра добавим {program.boost} п. п. к ставке кешбэка. Период ·{' '}
            {monthName(program)}.
          </p>
          {partnerOffers(program).map((o) => {
            const [Icon, , color] = category(o.merchant)
            const rate = activeRate(program, o.id)
            return (
              <div key={o.id} className="partner-row">
                <Icon color={color} />
                <span>
                  <b>{o.merchant}</b>
                  <small>
                    {o.title} · потрачено {fmt(o.spent)}
                  </small>
                </span>
                <b>{program.partner ? rate + '%' : rate + '% → ' + (rate + program.boost) + '%'}</b>
                {program.partner ? (
                  <span className="positive">Подключено</span>
                ) : (
                  <button
                    className="secondary"
                    disabled={busy}
                    aria-label={'Выбрать ' + o.merchant}
                    onClick={() => pick(o.id)}
                  >
                    Выбрать
                  </button>
                )}
              </div>
            )
          })}
          {offer && !program.partner && (
            <button
              className="primary full"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api.partner(program.month, offer.id)
                  refresh()
                  pick(undefined)
                })
              }
            >
              Подключить · {offer.merchant}
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
