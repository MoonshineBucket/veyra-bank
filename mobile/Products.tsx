import { useTheme } from './Appearance'
import { useState, useRef } from 'react'
import { Pressable, Text, TextInput, StyleSheet, View, Alert } from 'react-native'
import { randomUUID } from 'expo-crypto'
import {
  client,
  ApiError,
  points,
  monthName,
  onlineInfo,
  reissueInfo,
  currencies,
  designs,
  message,
  money,
  palettes,
  positive,
  symbols,
  type Currency,
  type Design,
  type Product,
  type Details,
  type Wallet,
} from '@veyra/api-client'

export type Section = 'cards' | 'savings' | 'rewards'
export const tones: Record<Design, [string, string, string]> = {
  IRIS: ['#7c4fed', '#36207b', '#9663fd'],
  LAGOON: ['#177f94', '#114166', '#28a3a9'],
  SUNSET: ['#fa866b', '#97295d', '#e37191'],
  COBALT: ['#457ef5', '#102e81', '#386fff'],
}

export function Products({
  credentials,
  section,
  bank,
  account,
  wallet,
  hidden,
  done,
  busy,
  wait,
}: {
  credentials: () => void
  section: Section
  busy: boolean
  wait: (active: boolean) => void
  bank: ReturnType<typeof client>
  account: Details
  wallet: Wallet
  hidden: boolean
  done: (id?: string) => Promise<void>
}) {
  const s = productStyles(useTheme().light)
  const program = wallet.cashback
  const [picked, pickCategories] = useState(() =>
    program.offers.filter((o) => o.selected).map((o) => o.id),
  )
  const dirty = program.offers.some((o) => o.selected !== picked.includes(o.id))
  const [step, view] = useState<Section | 'issue' | 'goal' | 'deposit' | 'plan'>(section)
  const [design, pick] = useState<Design>('IRIS')
  const [currency, denominate] = useState<Currency>('RUB')
  const [value, edit] = useState('')
  const [limit, editLimit] = useState(account.card.dailyLimit ?? '')
  const [online, setOnline] = useState(false)
  const [single, setSingle] = useState(account.card.singleLimit ?? '')
  const [initial, setInitial] = useState('5000')
  const [confirming, confirm] = useState(false)
  const [title, name] = useState('')
  const [id, choose] = useState('')
  const plan = wallet.plans.find((p) => p.id === id)
  const retry = useRef<{ key: string; body: string } | null>(null)
  const fmt = (n: string, c: Currency = 'RUB') => (hidden ? '••••' : money(n, false, c))
  async function run(task: () => Promise<string | void>) {
    if (busy) return
    wait(true)
    try {
      const id = await task()
      await done(id || undefined)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'cashback_changed') await done()
      Alert.alert('Операция не выполнена', message(e))
    } finally {
      wait(false)
    }
  }
  function send(make: () => Product) {
    return run(async () => {
      const payload = make()
      const body = JSON.stringify(payload)
      if (retry.current?.body !== body) retry.current = { body, key: randomUUID() }
      const result = await bank.product(payload, retry.current.key)
      if (payload.action === 'ISSUE' || payload.action === 'ONLINE') return result.id
    })
  }
  function button(label: string, action: () => void, active = false) {
    return (
      <Pressable
        key={label}
        disabled={busy}
        onPress={action}
        accessibilityRole="button"
        style={[s.button, active && s.highlight]}
      >
        <Text style={[s.text, active && { color: 'white' }]}>{label}</Text>
      </Pressable>
    )
  }
  const amount = (
    <TextInput
      style={s.input}
      placeholder="Сумма, ₽"
      keyboardType="decimal-pad"
      placeholderTextColor="#a4a4b9"
      value={value}
      onChangeText={edit}
      maxLength={11}
    />
  )
  if (step === 'cards')
    return (
      <>
        <Text style={s.title}>Карта •••• {account.card.lastFour}</Text>
        <Text style={s.sub}>
          {account.account.name} · {designs[account.card.design]}
        </Text>
        {account.card.singleLimit && (
          <>
            <Text style={s.sub}>{confirming ? reissueInfo : onlineInfo}</Text>
            {confirming ? (
              <>
                {button(
                  'Подтвердить перевыпуск',
                  () => send(() => ({ action: 'REISSUE', planId: account.card.id })),
                  true,
                )}
                {button('Отмена', () => confirm(false))}
              </>
            ) : (
              <>
                <Text style={s.text}>Лимит одной покупки, {symbols[account.account.currency]}</Text>
                <TextInput
                  style={s.input}
                  accessibilityLabel="Лимит одной покупки"
                  keyboardType="decimal-pad"
                  maxLength={10}
                  value={single}
                  onChangeText={setSingle}
                />
                {button('Сохранить разовый лимит', () =>
                  send(() => ({
                    action: 'ONLINE_LIMIT',
                    planId: account.card.id,
                    amount: positive(single),
                  })),
                )}
                {button('Перевыпустить карту', () => confirm(true))}
              </>
            )}
          </>
        )}
        {button('Реквизиты и PIN', credentials)}
        {button(account.card.frozen ? 'Разморозить карту' : 'Заморозить карту', () =>
          run(() => bank.freeze(account.account.id, !account.card.frozen)),
        )}
        <Text style={s.text}>Дневной лимит покупок, {symbols[account.account.currency]}</Text>
        <TextInput
          style={s.input}
          placeholder="Без лимита"
          placeholderTextColor="#a4a4b9"
          keyboardType="decimal-pad"
          value={limit}
          maxLength={12}
          onChangeText={editLimit}
        />
        <Text style={s.sub}>
          Сегодня · {fmt(account.spentToday, account.account.currency)}. Новый день начинается в 00:00
          UTC. Для снятия лимита очистите поле.
        </Text>
        {button('Сохранить лимит', () => run(() => bank.limit(account.account.id, limit)), true)}
        {button('Выпустить новую карту', () => view('issue'))}
      </>
    )
  if (step === 'issue')
    return (
      <>
        <Text style={s.title}>Виртуальная карта</Text>
        <View style={s.row}>
          {button('Обычная', () => setOnline(false), !online)}
          {button('Интернет-карта', () => setOnline(true), online)}
        </View>
        {online && (
          <>
            <Text style={s.sub}>{onlineInfo}</Text>
            <Text style={s.text}>Лимит одной покупки, {symbols[currency]}</Text>
            <TextInput
              accessibilityLabel="Лимит одной покупки"
              style={s.input}
              keyboardType="decimal-pad"
              maxLength={10}
              value={initial}
              onChangeText={setInitial}
            />
          </>
        )}
        <Text style={s.sub}>Выпуск бесплатный. На новом счёте будет нулевой баланс.</Text>
        <View style={s.row}>
          {currencies.map((c) => button(c, () => denominate(c), c === currency))}
        </View>
        <View style={s.choices}>
          {palettes.map((d) => (
            <Pressable
              key={d}
              onPress={() => pick(d)}
              accessibilityRole="button"
              style={[
                s.design,
                { backgroundColor: tones[d][0], borderColor: design === d ? 'white' : 'transparent' },
              ]}
            >
              <Text style={[s.text, { color: 'white' }]}>
                {designs[d]} {d === design ? '✓' : ''}
              </Text>
            </Pressable>
          ))}
        </View>
        {button(
          'Выпустить карту',
          () =>
            send(() =>
              online
                ? { action: 'ONLINE', design, currency, amount: positive(initial) }
                : { action: 'ISSUE', design, currency },
            ),
          true,
        )}
      </>
    )
  if (step === 'rewards')
    return (
      <>
        <Text style={s.title}>Кешбэк · {hidden ? '••••' : points(wallet.rewards, false)}</Text>
        <Text style={s.sub}>
          {fmt(wallet.rewards)} · 1 балл = 1 ₽. Для валютных покупок используем учебный курс.
        </Text>
        {!dirty &&
          Number(wallet.rewards) > 0 &&
          button('Зачислить на основной счёт', () => send(() => ({ action: 'REDEEM' })))}
        <Text style={s.text}>
          Категории · {monthName(program)} · {picked.length}/{program.maximum}
        </Text>
        <Text style={s.sub}>
          Выберите до {program.maximum} категорий. Базовая ставка — {program.base}%. Акция партнёра
          суммируется с ней или с выбранной ставкой. Выбор можно менять до конца месяца по UTC. Изменения
          действуют только на новые покупки.
        </Text>
        {program.offers.map((o) => {
          const selected = picked.includes(o.id)
          const disabled = !selected && picked.length >= program.maximum
          return (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              disabled={disabled || busy}
              style={[s.button, selected && s.highlight, disabled && { opacity: 0.55 }]}
              onPress={() =>
                pickCategories(selected ? picked.filter((id) => id !== o.id) : [...picked, o.id])
              }
            >
              <Text style={[s.text, selected && { color: 'white' }]}>
                {selected ? '✓ ' : ''}
                {o.title} · {o.rate + (program.partner === o.id ? program.boost : 0)}%
                {program.partner === o.id && ' · акция'}
              </Text>
              <Text style={[s.sub, selected && { color: 'white' }]}>{o.merchant}</Text>
            </Pressable>
          )
        })}
        {dirty &&
          button('Сохранить категории', () => run(() => bank.cashback(program.month, picked)), true)}
        <Text style={s.sub}>В следующем месяце категории нужно выбрать заново.</Text>
      </>
    )
  if (step === 'savings')
    return (
      <>
        <Text style={s.title}>Сбережения</Text>
        <Text style={s.sub}>
          Пополнение и возврат через основной счёт · {fmt(wallet.accounts[0].balance)}
        </Text>
        {wallet.plans.map((p) => (
          <View key={p.id}>
            {button(p.title + ' · ' + fmt(p.balance), () => {
              choose(p.id)
              view('plan')
            })}
          </View>
        ))}
        {button('Создать цель', () => view('goal'), true)}
        {button('Открыть вклад', () => view('deposit'))}
      </>
    )
  if (step === 'plan')
    return !plan ? (
      <Text style={s.text}>План закрыт</Text>
    ) : (
      <>
        <Text style={s.title}>{plan.title}</Text>
        <Text style={s.text}>Баланс · {fmt(plan.balance)}</Text>
        {plan.maturity ? (
          <Text style={s.sub}>
            Проценты {fmt(plan.interest)} при закрытии с{' '}
            {new Date(plan.maturity).toLocaleString('ru-RU')}
          </Text>
        ) : (
          <>
            <Text style={s.sub}>Цель · {fmt(plan.target)}</Text>
            {Number(plan.balance) < Number(plan.target) && (
              <>
                {amount}
                {button(
                  'Пополнить с основного счёта',
                  () => send(() => ({ action: 'SAVE', planId: id, amount: positive(value) })),
                  true,
                )}
              </>
            )}
          </>
        )}
        {button(plan.maturity ? 'Закрыть вклад' : 'Закрыть цель', () =>
          Alert.alert(
            'Вернуть на основной счёт?',
            plan.maturity && !plan.matured
              ? 'Досрочно, без процентов.'
              : 'Средства вернутся на основной счёт.',
            [
              { text: 'Отмена', style: 'cancel' },
              { text: 'Подтвердить', onPress: () => send(() => ({ action: 'CLOSE', planId: id })) },
            ],
          ),
        )}
      </>
    )
  if (step === 'deposit')
    return (
      <>
        <Text style={s.title}>Вклад на 30 дней</Text>
        <Text style={s.sub}>
          12% годовых. Сумма спишется с основного счёта. При досрочном закрытии проценты не начисляются.
        </Text>
        {amount}
        {button(
          'Открыть вклад',
          () => send(() => ({ action: 'DEPOSIT', amount: positive(value) })),
          true,
        )}
      </>
    )
  return (
    <>
      <Text style={s.title}>Новая цель</Text>
      <TextInput
        style={s.input}
        placeholder="Название цели"
        placeholderTextColor="#a4a4b9"
        value={title}
        onChangeText={name}
        maxLength={40}
      />
      {amount}
      {button(
        'Создать цель',
        () => send(() => ({ action: 'GOAL', title, amount: positive(value) })),
        true,
      )}
    </>
  )
}

const productStyles = (light: boolean) =>
  StyleSheet.create({
    title: { fontSize: 24, color: light ? '#211e35' : 'white', fontWeight: '700' },
    text: { fontSize: 15, color: light ? '#211e35' : 'white', fontWeight: '600' },
    sub: { color: light ? '#68627e' : '#b8b6c8', lineHeight: 21 },
    input: {
      padding: 16,
      fontSize: 17,
      color: light ? '#211e35' : 'white',
      backgroundColor: light ? '#f5f4fb' : '#101015',
      borderRadius: 14,
    },
    button: {
      padding: 15,
      borderRadius: 15,
      backgroundColor: light ? '#e9e7f6' : '#292934',
      alignItems: 'center',
      flexGrow: 1,
    },
    highlight: { backgroundColor: '#8355f8' },
    row: { flexDirection: 'row', gap: 9 },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    design: { width: '47%', padding: 17, borderRadius: 14, borderWidth: 2 },
  })
