import { Family, Credentials, ReceiptDetails } from './Controls'
import { Services } from './Services'
import { Phone } from './Phone'
import type { PhoneRecipient } from '@veyra/api-client'
import { Button, appStyles } from './Ui'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { LayoutEditor, Report } from './Explore'
import { Dashboard, Dock, type Tab } from './Dashboard'
import type { Operation } from '@veyra/api-client'
import * as SecureStore from 'expo-secure-store'
import { listen } from './push'
import { PersonalServer } from './PersonalServer'
import { Personal, Analytics } from './Personal'
import { Products, type Section } from './Products'
import { randomUUID } from 'expo-crypto'
import { Finance, Settled } from './Finance'
import { Appearance, useTheme } from './Appearance'
import { LockGate, LockSettings, useSecurity } from './Lock'
import { Calendar, QR, exportPDF } from './Payments'
import {
  recipientLabel,
  activeRate,
  budgetWarning,
  type ServiceScreen,
  type FinanceScreen,
  type Receipt,
  points,
  previewPoints,
  frequencies,
  localDate,
  scheduledDate,
  type Frequency,
  ApiError,
  symbols,
  estimate,
  destinationsFor,
  watchWallet,
  client,
  message,
  money,
  prepare,
  titles,
  avatarColors,
  initial,
  type Template,
  type Kind,
  type Mode,
  type Order,
  type Wallet,
} from '@veyra/api-client'

const defaultBase =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:8090' : 'http://localhost:8090') + '/api/v1'
type Connection = { base: string; sessionKey: string; changeServer?: () => void }
type Screen =
  | ServiceScreen
  | FinanceScreen
  | 'family'
  | 'operation'
  | 'credentials'
  | 'settled'
  | 'phone'
  | 'phoneSettings'
  | 'qr'
  | 'schedules'
  | 'security'
  | 'preferences'
  | 'inbox'
  | 'templates'
  | 'analytics'
  | 'layout'
  | 'login'
  | 'register'
  | 'profile'
  | Section
  | Kind

export default function App() {
  return (
    <Appearance>
      {Platform.OS === 'ios' && process.env.EXPO_PUBLIC_PERSONAL_IOS === '1' ? (
        <PersonalServer>
          {(host, changeServer) => (
            <Session
              base={`https://${host}/mobile/api/v1`}
              sessionKey={`veyra.session.${host}`}
              changeServer={changeServer}
            />
          )}
        </PersonalServer>
      ) : (
        <Session base={defaultBase} sessionKey="veyra.session" />
      )}
    </Appearance>
  )
}

