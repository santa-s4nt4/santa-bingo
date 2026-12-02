import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import type { Draw, Snapshot } from './game'

export const localTime = () => performance.timeOrigin + performance.now()
export type Connection = '同期中' | '接続中' | '再接続中' | 'オフライン'
export function useRoom(code: string, host: boolean, initial: Snapshot) {
  const [state, setState] = useState(initial)
  const stateRef = useRef(state)
  stateRef.current = state
  const [connection, setConnection] = useState<Connection>('同期中')
  const [offset, setOffset] = useState(0)
  const [clockReady, setClockReady] = useState(api.demo)
  const refreshFn = useRef<() => Promise<void>>(async () => {})
  const refresh = useCallback(() => refreshFn.current(), [])
  const add = useCallback(
    (d: Draw) => setState((s) => api.appendDraw(s, d)),
    [],
  )
  useEffect(() => {
    let alive = true,
      subscribed = false,
      fetching = false,
      queued = false,
      measuring = false
    let version = 0
    const connectionState = () =>
      setConnection(
        !navigator.onLine ? 'オフライン' : subscribed ? '接続中' : '再接続中',
      )
    const sync = async () => {
      if (fetching) {
        queued = true
        return
      }
      fetching = true
      try {
        do {
          queued = false
          const before = version
          const data = await api.snapshot(code, host)
          if (!alive) return
          if (!data) throw new Error('room unavailable')
          setState((prev) => {
            if (data.room.round < prev.room.round) return prev
            if (
              prev.room.round === data.room.round &&
              data.draws.length < prev.draws.length
            )
              return { ...data, draws: prev.draws }
            return data
          })
          if (before !== version) queued = true
          connectionState()
        } while (queued && alive)
      } catch {
        if (alive) setConnection(navigator.onLine ? '再接続中' : 'オフライン')
      } finally {
        fetching = false
      }
    }
    const calibrate = async () => {
      if (measuring) return
      measuring = true
      try {
        const value = await api.measureClock(host)
        if (alive) {
          setOffset(value)
          setClockReady(true)
        }
      } catch {
        /* Poll retries after a disconnect. */
      } finally {
        measuring = false
      }
    }
    const beat = () => {
      if (!host && !document.hidden) void api.heartbeat(code).catch(() => {})
    }
    const restore = () => {
      if (!document.hidden) {
        void calibrate()
        beat()
        void sync()
      }
    }
    refreshFn.current = sync
    const stop = api.subscribe(
      code,
      host,
      () => {
        version++
        void sync()
      },
      (d) => {
        if (!alive) return
        const current = stateRef.current
        version++
        add(d)
        if (d.round !== current.room.round || d.idx > current.draws.length + 1)
          void sync()
      },
      (ok) => {
        if (!alive) return
        subscribed = ok
        connectionState()
        if (ok) restore()
      },
    )
    if (!subscribed) restore()
    const poll = window.setInterval(
      () => {
        if (!document.hidden) void sync()
      },
      (host ? 7000 : 14000) + Math.random() * 3000,
    )
    let checkingHead = false
    const fallback = window.setInterval(
      async () => {
        if (
          api.demo ||
          subscribed ||
          checkingHead ||
          document.hidden ||
          !navigator.onLine
        )
          return
        checkingHead = true
        try {
          const latest = await api.head(code, host)
          if (!alive || !latest) return
          const current = stateRef.current
          if (
            latest.round !== current.room.round ||
            latest.status !== current.room.status ||
            latest.idx !== current.draws.length
          )
            await sync()
        } catch {
          /* Keep the existing card while the transport reconnects. */
        } finally {
          checkingHead = false
        }
      },
      1100 + Math.random() * 300,
    )
    const beats = window.setInterval(beat, 26000 + Math.random() * 7000)
    const clocks = window.setInterval(() => {
      if (!document.hidden) void calibrate()
    }, 120000)
    window.addEventListener('online', restore)
    window.addEventListener('offline', connectionState)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', restore)
    return () => {
      alive = false
      stop()
      clearInterval(poll)
      clearInterval(fallback)
      clearInterval(beats)
      clearInterval(clocks)
      window.removeEventListener('online', restore)
      window.removeEventListener('offline', connectionState)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', restore)
    }
  }, [code, host, add])
  return { state, connection, offset, clockReady, refresh, add }
}
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined,
      closed = false,
      pending = false
    const acquire = async () => {
      if (closed || pending || document.hidden || (lock && !lock.released))
        return
      pending = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (closed) await next.release()
        else lock = next
      } catch {
        /* OS may deny the request. */
      } finally {
        pending = false
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      closed = true
      void lock?.release()
      document.removeEventListener('visibilitychange', acquire)
    }
  }, [active])
}
