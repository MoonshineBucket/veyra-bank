import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react'
import { Alert, Text, TextInput, Pressable, StyleSheet, View, AppState, Switch } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import * as Local from 'expo-local-authentication'
import { getRandomBytes } from 'expo-crypto'
import bcrypt from 'bcryptjs'
import { useTheme } from './Appearance'

bcrypt.setRandomFallback((n) => Array.from(getRandomBytes(n)))
const deviceKey = 'veyra.device.lock'
type Policy = { hash: string; attempts: number; biometric: boolean }
const Security = createContext<{
  policy?: Policy
  configure: (p?: Policy) => Promise<void>
  lock: () => void
}>({ configure: async () => {}, lock: () => {} })
export const useSecurity = () => useContext(Security)

async function biometric() {
  if (!(await Local.hasHardwareAsync()) || !(await Local.isEnrolledAsync())) return false
  return (
    await Local.authenticateAsync({
      promptMessage: 'Вход в Veyra',
      cancelLabel: 'Отмена',
      disableDeviceFallback: true,
      biometricsSecurityLevel: 'strong',
    })
  ).success
}

function PinField({ title, value, edit }: { title: string; value: string; edit: (v: string) => void }) {
  const { light } = useTheme()
  return (
    <TextInput
      value={value}
      onChangeText={(v) => edit(v.replace(/\D/g, ''))}
      placeholder={title}
      accessibilityLabel={title}
      keyboardType="number-pad"
      autoComplete="off"
      secureTextEntry
      maxLength={6}
      placeholderTextColor={light ? '#67637b' : '#b4b1c8'}
      style={[
        s.input,
        { backgroundColor: light ? '#eeedf7' : '#292934', color: light ? '#1a1730' : 'white' },
      ]}
    />
  )
}
function Action({
  title,
  run,
  disabled = false,
}: {
  title: string
  run: () => void
  disabled?: boolean
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={run}
      style={[s.button, disabled && { opacity: 0.55 }]}
      accessibilityRole="button"
    >
      <Text style={s.buttonTitle}>{title}</Text>
    </Pressable>
  )
}

