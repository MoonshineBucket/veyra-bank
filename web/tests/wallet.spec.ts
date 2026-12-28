import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { client, prepare } from '@veyra/api-client'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

test('demo transfer, receipt, search and card state survive reload', async ({ page }) => {
  await page.goto('/')
  const balance = page.getByRole('heading', { level: 1 })
  await expect(balance).toHaveText('80 419,50 ₽')
  await button(page, 'Перевести').click()
  await page.getByLabel('Сумма, ₽').fill('246,05')
  await button(page, 'Продолжить').click()
  await expect(page.getByRole('dialog')).toContainText('246,05 ₽')
  await button(page, 'Подтвердить').click()
  await button(page, 'Готово').click()
  await expect(balance).toHaveText('80 173,45 ₽')
  await button(page, 'Следующая карта').click()
  await expect(balance).toHaveText('45 246,05 ₽')
  await button(page, 'Все операции').click()
  await page.getByLabel('Поиск операций').fill('Между')
  await page.getByRole('dialog').getByText('Между своими счетами').click()
  await expect(page.getByRole('dialog')).toContainText('+246,05 ₽')
  await page.keyboard.press('Escape')
  await button(page, 'Карты').click()
  await button(page, 'Заморозить карту').click()
  await expect(button(page, 'Разморозить карту')).toBeVisible()
  await button(page, 'Закрыть').click()
  await page.reload()
  await expect(balance).toHaveText('80 173,45 ₽')
  await button(page, 'Следующая карта').click()
  await expect(page.getByText('Карта заморожена')).toBeVisible()
  await button(page, 'Оплатить').click()
  await page.getByLabel('Сумма, ₽').fill('50')
  await button(page, 'Продолжить').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('разморозьте')
})

test('narrow screen, registration, logout and return to funded wallet', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  let received = 0
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      if (payload === 'wallet.changed') received++
    }),
  )
  const user = 'tester' + randomUUID().slice(0, 8)
  const password = randomUUID()
  const fill = async () => {
    await page.getByLabel('Логин', { exact: true }).fill(user)
    await page.getByLabel('Пароль', { exact: true }).fill(password)
  }
  await page.goto('/')
  await button(page, 'Профиль').click()
  await button(page, 'Войти или зарегистрироваться').click()
  await button(page, 'Создать демопрофиль').click()
  await fill()
  await button(page, 'Зарегистрироваться').click()
  await expect(button(page, 'Профиль')).toBeVisible()
  await button(page, 'Пополнить').click()
  await page.getByLabel('Сумма, ₽').fill('1000')
  await button(page, 'Продолжить').click()
  await button(page, 'Подтвердить').click()
  await button(page, 'Готово').click()
  await expect(page.locator('h1')).toHaveText('81 419,50 ₽')
  await button(page, 'Профиль').click()
  await expect(page.getByRole('dialog')).toContainText('@' + user)
  await button(page, 'Выйти').click()
  await fill()
  await button(page, 'Войти').click()
  await expect(page.locator('h1')).toHaveText('81 419,50 ₽')
  await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBe(375)

  // Sign in independently through the same bearer transport used by the Expo client.
  const api = (process.env.VEYRA_API_URL || 'http://127.0.0.1:8090') + '/api/v1'
  const { token } = await client(api).session('login', user, password)
  const mobile = client(api, token)
  const [from, to] = (await mobile.wallet()).accounts
  expect(from.balance).toBe('81419.50')
  const before = received
  await mobile.transfer(prepare('OWN', from, to, '15,27', ''), randomUUID())
  await expect.poll(() => received, { timeout: 3500 }).toBeGreaterThan(before)
  await expect(page.locator('h1')).toHaveText('81 404,23 ₽')
  await mobile.logout()
  await button(page, 'Скрыть суммы').click()
  await expect(page.locator('h1')).not.toContainText('404')
})

