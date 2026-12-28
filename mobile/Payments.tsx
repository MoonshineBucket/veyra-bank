import { useState } from 'react'
import { Alert, Text, TextInput, View, Pressable } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Files from 'expo-file-system/legacy'
import * as Share from 'expo-sharing'
import { randomUUID } from 'expo-crypto'
import {
  makeCode,
  readCode,
  frequencies,
  message,
  money,
  templateRoute,
  pdfPath,
  type Wallet,
  type PayCode,
} from '@veyra/api-client'
import { useTheme } from './Appearance'

export async function exportPDF(base: string, token: string, accountId: string, id?: string) {
  const file = Files.cacheDirectory + 'Veyra-' + randomUUID() + '.pdf'
  try {
    if (!(await Share.isAvailableAsync())) throw new Error()
    const result = await Files.downloadAsync(base + pdfPath(accountId, id), file, {
      headers: { Authorization: 'Bearer ' + token },
    })
    if (result.status !== 200) throw new Error()
    await Share.shareAsync(file, {
      mimeType: 'application/pdf',
      dialogTitle: id ? 'Чек Veyra' : 'Выписка Veyra',
      UTI: 'com.adobe.pdf',
    })
  } catch {
    Alert.alert('Не удалось сохранить PDF', 'Проверьте подключение и разрешения приложения.')
  } finally {
    await Files.deleteAsync(file, { idempotent: true }).catch(() => {})
  }
}

export function QR({
  username,
  pay,
  login,
}: {
  username: string | null
  pay: (code: PayCode) => void
  login: () => void
}) {
  const { light } = useTheme()
  const ink = { color: light ? '#231c33' : 'white' }
  const [permission, request] = useCameraPermissions()
  const [scan, start] = useState(false)
  const [amount, edit] = useState('')
  const [input, enter] = useState('')
  function accept(value: string) {
    start(false)
    try {
      const code = readCode(value)
      if (code.username === username) return Alert.alert('Выберите QR-код другого клиента')
      pay(code)
    } catch (e) {
      Alert.alert(message(e))
    }
  }
  let qr
  try {
    if (username) qr = makeCode(username, amount)
  } catch {}
  const style = { backgroundColor: light ? '#edeaf6' : '#31303c', padding: 14, borderRadius: 14, ...ink }
  const label = { color: light ? '#653cba' : '#c3a9ff', fontWeight: '700' as const, paddingVertical: 8 }
  if (!username)
    return (
      <Pressable onPress={login}>
        <Text style={label}>Войти в профиль для оплаты по QR</Text>
      </Pressable>
    )
  return (
    <>
      <Text style={[ink, { fontSize: 24, fontWeight: '700' }]}>Оплата по QR</Text>
      <Pressable
        onPress={async () => {
          if (scan) return start(false)
          if (permission?.granted || (await request()).granted) start(true)
          else Alert.alert('Разрешите камеру или введите код вручную')
        }}
      >
        <Text style={label}>{scan ? 'Остановить камеру' : 'Сканировать QR-код Veyra'}</Text>
      </Pressable>
      {scan && (
        <CameraView
          style={{ height: 230 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={(e) => accept(e.data)}
        />
      )}
      <TextInput
        value={input}
        onChangeText={enter}
        placeholder="Код Veyra"
        placeholderTextColor="#9492a5"
        autoCapitalize="none"
        style={style}
      />
      {input !== '' && (
        <Pressable onPress={() => accept(input)}>
          <Text style={label}>Проверить код</Text>
        </Pressable>
      )}
      <Text style={ink}>Мой QR · @{username}</Text>
      {qr && (
        <View
          accessible
          accessibilityLabel="Мой QR-код"
          style={{ alignSelf: 'center', padding: 24, backgroundColor: 'white', borderRadius: 15 }}
        >
          {qr.rows.map((row, y) => (
            <View key={y} style={{ flexDirection: 'row' }}>
              {row.map((dark, x) => (
                <View
                  key={x}
                  style={{ width: 5, height: 5, backgroundColor: dark ? 'black' : 'white' }}
                />
              ))}
            </View>
          ))}
        </View>
      )}
      <TextInput
        placeholder="Сумма по желанию, ₽"
        value={amount}
        onChangeText={edit}
        style={style}
        keyboardType="decimal-pad"
        maxLength={11}
        placeholderTextColor="#9492a5"
      />
      <Text selectable style={ink}>
        {qr?.data ?? 'Проверьте сумму'}
      </Text>
    </>
  )
}

export function Calendar({
  wallet,
  hidden,
  create,
  cancel,
}: {
  wallet: Wallet
  hidden: boolean
  create: () => void
  cancel: (id: string) => void
}) {
  const { light } = useTheme()
  const ink = { color: light ? '#231c33' : 'white' }
  return (
    <>
      <Text style={[ink, { fontSize: 23, fontWeight: '700' }]}>Плановые переводы</Text>
      <Text style={ink}>
        Между рублёвыми счетами или клиенту Veyra. На дату оплаты на счёте должно хватать денег.
      </Text>
      <Pressable onPress={create} style={{ padding: 16, borderRadius: 14, backgroundColor: '#7448df' }}>
        <Text style={{ textAlign: 'center', color: 'white', fontWeight: '700' }}>
          Запланировать перевод
        </Text>
      </Pressable>
      {wallet.schedules.map((s) => (
        <View key={s.id} style={{ gap: 7, paddingVertical: 10 }}>
          <Text style={ink}>
            {templateRoute(s, wallet.accounts)} ·{' '}
            {hidden
              ? '••••'
              : money(
                  s.amount,
                  false,
                  wallet.accounts.find((a) => a.account.id === s.accountId)?.account.currency,
                )}
          </Text>
          <Text style={ink}>
            {frequencies[s.frequency]} · {new Date(s.nextDue).toLocaleString('ru-RU')}
          </Text>
          {s.status === 'ACTIVE' ? (
            <Pressable
              onPress={() =>
                Alert.alert('Отменить перевод?', 'Следующие списания по этому расписанию прекратятся.', [
                  { text: 'Оставить' },
                  { text: 'Отменить перевод', style: 'destructive', onPress: () => cancel(s.id) },
                ])
              }
            >
              <Text style={{ color: '#dc5774', paddingVertical: 8 }}>Отменить</Text>
            </Pressable>
          ) : (
            <Text style={ink}>
              {s.status === 'DONE'
                ? 'Выполнен'
                : s.failure === 'insufficient_funds'
                  ? 'Недостаточно средств'
                  : 'Не выполнен'}
            </Text>
          )}
        </View>
      ))}
    </>
  )
}
