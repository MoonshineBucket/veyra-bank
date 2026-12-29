import { useEffect, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import {
  type BillCode,
  type Wallet,
  type ServiceScreen,
  type Proposal,
  type Position,
  type ChatMessage,
  dayText,
  money,
  message,
  serviceLabels,
  billLabels,
  billStatus,
  billOrder,
  editBill,
  stockOrder,
  profitBars,
  senders,
  client,
} from '@veyra/api-client'
import { useTheme } from './Appearance'
import { appStyles, Button } from './Ui'

type Props = {
  wallet: Wallet
  hidden: boolean
  screen: ServiceScreen
  bank: ReturnType<typeof client>
  busy: boolean
  run: (task: () => Promise<void>) => void
  refresh: () => void
  done: () => void
  pdf: (id: string) => void
}

function Support({ bank, wallet, run, busy }: Props) {
  const s = appStyles(useTheme().light)
  const [messages, show] = useState<ChatMessage[]>([])
  const [text, edit] = useState('')
  const [limit, more] = useState(8)
  const [error, warn] = useState('')
  const notice = wallet.notices[0]?.id
  useEffect(() => {
    let active = true
    bank
      .history()
      .then((data) => {
        if (active)
          show((current) => ((current.at(-1)?.id ?? 0) > (data.at(-1)?.id ?? 0) ? current : data))
      })
      .catch((e) => {
        if (active) warn(message(e))
      })
    return () => {
      active = false
    }
  }, [bank, notice])
  return (
    <>
      <Text style={s.secondary}>
        Бот подскажет по переводам, картам и подпискам. История доступна оператору демобанка. Не
        отправляйте пароли или личные данные.
      </Text>
      {error && <Text style={s.error}>{error}</Text>}
      {messages.length > limit && <Button label="Ранее" onPress={() => more(limit + 10)} />}
      {messages.slice(-limit).map((m) => {
        const own = m.sender === 'CUSTOMER'
        return (
          <View
            key={m.id}
            style={[
              s.button,
              {
                alignSelf: own ? 'flex-end' : 'flex-start',
                alignItems: 'flex-start',
                maxWidth: '92%',
                gap: 5,
              },
              own && s.primary,
            ]}
          >
            <Text style={[s.secondary, own && { color: 'white' }]}>
              {senders[m.sender]} · {new Date(m.createdAt).toLocaleString('ru-RU')}
            </Text>
            <Text style={[s.bold, own && { color: 'white' }]}>{m.body}</Text>
          </View>
        )
      })}
      <TextInput
        style={s.input}
        placeholder="Сообщение"
        placeholderTextColor="#9691a8"
        editable={!busy}
        maxLength={600}
        value={text}
        onChangeText={edit}
      />
      <Button
        main
        disabled={busy || !text.trim()}
        label="Отправить"
        onPress={() =>
          run(async () => {
            show(await bank.ask(text))
            warn('')
            edit('')
          })
        }
      />
    </>
  )
}

function Portfolio({
  wallet,
  hidden,
  trade,
}: {
  wallet: Wallet
  hidden: boolean
  trade: (p: Position) => void
}) {
  const s = appStyles(useTheme().light)
  const [day, pick] = useState(29)
  const values = profitBars(wallet.portfolio)
  return (
    <>
      <Text style={s.secondary}>Стоимость портфеля</Text>
      <Text style={s.title}>{hidden ? '••••' : money(wallet.portfolio.value)}</Text>
      <Text style={s.bold}>
        Прибыль за всё время · {hidden ? '••••' : money(wallet.portfolio.profit, true)}
      </Text>
      {!hidden && (
        <>
          <View style={[s.row, { height: 92, gap: 1 }]}>
            {values.map((p, i) => (
              <Pressable
                key={p.day}
                accessibilityRole="button"
                accessibilityLabel={dayText(p.day) + ' · ' + money(p.profit, true)}
                style={{ flex: 1, height: 92, backgroundColor: i === day ? '#966dff29' : 'transparent' }}
                onPress={() => pick(i)}
              >
                <View
                  style={{
                    top: p.loss ? 46 : 46 - p.height,
                    height: p.height,
                    borderRadius: 4,
                    backgroundColor: p.loss ? '#e78286' : '#9670f8',
                  }}
                />
              </Pressable>
            ))}
          </View>
          <Text style={s.link}>
            {dayText(values[day].day)} · {money(values[day].profit, true)}
          </Text>
        </>
      )}
      <Text style={s.secondary}>
        Накопленная прибыль за 30 дней с учётом продаж. Цены учебных акций меняются раз в сутки.
      </Text>
      {wallet.portfolio.positions.map((p) => (
        <Pressable
          accessibilityRole="button"
          key={p.symbol}
          style={s.operation}
          onPress={() => trade(p)}
        >
          <View style={s.fill}>
            <Text style={s.bold}>{p.name}</Text>
            <Text style={s.secondary}>
              {p.symbol} · {hidden ? '••••' : p.units + ' шт.'}
            </Text>
          </View>
          <Text style={s.link}>{money(p.price)} ›</Text>
        </Pressable>
      ))}
    </>
  )
}

export function Services(props: Props) {
  const { wallet, hidden, screen, bank, run, busy, refresh, done, pdf } = props
  const s = appStyles(useTheme().light)
  const [creating, create] = useState(screen === 'bill')
  const [monthly, repeat] = useState(screen === 'subscriptions')
  const [code, select] = useState<BillCode>('MOBILE')
  const [ref, fill] = useState('')
  const [value, edit] = useState('')
  const [stock, trade] = useState<Position>()
  const [sell, side] = useState(false)
  const [order, confirm] = useState<{ offer: Proposal; key: string }>()
  const [result, finish] = useState('')
  const account = wallet.accounts[0]
  function preview(build: () => Proposal) {
    run(async () => confirm({ offer: build(), key: randomUUID() }))
  }
  if (order && result)
    return (
      <>
        <Text style={s.title}>{order.offer.success}</Text>
        <Text style={s.secondary}>{order.offer.detail}</Text>
        {order.offer.receipt && <Button label="Чек PDF" onPress={() => pdf(result)} />}
        <Button main label="Готово" onPress={done} />
      </>
    )
  if (order)
    return (
      <>
        <Text style={s.title}>{order.offer.title}</Text>
        <Text style={s.secondary}>{order.offer.detail}</Text>
        {order.offer.amount && (
          <>
            <Text style={s.title}>{money(order.offer.amount)}</Text>
            <Text style={s.bold}>
              {order.offer.data.action === 'SELL' ? 'Зачисление' : 'Списание'} · {account.account.name}
            </Text>
          </>
        )}
        <Button
          main
          disabled={busy}
          label="Подтвердить"
          onPress={() =>
            run(async () => {
              const receipt = await bank.product(order.offer.data, order.key)
              finish(receipt.id)
              refresh()
            })
          }
        />
        <Button disabled={busy} label="Назад" onPress={() => confirm(undefined)} />
      </>
    )
  return (
    <>
      <Text style={s.title}>
        {stock?.name ?? (creating && monthly ? 'Новая подписка' : serviceLabels[screen])}
      </Text>
      {screen === 'support' && <Support {...props} />}
      {screen === 'market' && !stock && (
        <Portfolio
          wallet={wallet}
          hidden={hidden}
          trade={(p) => {
            trade(p)
            edit('1')
            side(false)
          }}
        />
      )}
      {stock && (
        <>
          <Text style={s.secondary}>
            {stock.symbol} · {money(stock.price)} за акцию · В портфеле {hidden ? '••••' : stock.units}{' '}
            шт.
          </Text>
          <View style={s.row}>
            {['Купить', 'Продать'].map((action, i) => (
              <View style={s.fill} key={action}>
                <Button main={sell === !!i} label={action} onPress={() => side(!!i)} />
              </View>
            ))}
          </View>
          <Text style={s.bold}>Количество акций</Text>
          <TextInput
            style={s.input}
            keyboardType="number-pad"
            maxLength={7}
            value={value}
            onChangeText={edit}
          />
          <Button
            main
            label="Продолжить"
            onPress={() => preview(() => stockOrder(stock, value, sell))}
          />
          <Button label="К портфелю" onPress={() => trade(undefined)} />
        </>
      )}
      {screen === 'subscriptions' && !creating && (
        <>
          <Text style={s.secondary}>
            Спишем сумму раз в месяц с основного счёта. За день напомним об оплате.
          </Text>
          {!wallet.subscriptions.length && <Text style={s.bold}>Пока нет подписок</Text>}
          {wallet.subscriptions.map((b) => (
            <View key={b.id} style={{ gap: 9 }}>
              <Text style={s.heading}>
                {billLabels[b.service]} · {hidden ? '••••' : money(b.amount)}
              </Text>
              <Text style={s.secondary}>
                {hidden ? '••••' : b.reference} · {billStatus[b.status]}
              </Text>
              {b.status === 'ACTIVE' && (
                <Text style={s.secondary}>Следующее списание · {dayText(b.nextDue)}</Text>
              )}
              <Button
                label={b.status === 'ACTIVE' ? 'Приостановить' : 'Возобновить'}
                onPress={() => preview(() => editBill(b, b.status === 'ACTIVE' ? 'PAUSE' : 'RESUME'))}
              />
              <Button label="Отменить подписку" onPress={() => preview(() => editBill(b, 'CANCEL'))} />
            </View>
          ))}
          <Button main label="Новая подписка" onPress={() => create(true)} />
        </>
      )}
      {creating && (
        <>
          <Text style={s.secondary}>Используйте вымышленные реквизиты. Все платежи виртуальные.</Text>
          {(Object.keys(billLabels) as BillCode[]).map((k) => (
            <Button key={k} label={billLabels[k]} main={code === k} onPress={() => select(k)} />
          ))}
          <TextInput
            style={s.input}
            keyboardType="number-pad"
            autoComplete="off"
            maxLength={20}
            placeholder={code === 'MOBILE' ? 'Телефон без знака +' : 'Лицевой счёт'}
            placeholderTextColor="#9691a8"
            value={ref}
            onChangeText={fill}
          />
          <TextInput
            style={s.input}
            keyboardType="decimal-pad"
            maxLength={10}
            placeholder="Сумма, ₽"
            placeholderTextColor="#9691a8"
            value={value}
            onChangeText={edit}
          />
          {screen === 'bill' && (
            <View style={s.row}>
              {['Один раз', 'Ежемесячно'].map((mode, i) => (
                <View style={s.fill} key={mode}>
                  <Button main={monthly === !!i} label={mode} onPress={() => repeat(!!i)} />
                </View>
              ))}
            </View>
          )}
          <Text style={s.secondary}>
            {monthly ? 'Первое списание через месяц. ' : ''}
            {account.account.name} · {hidden ? '••••' : money(account.balance)}
          </Text>
          <Button
            main
            label="Продолжить"
            onPress={() => preview(() => billOrder(code, ref, value, monthly))}
          />
        </>
      )}
    </>
  )
}
