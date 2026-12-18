import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Draw, Snapshot } from '../src/game'

const response = vi.hoisted(() => vi.fn())
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: () => ({ abortSignal: response }),
  }),
}))

let api: typeof import('../src/api')
beforeAll(async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.invalid')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture')
  vi.stubGlobal('location', new URL('https://venue.invalid/'))
  api = await import('../src/api')
})

afterAll(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function roomState(indices: number[], round = 1): Snapshot {
  const draws: Draw[] = indices.map((idx) => ({
    idx,
    round,
    room_code: 'ROOM',
    number: idx,
    start_at: 12000 * idx,
    duration: 3800,
    seed: idx,
  }))
  return {
    room: { code: 'ROOM', name: '忘年会', status: 'playing', round },
    draws,
    winners: [],
    players: [],
  }
}

describe('モバイル回線の再同期', () => {
  it('時刻取得が一度失敗しても最初の成功を即時反映し、最短の往復時間で補正する', async () => {
    const first = vi.fn()
    const origin = performance.timeOrigin
    const clock = vi.spyOn(performance, 'now')
    for (const time of [0, 50, 100, 500, 600, 640])
      clock.mockReturnValueOnce(time)
    response
      .mockResolvedValueOnce({ error: { message: 'network timeout' } })
      .mockResolvedValueOnce({ data: origin + 500 })
      .mockResolvedValueOnce({ data: origin + 725 })
    try {
      const result = await api.measureClock(false, first)
      expect(first).toHaveBeenCalledExactlyOnceWith(200)
      expect(result).toBe(105)
    } finally {
      clock.mockRestore()
    }
  })
  it('全サンプルが失敗した場合は端末時刻で確定せず再試行を促す', async () => {
    response.mockRejectedValue(new Error('offline'))
    const first = vi.fn()
    await expect(api.measureClock(false, first)).rejects.toThrow('サーバー時刻')
    expect(first).not.toHaveBeenCalled()
  })
  it.each([
    'TimeoutError: operation timed out',
    'まだこの数字は開けられません。',
  ])('マークの一時失敗を一度だけ再試行する %s', async (message) => {
    response
      .mockReset()
      .mockResolvedValueOnce({ error: { message } })
      .mockResolvedValueOnce({ data: null })
    await api.mark(roomState([1]).room, 12)
    expect(response).toHaveBeenCalledTimes(2)
  })
  it('別ラウンドへのマークは再送しない', async () => {
    response
      .mockReset()
      .mockResolvedValue({
        error: { message: '新しいカードに更新してください。' },
      })
    await expect(api.mark(roomState([1]).room, 12)).rejects.toThrow(
      '新しいカード',
    )
    expect(response).toHaveBeenCalledTimes(1)
  })
  it('取得中に届いた新しい抽選を保持し、欠落した以前の抽選を補う', () => {
    const result = api.reconcileSnapshot(roomState([1, 3]), roomState([1, 2]))
    expect(result.draws.map((d) => d.idx)).toEqual([1, 2, 3])
  })
  it('リセット後に古いゲームの履歴が戻らない', () => {
    const old = roomState([1, 2, 3])
    const reset = roomState([], 2)
    expect(api.reconcileSnapshot(old, reset)).toBe(reset)
    expect(api.reconcileSnapshot(reset, old)).toBe(reset)
  })
})
