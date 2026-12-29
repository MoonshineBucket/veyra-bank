import { useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import {
  adjacent,
  client,
  shortcuts,
  expensesFor,
  minorMoney,
  available,
  debt,
  money,
  points,
  swipeStep,
  symbols,
  type Details,
  type Wallet,
  type Operation,
} from '@veyra/api-client'
import { appStyles } from './Ui'
import { History } from './Explore'
import { tones } from './Products'
import { useTheme } from './Appearance'

const paths = {
  home: 'M3 10 12 3 21 10V21H15V14H9V21H3Z',
  payments: 'M3 7H21L16 2M21 17H3L8 22',
  history: 'M3 12A9 9 0 1 0 6 5L3 8M3 3V8H8M12 7V12L16 14',
  services: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
  send: 'M4 20 19 5M6 5H19V18',
  plus: 'M4 12H20M12 4V20',
  card: 'M2 5H22V19H2ZM2 10H22M6 15H10',
  family:
    'M4.5 7A3.5 3.5 0 1 0 11.5 7A3.5 3.5 0 1 0 4.5 7ZM2 20V18Q2 13 8 13T14 18V20M15 4Q21 7 15 11M17 14Q22 15 22 20',
  phone: 'M6 2H18V22H6ZM10 18H14',
  star: 'M12 2 15 9 22 9 17 14 19 22 12 18 5 22 7 14 2 9 9 9Z',
  chart: 'M3 20V4M3 20H22M7 15L12 9 16 12 22 4',
  chat: 'M3 4H21V17H10L4 22V17H3ZM8 9H16M8 13H13',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12',
  hidden: 'M3 3 21 21M2 12Q4 8 7 7M10 5Q17 4 22 12L19 16M2 12Q8 21 16 18',
  next: 'M9 5 16 12 9 19',
  back: 'M15 5 8 12 15 19',
  calendar: 'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M8 15H10M14 15H16',
  qr: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14V17H18V21H21M21 14V16M14 21H15',
  bill: 'M5 3H19V22L15 19 12 22 9 19 5 22ZM9 8H15M9 13H13',
}
type Glyph = keyof typeof paths
function Icon({ name, color, size = 22 }: { name: Glyph; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
const tabs = { home: 'Главная', payments: 'Платежи', history: 'История', services: 'Сервисы' }
export type Tab = keyof typeof tabs
export function Dock({ tab, pick }: { tab: Tab; pick: (tab: Tab) => void }) {
  const { light } = useTheme()
  return (
    <View
      style={[
        styles.dock,
        { backgroundColor: light ? 'white' : '#1a1a22', borderColor: light ? '#e7e4f0' : '#30303d' },
      ]}
    >
      {(Object.keys(tabs) as Tab[]).map((k) => {
        const active = k === tab
        const color = active ? (light ? '#6941d6' : '#b49aff') : light ? '#696479' : '#a5a3b8'
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => pick(k)}
            style={styles.tab}
          >
            <View style={[styles.pill, active && { backgroundColor: '#976bff25' }]}>
              <Icon name={k} color={color} />
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color, fontSize: 12, fontWeight: active ? '700' : '500' }}
            >
              {tabs[k]}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const items = {
  OWN: ['Перевести', 'send'],
  TOP_UP: ['Пополнить', 'plus'],
  PURCHASE: ['Оплатить', 'card'],
  phone: ['По телефону и СБП', 'phone'],
  qr: ['Оплата по QR', 'qr'],
  bill: ['Оплата услуг', 'bill'],
  subscriptions: ['Подписки', 'calendar'],
  EXCHANGE: ['Обмен валют', 'payments'],
  templates: ['Шаблоны', 'bill'],
  schedules: ['По расписанию', 'history'],
  savings: ['Сбережения', 'plus'],
  rewards: ['Кешбэк', 'star'],
  family: ['Общий счёт', 'family'],
  analytics: ['Аналитика', 'chart'],
  credit: ['Кредиты', 'card'],
  market: ['Инвестиции', 'chart'],
  budgets: ['Бюджеты', 'bill'],
  partners: ['Предложения', 'star'],
  earnings: ['Динамика баллов', 'chart'],
  support: ['Поддержка', 'chat'],
  cards: ['Карты', 'card'],
  login: ['Войти', 'phone'],
} as const
type Target = keyof typeof items
type Props = {
  bank: ReturnType<typeof client>
  tab: Tab
  wallet: Wallet
  index: number
  select: (i: number) => void
  open: (k: Target | 'layout') => void
  hidden: boolean
  hide: (v: boolean) => void
  receipt: (op: Operation) => void
  pdf: () => void
  pick: (tab: Tab) => void
}
function useReducedMotion() {
  const [reduce, set] = useState(false)
  useEffect(() => {
    let alive = true
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (alive) set(v)
    })
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', set)
    return () => {
      alive = false
      sub.remove()
    }
  }, [])
  return reduce
}

function Face({
  data,
  hidden,
  hide,
  manage,
}: {
  data: Details
  hidden: boolean
  hide: () => void
  manage: () => void
}) {
  const { card, account } = data
  const s = appStyles(false)
  return (
    <LinearGradient
      colors={tones[card.design]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0.8 }}
      style={[s.card, { height: 202, overflow: 'hidden' }]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 340 202" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: 28 }, (_, i) => (
            <Path
              key={i}
              d={
                'M-10 ' +
                (160 + i * 3) +
                ' C135 ' +
                (45 + i * 6) +
                ' 206 ' +
                (284 - i * 6) +
                ' 355 ' +
                (18 - i * 3)
              }
              fill="none"
              stroke="#fff"
              strokeWidth={1.2}
              opacity={0.14}
            />
          ))}
        </Svg>
      </View>
      <View style={s.row}>
        <Text style={{ fontWeight: '900', fontSize: 21, color: 'white', letterSpacing: -0.8 }}>
          Veyra
        </Text>
        <Pressable
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Показать суммы' : 'Скрыть суммы'}
          onPress={hide}
        >
          <Icon name={hidden ? 'hidden' : 'eye'} color="#fff" />
        </Pressable>
      </View>
      <View>
        <Text style={{ fontSize: 13, color: '#ffffffd9' }}>
          {card.creditLimit ? 'Доступно по кредитной карте' : 'Баланс'} · {account.currency}
        </Text>
        <Text style={s.amount} adjustsFontSizeToFit numberOfLines={1}>
          {hidden
            ? '•••• ' + symbols[account.currency]
            : money(available(data), false, account.currency)}
        </Text>
      </View>
      <View style={s.row}>
        <Text style={{ fontWeight: '600', letterSpacing: 1.6, color: 'white' }}>
          •••• {hidden ? '••••' : card.lastFour}
        </Text>
        <Pressable accessibilityRole="button" hitSlop={9} onPress={manage}>
          <Text style={s.bold}>
            {card.bankHold ? 'Блокировка банка' : card.frozen ? 'Заморожена' : 'Управление'} ›
          </Text>
        </Pressable>
      </View>
    </LinearGradient>
  )
}

