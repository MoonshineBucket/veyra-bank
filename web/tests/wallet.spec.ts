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
  await mobile.transfer(prepare('OWN', from, to, '15,27', ''), randomUUID())
  await expect(page.locator('h1')).toHaveText('81 404,23 ₽', { timeout: 11000 })
  await mobile.logout()
  await button(page, 'Скрыть суммы').click()
  await expect(page.locator('h1')).not.toContainText('404')
})
