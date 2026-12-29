import { expect, test, type Page } from '@playwright/test'
import { randomUUID, randomInt } from 'node:crypto'
import { contactRows, normalizePhone, searchContacts } from '@veyra/api-client'

const click = async (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const dialog = (p: Page) => p.getByRole('dialog')
async function register(page: Page) {
  const username = 'tel' + randomUUID().slice(0, 8)
  await page.goto('/')
  await click(page, 'Профиль')
  await click(page, 'Войти или зарегистрироваться')
  await click(page, 'Создать демопрофиль')
  await page.getByLabel('Логин', { exact: true }).fill(username)
  await page.getByLabel('Пароль', { exact: true }).fill(randomUUID())
  await click(page, 'Зарегистрироваться')
  await expect(dialog(page)).toHaveCount(0)
  return username
}
async function confirm(page: Page) {
  await click(page, 'Подтвердить')
  await click(page, 'Готово')
  await expect(dialog(page)).toHaveCount(0)
}

test('phonebook keeps distinct numbers, searches locally and ignores invalid entries', () => {
  const rows = contactRows([
    {
      fullName: 'Ира',
      phones: [
        { number: '8 (000) 111-22-33' },
        { number: '+7 000 111 22 33' },
        { number: '+1 202 555 0110' },
      ],
    },
    { fullName: 'Игнат', phones: [{ number: '123' }, { number: null }] },
    { fullName: null, phones: [{ number: '0001112200' }] },
  ])
  expect(rows).toHaveLength(3)
  expect(searchContacts(rows, 'иРа')).toHaveLength(2)
  expect(searchContacts(rows, '8 000 111 22 33')).toEqual([{ name: 'Ира', phone: '+70001112233' }])
  expect(searchContacts(rows, '8 (000) 111')).toHaveLength(2)
  expect(searchContacts(rows, '2025550110')).toHaveLength(1)
  expect(searchContacts(rows, '0110')[0].phone).toBe('+12025550110')
  expect(searchContacts(rows, '2200')[0].name).toBe('Без имени')
  expect(normalizePhone('+7 000 111-22-33 доб. 7')).toBeNull()
  expect(normalizePhone('000 111‑22‑33')).toBe('+70001112233')
  expect(contactRows([])).toEqual([])
})

test('phone transfer resolves just the selected number and rechecks recipient', async ({
  browser,
  page,
}) => {
  test.setTimeout(80000)
  const receiver = await browser.newPage()
  const tail = String(randomInt(1000000, 10000000))
  const phone = '+7000' + tail
  try {
    const username = await register(receiver)
    await click(receiver, 'Профиль')
    await click(receiver, 'Номер для переводов')
    await receiver.getByLabel('Номер телефона').fill(phone)
    await click(receiver, 'Сохранить номер')
    await expect(dialog(receiver)).toHaveCount(0)
    await page.setViewportSize({ width: 375, height: 812 })
    await register(page)
    let lookups = 0
    page.on('request', (req) => {
      if (req.url().endsWith('/phone/resolve')) {
        expect(req.postDataJSON()).toEqual({ phone })
        lookups++
      }
    })
    await click(page, 'Перевести')
    await click(page, 'По номеру телефона')
    await page.getByLabel('Номер телефона').fill('8 (000) ' + tail)
    expect(lookups).toBe(0)
    await click(page, 'Найти получателя')
    await expect(dialog(page)).toContainText('@' + username)
    expect(lookups).toBe(1)
    await expect(page.getByLabel('Логин получателя')).toHaveCount(0)
    await page.getByLabel('Сумма, ₽').fill('51,50')
    await click(page, 'Продолжить')
    await expect(dialog(page)).toContainText(phone)
    await expect(dialog(page)).toContainText('@' + username)
    await confirm(page)
    await expect(receiver.locator('h1')).toHaveText('80 471,00 ₽')
    await expect(page.locator('h1')).toHaveText('80 368,00 ₽')
    await click(receiver, 'Профиль')
    await click(receiver, 'Номер для переводов')
    await click(receiver, 'Отвязать номер')
    await expect(dialog(receiver)).toHaveCount(0)
    await click(page, 'Перевести')
    await click(page, 'По номеру телефона')
    await page.getByLabel('Номер телефона').fill(phone)
    await click(page, 'Найти получателя')
    await expect(dialog(page).getByRole('alert')).toContainText('не найден')
  } finally {
    await receiver.close()
  }
})

test('service payment and monthly subscription lifecycle', async ({ page }) => {
  test.setTimeout(55000)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  for (const subscription of [false, true]) {
    await click(page, 'Оплата услуг')
    await page.getByRole('combobox', { name: 'Услуга', exact: true }).selectOption('UTILITIES')
    await page.getByLabel('Лицевой счёт').fill('00112233')
    await page.getByLabel('Сумма, ₽').fill('1200')
    if (subscription) await click(page, 'Ежемесячно')
    await click(page, 'Продолжить')
    await expect(dialog(page)).toContainText('ЖКХ')
    if (subscription) await expect(dialog(page)).toContainText('через месяц')
    await confirm(page)
    await expect(page.locator('h1')).toHaveText('79 219,50 ₽')
  }
  await click(page, 'Подписки')
  await click(page, 'Приостановить')
  await confirm(page)
  await click(page, 'Подписки')
  await expect(dialog(page)).toContainText('На паузе')
  await click(page, 'Возобновить')
  await confirm(page)
  await click(page, 'Подписки')
  await click(page, 'Отменить подписку')
  await confirm(page)
  await click(page, 'Подписки')
  await expect(dialog(page)).toContainText('Пока нет подписок')
})

test('portfolio holdings and cash agree after a round trip', async ({ page }) => {
  await page.goto('/')
  for (const sell of [false, true]) {
    await click(page, 'Инвестиции')
    await expect(page.locator('.profit-chart button')).toHaveCount(30)
    const stock = page.locator('.stock-row').first()
    if (sell) await expect(stock).toContainText('2 шт.')
    await stock.click()
    if (sell) await click(page, 'Продать')
    await page.getByLabel('Количество акций').fill('2')
    await click(page, 'Продолжить')
    await confirm(page)
  }
  await expect(page.locator('h1')).toHaveText('80 419,50 ₽')
})

test('support history persists and the operator console is protected', async ({ page }) => {
  await page.goto('/')
  await click(page, 'Поддержка')
  await page.getByLabel('Сообщение', { exact: true }).fill('Что делать с номером телефона?')
  await click(page, 'Отправить')
  await expect(page.getByRole('log')).toContainText('Бот Veyra')
  await page.reload()
  await click(page, 'Поддержка')
  await expect(page.getByRole('log')).toContainText('Сверьте логин')
  const result = await page.request.get('/api/v1/admin', { headers: { 'X-Veyra-Client': '1' } })
  expect(result.status()).toBe(403)
})
