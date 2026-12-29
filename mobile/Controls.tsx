import { useEffect, useRef, useState } from 'react'
import { AppState, Text, TextInput, View, Pressable } from 'react-native'
import { randomUUID } from 'expo-crypto'
import {
  type CardData,
  type Details,
  type Wallet,
  type Operation,
  type FamilyOrder,
  type FamilyAction,
  familyAmount,
  familyCommand,
  familyDescription,
  familyLabels,
  familyHint,
  householdCategories,
  claimLabels,
  checkPin,
  client,
  money,
  points,
} from '@veyra/api-client'
import { useTheme } from './Appearance'
import { appStyles, Button } from './Ui'

type Props = {
  wallet: Wallet
  current: Details
  hidden: boolean
  bank: ReturnType<typeof client>
  run: (task: () => Promise<void>) => void
  busy: boolean
  refresh: () => Promise<Wallet | undefined>
}

export function Credentials({ current, bank, busy, run, refresh }: Props) {
  const s = appStyles(useTheme().light)
  const [data, show] = useState<CardData>()
  const [change, toggle] = useState(false)
  const [pin, edit] = useState('')
  const [next, choose] = useState('')
  const [repeat, verify] = useState('')
  const [saved, finish] = useState(false)
  const version = useRef(0)
  const required = current.card.pinSet || saved
  function clear() {
    version.current++
    edit('')
    choose('')
    verify('')
    show(undefined)
  }
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') clear()
    })
    return () => sub.remove()
  }, [])
  useEffect(() => {
    if (data) {
      const timer = setTimeout(clear, 30000)
      return () => clearTimeout(timer)
    }
  }, [data])
  const input = (label: string, value: string, set: (s: string) => void) => (
    <TextInput
      placeholder={label}
      accessibilityLabel={label}
      style={s.input}
      placeholderTextColor="#9691a8"
      secureTextEntry
      autoComplete="off"
      keyboardType="number-pad"
      maxLength={4}
      editable={!busy}
      value={value}
      onChangeText={set}
    />
  )
  return (
    <>
      <Text style={s.title}>Карта •••• {current.card.lastFour}</Text>
      <Text style={s.secondary}>
        Реквизиты учебные. Используйте отдельный тестовый PIN из четырёх цифр для покупок и просмотра
        реквизитов.
      </Text>
      {saved && !change && <Text style={s.positive}>PIN карты сохранён</Text>}
      {data ? (
        <>
          <Text style={s.bold}>Номер виртуальной карты</Text>
          <Text style={s.title} numberOfLines={1} adjustsFontSizeToFit>
            {data.number.match(/.{4}/g)?.join(' ')}
          </Text>
          <Text style={s.bold}>Действует до · {data.expiry}</Text>
          <Text style={s.bold}>Код безопасности · {data.code}</Text>
          <Text style={s.secondary}>Реквизиты скроются через 30 секунд</Text>
          <Button label="Скрыть реквизиты" onPress={clear} />
        </>
      ) : (
        <>
          {required && input(change ? 'Текущий PIN' : 'PIN карты', pin, edit)}
          {change && (
            <>
              {input('Новый PIN', next, choose)}
              {input('Повторите PIN', repeat, verify)}
            </>
          )}
          <Button
            main
            disabled={busy || (required && pin.length !== 4)}
            label={change ? 'Сохранить PIN' : 'Показать реквизиты'}
            onPress={() =>
              run(async () => {
                clear()
                const request = version.current
                if (change) {
                  checkPin(next, repeat)
                  await bank.setPin(current.account.id, next, pin)
                  finish(true)
                  toggle(false)
                  await refresh()
                } else {
                  const result = await bank.cardDetails(current.account.id, pin)
                  if (request === version.current && AppState.currentState === 'active') show(result)
                }
              })
            }
          />
          <Button
            disabled={busy}
            label={change ? 'Назад' : required ? 'Изменить PIN' : 'Установить PIN'}
            onPress={() => {
              clear()
              toggle(!change)
            }}
          />
        </>
      )}
    </>
  )
}

