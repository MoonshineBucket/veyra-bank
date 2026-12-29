import qrcode from 'qrcode-generator'
export type Offer = {
  id: string
  title: string
  merchant: string
  rate: number
  selected: boolean
  spent: string
  budget: string | null
}
export type Program = {
  month: string
  base: number
  maximum: number
  offers: Offer[]
  partners: string[]
  partner: string | null
  boost: number
}
export type Payment = {
  number: number
  due: string
  amount: string
  interest: string
  remaining: string
}
export type Loan = {
  id: string | null
  principal: string
  months: number
  annualRate: number
  paid: number
  total: string
  interest: string
  schedule: Payment[]
}
export type FinanceScreen = 'credit' | 'budgets' | 'partners' | 'earnings'
export const financeLabels = {
  credit: 'Кредиты',
  budgets: 'Бюджеты',
  partners: 'Предложения',
  earnings: 'Динамика баллов',
} as const
export const loanTerms = [3, 6, 12, 24]
export const dayText = (date: string) =>
  new Date(date).toLocaleDateString('ru-RU', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
export type Receipt = { id: string; cashback: string | null; rate: number | null }
export const frequencies = { ONCE: 'Один раз', WEEKLY: 'Еженедельно', MONTHLY: 'Ежемесячно' } as const
export type Frequency = keyof typeof frequencies
export type Schedule = {
  id: string
  accountId: string
  destinationId?: string
  username?: string
  amount: string
  frequency: Frequency
  firstDue: string
  nextDue: string
  status: 'ACTIVE' | 'FAILED' | 'DONE'
  failure?: string
}
export type PayCode = { username: string; amount?: string }
export type Operation = {
  cashback: string | null
  rate: number | null
  id: string
  bookedAt: string
  amount: string
  description: string
}
export const symbols = { RUB: '₽', USD: '$', EUR: '€' } as const
export type Currency = keyof typeof symbols
export const currencies = Object.keys(symbols) as Currency[]
export const designs = { IRIS: 'Ирис', LAGOON: 'Лагуна', COBALT: 'Кобальт', SUNSET: 'Закат' } as const
export type Design = keyof typeof designs
export const palettes = Object.keys(designs) as Design[]
export type Plan = {
  id: string
  title: string
  target: string
  balance: string
  maturity: string | null
  interest: string
  matured: boolean
}
export type Product =
  | { action: 'ISSUE'; currency: Currency; design: Design }
  | { action: 'GOAL'; title: string; amount: string }
  | { action: 'DEPOSIT'; amount: string }
  | { action: 'SAVE'; planId: string; amount: string }
  | { action: 'CLOSE'; planId: string }
  | { action: 'REDEEM' }
  | { action: 'CREDIT' }
  | { action: 'PAY_CARD'; planId: string; amount: string }
  | { action: 'LOAN'; amount: string; months: number }
  | { action: 'PAY_LOAN'; planId: string; installment: number }
export type Details = {
  account: { id: string; name: string; currency: Currency }
  card: {
    id: string
    accountId: string
    lastFour: string
    frozen: boolean
    design: Design
    dailyLimit: string | null
    creditLimit: string | null
    graceUntil: string | null
    overdue: boolean
  }
  balance: string
  spentToday: string
  operations: Operation[]
  expenses: Expense[]
}
export type Expense = { age: number; category: string; amount: string; purchases: number }
export type Personal = { displayName: string; avatar: Design; privateMode: boolean }
export type Notice = {
  id: string
  title: string
  amount: string | null
  currency: Currency | null
  createdAt: string
  seen: boolean
}
export type Template = Omit<Order, 'kind'> & {
  kind: 'OWN' | 'EXCHANGE' | 'USER'
  id: string
  title: string
}
export type Wallet = {
  loan: Loan | null
  rewardsHistory: { day: string; merchant: string; points: string }[]
  cashback: Program
  schedules: Schedule[]
  templates: Template[]
  notices: Notice[]
  push: { enabled: boolean; publicKey: string }
  demo: true
  customer: Personal & { id: string; username: string | null }
  accounts: Details[]
  rates: Record<Currency, number>
  plans: Plan[]
  rewards: string
}
export type Mode = 'demo' | 'register' | 'login'
export type Kind = 'EXCHANGE' | 'OWN' | 'USER' | 'TOP_UP' | 'PURCHASE'
export type Order = {
  category?: string
  expectedRate?: number
  kind: Kind
  accountId: string
  amount: string
  destinationId?: string
  username?: string
}
export const titles: Record<Kind, string> = {
  EXCHANGE: 'Обмен валют',
  OWN: 'Между своими счетами',
  USER: 'Клиенту Veyra',
  TOP_UP: 'Пополнение',
  PURCHASE: 'Оплата по карте',
}

const errors: Record<string, string> = {
  budget_exceeded: 'Покупка превышает бюджет категории. Измените сумму или бюджет.',
  credit_active: 'У вас уже есть кредитная карта',
  credit_only: 'Кредитная карта предназначена только для покупок',
  grace_expired: 'Льготный период закончился. Сначала погасите долг.',
  credit_limit: 'Не хватает доступного кредитного лимита',
  overpayment: 'Взнос превышает текущий долг',
  loan_active: 'Сначала погасите действующий кредит',
  loan_terms: 'Укажите сумму от 1 000 до 500 000 ₽ и выберите срок',
  loan_changed: 'График изменился. Обновите данные и проверьте следующий платёж.',
  partner_changed: 'Набор акций изменился. Проверьте доступные предложения.',
  cashback_changed: 'Ставка изменилась. Проверьте кешбэк и подтвердите заново.',
  invalid_date: 'Выберите будущее время в пределах двух лет',
  schedule_limit: 'Можно запланировать до 20 переводов',
  schedule_closed: 'Этот перевод уже завершён или отменён',
  invalid_qr: 'Нужен QR-код клиента Veyra',
  duplicate_template: 'Шаблон с таким названием уже есть',
  template_not_found: 'Шаблон больше недоступен',
  too_many_templates: 'Можно сохранить до 20 шаблонов',
  unsupported_device: 'Сервис уведомлений этого устройства не поддерживается',
  invalid_credentials: 'Проверьте логин и пароль',
  invalid_request: 'Проверьте введённые данные',
  password_too_long: 'Пароль превышает 72 байта',
  username_taken: 'Логин уже занят',
  invalid_amount: 'Укажите сумму от 0,01 до 1 000 000',
  limit_exceeded: 'Превышен дневной лимит покупок по карте',
  exchange_too_small: 'Сумма после обмена меньше 0,01',
  rub_only: 'Переводы по логину доступны в рублях',
  invalid_limit: 'Укажите неотрицательный лимит с точностью до двух знаков',
  no_rewards: 'Нет доступных бонусов',
  title_required: 'Укажите название цели',
  plan_not_found: 'Цель или вклад уже закрыты',
  goal_exceeded: 'Сумма превышает остаток до цели',
  too_many_cards: 'Можно иметь до 10 карт',
  too_many_plans: 'Можно открыть до 8 целей и вкладов',
  insufficient_funds: 'Недостаточно средств на счёте',
  login_required: 'Для перевода другому клиенту войдите в профиль',
  invalid_recipient: 'Выберите другой счёт',
  recipient_not_found: 'Клиент не найден. Проверьте логин получателя',
  card_frozen: 'Сначала разморозьте карту',
  key_reused: 'Операция уже выполнена с другими параметрами',
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(
      errors[code] ??
        (status === 401 ? 'Войдите в профиль' : 'Сервис временно недоступен. Повторите попытку'),
    )
  }
}

