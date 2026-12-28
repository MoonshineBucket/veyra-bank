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
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import * as SecureStore from 'expo-secure-store'
import { randomUUID } from 'expo-crypto'
import {
  ApiError,
  client,
  message,
  money,
  prepare,
  titles,
  type Kind,
  type Mode,
  type Order,
  type Wallet,
} from '@veyra/api-client'

const base =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:8090' : 'http://localhost:8090') + '/api/v1'
const key = 'veyra.session'
type Screen = 'login' | 'register' | 'profile' | 'cards' | Kind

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
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, main && s.primary, (pressed || disabled) && s.dim]}
    >
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  )
}

export default function App() {
  const [token, setToken] = useState<string>()
  const [wallet, show] = useState<Wallet>()
  const [index, select] = useState(0)
  const [page, setPage] = useState<Screen>()
  const [loading, load] = useState(true)
  const [busy, wait] = useState(false)
  const [hidden, hide] = useState(false)
  const [error, warn] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [amount, setAmount] = useState('')
  const [username, setUsername] = useState('')
  const [pending, confirm] = useState<{ order: Order; id: string }>()
  const generation = useRef(0)
  const account = wallet?.accounts[index]
  const other = wallet?.accounts[1 - index]
  const bank = client(base, token)

  function open(next?: Screen) {
    setPage(next)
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
      }
    } catch (e) {
      if (id !== generation.current) return
      if (e instanceof ApiError && e.status === 401) {
        setToken(undefined)
        show(undefined)
        open()
        await SecureStore.deleteItemAsync(key)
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
    if (!token || busy || page) return
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh(token)
    }, 5000)
    return () => clearInterval(timer)
  }, [token, busy, page])

  async function authenticate(mode: Mode) {
    const session = await client(base).session(mode, login, password)
    if (!session.token) throw new ApiError(500, 'missing_session')
    await SecureStore.setItemAsync(key, session.token)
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
    }
  }
  async function send(kind: Kind) {
    if (!account || !other) return
    if (!pending) {
      confirm({ order: prepare(kind, account, other, amount, username), id: randomUUID() })
      return
    }
    await bank.transfer(pending.order, pending.id)
    open()
    Alert.alert('Готово', titles[kind] + ' · ' + money(pending.order.amount))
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
          <Button disabled={busy} label="Выйти" onPress={() => perform(logout)} />
        </>
      )
    if (screen === 'cards')
      return (
        <>
          <Text style={s.title}>Карта •••• {account.card.lastFour}</Text>
          <Text style={s.secondary}>
            Заморозка отключает оплату покупок. Переводы со счёта остаются доступны.
          </Text>
          <Button
            disabled={busy}
            main
            label={account.card.frozen ? 'Разморозить карту' : 'Заморозить карту'}
            onPress={() =>
              perform(async () => {
                await bank.freeze(account.account.id, !account.card.frozen)
                open()
                await refresh()
              })
            }
          />
        </>
      )
    const target =
      screen === 'OWN'
        ? other.account.name
        : screen === 'USER'
          ? '@' + username
          : screen === 'PURCHASE'
            ? 'Демо-магазин'
            : account.account.name
    return (
      <>
        <Text style={s.title}>{titles[screen]}</Text>
        {!pending && (screen === 'OWN' || screen === 'USER') && (
          <Button
            label={screen === 'OWN' ? titles.USER : titles.OWN}
            onPress={() => open(screen === 'OWN' ? 'USER' : 'OWN')}
          />
        )}
        {screen === 'USER' && !wallet.customer.username ? (
          <Button label="Войти для перевода клиенту" onPress={() => open('login')} />
        ) : (
          <>
            <Text style={s.secondary}>
              {screen === 'TOP_UP' ? 'Демо-банк' : account.account.name} → {target}
            </Text>
            {pending ? (
              <Text style={s.title}>{money(pending.order.amount)}</Text>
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
                  placeholder="Сумма, ₽"
                  placeholderTextColor="#a4a4b9"
                  value={amount}
                  maxLength={11}
                  onChangeText={setAmount}
                />
              </>
            )}
            <Button
              main
              disabled={busy}
              label={pending ? 'Подтвердить' : 'Продолжить'}
              onPress={() => perform(() => send(screen))}
            />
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
        <StatusBar barStyle="light-content" />
        <ScrollView
          contentContainerStyle={s.container}
          refreshControl={
            <RefreshControl refreshing={false} tintColor="#a98aff" onRefresh={() => refresh()} />
          }
        >
          <View style={s.row}>
            <Text style={s.brand}>Veyra</Text>
            {wallet && (
              <Pressable accessibilityRole="button" onPress={() => open('profile')}>
                <Text style={s.link}>{wallet.customer.displayName} · Демо</Text>
              </Pressable>
            )}
          </View>
          {loading ? (
            <ActivityIndicator color="#9372ff" />
          ) : !account || !wallet ? (
            <View style={s.landing}>
              <Text style={s.title}>Демонстрационный банк</Text>
              <Text style={s.secondary}>
                Два счёта, виртуальные карты и история операций. Все средства тестовые.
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
              <View style={s.row}>
                {wallet.accounts.map((d, i) => (
                  <Pressable accessibilityRole="button" key={d.account.id} onPress={() => select(i)}>
                    <Text style={[s.tab, i === index && s.link]}>{d.account.name}</Text>
                  </Pressable>
                ))}
              </View>
              <LinearGradient
                colors={index ? ['#177f94', '#114166', '#28a3a9'] : ['#7c4fed', '#36207b', '#9663fd']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0.8 }}
                style={s.card}
              >
                <View style={s.row}>
                  <Text style={s.bold}>Veyra · DEBIT</Text>
                  <Pressable onPress={() => hide(!hidden)}>
                    <Text style={s.bold}>{hidden ? 'Показать' : 'Скрыть'}</Text>
                  </Pressable>
                </View>
                <Text style={s.amount} adjustsFontSizeToFit numberOfLines={1}>
                  {hidden ? '•••• ₽' : money(account.balance)}
                </Text>
                <View style={s.row}>
                  <Text style={s.bold}>•••• {account.card.lastFour}</Text>
                  <Pressable accessibilityRole="button" onPress={() => open('cards')}>
                    <Text style={s.bold}>{account.card.frozen ? 'Заморожена' : 'Управление'} ›</Text>
                  </Pressable>
                </View>
              </LinearGradient>
              <Button main label="Перевести" onPress={() => open('OWN')} />
              <View style={s.row}>
                <View style={s.fill}>
                  <Button label="Пополнить" onPress={() => open('TOP_UP')} />
                </View>
                <View style={s.fill}>
                  <Button label="Оплатить" onPress={() => open('PURCHASE')} />
                </View>
              </View>
              <Text style={s.heading}>Последние операции</Text>
              {account.operations.map((op) => (
                <Pressable
                  key={op.id}
                  style={s.operation}
                  onPress={() =>
                    Alert.alert(
                      op.description,
                      (hidden ? '••••' : money(op.amount, true)) +
                        ' · ' +
                        new Date(op.bookedAt).toLocaleString('ru-RU') +
                        '\nДемо · ' +
                        op.id,
                    )
                  }
                >
                  <View style={s.fill}>
                    <Text style={s.bold}>{op.description}</Text>
                    <Text style={s.secondary}>{new Date(op.bookedAt).toLocaleDateString('ru-RU')}</Text>
                  </View>
                  <Text style={[s.bold, !op.amount.startsWith('-') && s.positive]}>
                    {hidden ? '••••' : money(op.amount, true)}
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

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#101015' },
  fill: { flex: 1 },
  container: { padding: 22, gap: 14, paddingBottom: 44 },
  landing: { gap: 18, marginTop: 80 },
  brand: { fontSize: 30, fontWeight: '900', letterSpacing: -1.6, color: '#ad92ff' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontSize: 25, fontWeight: '700', color: 'white', letterSpacing: -0.8 },
  heading: { fontSize: 20, fontWeight: '700', color: 'white', marginTop: 14 },
  bold: { fontSize: 15, fontWeight: '600', color: 'white' },
  link: { fontSize: 15, color: '#b89eff', fontWeight: '700' },
  secondary: { fontSize: 14, color: '#adaaBF', lineHeight: 21 },
  tab: { fontSize: 14, fontWeight: '600', paddingVertical: 12, color: '#a5a4b1' },
  amount: { fontSize: 37, color: 'white', fontWeight: '700', letterSpacing: -1.5 },
  card: { padding: 22, height: 194, borderRadius: 22, justifyContent: 'space-between', marginBottom: 8 },
  operation: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 15,
    gap: 10,
    borderBottomWidth: 1,
    borderColor: '#272730',
  },
  positive: { color: '#65dca9' },
  button: {
    paddingVertical: 15,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: '#292934',
    alignItems: 'center',
  },
  buttonText: { fontSize: 16, color: 'white', fontWeight: '600' },
  primary: { backgroundColor: '#8355f8' },
  dim: { opacity: 0.55 },
  error: { fontSize: 15, color: '#ffb2b9' },
  cover: { flex: 1, backgroundColor: '#080811bc', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#1a1a22',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '92%',
  },
  input: { padding: 16, fontSize: 17, color: 'white', backgroundColor: '#101015', borderRadius: 14 },
})