test.describe('card gestures', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 720 } })
  test('swipe selects one account, wraps and preserves scroll and tap', async ({ page }) => {
    await page.goto('/')
    const card = button(page, 'Управление картой')
    const balance = page.locator('h1')
    await expect(balance).toHaveText('80 419,50 ₽')
    await page.evaluate(() => document.fonts.ready)
    const session = await page.context().newCDPSession(page)
    async function swipe(dx: number, dy = 2) {
      const area = await card.boundingBox()
      if (!area) throw new Error('Card missing')
      const origin = { x: area.x + area.width / 2, y: area.y + area.height / 2 }
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [origin] })
      for (let i = 1; i <= 5; i++)
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: origin.x + (dx * i) / 5, y: origin.y + (dy * i) / 5 }],
        })
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await swipe(-26)
    await expect(balance).toHaveText('80 419,50 ₽')
    for (const text of ['45 000,00 ₽', '0,00 $', '0,00 €', '80 419,50 ₽']) {
      await swipe(-112)
      await expect(balance).toHaveText(text)
    }
    await swipe(110)
    await expect(balance).toHaveText('0,00 €')
    await swipe(8, -130)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    await expect(balance).toHaveText('0,00 €')
    await card.tap()
    await expect(page.getByRole('dialog')).toContainText('Мои карты')
  })
})

test('drag and arrow keys switch to the issued card, including its limit and bonus', async ({
  page,
}) => {
  await page.goto('/')
  const card = button(page, 'Управление картой')
  const balance = page.locator('h1')
  await card.click()
  await button(page, 'Выпустить новую карту').click()
  await button(page, '$ · USD').click()
  await button(page, 'Закат').click()
  await button(page, 'Выпустить карту').click()
  await expect(balance).toHaveText('0,00 $')
  await expect(card).toHaveClass(/tone3/)
  const area = await card.boundingBox()
  if (!area) throw new Error('Card missing')
  await page.mouse.move(area.x + 170, area.y + 90)
  await page.mouse.down()
  await page.mouse.move(area.x + 66, area.y + 93, { steps: 5 })
  await page.mouse.up()
  await expect(balance).toHaveText('80 419,50 ₽')
  await card.hover()
  await page.mouse.wheel(80, 2)
  await page.mouse.wheel(75, 1)
  await expect(balance).toHaveText('45 000,00 ₽')
  await card.press('ArrowLeft')
  await expect(balance).toHaveText('80 419,50 ₽')
  await card.press('ArrowLeft')
  await expect(balance).toHaveText('0,00 $')
  await button(page, 'Пополнить').click()
  await page.getByLabel('Сумма, $').fill('20')
  await complete(page)
  await card.click()
  await page.getByLabel(/Дневной лимит покупок/).fill('5')
  await button(page, 'Сохранить лимит').click()
  await expect(page.getByRole('status')).toHaveText('Лимит сохранён')
  await button(page, 'Закрыть').click()
  await button(page, 'Оплатить').click()
  await page.getByLabel('Сумма, $').fill('5')
  await complete(page)
  await expect(balance).toHaveText('15,00 $')
  await page.getByRole('button', { name: /Кешбэк/ }).click()
  await expect(page.getByRole('dialog')).toContainText('4,50 ₽')
  await button(page, 'Зачислить на основной счёт').click()
  await button(page, 'Следующая карта').click()
  await expect(balance).toHaveText('80 424,00 ₽')
})

async function complete(page: Page) {
  for (const name of ['Продолжить', 'Подтвердить', 'Готово']) await button(page, name).click()
}

