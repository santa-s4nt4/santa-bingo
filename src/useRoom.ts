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
    let alive = true
    let subscribed = false
    let pending: Promise<void> | undefined
    let queued = false
    let measuring = false
    let calibrated = api.demo
    let retryClock: number | undefined
    let needsSnapshot = false
    let recoveringUntil = 0
    const connectionState = () =>
      setConnection(
        !navigator.onLine
          ? 'オフライン'
          : subscribed && calibrated && !needsSnapshot
            ? '接続中'
            : '再接続中',
      )
    const sync = () => {
      if (pending) {
        queued = true
        return pending
      }
      // A tap or reconnect during an outstanding read needs one fresh snapshot
      // even if the original read belonged to a now-disconnected network.
      pending = (async () => {
        do {
          queued = false
          try {
            const data = await api.snapshot(code, host)
            if (!alive) return
            if (!data) throw new Error('room unavailable')
            setState((prev) => api.reconcileSnapshot(prev, data))
            needsSnapshot = false
          } catch {
            if (!alive) return
            needsSnapshot = true
          }
          connectionState()
        } while (queued && alive)
      })().finally(() => {
        pending = undefined
      })
      return pending
    }
    const applyClock = (value: number) => {
      if (!alive) return
      calibrated = true
      setOffset(value)
      setClockReady(true)
      connectionState()
    }
    const calibrate = async () => {
      if (measuring || document.hidden || !navigator.onLine) return
      clearTimeout(retryClock)
      measuring = true
      try {
        applyClock(
          await api.measureClock(host, calibrated ? undefined : applyClock),
        )
      } catch {
        if (!alive) return
        // A failed first calibration must not hide every draw until the next two-minute poll.
        retryClock = window.setTimeout(calibrate, 2000 + Math.random() * 1000)
        connectionState()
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
    const resume = () => {
      if (document.hidden) return
      // A mobile WebSocket can remain nominally open across a network switch.
      // Check the small SQL head while the socket detects a stale connection.
      recoveringUntil = performance.now() + 30000
      restore()
    }
    refreshFn.current = sync
    const stop = api.subscribe(
      code,
      host,
      () => {
        if (alive) void sync()
      },
      (d) => {
        if (!alive) return
        const current = stateRef.current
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
          (subscribed &&
            !needsSnapshot &&
            performance.now() >= recoveringUntil) ||
          checkingHead ||
          pending ||
          document.hidden ||
          !navigator.onLine
        )
          return
        checkingHead = true
        try {
          if (needsSnapshot) {
            await sync()
            return
          }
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
    window.addEventListener('online', resume)
    window.addEventListener('offline', connectionState)
    window.addEventListener('pageshow', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      alive = false
      stop()
      clearInterval(poll)
      clearInterval(fallback)
      clearInterval(beats)
      clearInterval(clocks)
      clearTimeout(retryClock)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', connectionState)
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('visibilitychange', resume)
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