function Deck({ wallet, index, select, open, hidden, hide, reduce }: Props & { reduce: boolean }) {
  const { light } = useTheme()
  const s = appStyles(light)
  const count = wallet.accounts.length
  const [width, measure] = useState(0)
  const shift = useRef(new Animated.Value(0)).current
  const moving = useRef(false)
  const stride = width + 12
  const change = (step: number) => {
    if (moving.current) return
    const target = adjacent(index, step, count)
    if (reduce || !width) {
      shift.setValue(0)
      select(target)
      return
    }
    moving.current = true
    Animated.timing(shift, {
      toValue: -stride * step,
      duration: step ? 205 : 150,
      useNativeDriver: true,
    }).start(({ finished }) => {
      moving.current = false
      if (finished) select(target)
      shift.setValue(0)
    })
  }
  const origin = useRef<{ x: number; y: number } | null>(null)
  const pan = PanResponder.create({
    onStartShouldSetPanResponderCapture: ({ nativeEvent: e }) => {
      origin.current = e.touches.length === 1 && !moving.current ? { x: e.pageX, y: e.pageY } : null
      return false
    },
    onMoveShouldSetPanResponderCapture: (_, g) =>
      !!origin.current &&
      g.numberActiveTouches === 1 &&
      Math.abs(g.dx) > 10 &&
      Math.abs(g.dx) > 1.4 * Math.abs(g.dy),
    onPanResponderStart: (_, g) => {
      if (g.numberActiveTouches > 1) origin.current = null
    },
    onPanResponderMove: ({ nativeEvent: e }) => {
      if (!reduce && origin.current)
        shift.setValue(Math.max(-stride, Math.min(stride, e.pageX - origin.current.x)))
    },
    onPanResponderTerminate: () => change(0),
    onPanResponderRelease: ({ nativeEvent: e }) => {
      const start = origin.current
      origin.current = null
      change(start ? swipeStep(e.pageX - start.x, e.pageY - start.y, width) : 0)
    },
  })
  return (
    <>
      <View style={s.row}>
        {([-1, 0, 1] as const).map((step) =>
          step === 0 ? (
            <Text
              key={0}
              accessibilityLiveRegion="polite"
              numberOfLines={1}
              style={[s.bold, { flexShrink: 1 }]}
            >
              {wallet.accounts[index].account.name} · {index + 1}/{count}
            </Text>
          ) : (
            <Pressable
              key={step}
              accessibilityRole="button"
              hitSlop={9}
              accessibilityLabel={step < 0 ? 'Предыдущая карта' : 'Следующая карта'}
              onPress={() => change(step)}
            >
              <Icon name={step < 0 ? 'back' : 'next'} color={s.link.color} />
            </Pressable>
          ),
        )}
      </View>
      <View
        {...pan.panHandlers}
        style={{ height: 202, marginHorizontal: -22, overflow: 'hidden' }}
        onLayout={(e) => measure(e.nativeEvent.layout.width - 44)}
      >
        {width > 0 &&
          [-1, 0, 1].map((step) => {
            const item = wallet.accounts[adjacent(index, step, count)]
            return (
              <Animated.View
                key={step}
                accessibilityElementsHidden={step !== 0}
                importantForAccessibility={step ? 'no-hide-descendants' : 'auto'}
                pointerEvents={step ? 'none' : 'auto'}
                style={{
                  position: 'absolute',
                  width,
                  left: 22 + step * stride,
                  transform: [
                    { translateX: shift },
                    {
                      scale: shift.interpolate({
                        inputRange: [-(step + 1) * stride, -step * stride, (1 - step) * stride],
                        outputRange: [0.97, 1, 0.97],
                        extrapolate: 'clamp',
                      }),
                    },
                  ],
                }}
              >
                <Face
                  data={item}
                  hidden={hidden}
                  hide={() => hide(!hidden)}
                  manage={() => open('cards')}
                />
              </Animated.View>
            )
          })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginVertical: -7 }}>
        {wallet.accounts.map((d, i) => (
          <Pressable
            key={d.account.id}
            accessibilityRole="button"
            accessibilityState={{ selected: i === index }}
            accessibilityLabel={'Выбрать ' + d.account.name}
            onPress={() => {
              if (!moving.current) select(i)
            }}
            style={{ padding: 8 }}
          >
            <View style={[s.dot, i === index && s.primary, i === index && { width: 21 }]} />
          </Pressable>
        ))}
      </View>
    </>
  )
}