export function ReceiptDetails({
  op,
  wallet,
  current,
  refresh,
  bank,
  busy,
  run,
  pdf,
  hidden,
}: Props & { op: Operation; pdf: (id: string) => void }) {
  const s = appStyles(useTheme().light)
  const [action, pick] = useState<'REFUND' | 'DISPUTE'>()
  const [reason, write] = useState('')
  const claim = wallet.claims.find((c) => c.purchaseId === op.id)
  return (
    <>
      <Text style={s.title}>{op.description}</Text>
      <Text style={s.heading}>{hidden ? '••••' : money(op.amount, true, current.account.currency)}</Text>
      <Text style={s.secondary}>
        {new Date(op.bookedAt).toLocaleString('ru-RU')} · Демо{'\n'}
        {op.id}
      </Text>
      {op.cashback != null && (
        <Text style={s.positive}>
          Кешбэк · {op.rate}% · {hidden ? '••••' : points(op.cashback)}
        </Text>
      )}
      <Button label="Чек PDF" onPress={() => pdf(op.id)} />
      {op.cashback != null &&
        (claim ? (
          <>
            <Text style={s.bold}>{claimLabels[claim.status]}</Text>
            {claim.reason && <Text style={s.secondary}>{claim.reason}</Text>}
            {claim.refundId && (
              <>
                <Text style={s.secondary}>Кешбэк за эту покупку отменён.</Text>
                <Button label="Чек возврата PDF" onPress={() => pdf(claim.refundId!)} />
              </>
            )}
          </>
        ) : !action ? (
          <>
            <Button label="Вернуть покупку" onPress={() => pick('REFUND')} />
            <Button label="Оспорить" onPress={() => pick('DISPUTE')} />
          </>
        ) : (
          <>
            <Text style={s.heading}>{action === 'REFUND' ? 'Возврат покупки' : 'Открыть спор'}</Text>
            {action === 'DISPUTE' && (
              <TextInput
                placeholder="Причина спора"
                placeholderTextColor="#9691a8"
                style={s.input}
                maxLength={250}
                value={reason}
                onChangeText={write}
              />
            )}
            <Text style={s.secondary}>
              {action === 'DISPUTE' ? 'Решение примет оператор. При одобрении вернём ' : 'Вернём '}
              {money(op.amount.replace('-', ''), false, current.account.currency)} на эту карту и отменим{' '}
              {points(op.cashback, false)}. Если баллы уже потрачены, баланс баллов может стать
              отрицательным.
            </Text>
            <Button
              main
              disabled={busy || (action === 'DISPUTE' && !reason.trim())}
              label={action === 'REFUND' ? 'Подтвердить возврат' : 'Отправить спор'}
              onPress={() =>
                run(async () => {
                  await bank.purchaseCase(
                    op.id,
                    action,
                    action === 'DISPUTE' ? reason.trim() : undefined,
                  )
                  await refresh()
                })
              }
            />
            <Button disabled={busy} label="Отмена" onPress={() => pick(undefined)} />
          </>
        ))}
    </>
  )
}

