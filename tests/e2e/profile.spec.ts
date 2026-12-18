import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 375, height: 812 } })

test('QR参加から自己紹介を開き、ルームと入力中の名前を保って戻る', async ({
  page,
}) => {
  await page.goto('?demo=1#/room/SANTA75')
  const nickname = page.getByLabel('ニックネーム')
  await nickname.fill('トナカイ')
  for (const selector of ['.brandball', '.ornamentBall:not(.second)']) {
    await expect(page.locator(selector)).toBeVisible()
    await expect(page.locator(selector)).toHaveText('18')
  }
  await expect(page.locator('body')).not.toContainText('本名')
  await page.getByRole('link', { name: 'さんたの自己紹介' }).click()
  await expect(
    page.getByRole('heading', { name: 'さんたの自己紹介' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'ビンゴに戻る' }).click()
  await expect(page).toHaveURL(/#\/room\/SANTA75$/)
  await expect(nickname).toHaveValue('トナカイ')
})

test('自己紹介の直リンクでイラストと本文を読める', async ({ page }) => {
  await page.goto('?demo=1#/profile')
  const main = page.getByRole('main')
  await expect(main.locator('img.santa')).toBeVisible()
  await expect(main).toContainText(
    '2000年生まれ。大阪生まれ、長野育ち。趣味はGoogle Mapの編集。',
  )
  await expect(main).toContainText('今はコピーライティングに興味を持っている。')
  await expect(main).toContainText('よろしくお願い致します！')
  await expect(main).not.toContainText('本名')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await page.getByRole('link', { name: '戻る', exact: true }).click()
  await expect(page.getByLabel('ニックネーム')).toBeVisible()
})

test('自己紹介を読んでいる間も抽選が届き、元のカードに戻れる', async ({
  page,
  context,
}) => {
  await page.goto('?demo=1#/room/SANTA75')
  await page.getByLabel('ニックネーム').fill('ゆき')
  await page.getByRole('button', { name: 'ビンゴカードを受け取る' }).click()
  await expect(page.locator('.cell')).toHaveCount(25)
  const numbers = await page.locator('.cell').allTextContents()
  await page.getByRole('link', { name: 'さんたの自己紹介' }).click()
  const host = await context.newPage()
  await host.goto('?demo=1#/host/SANTA75')
  await host.getByRole('button', { name: '次の数字を抽選' }).click()
  await expect(page.locator('.showOverlay')).toBeVisible()
  await expect(page.locator('.showOverlay')).toHaveCount(0, { timeout: 10000 })
  await page.goBack()
  await expect(page.locator('.cell')).toHaveText(numbers)
  await expect(page.locator('.latest p b')).toHaveText('9')
})
