import { useState, useRef, useEffect } from 'react'
import { AccessibilityInfo, Animated, View, Text, TextInput, Pressable, StyleSheet } from 'react-native'
import { randomUUID } from 'expo-crypto'
import {
  activeRate,
  available,
  budgetInfo,
  client,
  dayText,
  debt,
  financeLabels,
  loanTerms,
  money,
  monthName,
  partnerOffers,
  points,
  positive,
  rewardStats,
  type FinanceScreen,
  type Loan,
  type Product,
  type Wallet,
} from '@veyra/api-client'
import { useTheme } from './Appearance'

export function Settled({
  title,
  amount,
  earned,
}: {
  title: string
  amount: string
  earned?: string | null
}) {
  const s = theme(useTheme().light)
  const scale = useRef(new Animated.Value(1)).current
  const bonus = useRef(new Animated.Value(1)).current
  useEffect(() => {
    let alive = true
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (reduced || !alive) return
        scale.setValue(0.65)
        bonus.setValue(0)
        Animated.sequence([
          Animated.spring(scale, { toValue: 1, tension: 130, friction: 8, useNativeDriver: true }),
          Animated.timing(bonus, { toValue: 1, duration: 280, useNativeDriver: true }),
        ]).start()
      })
      .catch(() => {})
    return () => {
      alive = false
      scale.stopAnimation()
      bonus.stopAnimation()
    }
  }, [scale, bonus])
  return (
    <View style={[s.box, { alignItems: 'center' }]}>
      <Animated.Text style={[s.green, { fontSize: 42, transform: [{ scale }] }]}>✓</Animated.Text>
      <Text style={s.label}>{title}</Text>
      <Text style={s.title}>{amount}</Text>
      {earned != null && (
        <Animated.Text
          accessibilityLiveRegion="polite"
          style={[
            s.green,
            {
              opacity: bonus,
              transform: [
                { translateY: bonus.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
              ],
            },
          ]}
        >
          Начислено {points(earned)}
        </Animated.Text>
      )}
    </View>
  )
}
type Props = {
  screen: FinanceScreen
  wallet: Wallet
  bank: ReturnType<typeof client>
  hidden: boolean
  busy: boolean
  run: (task: () => Promise<void>) => Promise<void>
  refresh: () => Promise<Wallet | undefined>
  close: (index?: number) => void
}
export function Finance({ screen, wallet, bank, hidden, busy, run, refresh, close }: Props) {
  const { light } = useTheme()
  const s = theme(light)
  const p = wallet.cashback
  const card = wallet.accounts.find((a) => a.card.creditLimit)
  const [installments, loanTab] = useState(false)
  const [value, edit] = useState('')
  const [months, term] = useState(12)
  const [quote, calculate] = useState<Loan>()
  const [picked, pick] = useState<string>()
  const [pending, confirm] = useState<{ cmd: Product; label: string; key: string }>()
  const [success, finish] = useState('')
  const [year, period] = useState(false)
  const [index, focus] = useState<number>()
  const [expanded, expand] = useState(false)
  const fmt = (n: string) => (hidden ? '••••' : money(n))
  const offer = p.offers.find((o) => o.id === picked)
  const loan = wallet.loan ?? quote
  const heading = (
    <Text style={s.title}>{screen === 'credit' ? 'Кредиты и карты' : financeLabels[screen]}</Text>
  )
  const btn = (title: string, press: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={press}
      style={[s.button, primary && s.selected, busy && { opacity: 0.55 }]}
    >
      <Text style={[s.label, { textAlign: 'center' }, primary && { color: 'white' }]}>{title}</Text>
    </Pressable>
  )
  const meter = (percent: number) => (
    <View style={s.track}>
      <View
        style={{
          width: (percent + '%') as `${number}%`,
          height: 6,
          backgroundColor: percent >= 100 ? '#e98f62' : '#9464ff',
        }}
      />
    </View>
  )
  const field = (title: string, placeholder: string) => (
    <>
      <Text style={s.label}>{title}</Text>
      <TextInput
        accessibilityLabel={title}
        value={value}
        onChangeText={(v) => {
          edit(v)
          calculate(undefined)
        }}
        editable={!busy}
        maxLength={11}
        placeholder={placeholder}
        placeholderTextColor={light ? '#666079' : '#aaa6c1'}
        keyboardType="decimal-pad"
        style={s.input}
      />
    </>
  )
  function ask(cmd: Product, label: string) {
    confirm({ cmd, label, key: randomUUID() })
  }
  if (success) return <Settled title="Готово" amount={success} />
  if (pending)
    return (
      <>
        {heading}
        <View style={s.box}>
          <Text style={s.label}>{pending.label}</Text>
          <Text style={s.sub}>
            {pending.cmd.action === 'LOAN'
              ? 'Кредит поступит на основной счёт. Вносите платежи вручную.'
              : pending.cmd.action === 'CREDIT'
                ? 'Только покупки. 55 дней без процентов с первой покупки.'
                : 'Спишем с основного счёта.'}
          </Text>
        </View>
        {btn(
          'Подтвердить',
          () =>
            run(async () => {
              const result = await bank.product(pending.cmd, pending.key)
              const next = await refresh()
              if (pending.cmd.action === 'CREDIT') {
                close(next?.accounts.findIndex((a) => a.account.id === result.id))
                return
              }
              finish(pending.cmd.action === 'LOAN' ? 'Кредит зачислен' : 'Платёж внесён')
            }),
          true,
        )}
        {btn('Назад', () => confirm(undefined))}
      </>
    )
  if (screen === 'earnings') {
    const stats = rewardStats(wallet, year)
    const peak = stats.series.reduce(
      (best, row, i) => (Number(row.amount) > Number(stats.series[best].amount) ? i : best),
      0,
    )
    const chosen = index != null && stats.series[index] ? index : peak
    const show = (v: string) => (hidden ? '••••' : points(v, false))
    return (
      <>
        {heading}
        <View style={s.row}>
          {[false, true].map((y) => (
            <View key={String(y)} style={{ flex: 1 }}>
              {btn(
                y ? '12 месяцев' : 'Месяц',
                () => {
                  period(y)
                  focus(undefined)
                },
                year === y,
              )}
            </View>
          ))}
        </View>
        <View style={s.box}>
          <Text style={s.sub}>Начислено · {year ? 'за 12 месяцев' : monthName(p)}</Text>
          <Text style={s.title}>{show(stats.total)}</Text>
          {!hidden && stats.groups.length > 0 && (
            <>
              <View style={{ height: 130, flexDirection: 'row', gap: 2 }}>
                {stats.series.map((b, i) => (
                  <Pressable
                    key={b.label}
                    accessibilityRole="button"
                    accessibilityLabel={b.label + ' ' + show(b.amount)}
                    onPress={() => focus(i)}
                    style={{ flex: 1, justifyContent: 'flex-end' }}
                  >
                    <View
                      style={{
                        height: Math.max(3, 1.3 * b.height),
                        backgroundColor: i === chosen ? '#905fff' : '#9e7ce878',
                        borderRadius: 3,
                      }}
                    />
                  </Pressable>
                ))}
              </View>
              <View style={s.row}>
                <Text style={s.sub}>{stats.series[0].label}</Text>
                <Text style={s.sub}>{stats.series[stats.series.length - 1].label}</Text>
              </View>
              <Text style={s.label}>
                {stats.series[chosen].label} · {show(stats.series[chosen].amount)}
              </Text>
            </>
          )}
        </View>
        {stats.groups.length === 0 && (
          <Text style={s.sub}>Пока нет начислений. Оплатите покупку картой.</Text>
        )}
        {stats.groups.map((g) => (
          <View key={g.title}>
            <Text style={s.label}>
              {g.title} · {show(g.amount)}
            </Text>
            {!hidden && meter(g.percent)}
          </View>
        ))}
        <Text style={s.sub}>По всем картам, включая уже обменянные баллы. Даты по UTC.</Text>
      </>
    )
  }
  if (screen === 'partners')
    return (
      <>
        {heading}
        <Text style={s.sub}>
          {monthName(p)} · +{p.boost} п. п. к кешбэку у одного партнёра.{' '}
          {p.partner
            ? 'Акция действует до конца месяца.'
            : 'Предложения учитывают ваши расходы. После подключения заменить партнёра нельзя.'}
        </Text>
        {partnerOffers(p).map((o) => {
          const rate = activeRate(p, o.id)
          return (
            <View key={o.id} style={s.box}>
              <Text style={s.label}>
                {o.merchant} · {p.partner ? rate + '%' : rate + '% → ' + (rate + p.boost) + '%'}
              </Text>
              <Text style={s.sub}>
                {o.title} · потрачено {fmt(o.spent)}
              </Text>
              {p.partner ? (
                <Text style={s.green}>Подключено</Text>
              ) : (
                btn(
                  picked === o.id ? 'Подключить · ' + o.merchant : 'Выбрать',
                  () => {
                    if (picked !== o.id) {
                      pick(o.id)
                      return
                    }
                    void run(async () => {
                      await bank.partner(p.month, o.id)
                      await refresh()
                      pick(undefined)
                    })
                  },
                  picked === o.id,
                )
              )}
            </View>
          )
        })}
      </>
    )
  if (screen === 'budgets') {
    async function save(id: string, amount: string | null) {
      await bank.budget(p.month, id, amount)
      await refresh()
      pick(undefined)
    }
    return (
      <>
        {heading}
        <Text style={s.sub}>
          {monthName(p)} · лимиты покупок по всем картам. Сверх бюджета оплата не пройдёт. Валютные
          покупки считаются в рублях. Демо-магазин относится к «Покупкам».
        </Text>
        {offer ? (
          <>
            <Text style={s.label}>
              {offer.title} · потрачено {fmt(offer.spent)}
            </Text>
            {field('Бюджет на месяц, ₽', 'До 1 000 000')}
            {btn('Сохранить бюджет', () => run(() => save(offer.id, positive(value))), true)}
            {offer.budget && btn('Снять ограничение', () => run(() => save(offer.id, null)))}
            {btn('Все категории', () => pick(undefined))}
          </>
        ) : (
          p.offers.map((o) => (
            <Pressable
              key={o.id}
              accessibilityRole="button"
              style={s.box}
              disabled={busy}
              onPress={() => {
                pick(o.id)
                edit(o.budget && !hidden ? o.budget.replace('.', ',') : '')
              }}
            >
              <Text style={s.label}>{o.title} ›</Text>
              <Text style={s.sub}>
                {fmt(o.spent)} {o.budget ? 'из ' + fmt(o.budget) : '· без лимита'}
              </Text>
              {o.budget && !hidden && (
                <>
                  {meter(budgetInfo(o).percent)}
                  <Text style={s.sub}>Осталось {fmt(budgetInfo(o).left)}</Text>
                </>
              )}
            </Pressable>
          ))
        )}
      </>
    )
  }
  return (
    <>
      {heading}
      <View style={s.row}>
        {[false, true].map((t) => (
          <View key={String(t)} style={{ flex: 1 }}>
            {btn(
              t ? 'Кредит' : 'Карта',
              () => {
                loanTab(t)
                edit('')
                calculate(undefined)
                expand(false)
              },
              installments === t,
            )}
          </View>
        ))}
      </View>
      {!installments ? (
        <>
          <View style={s.box}>
            <Text style={s.sub}>{card ? 'Доступно для покупок' : 'Кредитный лимит'}</Text>
            <Text style={s.title}>{card ? fmt(available(card)) : '50 000 ₽'}</Text>
            {card && (
              <Text style={s.label}>
                Долг · {fmt(debt(card))} из {fmt(card.card.creditLimit!)}
              </Text>
            )}
          </View>
          <Text style={s.sub}>
            {card?.card.graceUntil
              ? card.card.overdue
                ? 'Срок истёк.'
                : 'Погасите до ' + new Date(card.card.graceUntil).toLocaleString('ru-RU') + '.'
              : '55 дней без процентов с первой покупки.'}{' '}
            Только для покупок. По окончании срока покупки приостанавливаются до полного погашения. В
            демо нет штрафов и процентов за просрочку.
          </Text>
          {card ? (
            <>
              {Number(debt(card)) > 0 && (
                <>
                  {field('Взнос с основного счёта, ₽', 'Введите сумму')}
                  {btn('Весь долг', () => edit(debt(card).replace('.', ',')))}
                  {btn(
                    'Внести платёж',
                    () =>
                      run(async () => {
                        const amount = positive(value)
                        ask(
                          { action: 'PAY_CARD', planId: card.account.id, amount },
                          'Внести ' + money(amount) + ' на карту',
                        )
                      }),
                    true,
                  )}
                </>
              )}
              {btn('Перейти к карте', () => close(wallet.accounts.indexOf(card)))}
            </>
          ) : (
            btn(
              'Выпустить кредитную карту',
              () => ask({ action: 'CREDIT' }, 'Кредитная карта · 50 000 ₽'),
              true,
            )
          )}
        </>
      ) : (
        <>
          {!wallet.loan && (
            <>
              {field('Сумма кредита, ₽', 'От 1 000 до 500 000')}
              <Text style={s.sub}>18% годовых · срок в месяцах</Text>
              <View style={s.row}>
                {loanTerms.map((n) => (
                  <View key={n} style={{ flex: 1 }}>
                    {btn(
                      String(n),
                      () => {
                        term(n)
                        calculate(undefined)
                      },
                      months === n,
                    )}
                  </View>
                ))}
              </View>
              {!quote &&
                btn(
                  'Рассчитать платёж',
                  () => run(async () => calculate(await bank.quote(value, months))),
                  true,
                )}
            </>
          )}
          {loan && (
            <>
              <View style={s.box}>
                <Text style={s.sub}>
                  {wallet.loan
                    ? 'Ближайший платёж · ' + dayText(loan.schedule[loan.paid].due)
                    : 'Ежемесячный платёж'}
                </Text>
                <Text style={s.title}>{fmt(loan.schedule[loan.paid].amount)}</Text>
                <Text style={s.label}>
                  {fmt(loan.principal)} · {loan.annualRate}% · {loan.months} мес.
                </Text>
                <Text style={s.sub}>
                  Всего к возврату · {fmt(loan.total)}
                  {'\n'}Переплата · {fmt(loan.interest)}
                </Text>
                {wallet.loan && meter((loan.paid / loan.months) * 100)}
              </View>
              {btn(expanded ? 'Скрыть график' : 'График платежей', () => expand(!expanded))}
              {expanded &&
                loan.schedule.map((row) => (
                  <View key={row.number}>
                    <Text style={s.label}>
                      {row.number <= loan.paid ? '✓ ' : ''}
                      {dayText(row.due)} · {fmt(row.amount)}
                    </Text>
                    <Text style={s.sub}>
                      Проценты {fmt(row.interest)} · остаток {fmt(row.remaining)}
                    </Text>
                  </View>
                ))}
              <Text style={s.sub}>
                Платежи вносятся вручную. Можно внести следующий платёж заранее по рассчитанному графику.
              </Text>
              {wallet.loan
                ? btn(
                    'Внести следующий платёж',
                    () =>
                      ask(
                        { action: 'PAY_LOAN', planId: loan.id!, installment: loan.paid + 1 },
                        'Платёж №' + (loan.paid + 1) + ' · ' + money(loan.schedule[loan.paid].amount),
                      ),
                    true,
                  )
                : btn(
                    'Оформить кредит',
                    () =>
                      ask(
                        { action: 'LOAN', amount: loan.principal, months: loan.months },
                        money(loan.principal) + ' на ' + loan.months + ' мес. · 18% годовых',
                      ),
                    true,
                  )}
            </>
          )}
        </>
      )}
    </>
  )
}

const theme = (light: boolean) =>
  StyleSheet.create({
    box: { backgroundColor: light ? '#f2edff' : '#282339', borderRadius: 17, padding: 16, gap: 9 },
    input: {
      backgroundColor: light ? '#efecf7' : '#101015',
      borderRadius: 14,
      padding: 15,
      color: light ? '#211e35' : 'white',
      fontSize: 17,
    },
    title: { fontSize: 23, fontWeight: '700', color: light ? '#201b32' : 'white' },
    label: { fontSize: 15, fontWeight: '600', color: light ? '#211e35' : 'white' },
    sub: { fontSize: 14, lineHeight: 21, color: light ? '#635d78' : '#c3bfd5' },
    green: { fontSize: 17, fontWeight: '700', color: light ? '#126347' : '#63e2b9' },
    button: {
      borderRadius: 13,
      backgroundColor: light ? '#e8e4f6' : '#33323e',
      paddingVertical: 14,
      paddingHorizontal: 9,
    },
    selected: { backgroundColor: '#7546e3' },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 7 },
    track: {
      height: 6,
      borderRadius: 6,
      backgroundColor: '#9878e835',
      overflow: 'hidden',
      marginTop: 8,
    },
  })
