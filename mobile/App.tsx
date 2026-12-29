import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Animated,
  PanResponder,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import * as SecureStore from 'expo-secure-store'
import { listen } from './push'
import { Personal, Analytics } from './Personal'
import { Products, tones, type Section } from './Products'
import { randomUUID } from 'expo-crypto'
import { Finance, Settled } from './Finance'
import { Appearance, useTheme } from './Appearance'
import { LockGate, LockSettings, useSecurity } from './Lock'
import { Calendar, QR, exportPDF } from './Payments'
import {
  activeRate,
  available,
  budgetWarning,
  debt,
  financeLabels,
  type FinanceScreen,
  type Receipt,
  points,
  previewPoints,
  frequencies,
  localDate,
  scheduledDate,
  type Frequency,
  adjacent,
  swipeStep,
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

const base =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:8090' : 'http://localhost:8090') + '/api/v1'
const key = 'veyra.session'
type Screen =
  | FinanceScreen
  | 'settled'
  | 'qr'
  | 'schedules'
  | 'security'
  | 'preferences'
  | 'inbox'
  | 'templates'
  | 'analytics'
  | 'login'
  | 'register'
  | 'profile'
  | Section
  | Kind

function Button({
  label,
  onPress,
  main,
  disabled,
}: {
  label: string
  onPress: () => void
  main?: boolean
  disabled?: boolean
}) {
  const s = appStyles(useTheme().light)
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, main && s.primary, (pressed || disabled) && s.dim]}
    >
      <Text style={[s.buttonText, main && { color: 'white' }]}>{label}</Text>
    </Pressable>
  )
}

