import { test, expect, type Page } from '@playwright/test'
import type { Snapshot } from '../../src/game'

// Use the isolated browser context's demo room. Await commit before reloading.
function demoRoom(page: Page, replacement?: Snapshot) {
  return page.evaluate(
    (next) =>
      new Promise<Snapshot>((resolve, reject) => {
        const open = indexedDB.open('santa-bingo-demo')
        open.onupgradeneeded = () => open.transaction?.abort()
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('rooms', next ? 'readwrite' : 'readonly')
          const rooms = tx.objectStore('rooms')
          if (next) rooms.put(next, 'SANTA75')
          const read = rooms.get('SANTA75')
          tx.onabort = () => reject(tx.error)
          tx.oncomplete = () => {
            if (read.result) resolve(read.result)
            else reject(new Error('デモルーム SANTA75 がありません。'))
          }
          db.close()
        }
      }),
    replacement,
  )
}

test('参加・ヘルプ・リロード・未抽選のマス・設定', async ({ page }) => {
  await page.goto('?demo=1')
  await page.getByRole('button', { name: '遊び方' }).click()
  const help = page.getByRole('dialog')
  await expect(
    help.getByText('さんたを呼ぼう！', { exact: true }),
  ).toBeVisible()
  await expect(help).not.toContainText('大きな声')
  await page.getByRole('button', { name: 'わかりました' }).click()
  await page.getByLabel('ニックネーム').fill('トナカイ')
  await page.getByRole('button', { name: 'ビンゴカードを受け取る' }).click()
  await expect(
    page.getByRole('heading', { name: 'トナカイさんのカード' }),
  ).toBeVisible()
  const numbers = await page.locator('.cell').allTextContents()
  await page.reload()
  await expect(page.locator('.cell')).toHaveText(numbers)
  const data = await demoRoom(page)
  const uncalled = data.players[0].card.find(
    (n) => n && !data.draws.some((d) => d.number === n),
  )
  await page.getByRole('button', { name: uncalled + '番', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('まだ抽選')
  expect(await page.locator('.cell.hit').count()).toBe(1)
  await page.getByRole('button', { name: '設定', exact: true }).click()
  await page.getByLabel('開けられるマスを強調').check()
  await page.getByRole('button', { name: '閉じる', exact: true }).click()
  await expect(page.locator('.cell.available')).toHaveCount(
    data.players[0].card.filter((n) => data.draws.some((d) => d.number === n))
      .length,
  )
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
})

test('司会と2参加者の抽選同期・連打・途中復帰・リセット', async ({
  page: host,
  context,
}) => {
  await host.goto('?demo=1#/host')
  await host.getByLabel('新しいルーム名').fill('同期テスト')
  await host.getByRole('button', { name: 'ルームを作成' }).click()
  await expect(host.getByRole('heading', { name: '同期テスト' })).toBeVisible()
  await host.getByRole('button', { name: '参加用QRコード・URL' }).click()
  const joinUrl = await host.getByLabel('参加用URL').inputValue()
  await expect(host.locator('.qr svg')).toBeVisible()
  await host.getByRole('button', { name: '閉じる', exact: true }).click()
  const participants = await Promise.all(
    ['A', 'B'].map(async (name) => {
      const tab = await context.newPage(),
        url = new URL(joinUrl)
      url.searchParams.set('player', name)
      await tab.goto(url.href)
      await tab.getByLabel('ニックネーム').fill(name)
      await tab.getByRole('button', { name: 'ビンゴカードを受け取る' }).click()
      await expect(tab.getByText('サンタの準備を待っています。')).toBeVisible()
      return tab
    }),
  )
  await host.getByRole('button', { name: 'ゲーム開始', exact: true }).click()
  await expect(
    participants[0].getByText('抽選された数字を見つけてタップ！'),
  ).toBeVisible()
  const hostFact = host.locator('.hostFact')
  await expect(hostFact).toHaveCount(0)
  const button = host.getByRole('button', { name: '次の数字を抽選' })
  await button.evaluate((node) => {
    for (let i = 0; i < 8; i++)
      node.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await expect(host.getByRole('button', { name: '抽選演出中…' })).toBeDisabled()
  await expect(participants[0].locator('.showOverlay')).toBeVisible()
  await participants[1].reload()
  for (const tab of [host, ...participants])
    await expect(tab.locator('.latest p b')).toHaveText('1', { timeout: 12000 })
  await expect(hostFact).toBeVisible()
  await expect(host.locator('.hostRecap h3')).toHaveText('第1球のひとこと')
  const n = await host.locator('.numberball strong').textContent()
  for (const tab of participants) {
    await expect(tab.locator('.numberball strong')).toHaveText(n!)
    await expect(tab.locator('.hostFact')).toHaveCount(0)
  }
  await context.setOffline(true)
  await expect(
    participants[0].getByText('オフライン', { exact: true }),
  ).toBeVisible()
  await context.setOffline(false)
  await expect(
    participants[0].getByText('接続中', { exact: true }),
  ).toBeVisible()
  await host.getByRole('button', { name: '一時停止', exact: true }).click()
  await expect(
    participants[0].getByText('サンタはひと休み中です。'),
  ).toBeVisible()
  await host.getByRole('button', { name: '再開', exact: true }).click()
  await host.getByRole('button', { name: 'リセット', exact: true }).click()
  await host.getByRole('button', { name: '新しいゲームに切り替える' }).click()
  await expect(
    participants[0].getByText('サンタの準備を待っています。'),
  ).toBeVisible()
  await expect(participants[0].locator('.latest p b')).toHaveText('0')
  await expect(hostFact).toHaveCount(0)
  await host.reload()
  await expect(
    host.getByRole('button', { name: 'ゲーム開始', exact: true }),
  ).toBeVisible()
  await expect(hostFact).toHaveCount(0)
})

test('33番の結果は各カード別、抽選中の一言は全員共通で確定後も司会に残る', async ({
  page: host,
  context,
}) => {
  await host.goto('?demo=1')
  const [miss, hit] = await Promise.all(
    ['A', 'B'].map(async (name) => {
      const tab = await context.newPage()
      await tab.goto('?demo=1&player=' + name)
      await tab.getByLabel('ニックネーム').fill(name)
      await tab.getByRole('button', { name: 'ビンゴカードを受け取る' }).click()
      await expect(tab.locator('.cell')).toHaveCount(25)
      return tab
    }),
  )
  const s = await demoRoom(host)
  // The first player misses. The host must not inherit that player's result.
  s.players.sort((a, b) => a.nickname.localeCompare(b.nickname))
  for (const p of s.players) {
    const column = [31, 32, 0, p.nickname === 'A' ? 34 : 33, 35]
    column.forEach((n, row) => (p.card[row * 5 + 2] = n))
  }
  // Give all three tabs time to observe each phase, even on slow CI runners.
  const draw = {
    room_code: s.room.code,
    round: s.room.round,
    idx: 3,
    number: 33,
    start_at: Date.now(),
    duration: 60000,
    seed: 1,
  }
  s.draws = [
    { ...draw, idx: 1, number: 31, start_at: 0 },
    { ...draw, idx: 2, number: 32, start_at: 0 },
    draw,
  ]
  await demoRoom(host, s)
  // Load the fixture in all tabs, discarding the eight sample draws in memory.
  await Promise.all([
    host.goto('?demo=1#/host/SANTA75'),
    miss.reload(),
    hit.reload(),
  ])
  const tabs = [host, miss, hit]
  const fact = host.locator('.drawFact')
  await expect(fact).toBeVisible()
  const line = await fact.innerText()
  expect(line).toMatch(/\S/)
  expect(line).not.toMatch(/[?？]/)
  await expect(host.locator('.drawFactLabel')).toHaveText('さんたの自己紹介')
  for (const tab of [miss, hit]) {
    const playerFact = tab.locator('.drawFact')
    await expect(playerFact).toBeVisible()
    await expect(playerFact).toHaveText(line, { useInnerText: true })
  }
  draw.start_at = Date.now() - 40000
  await demoRoom(host, s)
  await Promise.all(tabs.map((tab) => tab.reload()))
  for (const tab of tabs) {
    await expect(tab.locator('.rouletteBall.revealed b')).toHaveText('33')
    await expect(tab.locator('.drawFact')).toHaveCount(0)
    await expect(tab.locator('.drawResult')).toHaveText(
      tab === miss ? '残念！' : 'N列の 33 番！',
    )
  }
  // Reopen the console after the draw without waiting out the long fixture.
  draw.start_at = Date.now() - draw.duration - 1000
  await demoRoom(host, s)
  await host.reload()
  await expect(host.locator('.numberball strong')).toHaveText('33')
  await expect(host.locator('.hostFact')).toBeVisible()
  await expect(host.locator('.hostRecap h3')).toHaveText('第3球のひとこと')
  await expect(host.locator('.recapBall')).toHaveText('N33')
  await expect(host.locator('.hostFact')).toHaveText(line)
})

test('手動マーク・リーチ・ビンゴ通知・景品・成立者カード確認', async ({
  page: player,
  context,
}) => {
  await player.goto('?demo=1')
  await player.getByLabel('ニックネーム').fill('ギフト')
  await player.getByRole('button', { name: 'ビンゴカードを受け取る' }).click()
  await expect(player.locator('.cell')).toHaveCount(25)
  // Seed only this test context with five completed draws, then exercise the UI.
  const s = await demoRoom(player)
  const row = s.players[0].card.slice(0, 5)
  s.draws = row.map((n, i) => ({
    room_code: s.room.code,
    round: 1,
    idx: i + 1,
    number: n,
    start_at: 0,
    duration: 3800,
    seed: i,
  }))
  await demoRoom(player, s)
  await player.reload()
  const host = await context.newPage()
  await host.goto('?demo=1#/host/SANTA75')
  await expect(
    host.getByRole('heading', { name: '抽選コントロール' }),
  ).toBeVisible()
  for (const n of row.slice(0, 4))
    await player.getByRole('button', { name: n + '番', exact: true }).click()
  await expect(player.locator('.cell.near').first()).toBeVisible()
  await player.getByRole('button', { name: row[4] + '番', exact: true }).click()
  await expect(
    player.getByRole('heading', { name: 'BINGO!', exact: true }),
  ).toBeVisible()
  await expect(player.locator('.celebration p')).toHaveText('さんたを呼ぼう！')
  await expect(host.locator('.winnerRow')).toContainText('ギフト')
  await host.getByLabel('景品済み').click()
  await expect(host.getByLabel('景品済み')).toBeChecked()
  await host.reload()
  await expect(host.getByLabel('景品済み')).toBeChecked()
  await host.locator('.winnerRow button').click()
  await expect(host.getByRole('dialog').locator('.cell.hit')).toHaveCount(6)
  await player.getByRole('button', { name: 'カードに戻る' }).click()
  await player.reload()
  await expect(player.locator('.cell.hit')).toHaveCount(6)
})
