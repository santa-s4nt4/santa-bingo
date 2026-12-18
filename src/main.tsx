import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/cherry-bomb-one/latin-400.css'
import '@fontsource/cherry-bomb-one/japanese-400.css'
import '@fontsource/zen-maru-gothic/700.css'
import '@fontsource/barlow-condensed/latin-700.css'
import {
  Decorations,
  Entry,
  Footer,
  Header,
  HostLobby,
  Modal,
  Steps,
  errorText,
} from './Entry'
import { Play } from './Play'
import { Profile } from './Profile'
import * as api from './api'
import type { Snapshot } from './game'
import './style.css'

function RoomRoute({ code, host }: { code: string; host: boolean }) {
  const [retryable, setRetryable] = useState(false)
  const [needsLogin, setNeedsLogin] = useState(false)
  const [data, setData] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [attempt, retry] = useState(0)
  useEffect(() => {
    let live = true
    async function load() {
      if (host && !(await api.hostReady())) {
        if (live) setNeedsLogin(true)
        return
      }
      const initial = await api.snapshot(code, host)
      if (live) {
        setData(initial)
        if (host && !initial)
          setError('このルームを管理する権限がないか、ルームが見つかりません。')
      }
    }
    setLoading(true)
    setError('')
    setRetryable(false)
    load()
      .catch((e) => {
        if (live) {
          setError(errorText(e))
          setRetryable(true)
        }
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [code, host, attempt])
  useEffect(() => {
    if (!retryable) return
    const again = () => retry((v) => v + 1)
    const timer = window.setTimeout(
      again,
      Math.min(30000, 3000 * 2 ** Math.min(attempt, 4)),
    )
    window.addEventListener('online', again)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', again)
    }
  }, [retryable, attempt])
  if (loading)
    return (
      <main className="wrap narrow">
        <p className="panel loading">チケットを確認中…</p>
      </main>
    )
  if (error)
    return (
      <main className="wrap narrow">
        <section className="panel hostbox">
          <p role="alert">{error}</p>
          <button className="secondary" onClick={() => retry((v) => v + 1)}>
            再接続
          </button>
          <a className="textbtn" href={host ? '#/host' : '#/'}>
            戻る
          </a>
        </section>
      </main>
    )
  if (needsLogin)
    return (
      <HostLobby
        resume={code}
        open={() => {
          setNeedsLogin(false)
          retry((v) => v + 1)
        }}
      />
    )
  if (data) return <Play host={host} initial={data} />
  return (
    <Entry
      roomCode={code}
      joined={(s) => {
        if (s.room.code === code) setData(s)
        else location.hash = '/room/' + s.room.code
      }}
    />
  )
}
function currentPage() {
  const profile = location.hash === '#/profile'
  return {
    profile,
    hash: profile ? (history.state?.fromBingo ?? '#/') : location.hash,
  }
}

function App() {
  const [{ hash, profile }, setPage] = useState(currentPage),
    [help, setHelp] = useState(false)
  useEffect(() => {
    const update = (event: HashChangeEvent) => {
      if (location.hash === '#/profile' && !history.state?.fromBingo) {
        const fromBingo = new URL(event.oldURL).hash || '#/'
        history.replaceState({ fromBingo }, '')
      }
      setPage(currentPage())
      setHelp(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const route = hash.replace(/^#\/?/, '').split('/'),
    host = route[0] === 'host'
  return (
    <>
      <Decorations />
      <Header help={() => setHelp(true)} backTo={profile ? hash : undefined} />
      {profile && <Profile backTo={hash} />}
      {/* Keep the ticket form and any live subscription mounted while reading. */}
      <div className={profile ? 'bingoView behindProfile' : 'bingoView'}>
        {(host || route[0] === 'room') && route[1] ? (
          <RoomRoute key={hash} code={route[1].toUpperCase()} host={host} />
        ) : host ? (
          <HostLobby
            open={(c) => {
              location.hash = '/host/' + c
            }}
          />
        ) : (
          <Entry
            joined={(s) => {
              location.hash = '/room/' + s.room.code
            }}
          />
        )}
        {!host && <Footer />}
      </div>
      {help && (
        <Modal title="遊び方" close={() => setHelp(false)}>
          <Steps />
          <button className="primary" onClick={() => setHelp(false)}>
            わかりました
          </button>
        </Modal>
      )}
    </>
  )
}
// An inherited GitHub Pages custom domain can redirect the project through HTTP.
if (
  import.meta.env.PROD &&
  location.protocol === 'http:' &&
  !window.isSecureContext
) {
  const secure = new URL(location.href)
  secure.protocol = 'https:'
  location.replace(secure.href)
} else {
  createRoot(document.getElementById('root')!).render(<App />)
}