test('exchange quotes, currency-specific balances and savings', async ({ page }) => {
  await page.goto('/')
  const balance = page.locator('h1')
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: /Обмен валют/ }).click()
  await page.getByLabel('Сумма, ₽').fill('900')
  await expect(dialog).toContainText('10,00 $')
  await complete(page)
  await expect(balance).toHaveText('79 519,50 ₽')
  await button(page, 'Следующая карта').click()
  await button(page, 'Следующая карта').click()
  await expect(balance).toHaveText('10,00 $')
  await expect(page.locator('.recent')).toContainText('+10,00 $')
  await button(page, 'Предыдущая карта').click()
  await button(page, 'Предыдущая карта').click()
  const savings = page.locator('.shortcuts').getByRole('button', { name: /Сбережения/ })
  await savings.click()
  await button(page, 'Создать цель').click()
  await page.getByLabel('Название цели').fill('Поездка')
  await page.getByLabel('Хочу накопить, ₽').fill('1000')
  await button(page, 'Создать цель').click()
  await expect(dialog).toHaveCount(0)
  await savings.click()
  await dialog.getByText('Поездка').click()
  await page.getByLabel('Взнос, ₽').fill('220')
  await button(page, 'Пополнить с основного счёта').click()
  await expect(balance).toHaveText('79 299,50 ₽')
  await savings.click()
  await expect(dialog).toContainText('220,00 ₽ из 1 000,00 ₽')
  await button(page, 'Открыть вклад').click()
  await page.getByLabel('Сумма вклада, ₽').fill('500')
  await button(page, 'Открыть вклад').click()
  await expect(balance).toHaveText('78 799,50 ₽')
})

test('save without paying, edit, confirm once, read notice and remove template', async ({ page }) => {
  await page.goto('/')
  const balance = page.locator('h1')
  const dialog = page.getByRole('dialog')
  const list = page.locator('.shortcuts').getByRole('button', { name: /Шаблоны/ })
  await list.click()
  await button(page, 'Создать шаблон').click()
  await page.getByLabel('Название шаблона').fill('Отпуск')
  await page.getByLabel('Сумма, ₽').fill('250')
  await button(page, 'Сохранить шаблон').click()
  const item = dialog.locator('.use-template')
  await expect(item).toContainText('Отпуск')
  await expect(balance).toHaveText('80 419,50 ₽')
  await item.click()
  await button(page, 'Изменить шаблон').click()
  await page.getByLabel('Сумма, ₽').fill('107,55')
  await button(page, 'Сохранить шаблон').click()
  await expect(item).toContainText('107,55 ₽')
  await item.click()
  await expect(page.getByLabel('Сумма, ₽')).toHaveValue('107,55')
  await complete(page)
  await expect(balance).toHaveText('80 311,95 ₽')
  await expect(button(page, 'Уведомления')).toContainText('1')
  await button(page, 'Уведомления').click()
  await expect(dialog).toContainText('−107,55 ₽')
  await button(page, 'Прочитать все').click()
  await expect(dialog.getByText('Прочитать все')).toHaveCount(0)
  await button(page, 'Закрыть').click()
  await list.click()
  await button(page, 'Удалить Отпуск').click()
  await button(page, 'Удалить шаблон').click()
  await expect(item).toHaveCount(0)
  await page.reload()
  await expect(balance).toHaveText('80 311,95 ₽')
  await expect(button(page, 'Уведомления')).toHaveText('')
})

test('personal preferences and full-period analytics on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await button(page, 'Профиль').click()
  await button(page, 'Настройки профиля').click()
  await page.getByLabel('Имя в приложении').fill('Мария')
  await button(page, 'Лагуна').click()
  await page.getByLabel('Скрывать суммы при входе').check()
  await button(page, 'Сохранить изменения').click()
  await expect(page.locator('h1')).toContainText('••••')
  await page.reload()
  await expect(page.locator('h1')).toContainText('••••')
  await expect(button(page, 'Профиль')).toContainText('Мария')
  await button(page, 'Аналитика расходов').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).not.toContainText('580,50')
  await button(page, 'Закрыть').click()
  await button(page, 'Показать суммы').click()
  await button(page, 'Открыть аналитику расходов').click()
  await expect(dialog).toContainText('4 580,50 ₽')
  await expect(dialog.locator('.bars button')).toHaveCount(7)
  await button(page, '30 дней').click()
  await expect(dialog.locator('.bars button')).toHaveCount(30)
  await dialog.locator('.bars button').nth(27).click()
  await expect(dialog.getByText('Продукты', { exact: false })).toBeVisible()
  await expect(dialog.getByText('Транспорт', { exact: false })).toHaveCount(0)
  await button(page, 'Весь период').click()
  await expect(dialog.getByText('Транспорт', { exact: false })).toBeVisible()
  await expect(dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).resolves.toBeTruthy()
  await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBe(375)
})