function Session(connection: Connection) {
  async function signOut() {
    const token = await SecureStore.getItemAsync(connection.sessionKey)
    await SecureStore.deleteItemAsync(connection.sessionKey)
    if (token)
      void client(connection.base, token)
        .logout()
        .catch(() => {})
  }
  return (
    <LockGate signOut={signOut}>
      <WalletApp {...connection} />
    </LockGate>
  )
}
function WalletApp({ base, sessionKey: key, changeServer }: Connection) {
  const security = useSecurity()
  const { light, toggle } = useTheme()
  const s = appStyles(light)
  const [settled, showReceipt] = useState<{ result: Receipt; title: string; amount: string }>()
  const [pin, enterPin] = useState('')
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') enterPin('')
    })
    return () => sub.remove()
  }, [])
  const [recipient, identify] = useState<PhoneRecipient>()
  const [purchase, choose] = useState('')
  const [planMode, plan] = useState(false)
  const [when, setWhen] = useState(localDate().replace('T', ' '))
  const [frequency, repeat] = useState<Frequency>('ONCE')
  const [token, setToken] = useState<string>()
  const [wallet, show] = useState<Wallet>()
  const [index, select] = useState(0)
  const [page, setPage] = useState<Screen>()
  const [loading, load] = useState(true)
  const [busy, wait] = useState(false)
  const [visibility, hide] = useState<boolean>()
  const hidden = visibility ?? wallet?.customer.privateMode ?? false
  const unread = wallet?.notices.filter((n) => !n.seen).length ?? 0
  const [template, preset] = useState<Template>()
  const [saving, save] = useState(false)
  const [templateName, name] = useState('')
  const templateId = useRef('')
  const [error, warn] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [amount, setAmount] = useState('')
  const [username, setUsername] = useState('')
  const [pending, confirm] = useState<{ order: Order; id: string }>()
  const generation = useRef(0)
  const [tab, setTab] = useState<Tab>('home')
  const [operation, detail] = useState<Operation>()
  const scroll = useRef<ScrollView>(null)
  function pickTab(value: Tab) {
    setTab(value)
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  useEffect(() => {
    pickTab('home')
    detail(undefined)
  }, [wallet?.customer.id])
  const account = wallet?.accounts[index]
  const currency = account?.account.currency ?? 'RUB'
  const [targetId, setTarget] = useState('')
  const destinations =
    wallet && account ? destinationsFor(wallet.accounts, account, page === 'EXCHANGE') : []
  const other = destinations.find((d) => d.account.id === targetId) ?? destinations[0]
  const fx = (page === 'OWN' || page === 'EXCHANGE') && other && other.account.currency !== currency
  const bank = React.useMemo(() => client(base, token), [token])
  const rate = pending?.order.expectedRate ?? (wallet ? activeRate(wallet.cashback, purchase) : 1)
  const quote = wallet ? previewPoints(amount, currency, wallet.rates, rate) : '0.00'

  const budget =
    wallet && page === 'PURCHASE'
      ? budgetWarning(wallet.cashback, purchase, amount, currency, wallet.rates)
      : undefined
  function open(next?: Screen) {
    if (account?.card.creditLimit && (next === 'OWN' || next === 'USER' || next === 'EXCHANGE'))
      select(0)
    if (next !== 'settled') showReceipt(undefined)
    setPage(next)
    identify(undefined)
    enterPin('')
    choose('')
    plan(false)
    setWhen(localDate().replace('T', ' '))
    repeat('ONCE')
    preset(undefined)
    name('')
    save(false)
    templateId.current = ''
    setTarget('')
    warn('')
    setPassword('')
    setAmount('')
    setUsername('')
    confirm(undefined)
  }
  async function perform(task: () => Promise<void>) {
    if (busy) return
    wait(true)
    warn('')
    try {
      await task()
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  async function refresh(session = token, keepFormError = false) {
    if (!session) return
    const id = ++generation.current
    try {
      const updated = await client(base, session).wallet()
      if (id === generation.current) {
        show(updated)
        if (!keepFormError) warn('')
        return updated
      }
    } catch (e) {
      if (id !== generation.current) return
      if (e instanceof ApiError && e.status === 401) {
        setToken(undefined)
        show(undefined)
        open()
        await SecureStore.deleteItemAsync(key)
        await security.configure()
      }
      warn(message(e))
    }
  }
  useEffect(() => {
    SecureStore.getItemAsync(key)
      .then(async (restored) => {
        if (restored) {
          setToken(restored)
          await refresh(restored)
        }
      })
      .catch(() => warn('Не удалось прочитать сохранённый профиль'))
      .finally(() => load(false))
  }, [])
  useEffect(() => {
    if (!token) return
    return listen(() => {
      open('inbox')
      void refresh(token)
    })
  }, [token])
  useEffect(() => {
    const shared = page === 'family' || page === 'operation'
    if (
      !token ||
      busy ||
      (page && !shared && page !== 'inbox' && page !== 'analytics' && page !== 'templates')
    )
      return
    function update() {
      // A balance update from another member must not erase a rejected payment message.
      if (AppState.currentState === 'active') void refresh(token, shared)
    }
    const stop = watchWallet(client(base, token), base.replace(/\/api\/v1\/?$/, ''), update)
    const foreground = AppState.addEventListener('change', update)
    const timer = setInterval(update, 60000)
    return () => {
      stop()
      foreground.remove()
      clearInterval(timer)
    }
  }, [token, busy, page])

  async function authenticate(mode: Mode) {
    const session = await client(base).session(mode, login, password)
    if (!session.token) throw new ApiError(500, 'missing_session')
    if (token) await security.configure()
    await SecureStore.setItemAsync(key, session.token)
    if (token) await bank.logout().catch(() => {})
    hide(undefined)
    generation.current++
    show(undefined)
    setToken(session.token)
    select(0)
    open()
    await refresh(session.token)
  }
  async function logout() {
    try {
      await bank.logout()
    } finally {
      generation.current++
      show(undefined)
      setToken(undefined)
      select(0)
      open()
      setLogin('')
      await SecureStore.deleteItemAsync(key)
      await security.configure()
    }
  }
  async function send(kind: Kind) {
    if (!account || !other) return
    if (!pending) {
      if (fx && wallet) estimate(amount, currency, other.account.currency, wallet.rates)
      const order = prepare(fx ? 'EXCHANGE' : kind, account, other, amount, username, saving || planMode)
      if (kind === 'PURCHASE') {
        order.category = purchase || undefined
        order.expectedRate = rate
      }
      if (recipient) {
        order.phone = recipient.phone
        order.bank = recipient.bank
      }
      if (planMode) scheduledDate(when)
      if (saving) {
        if (!templateName.trim()) throw new ApiError(400, 'invalid_request')
        templateId.current ||= template?.id ?? randomUUID()
        await bank.saveTemplate(templateId.current, templateName, order)
        await refresh()
        open('templates')
        return
      }
      confirm({
        order,
        id: randomUUID(),
      })
      return
    }
    if (planMode) {
      await bank.schedule(pending.order, scheduledDate(when), frequency, pending.id)
      Alert.alert('Перевод запланирован', when)
    } else {
      enterPin('')
      const result = await bank
        .transfer(pending.order, pending.id, kind === 'PURCHASE' ? pin : undefined)
        .catch(async (e) => {
          if (e instanceof ApiError && (e.code === 'cashback_changed' || e.code === 'budget_exceeded')) {
            confirm(undefined)
            await refresh()
          }
          throw e
        })
      showReceipt({
        result,
        title: titles[pending.order.kind],
        amount: money(pending.order.amount, false, currency),
      })
      open('settled')
      await refresh()
      return
    }
    open()
    await refresh()
  }
  const alert = error ? (
    <Text accessibilityRole="alert" style={s.error}>
      {error}
    </Text>
  ) : null
  function form(screen: Screen) {
    if (screen === 'login' || screen === 'register')
      return (
        <>
          <Text style={s.title}>{screen === 'login' ? 'Вход' : 'Регистрация'}</Text>
          <Text style={s.secondary}>
            Вымышленный логин и отдельный тестовый пароль. Не используйте банковские данные.
          </Text>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            style={s.input}
            placeholder="Логин, латиницей"
            placeholderTextColor="#a4a4b9"
            maxLength={24}
            value={login}
            onChangeText={setLogin}
          />
          <TextInput
            secureTextEntry
            autoCapitalize="none"
            style={s.input}
            placeholder="Пароль, от 8 символов"
            placeholderTextColor="#a4a4b9"
            maxLength={72}
            value={password}
            onChangeText={setPassword}
          />
          <Button
            main
            disabled={busy}
            label={screen === 'login' ? 'Войти' : 'Зарегистрироваться'}
            onPress={() => perform(() => authenticate(screen))}
          />
          <Button
            disabled={busy}
            label={screen === 'login' ? 'Создать демопрофиль' : 'Уже есть профиль'}
            onPress={() => open(screen === 'login' ? 'register' : 'login')}
          />
        </>
      )
    if (!account || !other || !wallet) return null
    if (screen === 'market' || screen === 'bill' || screen === 'subscriptions' || screen === 'support')
      return (
        <Services
          screen={screen}
          wallet={wallet}
          bank={bank}
          hidden={hidden}
          busy={busy}
          run={perform}
          refresh={refresh}
          done={() => open()}
          pdf={(id) => exportPDF(base, token!, wallet.accounts[0].account.id, id)}
        />
      )
    const controls = { wallet, current: account, hidden, bank, run: perform, busy, refresh }
    if (screen === 'family') return <Family {...controls} login={() => open('login')} />
    if (screen === 'credentials') return <Credentials {...controls} />
    if (screen === 'operation')
      return operation ? (
        <ReceiptDetails
          {...controls}
          op={operation}
          pdf={(id) => exportPDF(base, token!, account.account.id, id)}
        />
      ) : null
    if (screen === 'settled')
      return settled ? (
        <>
          <Settled title={settled.title} amount={settled.amount} earned={settled.result.cashback} />
          <Button
            label="Чек PDF"
            onPress={() => exportPDF(base, token!, account.account.id, settled.result.id)}
          />
        </>
      ) : null
    if (screen === 'credit' || screen === 'budgets' || screen === 'partners' || screen === 'earnings')
      return (
        <Finance
          screen={screen}
          bank={bank}
          wallet={wallet}
          hidden={hidden}
          busy={busy}
          run={perform}
          refresh={refresh}
          close={(i) => {
            if (i != null && i >= 0) select(i)
            open()
          }}
        />
      )
    if (screen === 'security') return <LockSettings done={() => open()} />
    if (screen === 'phone' || screen === 'phoneSettings')
      return (
        <Phone
          bank={bank}
          settings={screen === 'phoneSettings'}
          current={wallet.customer.phone}
          busy={busy}
          run={perform}
          done={() => {
            open()
            void refresh()
          }}
          pay={(r) => {
            if (currency !== 'RUB' || account.card.creditLimit) select(0)
            open('USER')
            identify(r)
            setUsername(r.username)
          }}
        />
      )
    if (screen === 'qr')
      return (
        <QR
          username={wallet.customer.username}
          login={() => open('login')}
          pay={(code) => {
            if (currency !== 'RUB' || account.card.creditLimit) select(0)
            open('USER')
            setUsername(code.username)
            setAmount(code.amount ?? '')
          }}
        />
      )
    if (screen === 'schedules')
      return (
        <Calendar
          wallet={wallet}
          hidden={hidden}
          cancel={(id) =>
            perform(async () => {
              await bank.cancelSchedule(id)
              await refresh()
            })
          }
          create={() => {
            if (currency !== 'RUB' || account.card.creditLimit) select(0)
            open('OWN')
            plan(true)
          }}
        />
      )
    if (screen === 'layout')
      return (
        <LayoutEditor
          initial={wallet.home}
          busy={busy}
          save={(layout) =>
            perform(async () => {
              await bank.saveHome(layout)
              await refresh()
              open()
            })
          }
        />
      )
    if (screen === 'analytics')
      return (
        <Report current={account} hidden={hidden}>
          <Analytics current={account} hidden={hidden} />
        </Report>
      )
    if (screen === 'templates' || screen === 'preferences' || screen === 'inbox')
      return (
        <Personal
          screen={screen}
          wallet={wallet}
          bank={bank}
          hidden={hidden}
          busy={busy}
          refresh={refresh}
          run={perform}
          saved={() => {
            hide(undefined)
            open()
          }}
          apply={(t) => {
            open(t?.kind ?? 'OWN')
            if (!t) {
              save(true)
              return
            }
            preset(t)
            select(wallet.accounts.findIndex((a) => a.account.id === t.accountId))
            setAmount(t.amount.replace('.', ','))
            setTarget(t.destinationId ?? '')
            setUsername(t.username ?? '')
            name(t.title)
          }}
        />
      )
    if (screen === 'profile')
      return (
        <>
          <Text style={s.title}>
            {wallet.customer.username ? '@' + wallet.customer.username : 'Гостевой профиль'}
          </Text>
          <Text style={s.secondary}>
            Все средства виртуальные. После выхода гостевые счета станут недоступны.
          </Text>
          {!wallet.customer.username && (
            <Button main label="Войти или зарегистрироваться" onPress={() => open('login')} />
          )}
          <Button label={light ? 'Тёмная тема' : 'Светлая тема'} onPress={toggle} />
          {wallet.customer.username && (
            <Button label="Номер для переводов" onPress={() => open('phoneSettings')} />
          )}
          <Button label="PIN и биометрия" onPress={() => open('security')} />
          <Button label="Настроить главную" onPress={() => open('layout')} />
          <Button label="Настройки профиля" onPress={() => open('preferences')} />
          <Button disabled={busy} label="Выйти" onPress={() => perform(logout)} />
        </>
      )
    if (screen === 'cards' || screen === 'savings' || screen === 'rewards')
      return (
        <Products
          busy={busy}
          wait={wait}
          credentials={() => open('credentials')}
          section={screen}
          bank={bank}
          account={account}
          wallet={wallet}
          hidden={hidden}
          done={async (id) => {
            const updated = await refresh()
            if (id && updated)
              select(
                Math.max(
                  0,
                  updated.accounts.findIndex((d) => d.account.id === id),
                ),
              )
            open()
          }}
        />
      )
    let preview = ''
    if (fx && amount) {
      try {
        preview = money(
          estimate(amount, currency, other.account.currency, wallet.rates),
          false,
          other.account.currency,
        )
      } catch {
        /* Validation is shown on submit. */
      }
    }
    const target =
      screen === 'OWN' || screen === 'EXCHANGE'
        ? other.account.name
        : screen === 'USER'
          ? recipient
            ? recipientLabel(recipient)
            : '@' + username
          : screen === 'PURCHASE'
            ? (wallet.cashback.offers.find((o) => o.id === purchase)?.merchant ?? 'Демо-магазин')
            : account.account.name
    return (
      <>
        <Text style={s.title}>
          {planMode
            ? 'Запланировать перевод'
            : saving
              ? template
                ? 'Изменить шаблон'
                : 'Новый шаблон'
              : titles[fx ? 'EXCHANGE' : screen]}
        </Text>
        {saving ? (
          <>
            <TextInput
              style={s.input}
              placeholder="Название шаблона"
              placeholderTextColor="#a4a4b9"
              maxLength={40}
              value={templateName}
              onChangeText={name}
            />
            <Text style={s.secondary}>Сохранение не списывает деньги.</Text>
          </>
        ) : (
          template && <Text style={s.secondary}>Шаблон · {template.title}</Text>
        )}
        {!pending && !planMode && !saving && (screen === 'OWN' || screen === 'USER') && (
          <Button
            disabled={busy}
            label={recipient ? 'Другой получатель' : 'По номеру телефона'}
            onPress={() => open(wallet.customer.username ? 'phone' : 'login')}
          />
        )}
        {!recipient && !pending && currency === 'RUB' && (screen === 'OWN' || screen === 'USER') && (
          <Button
            label={screen === 'OWN' ? titles.USER : titles.OWN}
            onPress={() => {
              setPage(screen === 'OWN' ? 'USER' : 'OWN')
              warn('')
            }}
          />
        )}
        {screen === 'USER' && !wallet.customer.username ? (
          <Button label="Войти для перевода клиенту" onPress={() => open('login')} />
        ) : (
          <>
            <Text style={s.secondary}>
              {screen === 'TOP_UP' ? 'Демо-банк' : account.account.name} → {target}
            </Text>
            {!pending && (screen === 'OWN' || screen === 'EXCHANGE') && (
              <>
                <Text style={s.bold}>Счёт зачисления</Text>
                {destinations
                  .filter((d) => !planMode || d.account.currency === currency)
                  .map((d) => (
                    <Pressable
                      accessibilityRole="button"
                      key={d.account.id}
                      style={[s.button, d === other && s.primary]}
                      onPress={() => {
                        setTarget(d.account.id)
                        warn('')
                      }}
                    >
                      <Text style={s.bold}>
                        {d.account.name} · {d.account.currency} {d === other ? '✓' : ''}
                      </Text>
                    </Pressable>
                  ))}
              </>
            )}
            {!pending && screen === 'PURCHASE' && (
              <>
                <Text style={s.bold}>Место покупки</Text>
                <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'flex-start' }]}>
                  {[{ id: '', merchant: 'Демо-магазин' }, ...wallet.cashback.offers].map((o) => (
                    <Pressable
                      accessibilityRole="button"
                      key={o.id}
                      style={[s.button, purchase === o.id && s.primary]}
                      onPress={() => choose(o.id)}
                    >
                      <Text style={[s.bold, purchase === o.id && { color: 'white' }]}>
                        {o.merchant} · {activeRate(wallet.cashback, o.id)}%
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            {pending ? (
              <>
                <Text style={s.title}>{money(pending.order.amount, false, currency)}</Text>
                {screen === 'PURCHASE' && account.card.pinSet && (
                  <TextInput
                    secureTextEntry
                    autoComplete="off"
                    keyboardType="number-pad"
                    maxLength={4}
                    value={pin}
                    onChangeText={enterPin}
                    placeholder="PIN карты"
                    placeholderTextColor="#9691a8"
                    style={s.input}
                  />
                )}
              </>
            ) : (
              <>
                {!recipient && screen === 'USER' && (
                  <TextInput
                    style={s.input}
                    placeholder="Логин получателя"
                    placeholderTextColor="#a4a4b9"
                    autoCapitalize="none"
                    value={username}
                    onChangeText={setUsername}
                  />
                )}
                <TextInput
                  style={s.input}
                  keyboardType="decimal-pad"
                  placeholder={'Сумма, ' + symbols[currency]}
                  placeholderTextColor="#a4a4b9"
                  value={amount}
                  maxLength={11}
                  onChangeText={setAmount}
                />
              </>
            )}
            {fx && (
              <>
                <Text style={s.secondary}>
                  Учебный курс · 1 {currency} = {wallet.rates[currency]} ₽ · 1 {other.account.currency} ={' '}
                  {wallet.rates[other.account.currency]} ₽
                </Text>
                {preview !== '' && <Text style={s.bold}>Зачисление · {preview}</Text>}
              </>
            )}
            {screen === 'PURCHASE' && (
              <Text accessibilityLiveRegion="polite" style={[s.bold, s.positive]}>
                Кешбэк · {rate}% {points(quote)}
              </Text>
            )}
            {budget && (
              <Text style={budget.exceeds ? s.error : s.secondary}>
                {budget.exceeds ? 'Бюджет превышен' : 'Остаток бюджета'} · {budget.title} ·{' '}
                {hidden ? '••••' : money(budget.left)}
              </Text>
            )}
            {planMode &&
              (pending ? (
                <Text style={s.bold}>
                  {when} · {frequencies[frequency]}
                </Text>
              ) : (
                <>
                  <Text style={s.secondary}>Местное время · ГГГГ-ММ-ДД ЧЧ:ММ. Повторы по UTC.</Text>
                  <TextInput value={when} onChangeText={setWhen} style={s.input} maxLength={16} />
                  {(Object.keys(frequencies) as Frequency[]).map((f) => (
                    <Button
                      key={f}
                      label={frequencies[f]}
                      main={frequency === f}
                      onPress={() => repeat(f)}
                    />
                  ))}
                </>
              ))}
            <Button
              main
              disabled={busy || budget?.exceeds}
              label={saving ? 'Сохранить шаблон' : pending ? 'Подтвердить' : 'Продолжить'}
              onPress={() => perform(() => send(screen))}
            />
            {!recipient &&
              !planMode &&
              !pending &&
              !saving &&
              (screen === 'OWN' || screen === 'USER' || screen === 'EXCHANGE') && (
                <Button
                  label={template ? 'Изменить шаблон' : 'Сохранить как шаблон'}
                  disabled={busy}
                  onPress={() => {
                    save(true)
                    warn('')
                  }}
                />
              )}
            {pending && (
              <Button
                disabled={busy}
                label="Изменить"
                onPress={() => {
                  enterPin('')
                  confirm(undefined)
                  warn('')
                }}
              />
            )}
          </>
        )}
      </>
    )
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root}>
        <StatusBar barStyle={light ? 'dark-content' : 'light-content'} />
        <ScrollView
          ref={scroll}
          style={s.fill}
          contentContainerStyle={s.container}
          refreshControl={
            <RefreshControl refreshing={false} tintColor="#a98aff" onRefresh={() => refresh()} />
          }
        >
          <View style={s.row}>
            <Text style={s.brand}>Veyra</Text>
            {wallet && (
              <View style={[s.row, { flexShrink: 1 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Уведомления"
                  onPress={() => open('inbox')}
                  style={s.notification}
                >
                  <Text style={s.link}>Уведомления{unread ? ' · ' + unread : ''}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Профиль"
                  onPress={() => open('profile')}
                  style={[s.avatar, { backgroundColor: avatarColors[wallet.customer.avatar] }]}
                >
                  <Text style={s.initial}>{initial(wallet.customer.displayName)}</Text>
                </Pressable>
              </View>
            )}
          </View>
          {loading ? (
            <ActivityIndicator color="#9372ff" />
          ) : !account || !wallet ? (
            <View style={s.landing}>
              <Text style={s.title}>Демонстрационный банк</Text>
              <Text style={s.secondary}>
                Счета в рублях, долларах и евро, виртуальные карты и история операций. Все средства
                тестовые.
              </Text>
              {token && <Button label="Обновить" onPress={() => refresh()} />}
              {base === 'http://127.0.0.1:8090/api/v1' && (
                <Text style={s.secondary}>
                  Подключите телефон по USB к компьютеру с запущенным API Veyra. На компьютере выполните
                  adb reverse tcp:8090 tcp:8090.
                </Text>
              )}
              <Button
                disabled={busy}
                main
                label="Открыть демо"
                onPress={() => perform(() => authenticate('demo'))}
              />
              <Button label="Войти или создать профиль" onPress={() => open('login')} />
              {changeServer && (
                <Button
                  disabled={busy}
                  label="Сменить сервер"
                  onPress={() =>
                    perform(async () => {
                      await SecureStore.deleteItemAsync(key)
                      await security.configure()
                      changeServer()
                    })
                  }
                />
              )}
            </View>
          ) : (
            <Dashboard
              bank={bank}
              tab={tab}
              pick={pickTab}
              wallet={wallet}
              index={index}
              select={select}
              open={open}
              hidden={hidden}
              hide={hide}
              receipt={(op) => {
                detail(op)
                open('operation')
              }}
              pdf={() => exportPDF(base, token!, account.account.id)}
            />
          )}
          {!page && alert}
        </ScrollView>
        {wallet && account && <Dock tab={tab} pick={pickTab} />}
        <Modal
          visible={!!page}
          animationType="slide"
          transparent
          onRequestClose={() => {
            if (!busy) open()
          }}
        >
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.cover}>
            <View style={s.sheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.container}>
                {page && form(page)}
                {alert}
                <Button disabled={busy} label="Закрыть" onPress={() => open()} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}
