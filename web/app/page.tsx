'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Family, PurchaseTools, Credentials } from './controls'
import { History, HomeEditor, Months } from './explore'
import { shortcuts, blankHistory, type HistoryFilter, type Shortcut } from '@veyra/api-client'
import { Phone as PhoneIcon, ReceiptText, SlidersHorizontal } from 'lucide-react'
import { Admin } from './admin'
import { Services, ServiceLinks } from './services'
import type { ServiceScreen } from '@veyra/api-client'
import { Phone } from './phone'
import { PdfButton } from './pdf'
import { QR, Calendar } from './payments'
import { Finance, FinanceLinks } from './finance'
import { available, debt, type FinanceScreen, points, type PayCode } from '@veyra/api-client'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  UsersRound,
  Landmark,
  QrCode,
  CalendarDays,
  Sun,
  Moon,
  Bell,
  Bookmark,
  Settings2,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  CreditCard,
  Eye,
  EyeOff,
  LogOut,
  Plus,
  Gift,
  PiggyBank,
  ArrowLeftRight,
  X,
} from 'lucide-react'
import { ManageCard, Issue, Rewards, Savings } from './products'
import {
  avatarColors,
  initial,
  type Template,
  type Period,
  symbols,
  palettes,
  watchWallet,
  adjacent,
  ApiError,
  message,
  money,
  type Kind,
  type Operation,
  type Wallet,
} from '@veyra/api-client'
import { ActionForm, Auth, api } from './actions'
import { BankCard, Logo } from './card'
import { Inbox, Preferences, Templates } from './personal'
import { category, date, List, Spending, Analytics } from './operations'

const actionIcons = {
  OWN: ArrowUpRight,
  TOP_UP: Plus,
  PURCHASE: CreditCard,
  phone: PhoneIcon,
  bill: ReceiptText,
  EXCHANGE: ArrowLeftRight,
  templates: Bookmark,
  qr: QrCode,
}
type Panel =
  | 'layout'
  | ServiceScreen
  | 'admin'
  | FinanceScreen
  | 'phone'
  | 'phoneSettings'
  | 'qr'
  | 'schedules'
  | 'preferences'
  | 'inbox'
  | 'templates'
  | 'analytics'
  | 'profile'
  | 'auth'
  | 'accounts'
  | 'credentials'
  | 'family'
  | 'cards'
  | 'history'
  | 'receipt'
  | 'issue'
  | 'savings'
  | 'rewards'
  | Kind
function Modal({ children, close, wide }: { children: ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal-inside">
        <button className="close" aria-label="Закрыть" onClick={close}>
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  )
}

async function currentWallet(): Promise<Wallet | null> {
  try {
    return await api.wallet()
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e
    if (localStorage.getItem('veyra-visited')) return null
    await api.session('demo')
    localStorage.setItem('veyra-visited', '1')
    return api.wallet()
  }
}

