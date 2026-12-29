import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AppState,
  Keyboard,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native'
import { Contact, ContactField, requestPermissionsAsync, getPermissionsAsync } from 'expo-contacts'
import {
  demoBanks,
  type BankCode,
  client,
  contactRows,
  searchContacts,
  initial,
  type ContactRow,
  type PhoneRecipient,
} from '@veyra/api-client'
import { useTheme } from './Appearance'
import { appStyles, Button } from './Ui'

async function access(expand: boolean) {
  if (Platform.OS === 'android') {
    const read = PermissionsAndroid.PERMISSIONS.READ_CONTACTS
    return {
      granted:
        (await PermissionsAndroid.check(read)) ||
        (await PermissionsAndroid.request(read)) === PermissionsAndroid.RESULTS.GRANTED,
      limited: false,
    }
  }
  if (expand) await Contact.presentAccessPicker()
  const state = expand ? await getPermissionsAsync() : await requestPermissionsAsync()
  return { granted: state.granted, limited: state.accessPrivileges === 'limited' }
}

function Phonebook({ pick, disabled }: { pick: (phone: string) => void; disabled: boolean }) {
  const s = appStyles(useTheme().light)
  const [rows, setRows] = useState<ContactRow[]>()
  const [query, search] = useState('')
  const [limit, more] = useState(12)
  const [state, set] = useState<'idle' | 'loading' | 'denied' | 'ready' | 'limited' | 'failed'>('idle')
  const matches = useMemo(() => searchContacts(rows ?? [], query), [rows, query])
  const generation = useRef(0)
  function clear() {
    generation.current++
    setRows(undefined)
    search('')
    more(12)
    set('idle')
  }
  useEffect(() => {
    const listener = AppState.addEventListener('change', (next) => {
      if (next === 'background') clear()
    })
    return () => {
      generation.current++
      listener.remove()
    }
  }, [])
  async function show(expand = false) {
    const request = ++generation.current
    set('loading')
    try {
      const permission = await access(expand)
      if (request !== generation.current) return
      if (!permission.granted) {
        setRows(undefined)
        set('denied')
        return
      }
      const people = await Contact.getAllDetails([ContactField.FULL_NAME, ContactField.PHONES] as const)
      if (request !== generation.current) return
      setRows(contactRows(people))
      set(permission.limited ? 'limited' : 'ready')
    } catch {
      if (request !== generation.current) return
      setRows(undefined)
      set('failed')
    }
  }
  return (
    <>
      <Text style={s.heading}>Контакты телефона</Text>
      <Text style={s.secondary}>
        Поиск работает на устройстве. После нажатия «Найти получателя» в Veyra уйдёт только номер из поля
        выше.
      </Text>
      {state === 'denied' && (
        <Text style={s.secondary}>
          Доступ закрыт. Введите номер вручную или разрешите чтение контактов в настройках.
        </Text>
      )}
      {state === 'failed' && (
        <Text style={s.error}>Не удалось прочитать контакты. Можно ввести номер вручную.</Text>
      )}
      {!rows && (
        <Button
          disabled={disabled || state === 'loading'}
          label={state === 'loading' ? 'Загрузка…' : 'Показать контакты'}
          onPress={() => void show()}
        />
      )}
      {state === 'denied' && (
        <Button
          label="Открыть настройки"
          onPress={() => void Linking.openSettings().catch(() => set('failed'))}
        />
      )}
      {state === 'limited' && (
        <Button label="Выбрать доступные контакты" disabled={disabled} onPress={() => void show(true)} />
      )}
      {rows && (
        <>
          <TextInput
            autoCorrect={false}
            autoComplete="off"
            accessibilityLabel="Поиск по контактам"
            placeholder="Имя или номер"
            placeholderTextColor="#9691a8"
            style={s.input}
            value={query}
            onChangeText={(v) => {
              search(v)
              more(12)
            }}
          />
          {!matches.length && (
            <Text style={s.secondary}>
              {rows.length ? 'Совпадений нет' : 'Нет доступных контактов с подходящими номерами'}
            </Text>
          )}
          {matches.slice(0, limit).map(({ name, phone }) => (
            <Pressable
              key={name + phone}
              disabled={disabled}
              accessibilityRole="button"
              style={s.operation}
              onPress={() => {
                Keyboard.dismiss()
                pick(phone)
                clear()
              }}
            >
              <View style={[s.avatar, { backgroundColor: '#d9ccff' }]}>
                <Text style={s.initial}>{initial(name)}</Text>
              </View>
              <View style={s.fill}>
                <Text numberOfLines={1} style={s.bold}>
                  {name}
                </Text>
                <Text style={s.secondary}>{phone}</Text>
              </View>
              <Text style={s.link}>Выбрать</Text>
            </Pressable>
          ))}
          {matches.length > limit && <Button label="Показать ещё" onPress={() => more(limit + 12)} />}
          <Button label="Скрыть контакты" onPress={clear} />
        </>
      )}
    </>
  )
}

