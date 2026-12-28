import { useTheme } from './Appearance'
import { useState } from 'react'
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import {
  avatarColors,
  client,
  designs,
  expensesFor,
  dayLabel,
  initial,
  minorMoney,
  money,
  palettes,
  periods,
  templateRoute,
  type Period,
  type Details,
  type Template,
  type Wallet,
} from '@veyra/api-client'
import { pushAvailable, register } from './push'

type Props = {
  wallet: Wallet
  bank: ReturnType<typeof client>
  hidden: boolean
  busy: boolean
  refresh: () => Promise<unknown>
  run: (task: () => Promise<void>) => void
}
export function Personal({
  screen,
  wallet,
  bank,
  hidden,
  busy,
  run,
  refresh,
  apply,
  saved,
}: Props & {
  screen: 'inbox' | 'preferences' | 'templates'
  apply: (template?: Template) => void
  saved: () => void
}) {
  const s = personalStyles(useTheme().light)
  const [name, edit] = useState(wallet.customer.displayName)
  const [avatar, pick] = useState(wallet.customer.avatar)
  const [privateMode, hide] = useState(wallet.customer.privateMode)
  function action(label: string, onPress: () => void, main = false) {
    return (
      <Pressable
        disabled={busy}
        accessibilityRole="button"
        onPress={onPress}
        style={[s.button, main && s.main]}
      >
        <Text style={[s.bold, main && { color: 'white' }]}>{label}</Text>
      </Pressable>
    )
  }
  if (screen === 'preferences')
    return (
      <>
        <Text style={s.title}>Настройки профиля</Text>
        <View style={s.row}>
          {palettes.map((c) => (
            <Pressable
              key={c}
              accessibilityLabel={designs[c]}
              accessibilityRole="button"
              accessibilityState={{ selected: c === avatar }}
              style={[
                s.avatar,
                {
                  backgroundColor: avatarColors[c],
                  borderColor: c === avatar ? 'white' : 'transparent',
                },
              ]}
              onPress={() => pick(c)}
            >
              <Text style={s.initial}>{initial(name)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.bold}>Имя в приложении</Text>
        <TextInput value={name} onChangeText={edit} style={s.input} maxLength={32} />
        <Text style={s.muted}>Логин для входа и переводов останется прежним.</Text>
        <View style={s.row}>
          <Text style={[s.bold, s.flex]}>Скрывать суммы при входе</Text>
          <Switch
            accessibilityLabel="Скрывать суммы при входе"
            value={privateMode}
            onValueChange={hide}
          />
        </View>
        {action(
          'Сохранить изменения',
          () =>
            run(async () => {
              await bank.profile({ displayName: name.trim(), avatar, privateMode })
              await refresh()
              saved()
            }),
          true,
        )}
      </>
    )
  if (screen === 'templates')
    return (
      <>
        <Text style={s.title}>Шаблоны переводов</Text>
        <Text style={s.muted}>
          Сохраните реквизиты и сумму. Перед каждым переводом их можно изменить.
        </Text>
        {wallet.templates.map((t) => {
          const from = wallet.accounts.find((a) => a.account.id === t.accountId)!
          return (
            <View style={s.row} key={t.id}>
              <Pressable
                disabled={busy}
                style={s.flex}
                accessibilityRole="button"
                onPress={() => apply(t)}
              >
                <Text style={s.bold}>{t.title}</Text>
                <Text style={s.muted}>{templateRoute(t, wallet.accounts)}</Text>
                <Text style={s.link}>
                  {hidden ? '••••' : money(t.amount, false, from.account.currency)} ›
                </Text>
              </Pressable>
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                onPress={() =>
                  Alert.alert('Удалить шаблон?', t.title, [
                    { text: 'Отмена', style: 'cancel' },
                    {
                      text: 'Удалить',
                      style: 'destructive',
                      onPress: () =>
                        run(async () => {
                          await bank.removeTemplate(t.id)
                          await refresh()
                        }),
                    },
                  ])
                }
              >
                <Text style={s.danger}>Удалить</Text>
              </Pressable>
            </View>
          )
        })}
        {action('Создать шаблон', () => apply(), true)}
      </>
    )
  const unread = wallet.notices.filter((n) => !n.seen)
  const enabled = wallet.push.enabled
  const mark = (ids: string[]) =>
    run(async () => {
      await bank.read(ids)
      await refresh()
    })
  return (
    <>
      <Text style={s.title}>Уведомления</Text>
      {enabled || pushAvailable ? (
        <>
          {action(enabled ? 'Отключить push' : 'Включить push', () =>
            run(async () => {
              if (enabled) await bank.unsubscribe()
              else {
                let endpoint
                try {
                  endpoint = await register()
                } catch (e) {
                  Alert.alert('Уведомления', e instanceof Error ? e.message : 'Сервис недоступен')
                  return
                }
                await bank.subscribe(endpoint)
              }
              await refresh()
            }),
          )}
          <Text style={s.muted}>
            Только для этой сессии. Суммы и реквизиты не появятся на экране блокировки.
          </Text>
        </>
      ) : (
        <Text style={s.muted}>
          В этой сборке уведомления доступны внутри приложения. Для системных push нужна сборка с
          настройками EAS.
        </Text>
      )}
      {unread.length > 0 && action('Прочитать все', () => mark(unread.map((n) => n.id)))}
      {!wallet.notices.length && (
        <Text style={s.muted}>Здесь появятся сообщения о новых операциях и картах.</Text>
      )}
      {wallet.notices.map((n) => (
        <Pressable
          key={n.id}
          style={s.row}
          accessibilityRole="button"
          disabled={busy || n.seen}
          onPress={() => mark([n.id])}
        >
          <View style={s.flex}>
            <Text style={n.seen ? s.bold : s.link}>
              {n.seen ? '' : '● '}
              {n.title}
            </Text>
            <Text style={s.muted}>{new Date(n.createdAt).toLocaleString('ru-RU')}</Text>
          </View>
          {n.amount && n.currency && (
            <Text style={s.bold}>{hidden ? '••••' : money(n.amount, true, n.currency)}</Text>
          )}
        </Pressable>
      ))}
    </>
  )
}

export function Analytics({ current, hidden }: { current: Details; hidden: boolean }) {
  const s = personalStyles(useTheme().light)
  const [days, period] = useState<Period>(7)
  const [selected, select] = useState<number>()
  const { total, count, change, timeline, average, previous, lines } = expensesFor(
    current.expenses,
    days,
  )
  const max = Math.max(...timeline, 1)
  const fmt = (n: number) => (hidden ? '••••' : minorMoney(n, current.account.currency))
  const groups =
    selected === undefined
      ? lines
      : expensesFor(
          current.expenses.filter((r) => r.age === selected),
          days,
        ).lines
  const subtotal = selected === undefined ? total : timeline[days - selected - 1]
  return (
    <>
      <Text style={s.title}>Аналитика расходов</Text>
      <Text style={s.muted}>
        {current.account.name} · {current.account.currency} · по UTC
      </Text>
      <View style={s.row}>
        {periods.map((p) => (
          <Pressable
            key={p}
            accessibilityRole="button"
            onPress={() => {
              period(p)
              select(undefined)
            }}
            style={[s.flex, s.button, days === p && s.main]}
          >
            <Text style={s.bold}>{p === 1 ? 'Сегодня' : p + ' дней'}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.title}>{fmt(total)}</Text>
      <Text style={s.muted}>
        В среднем в день · {fmt(average)}
        {!hidden ? ' · Операций ' + count : ''}
      </Text>
      <Text style={s.muted}>
        {days === 1 ? 'Вчера' : 'Предыдущие ' + days + ' дней'} · {fmt(previous)}
        {!hidden && change !== null ? ' · ' + (change > 0 ? '+' : '') + change + '%' : ''}
      </Text>
      {!hidden && days > 1 && total > 0 && (
        <>
          <View style={s.bars}>
            {timeline.map((n, i) => {
              const age = days - i - 1
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={dayLabel(age) + ' ' + fmt(n)}
                  style={s.bar}
                  key={age}
                  onPress={() => select(selected === age ? undefined : age)}
                >
                  <View
                    style={{
                      height: Math.max((n * 104) / max, n ? 5 : 2),
                      backgroundColor: selected === age ? '#5ad8c4' : n ? '#ac8afa' : '#41414b',
                      borderRadius: 4,
                    }}
                  />
                </Pressable>
              )
            })}
          </View>
          <View style={s.row}>
            <Text style={s.muted}>{dayLabel(days - 1)}</Text>
            <Text style={s.muted}>Сегодня</Text>
          </View>
        </>
      )}
      <View style={s.row}>
        <Text style={s.bold}>
          {selected === undefined ? 'По категориям' : dayLabel(selected) + ' · ' + fmt(subtotal)}
        </Text>
        {selected !== undefined && (
          <Pressable onPress={() => select(undefined)}>
            <Text style={s.link}>Весь период</Text>
          </Pressable>
        )}
      </View>
      {groups.map((g) => (
        <View style={s.row} key={g.label}>
          <Text style={[s.flex, s.bold, { color: g.color }]}>
            {g.label}
            {!hidden ? ' · ' + Math.round((g.sum * 100) / subtotal) + '%' : ''}
          </Text>
          <Text style={s.bold}>{fmt(g.sum)}</Text>
        </View>
      ))}
      {!groups.length && <Text style={s.muted}>Расходов нет</Text>}
      <Text style={s.muted}>
        Учитываются покупки и переводы другим клиентам. Перемещения между своими счетами исключены.
      </Text>
    </>
  )
}

const personalStyles = (light: boolean) =>
  StyleSheet.create({
    flex: { flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    title: { fontSize: 23, color: light ? '#211e35' : 'white', fontWeight: '700' },
    bold: { fontSize: 14, color: light ? '#211e35' : 'white', fontWeight: '600' },
    muted: { fontSize: 14, lineHeight: 21, color: light ? '#68627e' : '#b7b5ca' },
    link: { fontSize: 15, color: light ? '#6b40cd' : '#bb9eff', fontWeight: '700' },
    button: {
      borderRadius: 14,
      backgroundColor: light ? '#e9e7f6' : '#292934',
      paddingVertical: 15,
      paddingHorizontal: 5,
      alignItems: 'center',
    },
    main: { backgroundColor: '#764ce8' },
    danger: { color: light ? '#af264e' : '#ff9d9d', paddingVertical: 12 },
    input: {
      backgroundColor: light ? '#f5f4fb' : '#101015',
      borderRadius: 14,
      padding: 15,
      color: light ? '#211e35' : 'white',
      fontSize: 16,
    },
    bars: { flexDirection: 'row', height: 104, gap: 3 },
    bar: { flex: 1, justifyContent: 'flex-end' },
    avatar: {
      width: 50,
      height: 50,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 25,
      borderWidth: 3,
    },
    initial: { fontSize: 20, fontWeight: '700', color: '#211638' },
  })