export function Family({
  wallet,
  hidden,
  login,
  refresh,
  run,
  busy,
  bank,
}: Props & { login: () => void }) {
  const { account: a, invites } = wallet.family
  const s = appStyles(useTheme().light)
  const [draft, set] = useState<FamilyOrder>()
  const [pending, ask] = useState<{ data: FamilyOrder; key: string }>()
  const [value, edit] = useState('')
  const [name, type] = useState('')
  const [category, choose] = useState(householdCategories[0])
  const [notice, show] = useState('')
  function begin(action: FamilyAction, username?: string, id = a?.id) {
    set({ action, username, id })
    edit('')
    type('')
    show('')
  }
  const button = (action: FamilyAction, main = false) => (
    <Button main={main} label={familyLabels[action]} onPress={() => begin(action)} />
  )
  const amount = (value: string) => (hidden ? '••••' : money(value))
  return (
    <>
      <Text style={s.title}>Общий счёт</Text>
      {notice && <Text style={s.positive}>{notice}</Text>}
      {!wallet.customer.username ? (
        <>
          <Text style={s.secondary}>
            Войдите в демопрофиль, чтобы пригласить близких и вести общий бюджет.
          </Text>
          <Button main label="Войти в профиль" onPress={login} />
        </>
      ) : draft ? (
        <>
          {pending ? (
            <>
              <Text style={s.secondary}>Подтверждение</Text>
              <Text style={s.heading}>{familyDescription(pending.data)}</Text>
            </>
          ) : (
            <>
              <Text style={s.heading}>
                {familyLabels[draft.action]} {draft.username && '@' + draft.username}
              </Text>
              {draft.action === 'INVITE' && (
                <TextInput
                  style={s.input}
                  placeholder="Логин участника"
                  placeholderTextColor="#9691a8"
                  maxLength={25}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={name}
                  onChangeText={type}
                />
              )}
              {draft.action === 'SPEND' && (
                <View style={[s.row, { flexWrap: 'wrap' }]}>
                  {householdCategories.map((c) => (
                    <Pressable
                      accessibilityRole="button"
                      key={c}
                      style={[s.button, c === category && s.primary]}
                      onPress={() => choose(c)}
                    >
                      <Text style={[s.bold, c === category && { color: 'white' }]}>{c}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {familyAmount(draft.action) && (
                <TextInput
                  style={s.input}
                  placeholderTextColor="#9691a8"
                  placeholder={familyAmount(draft.action)}
                  maxLength={10}
                  keyboardType="decimal-pad"
                  value={value}
                  onChangeText={edit}
                />
              )}
            </>
          )}
          <Text style={s.secondary}>
            {draft.action === 'FUND'
              ? 'С основного счёта · ' + amount(wallet.accounts[0].balance)
              : draft.action === 'SPEND'
                ? 'Демо-оплата из семейного бюджета'
                : familyHint}
          </Text>
          <Button
            main
            disabled={busy}
            label={pending ? 'Подтвердить' : 'Продолжить'}
            onPress={() =>
              run(async () => {
                if (!pending) {
                  ask({ data: familyCommand(draft, value, name, category), key: randomUUID() })
                  return
                }
                await bank.family(pending.data, pending.key)
                await refresh()
                set(undefined)
                ask(undefined)
                show('Готово')
              })
            }
          />
          <Button
            disabled={busy}
            label="Назад"
            onPress={() => {
              if (pending) ask(undefined)
              else set(undefined)
            }}
          />
        </>
      ) : (
        <>
          {a ? (
            <>
              <Text style={s.secondary}>Баланс семьи</Text>
              <Text style={s.title}>{amount(a.balance)}</Text>
              <Text style={s.bold}>
                За месяц · {amount(a.spent)} из {amount(a.budget)}
              </Text>
              {!hidden && (
                <View style={{ height: 8, borderRadius: 6, backgroundColor: '#976aff36' }}>
                  <View
                    style={{
                      height: 8,
                      borderRadius: 6,
                      backgroundColor: '#966cff',
                      width: `${(100 * Number(a.spent)) / Number(a.budget)}%`,
                    }}
                  />
                </View>
              )}
              <Text style={s.secondary}>Бюджет обновляется первого числа по UTC</Text>
              {button('FUND', true)}
              {button('SPEND')}
              {a.owner && (
                <>
                  {button('LIMIT')}
                  {button('WITHDRAW')}
                </>
              )}
              <Text style={s.heading}>Участники</Text>
              {a.members.map((m) => (
                <View key={m.username} style={s.row}>
                  <Text style={[s.bold, s.fill]}>@{m.username}</Text>
                  <Text style={s.secondary}>
                    {m.owner ? 'Владелец' : m.accepted ? 'Участник' : 'Приглашение'}
                  </Text>
                  {a.owner && !m.owner && (
                    <Pressable accessibilityRole="button" onPress={() => begin('REMOVE', m.username)}>
                      <Text style={s.link}>Удалить</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              {a.owner ? button('INVITE') : button('LEAVE')}
              <Text style={s.heading}>Операции семьи</Text>
              {!a.history.length && <Text style={s.secondary}>Операций пока нет</Text>}
              {a.history.map((e, i) => (
                <View key={i} style={s.operation}>
                  <View style={s.fill}>
                    <Text style={s.bold}>{e.category}</Text>
                    <Text style={s.secondary}>
                      @{e.username} · {new Date(e.bookedAt).toLocaleDateString('ru-RU')}
                    </Text>
                  </View>
                  <Text style={s.bold}>
                    {hidden ? '••••' : money((e.kind === 'FUND' ? '' : '-') + e.amount, true)}
                  </Text>
                </View>
              ))}
            </>
          ) : (
            <>
              <Text style={s.secondary}>
                Создайте общий счёт с месячным бюджетом или примите приглашение.
              </Text>
              {button('CREATE', true)}
            </>
          )}
          {invites.map((i) => (
            <View key={i.id} style={{ gap: 10 }}>
              <Text style={s.bold}>Приглашение от @{i.username}</Text>
              {!a && (
                <Button
                  main
                  label="Принять приглашение"
                  onPress={() => begin('ACCEPT', i.username, i.id)}
                />
              )}
              <Button label="Отклонить приглашение" onPress={() => begin('DECLINE', i.username, i.id)} />
            </View>
          ))}
          <Text style={s.secondary}>{familyHint}</Text>
        </>
      )}
    </>
  )
}
