import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import {
  blankHistory,
  chooseAction,
  defaultLayout,
  emptyFeed,
  filterFields,
  historyFeed,
  historyTypes,
  minorMoney,
  monthNote,
  monthStats,
  money,
  shortcuts,
  toggleWidget,
  widgets,
  client,
  type Details,
  type Feed,
  type FilterField,
  type HistoryFilter,
  type Layout,
  type Operation,
  type Shortcut,
  type Widget,
} from '@veyra/api-client'
import { appStyles, Button } from './Ui'
import { useTheme } from './Appearance'

function Choice({ text, active, choose }: { text: string; active: boolean; choose: () => void }) {
  const s = appStyles(useTheme().light)
  return (
    <Pressable
      onPress={choose}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[s.button, { paddingHorizontal: 12, minHeight: 40 }, active && s.primary]}
    >
      <Text style={[s.bold, active && { color: 'white' }]}>{text}</Text>
    </Pressable>
  )
}

export function LayoutEditor({
  initial,
  save,
  busy,
}: {
  initial: Layout
  save: (l: Layout) => void
  busy: boolean
}) {
  const s = appStyles(useTheme().light)
  const [layout, set] = useState(initial)
  const [index, select] = useState(0)
  return (
    <>
      <Text style={s.title}>Настроить главную</Text>
      <Text style={s.heading}>Быстрые действия</Text>
      <Text style={s.secondary}>
        Выберите позицию, затем действие для дебетовых карт. Уже выбранные кнопки поменяются местами.
      </Text>
      {layout.actions.map((k, i) => (
        <Choice
          key={i}
          text={i + 1 + ' · ' + shortcuts[k]}
          active={i === index}
          choose={() => select(i)}
        />
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {(Object.keys(shortcuts) as Shortcut[]).map((k) => (
          <Choice
            key={k}
            text={shortcuts[k]}
            active={k === layout.actions[index]}
            choose={() => set(chooseAction(layout, index, k))}
          />
        ))}
      </View>
      <Text style={s.heading}>Виджеты</Text>
      {[
        ...layout.widgets,
        ...(Object.keys(widgets) as Widget[]).filter((w) => !layout.widgets.includes(w)),
      ].map((w) => (
        <Choice
          key={w}
          text={(layout.widgets.includes(w) ? '✓  ' : '') + widgets[w]}
          active={layout.widgets.includes(w)}
          choose={() => set(toggleWidget(layout, w))}
        />
      ))}
      {layout.widgets.length === 2 && (
        <Button
          label="Поменять местами"
          onPress={() => set({ ...layout, widgets: [...layout.widgets].reverse() })}
        />
      )}
      <Button label="Сохранить главную" main disabled={busy} onPress={() => save(layout)} />
      <Button label="Стандартные настройки" disabled={busy} onPress={() => set(defaultLayout)} />
    </>
  )
}

export function Report({
  current,
  hidden,
  children,
}: {
  current: Details
  hidden: boolean
  children: ReactNode
}) {
  const s = appStyles(useTheme().light)
  const [monthly, pick] = useState(false)
  const [index, select] = useState(current.months.length - 1)
  const m = monthStats(current.months, index)
  const fmt = (n: string) => (hidden ? '••••' : money(n, false, current.account.currency))
  const minor = (n: number) => (hidden ? '••••' : minorMoney(n, current.account.currency))
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {['По дням', 'По месяцам'].map((text, i) => (
          <View key={text} style={s.fill}>
            <Choice text={text} active={monthly === !!i} choose={() => pick(!!i)} />
          </View>
        ))}
      </View>
      {!monthly ? (
        children
      ) : (
        <>
          <Text style={s.title}>По месяцам</Text>
          <Text style={s.secondary}>
            {current.account.name} · {current.account.currency} · UTC
          </Text>
          <View style={s.row}>
            <Text style={[s.bold, s.positive]}>● Поступления</Text>
            <Text style={s.link}>● Расходы</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 3 }}>
            {m.columns.map((col, i) => (
              <Pressable
                accessibilityRole="button"
                key={col.title}
                accessibilityLabel={col.title}
                accessibilityState={{ selected: index === i + 1 }}
                onPress={() => select(i + 1)}
                style={[
                  s.fill,
                  {
                    alignItems: 'center',
                    paddingVertical: 12,
                    borderRadius: 10,
                    gap: 9,
                    backgroundColor: index === i + 1 ? '#9977ff30' : '#88889910',
                  },
                ]}
              >
                {!hidden && (
                  <View
                    style={{
                      height: 112,
                      flexDirection: 'row',
                      alignItems: 'flex-end',
                      gap: 3,
                      borderBottomWidth: 1,
                      borderColor: '#9696ad55',
                    }}
                  >
                    <View
                      style={{
                        height: col.income * 1.1,
                        width: 10,
                        backgroundColor: '#45c7ad',
                        borderRadius: 3,
                      }}
                    />
                    <View
                      style={{
                        height: col.spent * 1.1,
                        width: 10,
                        backgroundColor: '#9473ff',
                        borderRadius: 3,
                      }}
                    />
                  </View>
                )}
                <Text style={[index === i + 1 ? s.link : s.secondary, { fontSize: 12 }]}>
                  {col.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={s.heading}>{m.title}</Text>
          {[
            ['Поступило', fmt(m.selected.income)],
            ['Потрачено', fmt(m.selected.spent)],
            ['Разница', minor(m.net)],
            ['Расходы за ' + m.priorTitle, fmt(m.previous.spent)],
            [
              'Изменение расходов',
              (!hidden && m.difference > 0 ? '+' : '') +
                minor(m.difference) +
                (!hidden && m.change !== null ? ' · ' + (m.change > 0 ? '+' : '') + m.change + '%' : ''),
            ],
          ].map(([label, n]) => (
            <View key={label} style={s.row}>
              <Text style={[s.secondary, s.fill]}>{label}</Text>
              <Text style={s.bold}>{n}</Text>
            </View>
          ))}
          <Text style={s.secondary}>{monthNote}</Text>
        </>
      )}
    </>
  )
}

export function History({
  bank,
  current,
  render,
}: {
  bank: ReturnType<typeof client>
  current: Details
  render: (op: Operation) => ReactNode
}) {
  const s = appStyles(useTheme().light)
  const [filter, set] = useState<HistoryFilter>(blankHistory)
  const [expanded, expand] = useState(false)
  const [feed, show] = useState<Feed>(emptyFeed)
  const reader = useRef<ReturnType<typeof historyFeed> | null>(null)
  const id = current.account.id,
    latest = current.operations[0]?.id
  useEffect(() => {
    const connection = historyFeed(bank, id, filter, show)
    reader.current = connection
    return connection.stop
  }, [filter, id, latest, bank])
  return (
    <>
      <TextInput
        value={filter.query}
        maxLength={80}
        onChangeText={(query) => set({ ...filter, query })}
        style={s.input}
        placeholderTextColor="#9691a8"
        placeholder="Название, категория или сумма"
        accessibilityLabel="Поиск операций"
      />
      <View style={{ flexDirection: 'row', gap: 7, flexWrap: 'wrap' }}>
        {(Object.keys(historyTypes) as HistoryFilter['type'][]).map((k) => (
          <Choice
            key={k}
            text={historyTypes[k]}
            active={filter.type === k}
            choose={() => set({ ...filter, type: k })}
          />
        ))}
      </View>
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => expand(!expanded)}
        >
          <Text style={s.link}>Даты и сумма {expanded ? '−' : '+'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            expand(false)
            set(blankHistory)
          }}
        >
          <Text style={s.link}>Сбросить</Text>
        </Pressable>
      </View>
      {expanded && (
        <>
          <Text style={s.secondary}>Даты по UTC · суммы в {current.account.currency}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {(Object.keys(filterFields) as FilterField[]).map((key) => {
              const isDate = key === 'from' || key === 'to'
              return (
                <View style={{ width: '48%', gap: 4 }} key={key}>
                  <Text style={s.secondary}>{filterFields[key]}</Text>
                  <TextInput
                    accessibilityLabel={filterFields[key]}
                    style={[s.input, { fontSize: 14, paddingHorizontal: 9 }]}
                    placeholderTextColor="#9691a8"
                    maxLength={isDate ? 10 : 15}
                    keyboardType={isDate ? 'number-pad' : 'decimal-pad'}
                    value={filter[key]}
                    placeholder={isDate ? 'ГГГГ-ММ-ДД' : '0,00'}
                    onChangeText={(v) => {
                      const digits = v.replace(/[^0-9]/g, '').slice(0, 8)
                      set({
                        ...filter,
                        [key]: isDate
                          ? [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)]
                              .filter(Boolean)
                              .join('-')
                          : v,
                      })
                    }}
                  />
                </View>
              )
            })}
          </View>
        </>
      )}
      {feed.items.map(render)}
      {feed.busy && <Text style={s.secondary}>Ищем операции…</Text>}
      {feed.error && <Text style={s.error}>{feed.error}</Text>}
      {!feed.busy && !feed.error && !feed.items.length && (
        <Text style={s.secondary}>Операций не найдено</Text>
      )}
      {!feed.busy && (feed.error || feed.next) && (
        <Button
          label={feed.error ? 'Повторить' : 'Показать ещё'}
          onPress={() => reader.current?.load()}
        />
      )}
    </>
  )
}