export function Phone({
  bank,
  settings,
  current,
  busy,
  run,
  done,
  pay,
}: {
  bank: ReturnType<typeof client>
  settings: boolean
  current: string | null
  busy: boolean
  run: (task: () => Promise<void>) => void
  done: () => void
  pay: (r: PhoneRecipient) => void
}) {
  const s = appStyles(useTheme().light)
  const [route, choose] = useState<BankCode>()
  const [number, edit] = useState(settings ? (current ?? '') : '')
  return (
    <>
      <Text style={s.title}>{settings ? 'Номер для переводов' : 'По номеру телефона'}</Text>
      <Text style={s.secondary}>
        {route
          ? 'Симуляция СБП. В этом банке доступен один тестовый получатель.'
          : settings
            ? 'Используйте вымышленный номер. Другие клиенты смогут найти ваше имя и логин по нему. Проверки по SMS нет.'
            : 'Используйте демономер, привязанный в профиле получателя. Обязательно сверьте имя и логин.'}
      </Text>
      {!settings && (
        <>
          <Text style={s.bold}>Банк получателя</Text>
          <View style={s.row}>
            {([undefined, 'MAYAK', 'SEVER'] as const).map((k) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: k === route }}
                key={k ?? 'local'}
                disabled={busy}
                onPress={() => choose(k)}
                style={[s.button, s.fill, k === route && s.primary]}
              >
                <Text style={[s.bold, { textAlign: 'center' }, k === route && { color: 'white' }]}>
                  {k ? 'СБП · ' + demoBanks[k].name : 'Veyra'}
                </Text>
              </Pressable>
            ))}
          </View>
          {route && (
            <Button
              disabled={busy}
              label={'Подставить ' + demoBanks[route].phone}
              onPress={() => edit(demoBanks[route].phone)}
            />
          )}
        </>
      )}
      <TextInput
        style={s.input}
        keyboardType="phone-pad"
        autoComplete="off"
        editable={!busy}
        maxLength={40}
        accessibilityLabel="Номер телефона"
        placeholder="+7 000 000-00-00"
        placeholderTextColor="#9691a8"
        value={number}
        onChangeText={edit}
      />
      <Button
        main
        disabled={busy || !number.trim()}
        label={settings ? 'Сохранить номер' : 'Найти получателя'}
        onPress={() =>
          run(async () => {
            if (settings) {
              await bank.bindPhone(number)
              done()
            } else pay(await bank.resolvePhone(number, route))
          })
        }
      />
      {settings && current && (
        <Button
          disabled={busy}
          label="Отвязать номер"
          onPress={() =>
            run(async () => {
              await bank.bindPhone(null)
              done()
            })
          }
        />
      )}
      {!settings && <Phonebook disabled={busy} pick={edit} />}
    </>
  )
}