function Dashboard() {
  const cache = useQueryClient()
  const [index, show] = useState(0)
  const [privacy, override] = useState<{ owner: string; hidden: boolean }>()
  const [template, preset] = useState<Template>()
  const [creating, create] = useState(false)
  const [payCode, scan] = useState<PayCode>()
  const [planMode, plan] = useState(false)
  const [light, setLight] = useState(false)
  useEffect(() => {
    setLight(localStorage.getItem('veyra-theme') === 'light')
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
  }, [light])
  const [filter, filterBy] = useState<HistoryFilter>(blankHistory)
  const [monthly, months] = useState(false)
  const [period, choosePeriod] = useState<Period>(7)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [op, detail] = useState<Operation | null>(null)
  const [error, setError] = useState('')

  const {
    data: wallet,
    refetch,
    isError,
    isPending,
  } = useQuery({
    queryKey: ['wallet'],
    queryFn: currentWallet,
    retry: false,
    refetchInterval: (query) => (query.state.data ? 60000 : false),
  })
  const [busy, setBusy] = useState(false)
  const owner = wallet?.customer.id
  useEffect(() => {
    if (!owner) return
    return watchWallet(api, location.origin, () => {
      void refetch()
    })
  }, [owner, refetch])
  useEffect(() => {
    if (!owner) return
    if (new URLSearchParams(location.search).has('inbox')) {
      setPanel('inbox')
      window.history.replaceState(null, '', location.pathname)
    }
    function clicked(e: MessageEvent) {
      if (e.data === 'veyra.inbox') {
        setPanel('inbox')
        void refetch()
      }
    }
    navigator.serviceWorker?.addEventListener('message', clicked)
    return () => navigator.serviceWorker?.removeEventListener('message', clicked)
  }, [owner, refetch])
  function open(p: Panel | null) {
    if ((p === 'OWN' || p === 'USER' || p === 'EXCHANGE') && wallet?.accounts[index]?.card.creditLimit)
      show(0)
    if (p !== 'history' && p !== 'receipt') filterBy(blankHistory)
    if (p !== 'analytics') months(false)
    scan(undefined)
    plan(false)
    preset(undefined)
    create(false)
    setError('')
    setPanel(p)
  }
  const close = () => open(null)
  const refresh = () => {
    void refetch()
  }
  function changed() {
    override(undefined)
    show(0)
    close()
    void cache.resetQueries({ queryKey: ['wallet'] })
  }
  if (!wallet)
    return (
      <main className="splash">
        <Logo />
        {isPending ? (
          <span className="loader" aria-label="Загрузка" />
        ) : isError ? (
          <div role="alert">
            Нет связи с банком
            <button className="secondary full" onClick={refresh}>
              Повторить
            </button>
          </div>
        ) : (
          <section className="panel">
            <Auth onDone={changed} />
          </section>
        )}
      </main>
    )

  const { customer, accounts } = wallet
  const hidden = privacy?.owner === customer.id ? privacy.hidden : customer.privateMode
  const unread = wallet.notices.filter((n) => !n.seen).length
  const current = accounts[index] ?? accounts[0]
  const currency = current.account.currency
  const move = (step: number) => show((i) => adjacent(i, step, accounts.length))
  const guest = !customer.username
  const credit = current.card.creditLimit != null
  const [major, minor] = money(available(current), false, currency).split(',')
  const select = (next: number) => {
    show(next)
    close()
  }
  function receipt(item: Operation) {
    detail(item)
    open('receipt')
  }
  async function run(task: () => Promise<void>, logout = false) {
    setBusy(true)
    setError('')
    try {
      await task()
      if (logout) {
        await cache.cancelQueries({ queryKey: ['wallet'] })
        cache.setQueryData(['wallet'], null)
        show(0)
        close()
      } else await refetch()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const base = {
    wallet,
    hidden,
    done: async (id?: string) => {
      const result = await refetch()
      if (id) show(Math.max(0, result.data?.accounts.findIndex((a) => a.account.id === id) ?? 0))
      close()
    },
  }
  function quick(key: Shortcut, style: string) {
    const Glyph = actionIcons[key]
    return (
      <button key={key} className={style} onClick={() => open(key === 'phone' && guest ? 'auth' : key)}>
        <Glyph size={18} />
        {shortcuts[key]}
      </button>
    )
  }
  const action =
    panel === 'EXCHANGE' ||
    panel === 'OWN' ||
    panel === 'USER' ||
    panel === 'PURCHASE' ||
    panel === 'TOP_UP'
  const Icon = op ? category(op.description)[0] : ArrowDownLeft
  return (
    <>
      <header>
        <div className="shell bar">
          <Logo />
          <nav aria-label="Навигация">
            <button
              className={!panel ? 'selected' : ''}
              onClick={() => {
                close()
                scrollTo({ top: 0, behavior: 'smooth' })
              }}
            >
              Обзор
            </button>
            <button onClick={() => open('OWN')}>Переводы</button>
            <button onClick={() => open('cards')}>Карты</button>
            <button onClick={() => open('history')}>История</button>
          </nav>
          <div className="user">
            <span className="badge">
              <i />
              Демо
            </span>
            <button className="icon-btn bell" aria-label="Уведомления" onClick={() => open('inbox')}>
              <Bell size={20} />
              {unread > 0 && <b>{unread}</b>}
            </button>
            <button className="profile" onClick={() => open('profile')} aria-label="Профиль">
              <span className="avatar" style={{ background: avatarColors[customer.avatar] }}>
                {initial(customer.displayName)}
              </span>
              <span>{customer.displayName}</span>
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {(customer.paymentsPaused || current.card.bankHold) && (
          <p role="alert">
            {customer.paymentsPaused
              ? 'Банк приостановил операции.'
              : 'Банк заблокировал покупки по этой карте.'}{' '}
            <button className="all" onClick={() => open('support')}>
              Написать в поддержку
            </button>
          </p>
        )}
        {isError && (
          <p role="alert">
            Нет связи. Показаны последние доступные данные. <button onClick={refresh}>Обновить</button>
          </p>
        )}
        <section className="hero">
          <div className="balance">
            <button className="account-name" onClick={() => open('accounts')}>
              {current.account.name}
              {credit && ' · доступно'}
              <ChevronDown size={20} />
            </button>
            <div className="amount" aria-live="polite">
              <h1>
                {hidden ? (
                  '•••••• ' + symbols[currency]
                ) : (
                  <>
                    {major}
                    <span>,{minor}</span>
                  </>
                )}
              </h1>
              <button
                className="eye"
                aria-label={hidden ? 'Показать суммы' : 'Скрыть суммы'}
                onClick={() => override({ owner: customer.id, hidden: !hidden })}
              >
                {hidden ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <div className="actions">
              {credit ? (
                <>
                  <button className="primary" onClick={() => open('credit')}>
                    <Landmark />
                    Долг и платежи
                  </button>
                  {quick('PURCHASE', 'secondary')}
                </>
              ) : (
                wallet.home.actions.map((key, i) => quick(key, i === 0 ? 'primary' : 'secondary'))
              )}
            </div>
            {credit ? (
              <button className="credit-summary" onClick={() => open('credit')}>
                Долг · {hidden ? '••••' : money(debt(current))}{' '}
                {current.card.overdue
                  ? ' · Срок истёк'
                  : current.card.graceUntil
                    ? ' · До ' + new Date(current.card.graceUntil).toLocaleDateString('ru-RU')
                    : ' · 55 дней без %'}
              </button>
            ) : (
              <div className="utilities">
                {(['OWN', 'TOP_UP', 'PURCHASE'] as Shortcut[])
                  .filter((k) => !wallet.home.actions.includes(k))
                  .map((k) => quick(k, ''))}
                <button onClick={() => open('qr')}>
                  <QrCode size={17} />
                  Оплата по QR
                </button>
                <button onClick={() => open('schedules')}>
                  <CalendarDays size={17} />
                  По расписанию
                </button>
                <button onClick={() => open('family')}>
                  <UsersRound size={17} />
                  Общий счёт{wallet.family.invites.length > 0 && ' •'}
                </button>
                <button
                  aria-label="Настроить главную"
                  title="Настроить главную"
                  onClick={() => open('layout')}
                >
                  <SlidersHorizontal size={17} />
                </button>
              </div>
            )}
          </div>
          <div className="carousel">
            <button className="arrow" aria-label="Предыдущая карта" onClick={() => move(-1)}>
              <ChevronLeft size={20} />
            </button>
            <BankCard
              onMove={move}
              details={current}
              hidden={hidden}
              index={palettes.indexOf(current.card.design)}
              onOpen={() => open('cards')}
            />
            <button className="arrow" aria-label="Следующая карта" onClick={() => move(1)}>
              <ChevronRight size={20} />
            </button>
            <div className="dots">
              {accounts.map((a, i) => (
                <button
                  onClick={() => show(i)}
                  aria-label={'Выбрать ' + a.account.name}
                  aria-pressed={i === index}
                  className={i === index ? 'active' : ''}
                  key={a.account.id}
                />
              ))}
            </div>
          </div>
        </section>
        <div className="shortcuts">
          <button onClick={() => open('EXCHANGE')}>
            <ArrowLeftRight />
            <span>
              Обмен валют
              <small>
                USD · {wallet.rates.USD} ₽ &nbsp; EUR · {wallet.rates.EUR} ₽
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => open('savings')}>
            <PiggyBank />
            <span>
              Сбережения
              <small>
                {wallet.plans.length ? 'Активных планов · ' + wallet.plans.length : 'Цели и вклады'}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => open('templates')}>
            <Bookmark />
            <span>
              Шаблоны
              <small>
                {wallet.templates.length ? 'Сохранено · ' + wallet.templates.length : 'Быстрые переводы'}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => open('rewards')}>
            <Gift />
            <span>
              Кешбэк
              <small>
                {hidden ? '••••' : points(wallet.rewards, false)} · до{' '}
                {Math.max(
                  ...wallet.cashback.offers.map(
                    (o) => o.rate + (o.id === wallet.cashback.partner ? wallet.cashback.boost : 0),
                  ),
                )}
                %
              </small>
            </span>
            <ChevronRight />
          </button>
        </div>
        <FinanceLinks open={open} />
        <ServiceLinks open={open} />
        <div
          className={
            'grid ' +
            (wallet.home.widgets.length === 1
              ? 'solo'
              : wallet.home.widgets[0] === 'spending'
                ? 'reverse'
                : '')
          }
        >
          {wallet.home.widgets.map((widget) =>
            widget === 'recent' ? (
              <section key={widget} className="panel recent">
                <div className="panel-head">
                  <h2>Последние операции</h2>
                  <button className="all" onClick={() => open('history')}>
                    Все операции
                    <ChevronRight size={17} />
                  </button>
                </div>
                <List currency={currency} items={current.operations} hidden={hidden} onOpen={receipt} />
              </section>
            ) : (
              <Spending
                key={widget}
                currency={currency}
                items={current.expenses}
                days={period}
                setDays={choosePeriod}
                hidden={hidden}
                open={() => open('analytics')}
              />
            ),
          )}
        </div>
        <footer>Veyra Bank · Демонстрационный режим · Все средства виртуальные</footer>
      </main>
      {panel && (
        <Modal
          key={panel}
          wide={
            ['credit', 'budgets', 'partners', 'earnings', 'admin', 'market', 'support'].includes(
              panel,
            ) ||
            panel === 'rewards' ||
            panel === 'family' ||
            panel === 'history' ||
            panel === 'analytics'
          }
          close={close}
        >
          {(panel === 'credit' ||
            panel === 'budgets' ||
            panel === 'partners' ||
            panel === 'earnings') && <Finance screen={panel} {...base} refresh={refresh} />}
          {panel === 'family' && (
            <Family
              wallet={wallet}
              hidden={hidden}
              login={() => open('auth')}
              refresh={() => refetch()}
            />
          )}
          {panel === 'layout' && <HomeEditor initial={wallet.home} done={base.done} />}
          {panel === 'credentials' && <Credentials current={current} refresh={refresh} />}
          {panel === 'admin' && customer.admin && <Admin />}
          {(panel === 'bill' ||
            panel === 'market' ||
            panel === 'subscriptions' ||
            panel === 'support') && <Services screen={panel} {...base} refresh={refresh} />}
          {action && (
            <ActionForm
              phone={() => open(guest ? 'auth' : 'phone')}
              program={wallet.cashback}
              payCode={payCode}
              planMode={planMode}
              template={template}
              creating={creating}
              templates={() => open('templates')}
              hidden={hidden}
              initial={panel}
              current={current}
              accounts={accounts}
              rates={wallet.rates}
              guest={guest}
              onDone={refresh}
              close={close}
              login={() => open('auth')}
            />
          )}
          {(panel === 'phone' || panel === 'phoneSettings') && (
            <Phone
              settings={panel === 'phoneSettings'}
              current={customer.phone}
              done={base.done}
              pay={(recipient) => {
                if (currency !== 'RUB' || credit) show(0)
                open('USER')
                scan({ username: recipient.username, recipient })
              }}
            />
          )}
          {panel === 'qr' && (
            <QR
              username={customer.username}
              login={() => open('auth')}
              pay={(code) => {
                if (currency !== 'RUB' || credit) show(0)
                open('USER')
                scan(code)
              }}
            />
          )}
          {panel === 'schedules' && (
            <Calendar
              wallet={wallet}
              hidden={hidden}
              refresh={refresh}
              create={() => {
                if (currency !== 'RUB' || credit) show(0)
                open('OWN')
                plan(true)
              }}
            />
          )}
          {panel === 'preferences' && (
            <Preferences
              wallet={wallet}
              saved={() => {
                override(undefined)
                refresh()
                close()
              }}
            />
          )}
          {panel === 'inbox' && <Inbox wallet={wallet} hidden={hidden} refresh={refresh} />}
          {panel === 'analytics' && (
            <>
              <div className="tabs report-mode">
                <button className={monthly ? '' : 'active'} onClick={() => months(false)}>
                  По дням
                </button>
                <button className={monthly ? 'active' : ''} onClick={() => months(true)}>
                  По месяцам
                </button>
              </div>
              {monthly ? (
                <Months current={current} hidden={hidden} />
              ) : (
                <Analytics current={current} hidden={hidden} days={period} setDays={choosePeriod} />
              )}
            </>
          )}
          {panel === 'templates' && (
            <Templates
              wallet={wallet}
              hidden={hidden}
              refresh={refresh}
              create={() => {
                open('OWN')
                create(true)
              }}
              use={(t) => {
                open(t.kind)
                show(accounts.findIndex((a) => a.account.id === t.accountId))
                preset(t)
              }}
            />
          )}
          {panel === 'history' && (
            <History current={current} hidden={hidden} filter={filter} set={filterBy} onOpen={receipt} />
          )}
          {panel === 'accounts' && (
            <>
              <h2>Мои счета</h2>
              {accounts.map((a, i) => (
                <button key={a.account.id} className="account-option" onClick={() => select(i)}>
                  <CreditCard />
                  <span>
                    {a.account.name}
                    <small>
                      •••• {a.card.lastFour} · {a.account.currency}
                    </small>
                  </span>
                  <b>{hidden ? '••••' : money(available(a), false, a.account.currency)}</b>
                </button>
              ))}
            </>
          )}
          {panel === 'receipt' && op && (
            <>
              <Icon className="title-icon" />
              <h2>{op.description}</h2>
              <div className="confirm-sum">{hidden ? '••••' : money(op.amount, true, currency)}</div>
              <div className="field">
                Статус<b className="positive">Выполнено</b>
              </div>
              <div className="field">
                Счёт<b>{current.account.name}</b>
              </div>
              <div className="field">
                Дата<b>{date(op.bookedAt, true)}</b>
              </div>
              {op.cashback != null && (
                <div className="reward-line">
                  Кешбэк · {op.rate}%<b>{hidden ? '••••' : points(op.cashback)}</b>
                </div>
              )}
              <p className="muted">Демооперация · {op.id}</p>
              <PdfButton accountId={current.account.id} id={op.id} />
              <PurchaseTools op={op} current={current} wallet={wallet} refresh={() => refetch()} />
              <button className="secondary full" onClick={() => open('history')}>
                К истории
              </button>
            </>
          )}
          {panel === 'cards' && (
            <ManageCard
              key={current.account.id}
              {...base}
              current={current}
              select={show}
              credentials={() => open('credentials')}
              issue={() => open('issue')}
              refresh={() => refetch()}
            />
          )}
          {panel === 'issue' && <Issue {...base} />}
          {panel === 'savings' && <Savings {...base} />}
          {panel === 'rewards' && (
            <Rewards
              refresh={refresh}
              key={
                wallet.cashback.month +
                wallet.cashback.offers
                  .filter((o) => o.selected)
                  .map((o) => o.id)
                  .join()
              }
              {...base}
            />
          )}
          {panel === 'profile' && (
            <>
              <CircleUserRound className="title-icon" />
              <h2>{guest ? 'Гостевой профиль' : '@' + customer.username}</h2>
              <p className="muted">
                {guest
                  ? 'У вас отдельные демосчета. После выхода гостевой профиль станет недоступен.'
                  : 'Войдите под тем же логином на другом устройстве для доступа к этим счетам.'}
              </p>
              {guest && (
                <button className="primary full" onClick={() => open('auth')}>
                  Войти или зарегистрироваться
                </button>
              )}
              <button className="secondary full" onClick={() => open('family')}>
                Общий счёт
              </button>
              {customer.admin && (
                <button className="secondary full" onClick={() => open('admin')}>
                  Панель оператора
                </button>
              )}
              {!guest && (
                <button className="secondary full" onClick={() => open('phoneSettings')}>
                  Номер для переводов
                </button>
              )}
              <button className="secondary full" onClick={() => open('layout')}>
                <SlidersHorizontal size={18} />
                Настроить главную
              </button>
              <button className="secondary full" onClick={() => open('analytics')}>
                Аналитика расходов
              </button>
              <button className="secondary full" onClick={() => open('preferences')}>
                <Settings2 size={18} />
                Настройки профиля
              </button>
              <button
                className="secondary full"
                onClick={() => {
                  localStorage.setItem('veyra-theme', light ? 'dark' : 'light')
                  setLight(!light)
                }}
              >
                {light ? <Moon size={18} /> : <Sun size={18} />}
                {light ? 'Тёмная тема' : 'Светлая тема'}
              </button>
              <button disabled={busy} className="secondary full" onClick={() => run(api.logout, true)}>
                <LogOut size={18} />
                Выйти
              </button>
            </>
          )}
          {panel === 'auth' && <Auth guest onDone={changed} />}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
    </>
  )
}

export default function Home() {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>
  )
}
