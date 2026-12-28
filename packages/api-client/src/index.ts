export type Operation = { id: string; bookedAt: string; amount: string; description: string }
export type Details = {
  account: { id: string; name: string; currency: 'RUB' }
  card: { id: string; accountId: string; lastFour: string; frozen: boolean }
  balance: string
  operations: Operation[]
}
export type Wallet = {
  demo: true
  customer: { id: string; username: string | null; displayName: string }
  accounts: Details[]
}
export type Mode = 'demo' | 'register' | 'login'
export type Kind = 'OWN' | 'USER' | 'TOP_UP' | 'PURCHASE'
export type Order = {
  kind: Kind
  accountId: string
  amount: string
  destinationId?: string
  username?: string
}
export const titles: Record<Kind, string> = {
  OWN: 'Между своими счетами',
  USER: 'Клиенту Veyra',
  TOP_UP: 'Пополнение',
  PURCHASE: 'Оплата по карте',
}

const errors: Record<string, string> = {
  invalid_credentials: 'Проверьте логин и пароль',
  invalid_request: 'Проверьте введённые данные',
  password_too_long: 'Пароль превышает 72 байта',
  username_taken: 'Логин уже занят',
  invalid_amount: 'Укажите сумму от 0,01 до 1 000 000 ₽',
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
    code: string,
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
    logout: () => send<void>('/auth/logout', 'POST'),
    wallet: () => send<Wallet>('/wallet'),
    freeze: (accountId: string, frozen: boolean) =>
      send<void>('/accounts/' + accountId + '/card', 'PUT', { frozen }),
    transfer: (order: Order, key: string) => send<{ id: string }>('/transfers', 'POST', order, key),
  }
}

export function money(value: string, signed = false) {
  const [whole, cents = '00'] = value.replace('-', '').split('.')
  const prefix = value.startsWith('-') ? '−' : signed ? '+' : ''
  return (
    prefix + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + ',' + cents.padEnd(2, '0') + '\u00a0₽'
  )
}

export function prepare(
  kind: Kind,
  from: Details,
  other: Details,
  value: string,
  recipient: string,
): Order {
  const raw = value.trim().replace(',', '.')
  if (!/^\d{1,7}([.]\d{1,2})?$/.test(raw)) throw new ApiError(400, 'invalid_amount')
  const [rubles, cents = ''] = raw.split('.')
  const amount = String(Number(rubles)) + '.' + cents.padEnd(2, '0')
  const minor = Number(amount.replace('.', ''))
  if (minor < 1 || minor > 100000000) throw new ApiError(400, 'invalid_amount')
  if (kind !== 'TOP_UP' && minor > Number(from.balance.replace('.', '')))
    throw new ApiError(409, 'insufficient_funds')
  if (kind === 'PURCHASE' && from.card.frozen) throw new ApiError(409, 'card_frozen')
  if (kind === 'USER' && !/^[a-z][a-z0-9_]{2,23}$/i.test(recipient.trim()))
    throw new ApiError(400, 'invalid_recipient')
  return {
    kind,
    accountId: from.account.id,
    amount,
    ...(kind === 'OWN' && { destinationId: other.account.id }),
    ...(kind === 'USER' && { username: recipient.trim() }),
  }
}

export function message(e: unknown) {
  return e instanceof ApiError ? e.message : 'Произошла ошибка. Повторите попытку'
}