test('browser notifications are opt-in and can be disabled again', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await page.addInitScript(() => {
    // Replace the remote provider. The real worker and authenticated device routes are used.
    const fake = { endpoint: 'https://web.push.apple.com/VeyraTestOnly', unsubscribe: async () => true }
    Object.defineProperty(PushManager.prototype, 'getSubscription', { value: async () => null })
    Object.defineProperty(PushManager.prototype, 'subscribe', { value: async () => fake })
  })
  await page.goto('/')
  await button(page, 'Уведомления').click()
  await button(page, 'Включить push').click()
  await expect(button(page, 'Отключить push')).toBeVisible()
  await button(page, 'Отключить push').click()
  await expect(button(page, 'Включить push')).toBeVisible()
  await expect(
    page.evaluate(async () => (await navigator.serviceWorker.ready).active?.scriptURL),
  ).resolves.toMatch(/notifications[.]js$/)
})

test('an empty web push shows no details and a click opens the inbox', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  const session = await context.newCDPSession(page)
  const registrations = new Map<string, string>()
  session.on('ServiceWorker.workerRegistrationUpdated', (data) => {
    for (const entry of data.registrations) registrations.set(entry.scopeURL, entry.registrationId)
  })
  await session.send('ServiceWorker.enable')
  await page.goto('/')
  await expect(page.locator('h1')).toBeVisible()
  const scope = await page.evaluate(async () => {
    await navigator.serviceWorker.register('/notifications.js')
    return (await navigator.serviceWorker.ready).scope
  })
  await expect.poll(() => registrations.has(scope)).toBe(true)
  await session.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(scope).origin,
    registrationId: registrations.get(scope)!,
    data: '',
  })
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const worker = await navigator.serviceWorker.ready
        return (await worker.getNotifications()).map((n) => [n.title, n.body])
      }),
    )
    .toEqual([['Veyra', 'Новая операция в демобанке']])
  const worker = context.serviceWorkers().find((entry) => entry.url().endsWith('/notifications.js'))!
  await worker.evaluate(`(async()=>{
    const [notification]=await self.registration.getNotifications()
    self.dispatchEvent(new NotificationEvent('notificationclick',{notification}))
  })()`)
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Уведомления')
})

test('an FX template restores the source account and recomputes the quote', async ({ page }) => {
  await page.goto('/')
  await page.locator('.shortcuts').getByText('Обмен валют').click()
  await page.getByLabel('Сумма, ₽').fill('900')
  await button(page, 'Сохранить как шаблон').click()
  await page.getByLabel('Название шаблона').fill('В доллары')
  await button(page, 'Сохранить шаблон').click()
  await expect(page.locator('.use-template')).toContainText('В доллары')
  await button(page, 'Закрыть').click()
  await button(page, 'Следующая карта').click()
  await expect(page.locator('h1')).toHaveText('45 000,00 ₽')
  await page.locator('.shortcuts').getByText('Шаблоны').click()
  await page.locator('.use-template').click()
  await expect(page.locator('h1')).toHaveText('80 419,50 ₽')
  await page.getByLabel('Сумма, ₽').fill('180')
  await expect(page.getByRole('dialog')).toContainText('2,00 $')
  await complete(page)
  await expect(page.locator('h1')).toHaveText('80 239,50 ₽')
})