export function Dashboard(props: Props) {
  const { tab, wallet, index, open, hidden, pick, receipt, pdf } = props
  const data = wallet.accounts[index]
  const { account, card } = data
  const light = useTheme().light
  const s = appStyles(light)
  const reduce = useReducedMotion()
  const intro = useRef(new Animated.Value(1)).current

  useEffect(() => {
    if (reduce) {
      intro.setValue(1)
      return
    }
    intro.setValue(0)
    Animated.timing(intro, { toValue: 1, duration: 190, useNativeDriver: true }).start()
  }, [tab, reduce, intro])
  const narrow = useWindowDimensions().width < 360
  const recent = tab === 'home'
  function grid(keys: Target[], compact = false) {
    return (
      <View style={styles.grid}>
        {keys.map((k, i) => {
          const [label, icon] = items[k]
          const color = [
            s.link.color,
            light ? '#157767' : '#5bd5ba',
            light ? '#285eb6' : '#85adff',
            light ? '#b25632' : '#fcb280',
          ][i % 4]
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              onPress={() => open(k === 'phone' && !wallet.customer.username ? 'login' : k)}
              style={({ pressed }) => [
                styles.tile,
                compact ? { flex: 1, paddingHorizontal: narrow ? 6 : 10 } : { width: '48%' },
                { opacity: pressed ? 0.68 : 1, backgroundColor: light ? '#fff' : '#1d1d27' },
              ]}
            >
              <View style={[styles.badge, { backgroundColor: color + '20' }]}>
                <Icon name={icon} color={color} />
              </View>
              <Text
                numberOfLines={compact ? 1 : 2}
                adjustsFontSizeToFit
                style={[s.bold, { fontSize: compact ? (narrow ? 12 : 13) : 14 }]}
              >
                {compact && k in shortcuts ? shortcuts[k as keyof typeof shortcuts] : label}
              </Text>
              {k === 'family' && wallet.family.invites.length > 0 && (
                <Text style={s.link}>Приглашение</Text>
              )}
            </Pressable>
          )
        })}
      </View>
    )
  }
  const row = (op: Operation) => (
    <Pressable key={op.id} style={s.operation} accessibilityRole="button" onPress={() => receipt(op)}>
      <View style={[styles.badge, { backgroundColor: '#9878fa22' }]}>
        <Icon
          size={18}
          name={op.cashback != null ? 'card' : op.amount.startsWith('-') ? 'send' : 'plus'}
          color={s.link.color}
        />
      </View>
      <View style={s.fill}>
        <Text style={s.bold}>{op.description}</Text>
        <Text style={s.secondary}>{new Date(op.bookedAt).toLocaleDateString('ru-RU')}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', maxWidth: '48%' }}>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[s.bold, !op.amount.startsWith('-') && s.positive]}
        >
          {hidden ? '••••' : money(op.amount, true, account.currency)}
        </Text>
        {op.cashback != null && (
          <Text style={[s.secondary, s.positive]}>
            {hidden ? '••••' : points(op.cashback)} · {op.rate}%
          </Text>
        )}
      </View>
    </Pressable>
  )
  const weekly = expensesFor(data.expenses, 7)
  const peak = Math.max(1, ...weekly.timeline)
  return (
    <Animated.View
      style={{
        gap: 14,
        opacity: intro,
        transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [7, 0] }) }],
      }}
    >
      {recent ? (
        <View style={s.row}>
          <Text numberOfLines={1} style={[s.secondary, s.fill]}>
            {wallet.customer.displayName} · Демо
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Настроить главную"
            hitSlop={8}
            onPress={() => open('layout')}
          >
            <Text style={s.link}>Настроить</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={s.title}>{tabs[tab]}</Text>
      )}
      {tab !== 'services' && <Deck {...props} reduce={reduce} />}
      {(wallet.customer.paymentsPaused || card.bankHold) && (
        <Text style={s.error}>
          {wallet.customer.paymentsPaused
            ? 'Банк приостановил операции.'
            : 'Банк заблокировал покупки по карте.'}{' '}
          Обратитесь в поддержку.
        </Text>
      )}
      {(recent || tab === 'payments') && (
        <>
          {card.creditLimit && (
            <Text style={s.secondary}>
              Долг · {hidden ? '••••' : money(debt(data))}
              {card.overdue
                ? ' · Срок истёк'
                : card.graceUntil
                  ? ' · До ' + new Date(card.graceUntil).toLocaleDateString('ru-RU')
                  : ' · 55 дней без %'}
            </Text>
          )}
          {grid(
            card.creditLimit
              ? ['credit', 'PURCHASE']
              : recent
                ? wallet.home.actions
                : ['OWN', 'TOP_UP', 'PURCHASE'],
            true,
          )}
        </>
      )}
      {recent && (
        <View style={s.row}>
          <Pressable accessibilityRole="button" onPress={() => open('rewards')}>
            <Text style={s.link}>Кешбэк · {hidden ? '••••' : points(wallet.rewards, false)}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => open('family')}>
            <Text style={s.link}>Общий счёт{wallet.family.invites.length ? ' •' : ''} ›</Text>
          </Pressable>
        </View>
      )}
      {tab === 'payments' &&
        grid(['phone', 'qr', 'bill', 'subscriptions', 'EXCHANGE', 'templates', 'schedules', 'family'])}
      {tab === 'services' &&
        grid([
          'cards',
          'savings',
          'rewards',
          'family',
          'credit',
          'market',
          'budgets',
          'analytics',
          'partners',
          'earnings',
          'support',
        ])}
      {recent &&
        wallet.home.widgets.map((w) =>
          w === 'recent' ? (
            <View key={w} style={{ gap: 12 }}>
              <View style={s.row}>
                <Text style={s.heading}>Операции</Text>
                <Pressable accessibilityRole="button" onPress={() => pick('history')}>
                  <Text style={s.link}>Все операции ›</Text>
                </Pressable>
              </View>
              {!data.operations.length && <Text style={s.secondary}>Нет операций</Text>}
              {data.operations.slice(0, 4).map(row)}
            </View>
          ) : (
            <Pressable
              key={w}
              accessibilityRole="button"
              accessibilityLabel="Аналитика расходов"
              onPress={() => open('analytics')}
              style={[
                s.row,
                { backgroundColor: light ? 'white' : '#1d1d27', padding: 16, borderRadius: 18 },
              ]}
            >
              <View style={[s.fill, { gap: 5 }]}>
                <Text style={s.secondary}>Расходы за 7 дней</Text>
                <Text style={s.heading} adjustsFontSizeToFit numberOfLines={1}>
                  {hidden ? '••••' : minorMoney(weekly.total, account.currency)}
                </Text>
              </View>
              {!hidden && (
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'flex-end' }}>
                  {weekly.timeline.map((v, i) => (
                    <View
                      key={i}
                      style={{
                        height: Math.max(3, (38 * v) / peak),
                        width: 8,
                        borderRadius: 3,
                        backgroundColor: v ? s.link.color : '#88889955',
                      }}
                    />
                  ))}
                </View>
              )}
              <Icon name="next" color={s.link.color} />
            </Pressable>
          ),
        )}
      {tab === 'history' && (
        <>
          <View style={s.row}>
            <Pressable accessibilityRole="button" onPress={pdf}>
              <Text style={s.link}>Выписка PDF</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => open('analytics')}>
              <Text style={s.link}>Аналитика ›</Text>
            </Pressable>
          </View>
          <History key={account.id} bank={props.bank} current={data} render={row} />
        </>
      )}
    </Animated.View>
  )
}
const styles = StyleSheet.create({
  dock: { flexDirection: 'row', paddingVertical: 8, borderTopWidth: 1 },
  tab: { flex: 1, alignItems: 'center', gap: 4 },
  pill: { borderRadius: 18, paddingVertical: 5, paddingHorizontal: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' },
  tile: { minHeight: 92, padding: 12, borderRadius: 18, gap: 10 },
  badge: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})
