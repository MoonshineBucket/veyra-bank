import { useEffect, useState, type ReactNode } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, Text, TextInput } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import * as SecureStore from 'expo-secure-store'
import { useTheme } from './Appearance'
import { appStyles, Button } from './Ui'
import { checkServer, serverIP } from './personal-api'

const storage = 'veyra.personal.ip'

export function PersonalServer({
  children,
}: {
  children: (host: string, change: () => void) => ReactNode
}) {
  const { light } = useTheme()
  const s = appStyles(light)
  const [host, select] = useState<string>()
  const [input, edit] = useState('')
  const [loading, load] = useState(true)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  useEffect(() => {
    SecureStore.getItemAsync(storage)
      .then((saved) => select(serverIP(saved ?? '')))
      .catch(() => warn('Введите адрес сервера ещё раз.'))
      .finally(() => load(false))
  }, [])

  async function connect() {
    const ip = serverIP(input)
    if (!ip) return warn('Введите внешний IPv4 сервера без порта и пути.')
    wait(true)
    warn('')
    try {
      await checkServer(ip)
      await SecureStore.setItemAsync(storage, ip)
      select(ip)
    } catch {
      warn(
        'Не удалось подключиться к Veyra. Проверьте адрес и убедитесь, что сайт открывается в Safari по HTTPS без предупреждений.',
      )
    } finally {
      wait(false)
    }
  }
  if (host)
    return children(host, () => {
      edit(host)
      select(undefined)
    })

  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root}>
        <KeyboardAvoidingView style={s.fill} behavior="padding">
          {loading ? (
            <ActivityIndicator style={s.fill} color="#9372ff" />
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[s.container, s.landing]}
            >
              <Text style={s.brand}>Veyra</Text>
              <Text style={s.title}>Подключение к демобанку</Text>
              <Text style={s.secondary}>
                Введите IP-адрес своего сервера Veyra. Адрес сохранится на этом iPhone.
              </Text>
              <TextInput
                value={input}
                onChangeText={(value) => {
                  edit(value)
                  warn('')
                }}
                accessibilityLabel="IPv4 сервера"
                placeholder="IPv4 сервера"
                placeholderTextColor="#9691a8"
                editable={!busy}
                autoCorrect={false}
                autoCapitalize="none"
                keyboardType="numbers-and-punctuation"
                maxLength={32}
                style={[s.input, { backgroundColor: light ? '#e9e7f6' : '#292934' }]}
                returnKeyType="go"
                onSubmitEditing={() => !busy && void connect()}
              />
              {!!error && (
                <Text accessibilityRole="alert" style={s.error}>
                  {error}
                </Text>
              )}
              <Button
                main
                disabled={busy || !input.trim()}
                label={busy ? 'Проверяем соединение…' : 'Подключить'}
                onPress={connect}
              />
              <Text style={s.secondary}>Для демонстрации используйте вымышленные данные.</Text>
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}
