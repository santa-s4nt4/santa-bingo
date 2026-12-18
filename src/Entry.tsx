import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  Ticket,
  CircleHelp,
  Radio,
  MicVocal,
  Hand,
  Gift,
  CircleUserRound,
  Hash,
  Star,
  X,
  DoorOpen,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
import * as api from './api'
import { demoCode } from './demo'
import type { Snapshot } from './game'

export function Spark({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 40 40"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="m20 0 2.7 12.9L34 5l-7.3 11.4L40 20l-13.3 2.7L35 35l-12.4-8L20 40l-3.2-13.2L5 35l7.7-12.5L0 20l12.8-3.3L5 5l11.6 8z" />
    </svg>
  )
}
export function BackToBingo({
  href,
  compact = false,
}: {
  href: string
  compact?: boolean
}) {
  return (
    <a
      className={compact ? 'helpbtn' : 'primary'}
      href={href || '#/'}
      onClick={(event) => {
        if (
          !history.state?.fromBingo ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return
        event.preventDefault()
        history.back()
      }}
    >
      <ArrowLeft size={20} strokeWidth={3} />
      {compact ? '戻る' : 'ビンゴに戻る'}
    </a>
  )
}
export function Header({
  help,
  backTo,
}: {
  help: () => void
  backTo?: string
}) {
  return (
    <header className="topbar">
      <div className="topinner">
        <a
          className="brand"
          href={backTo || '#/'}
          aria-label={backTo ? 'SANTA BINGO' : 'SANTA BINGO トップ'}
        >
          <span className="brandball">18</span> SANTA BINGO
        </a>
        <div className="navright">
          <span className="mode">
            <span />
            {api.modeLabel}
          </span>
          {backTo ? (
            <BackToBingo href={backTo} compact />
          ) : (
            <button className="helpbtn" aria-label="遊び方" onClick={help}>
              <CircleHelp size={19} strokeWidth={2.6} /> 遊び方
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    const focus = document.activeElement as HTMLElement | null
    d.showModal()
    return () => {
      d.close()
      focus?.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalbody">
        <header>
          <h2>{title}</h2>
          <button className="iconbtn" onClick={close} aria-label="閉じる">
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export const bingoLogo = import.meta.env.BASE_URL + 'art/bingo-logo.webp?v=18'
export const bingoCall = 'さんたを呼ぼう！'

export function SantaLogo() {
  return (
    <img
      className="santa"
      src={bingoLogo}
      alt="SANTA BINGO"
      width={1327}
      height={1185}
      fetchPriority="high"
    />
  )
}

export function Poster() {
  return (
    <section className="poster">
      <h1>
        <SantaLogo />
      </h1>
      <a className="credit" href="#/profile" aria-label="さんたの自己紹介">
        <span>presented by</span> さんた
        <small>
          自己紹介 <ArrowRight size={15} strokeWidth={3} />
        </small>
      </a>
    </section>
  )
}

export function Decorations() {
  return (
    <div className="ornaments" aria-hidden="true">
      <div className="giftbox">
        <i />
        <i />
        <b />
      </div>
      <div className="candy">
        <i />
      </div>
      <div className="ornamentBall">18</div>
      <div className="ornamentBall second">31</div>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <Star
          key={i}
          className={'star star' + i}
          fill="currentColor"
          stroke="var(--ink)"
          strokeWidth={2.1}
        />
      ))}
      <div className="sparkDots" />
    </div>
  )
}

const steps = [
  {
    Icon: Ticket,
    name: 'カードを受け取る',
    desc: 'ニックネームを入力して、自分だけのビンゴカードを発行。',
  },
  {
    Icon: Hand,
    name: '数字をタップ',
    desc: '自分のカードにある数字なら、そのマスをタップ。「残念！」が出たら次の抽選を待とう。',
  },
  {
    Icon: Gift,
    name: bingoCall,
    desc: '縦・横・斜めのどれか1列がそろったらビンゴ！',
  },
]
export function Steps() {
  return (
    <ol className="steps">
      {steps.map(({ Icon, name, desc }, i) => (
        <li key={name}>
          <span className={'stepicon step' + i}>
            <Icon strokeWidth={1.7} />
          </span>
          <div>
            <span className="stepno">STEP 0{i + 1}</span>
            <h3>{name}</h3>
            <p>{desc}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
export function Footer() {
  return (
    <footer className="footer">
      <a className="footerProfile" href="#/profile">
        <CircleUserRound size={17} strokeWidth={2.5} />
        さんたの自己紹介
      </a>
      <a href="#/host">
        <MicVocal size={17} strokeWidth={2.5} />
        司会者ページ
      </a>
    </footer>
  )
}
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : '接続できません。もう一度お試しください。'
export function Entry({
  roomCode,
  joined,
}: {
  roomCode?: string
  joined: (s: Snapshot) => void
}) {
  const [code, setCode] = useState(roomCode ?? (api.demo ? demoCode : ''))
  const [nickname, setName] = useState('')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function enter(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const c = code.trim().toUpperCase(),
        name = nickname.trim()
      if (!name) throw new Error('ニックネームを入力してください。')
      await api.join(c, name)
      const data = await api.snapshot(c, false)
      if (!data)
        throw new Error('カードを取得できませんでした。再度参加してください。')
      joined(data)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="wrap landing">
      <Poster />
      <section className="entryTicket panel">
        <div className="stripes" aria-hidden="true" />
        <div className="ticketBody">
          <h2>
            <Star />
            <span>ゲームに参加</span>
            <Star />
          </h2>
          <form onSubmit={enter} className="entryForm">
            {roomCode ? (
              <p className="invited">
                ルームコード <strong>{code}</strong>
              </p>
            ) : (
              <label>
                ルームコード
                <div className="inputwrap">
                  <Hash />
                  <input
                    required
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={12}
                    placeholder="例：A1B2C3D4"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                  />
                </div>
              </label>
            )}
            <label>
              ニックネーム
              <div className="inputwrap">
                <CircleUserRound />
                <input
                  required
                  maxLength={20}
                  autoComplete="nickname"
                  placeholder="例：トナカイさん"
                  value={nickname}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="ticketCut" aria-hidden="true" />
            <button className="primary" disabled={busy}>
              <Ticket size={23} strokeWidth={2.4} />
              {busy ? 'カードを発行中…' : 'ビンゴカードを受け取る'}
            </button>
          </form>
          {api.demo && (
            <p className="demoNotice">このブラウザだけで遊べるデモです。</p>
          )}
        </div>
      </section>
    </main>
  )
}
export function HostLobby({
  open,
  resume,
}: {
  open: (code: string) => void
  resume?: string
}) {
  const [ready, setReady] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [list, setList] = useState<Awaited<ReturnType<typeof api.rooms>>>([])
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState('')
  async function load() {
    const ok = await api.hostReady()
    if (ok && resume) return open(resume)
    setReady(ok)
    if (ok) setList(await api.rooms())
  }
  useEffect(() => {
    load()
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false))
  }, [])
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (ready) {
        if (!name.trim()) throw new Error('ルーム名を入力してください。')
        open(await api.createRoom(name.trim()))
      } else {
        await api.login(email, password)
        setPassword('')
        await load()
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="wrap landing hostLanding">
      <Poster />
      <section className="panel hostlobby">
        <div className="stripes" aria-hidden="true" />
        <h2>
          <MicVocal size={26} />
          司会者ページ
        </h2>
        {loading ? (
          <p>読み込み中…</p>
        ) : (
          <>
            <form onSubmit={submit} className="stack">
              {ready ? (
                <label>
                  新しいルーム名
                  <input
                    required
                    maxLength={40}
                    placeholder="例：クリスマス忘年会"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              ) : (
                <>
                  <label>
                    メールアドレス
                    <input
                      required
                      type="email"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <label>
                    パスワード
                    <input
                      required
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                </>
              )}
              <button className="primary" disabled={busy}>
                <DoorOpen size={18} />
                {ready ? 'ルームを作成' : 'ログイン'}
              </button>
            </form>
            {ready && (
              <>
                <h2 className="subhead">作成済みのルーム</h2>
                {list.length === 0 ? (
                  <p>まだルームがありません。</p>
                ) : (
                  list.map((r) => (
                    <button
                      key={r.code}
                      className="roomlink"
                      onClick={() => open(r.code)}
                    >
                      <Radio size={17} />
                      {r.name}
                      <code>{r.code}</code>
                    </button>
                  ))
                )}
                {!api.demo && (
                  <button
                    className="textbtn"
                    onClick={() =>
                      api
                        .logout()
                        .then(() => setReady(false))
                        .catch((e) => setError(errorText(e)))
                    }
                  >
                    ログアウト
                  </button>
                )}
              </>
            )}
          </>
        )}
        <a className="backlink" href="#/">
          参加画面に戻る
        </a>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
    </main>
  )
}
