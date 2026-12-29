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
export type PhoneRecipient = { bank?: BankCode; username: string; displayName: string; phone: string }
export type PayCode = { username: string; amount?: string; recipient?: PhoneRecipient }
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
  | ServiceProduct
  | { action: 'ONLINE'; currency: Currency; design: Design; amount: string }
  | { action: 'REISSUE'; planId: string }
  | { action: 'ONLINE_LIMIT'; planId: string; amount: string }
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
    pinSet: boolean
    singleLimit: string | null
    bankHold: boolean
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
  months: MoneyMonth[]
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
  home: Layout
  family: FamilyOverview
  claims: Claim[]
  portfolio: Portfolio
  subscriptions: Subscription[]
  loan: Loan | null
  rewardsHistory: { day: string; merchant: string; points: string }[]
  cashback: Program
  schedules: Schedule[]
  templates: Template[]
  notices: Notice[]
  push: { enabled: boolean; publicKey: string }
  demo: true
  customer: Personal & {
    id: string
    username: string | null
    phone: string | null
    admin: boolean
    paymentsPaused: boolean
  }
  accounts: Details[]
  rates: Record<Currency, number>
  plans: Plan[]
  rewards: string
}
export type Mode = 'demo' | 'register' | 'login'
export type Kind = 'EXCHANGE' | 'OWN' | 'USER' | 'TOP_UP' | 'PURCHASE'
export type Order = {
  cardId?: string
  bank?: BankCode
  phone?: string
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
  single_limit: 'Превышен лимит на одну покупку',
  online_only: 'С интернет-карты можно переводить только между своими счетами',
  card_changed: 'Карта перевыпущена. Откройте платёж заново.',
  online_card_not_found: 'Интернет-карта недоступна. Обновите список карт.',
  filter_amount: 'Введите сумму с точностью до двух знаков после запятой',
  filter_day: 'Укажите существующую дату в формате ГГГГ-ММ-ДД',
  filter_range: 'Начало диапазона должно быть не больше конца',
  pin_required: 'Введите PIN карты',
  pin_invalid: 'Неверный PIN карты',
  pin_locked: 'После трёх ошибок PIN заблокирован на пять минут',
  pin_format: 'Укажите четыре цифры. Повтор PIN должен совпадать.',
  case_exists: 'По покупке уже оформлен возврат или открыт спор',
  case_closed: 'Спор уже закрыт или недоступен',
  reason_required: 'Опишите причину спора',
  family_full: 'В группе может быть до шести участников с учётом приглашений',
  already_invited: 'Клиент уже приглашён или состоит в группе',
  already_joined: 'Можно состоять только в одной семье',
  family_access: 'Нет доступа к действию. Проверьте состав участников.',
  family_limit: 'Превышен семейный бюджет месяца',
  invalid_phone: 'Проверьте номер. Для других стран укажите + и код страны.',
  invalid_bill: 'Укажите от 5 до 20 цифр лицевого счёта или телефона',
  bill_changed: 'Подписка уже изменилась. Обновите список.',
  duplicate_bill: 'Такая подписка уже есть',
  bill_limit: 'Можно иметь до 20 подписок',
  invalid_units: 'Укажите целое количество акций от 1',
  insufficient_units: 'В портфеле недостаточно акций',
  quote_changed: 'Цена изменилась. Обновите портфель и подтвердите сделку заново.',
  customer_not_found: 'Профиль недоступен',
  phone_taken: 'Номер уже привязан к другому профилю',
  phone_not_found: 'Другой клиент с этим номером не найден',
  phone_changed: 'Привязка номера изменилась. Выберите получателя заново.',
  phone_limit: 'Слишком много запросов. Повторите через минуту.',
  payments_paused: 'Операции приостановлены банком. Обратитесь в поддержку.',
  bank_hold: 'Карта заблокирована банком. Обратитесь в поддержку.',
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
    activity: (id: string, filter: HistoryFilter, before?: string) =>
      send<HistoryPage>('/accounts/' + id + '/history', 'POST', historyParams(filter, before)),
    saveHome: (layout: Layout) => send<void>('/home', 'PUT', layout),
    cardDetails: (id: string, pin?: string) =>
      send<CardData>('/accounts/' + id + '/details', 'POST', { pin: pin || undefined }),
    setPin: (id: string, pin: string, previous?: string) =>
      send<void>('/accounts/' + id + '/pin', 'PUT', { pin, previous: previous || undefined }),
    purchaseCase: (id: string, action: 'REFUND' | 'DISPUTE', reason?: string) =>
      send<void>('/purchases/' + id, 'POST', { action, reason }),
    family: (data: FamilyOrder, key: string) => send<void>('/family', 'POST', data, key),
    history: () => send<ChatMessage[]>('/support'),
    ask: (text: string) => send<ChatMessage[]>('/support', 'POST', { text: text.trim() }),
    clients: () => send<StaffClient[]>('/admin'),
    inspect: (id: string) => send<StaffFile>('/admin/' + id),
    manage: (id: string, action: StaffAction, target?: string, text?: string) =>
      send<void>('/admin/' + id, 'POST', { action, target, text }),
    bindPhone: (number: string | null) =>
      number === null
        ? send<void>('/phone', 'DELETE')
        : send<void>('/phone', 'PUT', { phone: requirePhone(number) }),
    resolvePhone: async (number: string, bank?: BankCode): Promise<PhoneRecipient> => {
      const phone = requirePhone(number)
      const recipient = await send<Omit<PhoneRecipient, 'phone'>>('/phone/resolve', 'POST', {
        phone,
        bank,
      })
      return { ...recipient, phone, bank }
    },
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
    transfer: (order: Order, key: string, pin?: string) =>
      send<Receipt>('/transfers', 'POST', { ...order, pin: pin || undefined }, key),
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
  if (from.card.singleLimit && kind === 'USER') throw new ApiError(400, 'online_only')
  if (from.card.singleLimit && kind === 'PURCHASE' && minor > cents(from.card.singleLimit))
    throw new ApiError(409, 'single_limit')
  if (kind === 'PURCHASE' && from.card.bankHold) throw new ApiError(409, 'bank_hold')
  if (kind === 'PURCHASE' && from.card.frozen) throw new ApiError(409, 'card_frozen')
  if (kind === 'USER' && !/^[a-z][a-z0-9_]{2,23}$/i.test(recipient.trim()))
    throw new ApiError(400, 'invalid_recipient')
  return {
    kind,
    accountId: from.account.id,
    ...(kind === 'PURCHASE' && from.card.singleLimit && { cardId: from.card.id }),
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
  Услуги: '#6db9d6',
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

// Android Hermes does not always provide Intl.PluralRules.
function pointSuffix(value: string) {
  const amount = Math.abs(Number(value))
  if (!Number.isInteger(amount)) return 'балла'
  const lastTwo = amount % 100
  if (lastTwo >= 11 && lastTwo <= 14) return 'баллов'
  const last = amount % 10
  if (last === 1) return 'балл'
  return last >= 2 && last <= 4 ? 'балла' : 'баллов'
}
export function points(value: string, signed = true) {
  return money(value, signed).slice(0, -2) + ' ' + pointSuffix(value)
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

export function normalizePhone(value: string) {
  let phone = value.replace(/[\s().\u2010\u2011-]/gu, '')
  if (/^[78]\d{10}$/.test(phone)) phone = '+7' + phone.slice(1)
  if (/^\d{10}$/.test(phone)) phone = '+7' + phone
  return /^\+[1-9]\d{7,14}$/.test(phone) && (!phone.startsWith('+7') || phone.length === 12)
    ? phone
    : null
}
function requirePhone(value: string) {
  const phone = normalizePhone(value)
  if (!phone) throw new ApiError(400, 'invalid_phone')
  return phone
}

export type ContactRow = { name: string; phone: string }
export function contactRows(
  contacts: { fullName?: string | null; phones?: { number?: string | null }[] | null }[],
): ContactRow[] {
  const rows = new Map<string, ContactRow>()
  for (const person of contacts) {
    const name = person.fullName?.trim() || 'Без имени'
    for (const entry of person.phones ?? []) {
      const phone = normalizePhone(entry.number ?? '')
      if (phone) rows.set(name + '|' + phone, { name, phone })
    }
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
}

export function searchContacts(rows: ContactRow[], query: string) {
  const term = query.trim().toLowerCase()
  if (!term) return rows
  const digits = term.replace(/\D/g, '')
  return rows.filter(
    (r) =>
      r.name.toLowerCase().includes(term) ||
      (!!digits &&
        (r.phone.includes(digits) ||
          (digits.startsWith('8') && r.phone.startsWith('+7' + digits.slice(1))))),
  )
}

export const serviceLabels = {
  market: 'Инвестиции',
  bill: 'Оплата услуг',
  subscriptions: 'Подписки',
  support: 'Поддержка',
}
export type ServiceScreen = keyof typeof serviceLabels
export const billLabels = { MOBILE: 'Мобильная связь', INTERNET: 'Интернет', UTILITIES: 'ЖКХ' } as const
export type BillCode = keyof typeof billLabels
export const billStatus = { ACTIVE: 'Активна', PAUSED: 'На паузе', FAILED: 'Списание не прошло' }
export type Subscription = {
  id: string
  service: BillCode
  reference: string
  amount: string
  nextDue: string
  status: keyof typeof billStatus
}
export type Position = { symbol: string; name: string; price: string; units: number; value: string }
export type Portfolio = {
  positions: Position[]
  chart: { day: string; profit: string }[]
  value: string
  profit: string
}
export type ServiceProduct =
  | { action: 'BUY' | 'SELL'; code: string; units: number; amount: string }
  | { action: 'BILL' | 'SUBSCRIBE'; code: BillCode; reference: string; amount: string }
  | { action: 'CANCEL' | 'PAUSE' | 'RESUME'; planId: string }

export type Proposal = {
  data: ServiceProduct
  title: string
  detail: string
  amount?: string
  success: string
  receipt?: boolean
}
export function stockOrder(stock: Position, count: string, sell: boolean): Proposal {
  if (!/^[1-9]\d{0,6}$/.test(count)) throw new ApiError(400, 'invalid_units')
  const units = Number(count)
  if (sell && units > stock.units) throw new ApiError(400, 'insufficient_units')
  const amount = positive(((Math.round(Number(stock.price) * 100) * units) / 100).toFixed(2))
  return {
    data: { action: sell ? 'SELL' : 'BUY', code: stock.symbol, units, amount: stock.price },
    title: (sell ? 'Продать ' : 'Купить ') + stock.symbol,
    detail: stock.name + ' · ' + count + ' × ' + money(stock.price),
    amount,
    receipt: true,
    success: sell ? 'Акции проданы' : 'Акции куплены',
  }
}

export function billOrder(code: BillCode, number: string, value: string, monthly: boolean): Proposal {
  const reference = number.trim()
  if (!/^\d{5,20}$/.test(reference)) throw new ApiError(400, 'invalid_bill')
  const amount = positive(value)
  return {
    data: { action: monthly ? 'SUBSCRIBE' : 'BILL', code, reference, amount },
    title: monthly ? 'Оформить подписку' : 'Оплатить услугу',
    detail:
      billLabels[code] +
      ' · ' +
      reference +
      (monthly ? ' · Ежемесячно, первое списание через месяц' : ''),
    amount,
    receipt: !monthly,
    success: monthly ? 'Подписка оформлена' : 'Услуга оплачена',
  }
}
export const editLabels = { CANCEL: 'Отменить подписку', PAUSE: 'Приостановить', RESUME: 'Возобновить' }
export function editBill(bill: Subscription, action: keyof typeof editLabels): Proposal {
  return {
    data: { action, planId: bill.id },
    title: editLabels[action],
    detail:
      billLabels[bill.service] +
      ' · ' +
      bill.reference +
      ' · ' +
      money(bill.amount) +
      ' в месяц' +
      (action === 'RESUME' ? ' · С ближайшей будущей даты, без оплаты пропусков' : ''),
    success:
      action === 'RESUME'
        ? 'Подписка возобновлена'
        : action === 'PAUSE'
          ? 'Подписка приостановлена'
          : 'Подписка отменена',
  }
}

export function profitBars(portfolio: Portfolio) {
  const scale = Math.max(0.01, ...portfolio.chart.map((p) => Math.abs(Number(p.profit))))
  return portfolio.chart.map((p) => ({
    ...p,
    height: Math.max(2, Math.round((46 * Math.abs(Number(p.profit))) / scale)),
    loss: Number(p.profit) < 0,
  }))
}

export const senders = { CUSTOMER: 'Вы', BOT: 'Бот Veyra', OPERATOR: 'Оператор' }
export type ChatMessage = { id: number; sender: keyof typeof senders; body: string; createdAt: string }
export const staffLabels = {
  APPROVE: 'Одобрить возврат',
  DECLINE: 'Отклонить спор',
  PAUSE: 'Приостановить операции',
  RESUME: 'Разрешить операции',
  HOLD: 'Заблокировать покупки',
  RELEASE: 'Снять блокировку',
  REVIEW: 'Отметить проверенной',
  REPLY: 'Ответить',
}
export type StaffAction = keyof typeof staffLabels
export type StaffClient = {
  id: string
  username: string | null
  displayName: string
  paymentsPaused: boolean
  waiting: boolean
}
export type StaffFile = {
  claims: Claim[]
  client: StaffClient
  accounts: (Pick<Details, 'account' | 'balance' | 'operations'> & { bankHold: boolean })[]
  messages: ChatMessage[]
  audit: { username: string; action: StaffAction; target: string; createdAt: string }[]
}

export const demoBanks = {
  MAYAK: { name: 'Маяк Демо', phone: '+70000000001' },
  SEVER: { name: 'Север Демо', phone: '+70000000002' },
} as const
export type BankCode = keyof typeof demoBanks
export const recipientLabel = (r: PhoneRecipient) =>
  r.displayName +
  ' · ' +
  (r.bank ? 'СБП · ' + demoBanks[r.bank].name : '@' + r.username) +
  ' · ' +
  r.phone
export type CardData = { number: string; expiry: string; code: string }
export function checkPin(pin: string, repeat: string) {
  if (!/^[0-9]{4}$/.test(pin) || pin !== repeat) throw new ApiError(400, 'pin_format')
}
export const claimLabels = {
  OPEN: 'Спор на рассмотрении',
  REFUNDED: 'Деньги возвращены',
  DECLINED: 'Спор отклонён',
}
export type Claim = {
  purchaseId: string
  description: string
  amount: string
  currency: Currency
  reason: string | null
  status: keyof typeof claimLabels
  refundId: string | null
}
export const householdCategories = ['Продукты', 'Транспорт', 'Дом', 'Досуг', 'Здоровье']
export const familyLabels = {
  CREATE: 'Открыть общий счёт',
  INVITE: 'Пригласить',
  ACCEPT: 'Принять приглашение',
  DECLINE: 'Отклонить приглашение',
  LEAVE: 'Выйти из семьи',
  REMOVE: 'Удалить участника',
  LIMIT: 'Изменить бюджет',
  FUND: 'Пополнить общий счёт',
  WITHDRAW: 'Вывести на основной счёт',
  SPEND: 'Оплатить с общего счёта',
}
export type FamilyAction = keyof typeof familyLabels
export type FamilyOrder = {
  action: FamilyAction
  id?: string
  username?: string
  amount?: string
  category?: string
}
export type FamilyOverview = {
  invites: { id: string; username: string }[]
  account: {
    id: string
    owner: boolean
    balance: string
    budget: string
    spent: string
    members: { username: string; accepted: boolean; owner: boolean }[]
    history: {
      kind: 'FUND' | 'SPEND' | 'WITHDRAW'
      username: string
      category: string
      bookedAt: string
      amount: string
    }[]
  } | null
}
export const familyHint =
  'Все участники видят историю общего счёта, могут пополнять его и оплачивать покупки в пределах месячного бюджета. Только владелец меняет бюджет и выводит остаток. При выходе взносы остаются на счёте.'
export function familyAmount(action: FamilyAction) {
  if (action === 'CREATE' || action === 'LIMIT') return 'Бюджет на месяц, ₽'
  if (['FUND', 'SPEND', 'WITHDRAW'].includes(action)) return 'Сумма, ₽'
}
export function familyCommand(order: FamilyOrder, value: string, username: string, category: string) {
  const data = { ...order }
  if (familyAmount(data.action)) data.amount = positive(value)
  if (data.action === 'SPEND') data.category = category
  if (data.action === 'INVITE') {
    data.username = username.trim().replace(/^@/, '')
    if (!/^[a-z][a-z0-9_]{2,23}$/i.test(data.username)) throw new ApiError(400, 'recipient_not_found')
  }
  return data
}
export function familyDescription(o: FamilyOrder) {
  return [
    familyLabels[o.action],
    o.username ? '@' + o.username : '',
    o.category,
    o.amount ? money(o.amount) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export type MoneyMonth = { month: string; income: string; spent: string; purchases: number }
export function monthStats(months: MoneyMonth[], index: number) {
  const selected = months[index]
  const previous = months[index - 1]
  const spent = cents(selected.spent)
  const prior = cents(previous.spent)
  const difference = spent - prior
  const change = prior ? Math.round((difference * 100) / prior) : null
  const name = (m: MoneyMonth, short = false) =>
    new Date(m.month + '-01T00:00:00Z')
      .toLocaleDateString('ru-RU', {
        month: short ? 'short' : 'long',
        year: short ? undefined : 'numeric',
        timeZone: 'UTC',
      })
      .replace(/\.$/, '')
  const visible = months.slice(1)
  const max = Math.max(1, ...visible.flatMap((m) => [cents(m.income), cents(m.spent)]))
  const height = (n: string) => (cents(n) ? Math.max(3, (100 * cents(n)) / max) : 0)
  return {
    selected,
    previous,
    title: name(selected),
    priorTitle: name(previous),
    change,
    difference,
    net: cents(selected.income) - spent,
    columns: visible.map((m) => ({
      label: name(m, true),
      title: name(m),
      income: height(m.income),
      spent: height(m.spent),
    })),
  }
}
export const monthNote =
  'Поступления включают пополнения, зарплату, входящие переводы, проценты и обмен баллов. Расходы включают покупки, услуги и переводы другим людям. Возвраты отменяют расход за месяц покупки. Текущий месяц ещё не завершён.'
export const shortcuts = {
  OWN: 'Перевести',
  TOP_UP: 'Пополнить',
  PURCHASE: 'Оплатить',
  phone: 'По телефону',
  EXCHANGE: 'Обменять',
  bill: 'Услуги',
  qr: 'По QR',
  templates: 'Шаблоны',
}
export type Shortcut = keyof typeof shortcuts
export const widgets = { recent: 'Последние операции', spending: 'Расходы' }
export type Widget = keyof typeof widgets
export type Layout = { actions: Shortcut[]; widgets: Widget[] }
export const defaultLayout: Layout = {
  actions: ['OWN', 'TOP_UP', 'PURCHASE'],
  widgets: ['recent', 'spending'],
}
export function chooseAction(layout: Layout, index: number, action: Shortcut): Layout {
  const actions = [...layout.actions]
  const existing = actions.indexOf(action)
  if (existing >= 0) actions[existing] = actions[index]
  actions[index] = action
  return { ...layout, actions }
}
export function toggleWidget(layout: Layout, widget: Widget): Layout {
  const items = layout.widgets
  return {
    ...layout,
    widgets: items.includes(widget) ? items.filter((w) => w !== widget) : [...items, widget],
  }
}

export const historyTypes = {
  ALL: 'Все',
  IN: 'Зачисления',
  OUT: 'Списания',
  PURCHASE: 'Покупки',
  CASHBACK: 'С кешбэком',
  REFUND: 'Возвраты',
}
export type HistoryFilter = {
  query: string
  type: keyof typeof historyTypes
  from: string
  to: string
  min: string
  max: string
}
export const blankHistory: HistoryFilter = { query: '', type: 'ALL', from: '', to: '', min: '', max: '' }
export type HistoryPage = { items: Operation[]; next: string | null }
export type Feed = HistoryPage & { busy: boolean; error?: string }
export const emptyFeed: Feed = { items: [], busy: true, next: null }
export const filterFields = { from: 'Дата с', to: 'Дата по', min: 'Сумма от', max: 'Сумма до' }
export type FilterField = keyof typeof filterFields
export function historyParams(f: HistoryFilter, before?: string) {
  const number = (s: string) => {
    if (!s.trim()) return undefined
    const n = s.trim().replace(',', '.')
    if (!/^\d{1,12}([.]\d{1,2})?$/.test(n)) throw new ApiError(400, 'filter_amount')
    return n
  }
  const min = number(f.min),
    max = number(f.max)
  for (const d of [f.from, f.to]) {
    if (!d) continue
    const day = new Date(d + 'T00:00:00Z')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== d)
      throw new ApiError(400, 'filter_day')
  }
  if ((f.from && f.to && f.from > f.to) || (min && max && Number(min) > Number(max)))
    throw new ApiError(400, 'filter_range')
  return {
    query: f.query.trim(),
    type: f.type,
    from: f.from || undefined,
    to: f.to || undefined,
    min,
    max,
    before,
  }
}
// Each filter/account owns its cursor. Ignore delayed responses after the screen or query changes.
export function historyFeed(
  bank: ReturnType<typeof client>,
  id: string,
  filter: HistoryFilter,
  render: (f: Feed) => void,
) {
  let stopped = false,
    loading = false
  let page: HistoryPage = { items: [], next: null }
  async function load() {
    if (stopped || loading) return
    loading = true
    render({ ...page, busy: true })
    try {
      const next = await bank.activity(id, filter, page.next ?? undefined)
      if (stopped) return
      page = { items: [...page.items, ...next.items], next: next.next }
      render({ ...page, busy: false })
    } catch (e) {
      if (!stopped) render({ ...page, busy: false, error: message(e) })
    } finally {
      loading = false
    }
  }
  render(emptyFeed)
  const timer = setTimeout(() => void load(), 250)
  return {
    load,
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}

export const onlineInfo =
  'Для оплаты в интернете. Пополняйте карту и переводите между своими счетами. Переводы другим людям недоступны.'
export const reissueInfo =
  'Номер и код безопасности изменятся. Старые реквизиты перестанут действовать. Счёт, баланс, история, PIN, лимиты и блокировки сохранятся.'