export function LockSettings({ done }: { done: () => void }) {
  const { policy, configure, lock } = useSecurity()
  const [code, edit] = useState('')
  const [repeat, confirm] = useState('')
  const [bio, enable] = useState(false)
  const [busy, wait] = useState(false)
  const { light } = useTheme()
  const ink = { color: light ? '#201936' : '#edeaf6' }
  async function submit() {
    if (busy) return
    wait(true)
    try {
      if (policy) {
        if (!(await bcrypt.compare(code, policy.hash))) {
          await configure({ ...policy, attempts: policy.attempts + 1 })
          lock()
          return Alert.alert('Неверный PIN', 'Для продолжения разблокируйте приложение.')
        }
        await configure()
      } else {
        if (code !== repeat) return Alert.alert('PIN-коды не совпадают')
        if (bio && !(await biometric()))
          return Alert.alert(
            'Биометрия недоступна',
            'Проверьте настройки устройства или используйте вход только по PIN.',
          )
        await configure({ hash: await bcrypt.hash(code, 10), attempts: 0, biometric: bio })
      }
      done()
    } catch {
      Alert.alert('Не удалось сохранить настройки защиты')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <Text style={[s.title, ink]}>Защита приложения</Text>
      <Text style={ink}>
        Блокировка при запуске и переходе в фон. PIN защищает сохранённый вход на этом устройстве. После
        пяти ошибок потребуется войти заново.
      </Text>
      <PinField title={policy ? 'Действующий PIN' : 'Новый PIN · 6 цифр'} value={code} edit={edit} />
      {!policy && (
        <>
          <PinField title="Повторите PIN" value={repeat} edit={confirm} />
          <View style={s.row}>
            <Text style={ink}>Вход по биометрии</Text>
            <Switch accessibilityLabel="Вход по биометрии" value={bio} onValueChange={enable} />
          </View>
        </>
      )}
      <Action
        title={policy ? 'Отключить защиту' : 'Включить защиту'}
        disabled={busy || code.length !== 6 || (!policy && repeat.length !== 6)}
        run={submit}
      />
      {policy && <Action title="Заблокировать сейчас" run={lock} />}
    </>
  )
}

// The session is only loaded by the wallet after the local gate opens.
export function LockGate({ children, signOut }: { children: ReactNode; signOut: () => Promise<void> }) {
  const [policy, set] = useState<Policy>()
  const [locked, block] = useState(true)
  const [ready, load] = useState(false)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [code, edit] = useState('')
  const { light } = useTheme()
  const acting = useRef(false)
  async function configure(next?: Policy) {
    if (next) await SecureStore.setItemAsync(deviceKey, JSON.stringify(next))
    else await SecureStore.deleteItemAsync(deviceKey)
    set(next)
  }
  function lock() {
    edit('')
    block(true)
  }
  useEffect(() => {
    SecureStore.getItemAsync(deviceKey)
      .then((raw) => {
        if (raw) set(JSON.parse(raw))
        else block(false)
      })
      .catch(() => warn('Не удалось открыть хранилище устройства'))
      .finally(() => load(true))
  }, [])
  useEffect(() => {
    if (!policy) return
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') lock()
    })
    return () => sub.remove()
  }, [policy])
  async function reset() {
    await signOut()
    await configure()
    edit('')
    warn('')
    block(false)
  }
  async function unlock(mode: 'bio' | 'pin' | 'reset') {
    if (acting.current) return
    acting.current = true
    wait(true)
    warn('')
    try {
      if (mode === 'reset' || !policy || policy.attempts >= 5) return await reset()
      const ok = mode === 'bio' ? await biometric() : await bcrypt.compare(code, policy.hash)
      edit('')
      if (ok) {
        await configure({ ...policy, attempts: 0 })
        if (AppState.currentState !== 'background') block(false)
      } else if (mode === 'pin') {
        const attempts = policy.attempts + 1
        await configure({ ...policy, attempts })
        if (attempts >= 5) return await reset()
        warn('Неверный PIN. Осталось попыток · ' + (5 - attempts))
      } else warn('Используйте PIN для входа')
    } catch {
      warn('Не удалось выполнить действие. Повторите попытку.')
    } finally {
      acting.current = false
      wait(false)
    }
  }
  if (!ready) return <View style={{ flex: 1, backgroundColor: light ? 'white' : '#101015' }} />
  if (locked)
    return (
      <View style={[s.lock, { backgroundColor: light ? 'white' : '#101015' }]}>
        <Text style={[s.title, { color: light ? '#5c39c2' : '#c6adff' }]}>Veyra · Вход</Text>
        {policy && (
          <>
            <PinField title="PIN · 6 цифр" value={code} edit={edit} />
            <Action title="Войти" run={() => unlock('pin')} disabled={busy || code.length !== 6} />
            {policy.biometric && (
              <Action title="Войти по биометрии" run={() => unlock('bio')} disabled={busy} />
            )}
          </>
        )}
        {error !== '' && <Text style={{ color: '#df5865' }}>{error}</Text>}
        <Pressable
          disabled={busy}
          onPress={() =>
            Alert.alert(
              'Выйти из профиля?',
              'Потребуется повторный вход. Доступ к гостевому профилю будет потерян.',
              [{ text: 'Отмена' }, { text: 'Выйти', onPress: () => unlock('reset') }],
            )
          }
        >
          <Text style={{ color: '#9779ee', textAlign: 'center' }}>Забыли PIN? Выйти</Text>
        </Pressable>
      </View>
    )
  return <Security.Provider value={{ policy, configure, lock }}>{children}</Security.Provider>
}
const s = StyleSheet.create({
  lock: { flex: 1, justifyContent: 'center', padding: 28, gap: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  input: { padding: 17, borderRadius: 14, fontSize: 17 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { padding: 15, borderRadius: 15, backgroundColor: '#7448df' },
  buttonTitle: { textAlign: 'center', color: 'white', fontSize: 16, fontWeight: '600' },
})
