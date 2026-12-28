'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import {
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
  Snowflake,
  X,
} from 'lucide-react'
import { ApiError, message, money, type Kind, type Operation, type Wallet } from '@veyra/api-client'
import { ActionForm, Auth, api } from './actions'
import { BankCard, Logo } from './card'
import { category, date, List, Spending } from './operations'

type Panel = 'profile' | 'auth' | 'accounts' | 'cards' | 'history' | 'receipt' | Kind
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
  const [hidden, hide] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [op, detail] = useState<Operation | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const {
    data: wallet,
    refetch,
    isError,
    isPending,
  } = useQuery({
    queryKey: ['wallet'],
    queryFn: currentWallet,
    retry: false,
    refetchInterval: (query) => (query.state.data ? 5000 : false),
  })
  function open(p: Panel | null) {
    setError('')
    setPanel(p)
  }
  const close = () => open(null)
  const refresh = () => {
    void refetch()
  }
  function changed() {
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
  const current = accounts[index]
  const other = accounts[1 - index]
  const guest = !customer.username
  const [major, minor] = money(current.balance).split(',')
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
  const action = panel === 'OWN' || panel === 'USER' || panel === 'PURCHASE' || panel === 'TOP_UP'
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
            <button className="profile" onClick={() => open('profile')} aria-label="Профиль">
              <span className="avatar">{customer.displayName[0].toUpperCase()}</span>
              <span>{customer.displayName}</span>
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {isError && (
          <p role="alert">
            Нет связи. Показаны последние доступные данные. <button onClick={refresh}>Обновить</button>
          </p>
        )}
        <section className="hero">
          <div className="balance">
            <button className="account-name" onClick={() => open('accounts')}>
              {current.account.name}
              <ChevronDown size={20} />
            </button>
            <div className="amount">
              <h1>
                {hidden ? (
                  '•••••• ₽'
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
                onClick={() => hide(!hidden)}
              >
                {hidden ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <div className="actions">
              <button className="primary" onClick={() => open('OWN')}>
                <ArrowUpRight />
                Перевести
              </button>
              <button className="secondary" onClick={() => open('TOP_UP')}>
                <Plus />
                Пополнить
              </button>
              <button className="secondary" onClick={() => open('PURCHASE')}>
                <CreditCard />
                Оплатить
              </button>
            </div>
          </div>
          <div className="carousel">
            <button className="arrow" aria-label="Предыдущая карта" onClick={() => show(1 - index)}>
              <ChevronLeft size={20} />
            </button>
            <BankCard details={current} hidden={hidden} index={index} onOpen={() => open('cards')} />
            <button className="arrow" aria-label="Следующая карта" onClick={() => show(1 - index)}>
              <ChevronRight size={20} />
            </button>
            <div className="dots">
              {accounts.map((a, i) => (
                <button
                  onClick={() => show(i)}
                  aria-label={a.account.name}
                  className={i === index ? 'active' : ''}
                  key={a.account.id}
                />
              ))}
            </div>
          </div>
        </section>
        <div className="grid">
          <section className="panel recent">
            <div className="panel-head">
              <h2>Последние операции</h2>
              <button className="all" onClick={() => open('history')}>
                Все операции
                <ChevronRight size={17} />
              </button>
            </div>
            <List items={current.operations} hidden={hidden} onOpen={receipt} />
          </section>
          <Spending items={current.operations} hidden={hidden} />
        </div>
        <footer>Veyra Bank · Демонстрационный режим · Все средства виртуальные</footer>
      </main>
      {panel && (
        <Modal key={panel} wide={panel === 'history'} close={close}>
          {action && (
            <ActionForm
              hidden={hidden}
              initial={panel}
              current={current}
              other={other}
              guest={guest}
              onDone={refresh}
              close={close}
              login={() => open('auth')}
            />
          )}
          {panel === 'history' && (
            <>
              <h2>История операций</h2>
              <p className="muted">{current.account.name} · до 20 последних операций</p>
              <List history items={current.operations} hidden={hidden} onOpen={receipt} />
            </>
          )}
          {panel === 'accounts' && (
            <>
              <h2>Мои счета</h2>
              {accounts.map((a, i) => (
                <button key={a.account.id} className="account-option" onClick={() => select(i)}>
                  <CreditCard />
                  <span>
                    {a.account.name}
                    <small>•••• {a.card.lastFour}</small>
                  </span>
                  <b>{hidden ? '••••' : money(a.balance)}</b>
                </button>
              ))}
            </>
          )}
          {panel === 'receipt' && op && (
            <>
              <Icon className="title-icon" />
              <h2>{op.description}</h2>
              <div className="confirm-sum">{hidden ? '••••' : money(op.amount, true)}</div>
              <div className="field">
                Статус<b className="positive">Выполнено</b>
              </div>
              <div className="field">
                Счёт<b>{current.account.name}</b>
              </div>
              <div className="field">
                Дата<b>{date(op.bookedAt, true)}</b>
              </div>
              <p className="muted">Демооперация · {op.id}</p>
              <button className="secondary full" onClick={() => open('history')}>
                К истории
              </button>
            </>
          )}
          {panel === 'cards' && (
            <>
              <h2>Мои карты</h2>
              <div className="tabs">
                {accounts.map((a, i) => (
                  <button
                    key={i}
                    className={i === index ? 'active' : ''}
                    onClick={() => {
                      show(i)
                      setError('')
                    }}
                  >
                    •••• {a.card.lastFour}
                  </button>
                ))}
              </div>
              <div className="field">
                Счёт<b>{current.account.name}</b>
              </div>
              <div className="field">
                Карта<b>{current.card.frozen ? 'Заморожена' : 'Активна'}</b>
              </div>
              <p className="muted">
                Заморозка отключает оплату покупок. Переводы со счёта остаются доступны.
              </p>
              <button
                disabled={busy}
                className="secondary full"
                onClick={() => run(() => api.freeze(current.account.id, !current.card.frozen))}
              >
                <Snowflake size={20} />
                {current.card.frozen ? 'Разморозить карту' : 'Заморозить карту'}
              </button>
            </>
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