export function client(base: string, token?: string) {
  async function send<T>(path: string, method = 'GET', body?: unknown, key?: string): Promise<T> {
    let response: Response
    try {
      response = await fetch(base + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Veyra-Client': '1',
          ...(token && { Authorization: 'Bearer ' + token }),
          ...(key && { 'Idempotency-Key': key }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new ApiError(0, 'network')
    }
    const data = response.status === 204 ? undefined : await response.json().catch(() => undefined)
    if (!response.ok || (response.status !== 204 && data === undefined)) {
      throw new ApiError(response.status, data?.error)
    }
    return data as T
  }
  return {
    session: (mode: Mode, username = '', password = '') =>
      send<{ token?: string }>(
        '/auth/' + mode,
        'POST',
        mode === 'demo' ? {} : { username: username.trim(), password },
      ),
    quote: (amount: string, months: number) =>
      send<Loan>('/products/quote', 'POST', { amount: positive(amount), months }),
    budget: (month: string, category: string, amount: string | null) =>
      send<void>('/budgets', 'PUT', { month, category, amount }),
    partner: (month: string, category: string) =>
      send<void>('/cashback/partner', 'PUT', { month, category }),
    cashback: (month: string, categories: string[]) =>
      send<void>('/cashback', 'PUT', { month, categories }),
    schedule: (order: Order, firstDue: string, frequency: Frequency, key: string) =>
      send<void>('/schedules', 'POST', { order, firstDue, frequency }, key),
    cancelSchedule: (id: string) => send<void>('/schedules/' + id, 'DELETE'),
    profile: (profile: Personal) => send<void>('/profile', 'PUT', profile),
    saveTemplate: (id: string, title: string, order: Order) =>
      send<void>('/templates/' + id, 'PUT', { title: title.trim(), order }),
    removeTemplate: (id: string) => send<void>('/templates/' + id, 'DELETE'),
    read: (ids: string[]) => send<void>('/notifications/read', 'PUT', { ids }),
    subscribe: (endpoint: string) => send<void>('/notifications/device', 'PUT', { endpoint }),
    unsubscribe: () => send<void>('/notifications/device', 'DELETE'),
    logout: () => send<void>('/auth/logout', 'POST'),
    product: (payload: Product, key: string) => send<{ id: string }>('/products', 'POST', payload, key),
    limit: (accountId: string, amount: string) => {
      const value = amount.trim().replace(',', '.')
      if (value && !/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw new ApiError(400, 'invalid_limit')
      return send<void>('/accounts/' + accountId + '/limit', 'PUT', { amount: value || 'NONE' })
    },
    ticket: () => send<{ ticket: string }>('/live-ticket', 'POST'),
    wallet: () => send<Wallet>('/wallet'),
    freeze: (accountId: string, frozen: boolean) =>
      send<void>('/accounts/' + accountId + '/card', 'PUT', { frozen }),
    transfer: (order: Order, key: string) => send<Receipt>('/transfers', 'POST', order, key),
  }
}

export function money(value: string, signed = false, currency: Currency = 'RUB') {
  const [whole, cents = '00'] = value.replace('-', '').split('.')
  const prefix = value.startsWith('-') ? '−' : signed ? '+' : ''
  return (
    prefix +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') +
    ',' +
    cents.padEnd(2, '0') +
    '\u00a0' +
    symbols[currency]
  )
}

export function positive(value: string) {
  const raw = value.trim().replace(',', '.')
  if (!/^\d{1,7}([.]\d{1,2})?$/.test(raw)) throw new ApiError(400, 'invalid_amount')
  const [rubles, cents = ''] = raw.split('.')
  const amount = String(Number(rubles)) + '.' + cents.padEnd(2, '0')
  const minor = Number(amount.replace('.', ''))
  if (minor < 1 || minor > 100000000) throw new ApiError(400, 'invalid_amount')
  return amount
}

export function destinationsFor(accounts: Details[], source: Details, exchange: boolean) {
  const same = (d: Details) => d.account.currency === source.account.currency
  const other = accounts.filter((d) => !d.card.creditLimit && d.account.id !== source.account.id)
  const foreign = other.filter((d) => !same(d))
  return exchange ? foreign : [...other.filter(same), ...foreign]
}

export function prepare(
  kind: Kind,
  from: Details,
  other: Details,
  value: string,
  recipient: string,
  template = false,
): Order {
  const amount = positive(value)
  const minor = Number(amount.replace('.', ''))
  if (kind === 'EXCHANGE' && from.account.currency === other.account.currency)
    throw new ApiError(400, 'invalid_recipient')
  if (from.card.creditLimit) {
    if (kind !== 'PURCHASE') throw new ApiError(400, 'credit_only')
    if (from.card.overdue) throw new ApiError(409, 'grace_expired')
    if (minor > cents(available(from))) throw new ApiError(409, 'credit_limit')
  }
  if (!template && kind !== 'TOP_UP' && minor > cents(available(from)))
    throw new ApiError(409, 'insufficient_funds')
  if (kind === 'PURCHASE' && from.card.frozen) throw new ApiError(409, 'card_frozen')
  if (kind === 'USER' && !/^[a-z][a-z0-9_]{2,23}$/i.test(recipient.trim()))
    throw new ApiError(400, 'invalid_recipient')
  return {
    kind,
    accountId: from.account.id,
    amount,
    ...((kind === 'OWN' || kind === 'EXCHANGE') && { destinationId: other.account.id }),
    ...(kind === 'USER' && { username: recipient.trim() }),
  }
}

export function message(e: unknown) {
  return e instanceof ApiError ? e.message : 'Произошла ошибка. Повторите попытку'
}

// A small jitter can still be a tap. Vertical gestures belong to the parent scroll view.
export function swipeStep(dx: number, dy: number, width: number) {
  if (Math.abs(dx) < Math.max(36, Math.min(64, width * 0.15)) || Math.abs(dx) < Math.abs(dy) * 1.4)
    return 0
  return dx < 0 ? 1 : -1
}

export function adjacent(index: number, step: number, count: number) {
  return (index + step + count) % count
}

export function estimate(value: string, from: Currency, to: Currency, rates: Wallet['rates']) {
  const cents = Math.floor((Number(positive(value).replace('.', '')) * rates[from]) / rates[to])
  if (!cents) throw new ApiError(400, 'exchange_too_small')
  return (cents / 100).toFixed(2)
}

// The short-lived ticket is used once. Socket frames carry no balances or session credentials.
export function watchWallet(bank: ReturnType<typeof client>, origin: string, refresh: () => void) {
  let socket: WebSocket | undefined
  let stopped = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let wait = 1000
  function again() {
    if (stopped) return
    retry = setTimeout(connect, wait)
    wait = Math.min(wait * 2, 30000)
  }
  async function connect() {
    try {
      const { ticket } = await bank.ticket()
      if (stopped) return
      const ws = new WebSocket(
        origin.replace(/^http/, 'ws') + '/wallet-live?ticket=' + encodeURIComponent(ticket),
      )
      socket = ws
      ws.onopen = () => {
        wait = 1000
        if (!stopped) refresh()
      }
      ws.onmessage = (e) => {
        if (!stopped && e.data === 'wallet.changed') refresh()
      }
      ws.onclose = again
      ws.onerror = () => ws.close()
    } catch {
      again()
    }
  }
  void connect()
  const check = setInterval(() => {
    if (socket?.readyState !== 1) refresh()
  }, 5000)
  return () => {
    stopped = true
    clearInterval(check)
    clearTimeout(retry)
    socket?.close()
  }
}

export const avatarColors: Record<Design, string> = {
  IRIS: '#b89aff',
  LAGOON: '#62dac8',
  COBALT: '#87b3ff',
  SUNSET: '#ff9d8b',
}
export function initial(name: string) {
  return Array.from(name.trim())[0]?.toUpperCase() || 'V'
}
export function templateRoute(t: Template | Schedule, accounts: Details[]) {
  const name = (id?: string) => accounts.find((d) => d.account.id === id)?.account.name ?? 'Счёт'
  return name(t.accountId) + ' → ' + (t.username ? '@' + t.username : name(t.destinationId))
}
export const expenseColors: Record<string, string> = {
  Здоровье: '#71dac5',
  Продукты: '#a88afa',
  'Кафе и рестораны': '#f7ad65',
  Транспорт: '#54d7bb',
  Развлечения: '#679bff',
  Переводы: '#e17dbe',
  Покупки: '#f9878c',
}
export const periods = [1, 7, 30] as const
export type Period = (typeof periods)[number]
export function expensesFor(expenses: Expense[], days: Period) {
  const groups = new Map<string, number>()
  const timeline = Array.from({ length: days }, () => 0)
  let total = 0,
    previous = 0,
    count = 0
  for (const row of expenses) {
    const minor = Number(row.amount.replace('.', ''))
    if (row.age >= days) {
      if (row.age < days * 2) previous += minor
      continue
    }
    count += row.purchases
    total += minor
    timeline[days - row.age - 1] += minor
    groups.set(row.category, (groups.get(row.category) ?? 0) + minor)
  }
  const lines = [...groups]
    .sort((a, b) => b[1] - a[1])
    .map(([label, sum]) => ({ label, sum, color: expenseColors[label] ?? '#96a1bf' }))
  return {
    total,
    count,
    previous,
    timeline,
    lines,
    average: Math.round(total / days),
    change: previous ? Math.round(((total - previous) * 100) / previous) : null,
  }
}
export const minorMoney = (value: number, currency: Currency) =>
  money((value / 100).toFixed(2), false, currency)
export function dayLabel(age: number) {
  return new Date(Date.now() - age * 86400000).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

const plural = new Intl.PluralRules('ru')
export function points(value: string, signed = true) {
  const form = plural.select(Number(value))
  const suffix = form === 'one' ? 'балл' : form === 'many' ? 'баллов' : 'балла'
  return (signed ? '+' : '') + money(value).slice(0, -2) + ' ' + suffix
}
export function monthName(program: Program) {
  return new Date(program.month + '-01T00:00:00Z').toLocaleDateString('ru-RU', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
export function previewPoints(value: string, currency: Currency, rates: Wallet['rates'], rate: number) {
  try {
    const minor = Number(positive(value).replace('.', ''))
    return (Math.floor((minor * rates[currency] * rate) / 100) / 100).toFixed(2)
  } catch {
    return '0.00'
  }
}
export const activeRate = (program: Program, id: string) =>
  (program.offers.find((o) => o.id === id && o.selected)?.rate ?? program.base) +
  (program.partner === id ? program.boost : 0)
export function makeCode(username: string, value: string) {
  const amount = value.trim() ? positive(value) : undefined
  const data = 'veyra://pay/' + username + (amount ? '?amount=' + amount : '')
  const qr = qrcode(0, 'M')
  qr.addData(data)
  qr.make()
  const count = qr.getModuleCount()
  const rows = Array.from({ length: count }, (_, r) =>
    Array.from({ length: count }, (_, c) => qr.isDark(r, c)),
  )
  return { rows, data }
}
export function readCode(value: string): PayCode {
  const match = /^veyra:\/\/pay\/([a-z][a-z0-9_]{2,23})(?:\?amount=(\d{1,7}\.\d{2}))?$/.exec(
    value.trim(),
  )
  if (!match) throw new ApiError(400, 'invalid_qr')
  return { username: match[1], amount: match[2] ? positive(match[2]) : undefined }
}
export function scheduledDate(input: string) {
  const date = new Date(input.replace(' ', 'T'))
  if (
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/.test(input) ||
    !Number.isFinite(date.getTime()) ||
    date.getTime() <= Date.now() ||
    localDate(date) !== input.replace(' ', 'T')
  )
    throw new ApiError(400, 'invalid_date')
  return date.toISOString()
}
export function localDate(date = new Date(Date.now() + 86400000)) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function pdfPath(accountId: string, id?: string) {
  return '/accounts/' + accountId + (id ? '/receipts/' + id : '/statement')
}

const cents = (value: string) => Number(value.replace('.', ''))
const decimal = (n: number) => (n / 100).toFixed(2)
export function available(d: Details) {
  return d.card.creditLimit ? decimal(cents(d.card.creditLimit) + cents(d.balance)) : d.balance
}
export const debt = (d: Details) => decimal(Math.max(0, -cents(d.balance)))
export function budgetInfo(o: Offer) {
  const used = cents(o.spent),
    cap = o.budget ? cents(o.budget) : 0
  return {
    left: decimal(Math.max(0, cap - used)),
    percent: cap ? Math.min(100, Math.round((used * 100) / cap)) : 0,
  }
}
export const partnerOffers = (p: Program) =>
  (p.partner ? [p.partner] : p.partners).map((id) => p.offers.find((o) => o.id === id)!)
export function budgetWarning(
  program: Program,
  merchant: string,
  value: string,
  currency: Currency,
  rates: Wallet['rates'],
) {
  const offer = program.offers.find((o) => o.id === (merchant || 'SHOPPING'))
  if (!offer?.budget) return
  const { left } = budgetInfo(offer)
  try {
    const exceeds = cents(positive(value)) * rates[currency] > cents(left)
    return { exceeds, left, title: offer.title }
  } catch {
    return { exceeds: false, left, title: offer.title }
  }
}

// Group settled credits by UTC day for the current month or by month for the last year.
export function rewardStats(wallet: Wallet, yearly: boolean) {
  const { month, offers } = wallet.cashback
  const [year, m] = month.split('-').map(Number)
  const count = yearly ? 12 : new Date(Date.UTC(year, m, 0)).getUTCDate()
  const series = Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(year, yearly ? m - 12 + i : m - 1, yearly ? 1 : i + 1))
    return {
      key: d.toISOString().slice(0, yearly ? 7 : 10),
      label: d.toLocaleDateString('ru-RU', {
        month: 'short',
        timeZone: 'UTC',
        ...(yearly ? { year: 'numeric' } : { day: 'numeric' }),
      }),
      sum: 0,
    }
  })
  const groups = new Map<string, number>()
  let total = 0
  for (const entry of wallet.rewardsHistory) {
    const bucket = series.find((b) => entry.day.startsWith(b.key))
    if (!bucket) continue
    const n = cents(entry.points)
    bucket.sum += n
    total += n
    const title = offers.find((o) => o.merchant === entry.merchant)?.title ?? 'Другие покупки'
    groups.set(title, (groups.get(title) ?? 0) + n)
  }
  const max = Math.max(...series.map((b) => b.sum), 1)
  return {
    total: decimal(total),
    series: series.map((b) => ({
      label: b.label,
      amount: decimal(b.sum),
      height: Math.round((b.sum / max) * 100),
    })),
    groups: [...groups]
      .sort((a, b) => b[1] - a[1])
      .map(([title, n]) => ({ title, amount: decimal(n), percent: Math.round((n / total) * 100) })),
  }
}