export default function App() {
  async function signOut() {
    const token = await SecureStore.getItemAsync(key)
    await SecureStore.deleteItemAsync(key)
    if (token)
      void client(base, token)
        .logout()
        .catch(() => {})
  }
  return (
    <Appearance>
      <LockGate signOut={signOut}>
        <WalletApp />
      </LockGate>
    </Appearance>
  )
}
function WalletApp() {
  const security = useSecurity()
  const { light, toggle } = useTheme()
  const s = appStyles(light)
  const [settled, showReceipt] = useState<{ result: Receipt; title: string; amount: string }>()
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
  const offset = useRef(new Animated.Value(0)).current
  const cardWidth = useRef(320)
  const count = wallet?.accounts.length || 1
  const responder = React.useMemo(() => {
    const reset = () =>
      Animated.spring(offset, { toValue: 0, useNativeDriver: true, overshootClamping: true }).start()
    // PanResponder zeroes dx on capture. Keep the initial touch so quick flicks count in full.
    let origin: { x: number; y: number } | undefined
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: ({ nativeEvent: e }) => {
        origin = e.touches.length === 1 ? { x: e.pageX, y: e.pageY } : undefined
        return false
      },
      onMoveShouldSetPanResponderCapture: (_, g) =>
        !!origin &&
        g.numberActiveTouches === 1 &&
        Math.abs(g.dx) > 10 &&
        Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderStart: (_, g) => {
        if (g.numberActiveTouches > 1) origin = undefined
      },
      onPanResponderMove: ({ nativeEvent: e }) => {
        if (origin) offset.setValue(Math.max(-85, Math.min(85, (e.pageX - origin.x) * 0.56)))
      },
      onPanResponderTerminate: reset,
      onPanResponderRelease: ({ nativeEvent: e }) => {
        const step = origin ? swipeStep(e.pageX - origin.x, e.pageY - origin.y, cardWidth.current) : 0
        origin = undefined
        if (step) {
          select((i) => adjacent(i, step, count))
          offset.setValue(step * 48)
        }
        reset()
      },
    })
  }, [count, offset])
  const account = wallet?.accounts[index]
  const currency = account?.account.currency ?? 'RUB'
  const [targetId, setTarget] = useState('')
  const destinations =
    wallet && account ? destinationsFor(wallet.accounts, account, page === 'EXCHANGE') : []
  const other = destinations.find((d) => d.account.id === targetId) ?? destinations[0]
  const fx = (page === 'OWN' || page === 'EXCHANGE') && other && other.account.currency !== currency
  const bank = client(base, token)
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
  async function refresh(session = token) {
    if (!session) return
    const id = ++generation.current
    try {
      const updated = await client(base, session).wallet()
      if (id === generation.current) {
        show(updated)
        warn('')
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
    if (!token || busy || (page && page !== 'inbox' && page !== 'analytics' && page !== 'templates'))
      return
    function update() {
      if (AppState.currentState === 'active') void refresh(token)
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
      const result = await bank.transfer(pending.order, pending.id).catch(async (e) => {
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
    if (screen === 'analytics') return <Analytics current={account} hidden={hidden} />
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
          <Button label="PIN и биометрия" onPress={() => open('security')} />
          <Button label="Настройки профиля" onPress={() => open('preferences')} />
          <Button disabled={busy} label="Выйти" onPress={() => perform(logout)} />
        </>
      )
    if (screen === 'cards' || screen === 'savings' || screen === 'rewards')
      return (
        <Products
          busy={busy}
          wait={wait}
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
          ? '@' + username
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
        {!pending && currency === 'RUB' && (screen === 'OWN' || screen === 'USER') && (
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
              <Text style={s.title}>{money(pending.order.amount, false, currency)}</Text>
            ) : (
              <>
                {screen === 'USER' && (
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
            {!planMode &&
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
              <Button
                disabled={busy}
                main
                label="Открыть демо"
                onPress={() => perform(() => authenticate('demo'))}
              />
              <Button label="Войти или создать профиль" onPress={() => open('login')} />
            </View>
          ) : (
            <>
              <Text numberOfLines={1} style={s.secondary}>
                {wallet.customer.displayName} · Демо
              </Text>
              <View style={s.row}>
                <Pressable
                  hitSlop={10}
                  accessibilityLabel="Предыдущая карта"
                  accessibilityRole="button"
                  onPress={() => select((i) => adjacent(i, -1, count))}
                >
                  <Text style={s.title}>‹</Text>
                </Pressable>
                <Text
                  accessibilityLiveRegion="polite"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[s.bold, { flexShrink: 1 }]}
                >
                  {account.account.name} · {index + 1}/{count}
                </Text>
                <Pressable
                  hitSlop={10}
                  accessibilityLabel="Следующая карта"
                  accessibilityRole="button"
                  onPress={() => select((i) => adjacent(i, 1, count))}
                >
                  <Text style={s.title}>›</Text>
                </Pressable>
              </View>
              <Animated.View
                {...responder.panHandlers}
                onLayout={(e) => {
                  cardWidth.current = e.nativeEvent.layout.width
                }}
                style={{ transform: [{ translateX: offset }] }}
              >
                <LinearGradient
                  colors={tones[account.card.design]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0.8 }}
                  style={s.card}
                >
                  <View style={s.row}>
                    <Text style={[s.bold, { color: 'white' }]}>
                      Veyra · {currency}
                      {account.card.creditLimit ? ' · доступно' : ''}
                    </Text>
                    <Pressable onPress={() => hide(!hidden)}>
                      <Text style={[s.bold, { color: 'white' }]}>{hidden ? 'Показать' : 'Скрыть'}</Text>
                    </Pressable>
                  </View>
                  <Text style={s.amount} adjustsFontSizeToFit numberOfLines={1}>
                    {hidden ? '•••• ' + symbols[currency] : money(available(account), false, currency)}
                  </Text>
                  <View style={s.row}>
                    <Text style={[s.bold, { color: 'white' }]}>
                      •••• {hidden ? '••••' : account.card.lastFour}
                    </Text>
                    <Pressable accessibilityRole="button" onPress={() => open('cards')}>
                      <Text style={[s.bold, { color: 'white' }]}>
                        {account.card.frozen ? 'Заморожена' : 'Управление'} ›
                      </Text>
                    </Pressable>
                  </View>
                </LinearGradient>
              </Animated.View>
              <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
                {wallet.accounts.map((d, i) => (
                  <Pressable
                    key={d.account.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Выбрать ' + d.account.name}
                    accessibilityState={{ selected: i === index }}
                    onPress={() => select(i)}
                    style={{ padding: 8 }}
                  >
                    <View style={[s.dot, i === index && s.primary]} />
                  </Pressable>
                ))}
              </View>
              {account.card.creditLimit ? (
                <>
                  <Text style={s.secondary}>
                    Долг · {hidden ? '••••' : money(debt(account))}{' '}
                    {account.card.overdue
                      ? ' · Срок истёк'
                      : account.card.graceUntil
                        ? ' · До ' + new Date(account.card.graceUntil).toLocaleDateString('ru-RU')
                        : ' · 55 дней без %'}
                  </Text>
                  <Button label="Долг и платежи" onPress={() => open('credit')} />
                  <Button main label="Оплатить" onPress={() => open('PURCHASE')} />
                </>
              ) : (
                <>
                  <Button main label="Перевести" onPress={() => open('OWN')} />
                  <View style={s.row}>
                    <View style={s.fill}>
                      <Button label="Пополнить" onPress={() => open('TOP_UP')} />
                    </View>
                    <View style={s.fill}>
                      <Button label="Оплатить" onPress={() => open('PURCHASE')} />
                    </View>
                  </View>
                </>
              )}
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Pressable accessibilityRole="button" onPress={() => open('EXCHANGE')}>
                  <Text style={s.tab}>Обмен валют</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => open('savings')}>
                  <Text style={s.tab}>Сбережения</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => open('rewards')}>
                  <Text style={s.tab}>Кешбэк</Text>
                </Pressable>
              </View>
              <View style={s.row}>
                <View style={s.fill}>
                  <Button label="Шаблоны" onPress={() => open('templates')} />
                </View>
                <View style={s.fill}>
                  <Button label="Аналитика" onPress={() => open('analytics')} />
                </View>
              </View>
              <View style={s.row}>
                <View style={s.fill}>
                  <Button label="Оплата по QR" onPress={() => open('qr')} />
                </View>
                <View style={s.fill}>
                  <Button label="По расписанию" onPress={() => open('schedules')} />
                </View>
              </View>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                {(Object.keys(financeLabels) as FinanceScreen[]).map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    onPress={() => open(k)}
                    style={{ width: '48%' }}
                  >
                    <Text style={[s.tab, { textAlign: 'center', paddingVertical: 6 }]}>
                      {financeLabels[k]}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={s.heading}>Последние операции</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => exportPDF(base, token!, account.account.id)}
              >
                <Text style={s.link}>Скачать выписку PDF</Text>
              </Pressable>
              {!account.operations.length && (
                <Text style={s.secondary}>По этому счёту пока нет операций</Text>
              )}
              {account.operations.map((op) => (
                <Pressable
                  key={op.id}
                  style={s.operation}
                  onPress={() =>
                    Alert.alert(
                      op.description,
                      (hidden ? '••••' : money(op.amount, true, currency)) +
                        ' · ' +
                        new Date(op.bookedAt).toLocaleString('ru-RU') +
                        '\nДемо · ' +
                        op.id +
                        (op.cashback != null && !hidden
                          ? '\nКешбэк · ' + op.rate + '%  ' + points(op.cashback)
                          : ''),
                      [
                        { text: 'Закрыть' },
                        {
                          text: 'Чек PDF',
                          onPress: () => exportPDF(base, token!, account.account.id, op.id),
                        },
                      ],
                    )
                  }
                >
                  <View style={s.fill}>
                    <Text style={s.bold}>{op.description}</Text>
                    {op.cashback != null && (
                      <Text style={[s.secondary, s.positive]}>
                        {hidden ? '••••' : points(op.cashback)} · {op.rate}%
                      </Text>
                    )}
                    <Text style={s.secondary}>{new Date(op.bookedAt).toLocaleDateString('ru-RU')}</Text>
                  </View>
                  <Text style={[s.bold, !op.amount.startsWith('-') && s.positive]}>
                    {hidden ? '••••' : money(op.amount, true, currency)}
                  </Text>
                </Pressable>
              ))}
            </>
          )}
          {!page && alert}
        </ScrollView>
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

const appStyles = (light: boolean) =>
  StyleSheet.create({
    notification: { paddingVertical: 10 },
    avatar: { height: 38, width: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    initial: { fontSize: 18, color: '#211638', fontWeight: '700' },
    root: { flex: 1, backgroundColor: light ? '#f5f4fb' : '#101015' },
    fill: { flex: 1 },
    container: { padding: 22, gap: 14, paddingBottom: 44 },
    landing: { gap: 18, marginTop: 80 },
    brand: {
      fontSize: 30,
      fontWeight: '900',
      letterSpacing: -1.6,
      color: light ? '#6b40cd' : '#ad92ff',
    },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    title: { fontSize: 25, fontWeight: '700', color: light ? '#211e35' : 'white', letterSpacing: -0.8 },
    heading: { fontSize: 20, fontWeight: '700', color: light ? '#211e35' : 'white', marginTop: 14 },
    bold: { fontSize: 15, fontWeight: '600', color: light ? '#211e35' : 'white' },
    link: { fontSize: 15, color: light ? '#6b40cd' : '#b89eff', fontWeight: '700' },
    secondary: { fontSize: 14, color: light ? '#68627e' : '#adaaBF', lineHeight: 21 },
    dot: { width: 8, height: 8, backgroundColor: light ? '#d4cfe4' : '#525262', borderRadius: 4 },
    tab: { fontSize: 14, fontWeight: '600', paddingVertical: 12, color: light ? '#6b40cd' : '#b89eff' },
    amount: { fontSize: 37, color: 'white', fontWeight: '700', letterSpacing: -1.5 },
    card: {
      padding: 22,
      height: 194,
      borderRadius: 22,
      justifyContent: 'space-between',
      marginBottom: 0,
    },
    operation: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: 15,
      gap: 10,
      borderBottomWidth: 1,
      borderColor: light ? '#e0daec' : '#272730',
    },
    positive: { color: light ? '#067652' : '#65dca9' },
    button: {
      paddingVertical: 15,
      paddingHorizontal: 12,
      borderRadius: 15,
      backgroundColor: light ? '#e9e7f6' : '#292934',
      alignItems: 'center',
    },
    buttonText: { fontSize: 16, color: light ? '#211e35' : 'white', fontWeight: '600' },
    primary: { backgroundColor: '#8355f8' },
    dim: { opacity: 0.55 },
    error: { fontSize: 15, color: light ? '#af264e' : '#ffb2b9' },
    cover: { flex: 1, backgroundColor: '#080811bc', justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: light ? '#fff' : '#1a1a22',
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      maxHeight: '92%',
    },
    input: {
      padding: 16,
      fontSize: 17,
      color: light ? '#211e35' : 'white',
      backgroundColor: light ? '#f5f4fb' : '#101015',
      borderRadius: 14,
    },
  })
