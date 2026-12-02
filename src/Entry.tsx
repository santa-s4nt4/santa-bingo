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
  Snowflake,
  X,
  DoorOpen,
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
export function Header({ help }: { help: () => void }) {
  return (
    <header className="topbar">
      <div className="topinner">
        <a className="brand" href="#/" aria-label="SANTA BINGO トップ">
          <Spark />
          SANTA BINGO
        </a>
        <div className="navright">
          <span className="mode">
            <span />
            {api.modeLabel}
          </span>
          <button className="helpbtn" aria-label="遊び方" onClick={help}>
            <CircleHelp size={17} />
            <span>遊び方</span>
          </button>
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
export function Poster() {
  return (
    <section
      className="poster"
      aria-label="SANTA BINGO presented by さんた（本名）"
    >
      <div className="posterFrame" />
      <div className="posterCopy">
        <div className="party">
          <i />
          YEAR-END BINGO PARTY
          <i />
        </div>
        <h1>
          <span>SANTA</span>
          <span>BINGO</span>
        </h1>
        <p>
          <em>presented by</em> さんた<span>（本名）</span>
        </p>
      </div>
      <div className="posterRays" />
      <div className="posterDots" />
      <Spark className="burst s1" />
      <Spark className="burst s2" />
      <Spark className="burst s3" />
      <Spark className="burst s4" />
      <Snowflake className="flake f1" />
      <Snowflake className="flake f2" />
      <img
        className="santa"
        src={import.meta.env.BASE_URL + 'art/santa.webp'}
        alt=""
        fetchPriority="high"
      />
      <div className="checker" aria-hidden="true" />
    </section>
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
    desc: 'さんたが抽選した数字を見つけたら、カードのマスをタップ。',
  },
  {
    Icon: Gift,
    name: 'ビンゴでさんたを呼ぼう！',
    desc: '縦・横・斜めがそろったら、大きな声で「さんた！」',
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
      <span>
        <Spark /> SANTA BINGO
      </span>
      <a href="#/host">
        <MicVocal size={15} />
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
      <div className="entrygrid">
        <section className="ticket panel">
          <div className="ticketHead">
            <div className="sectiontag">
              <Ticket size={16} /> ENTRY TICKET
            </div>
            <span className="ticketStars">✦ ✦ ✦</span>
          </div>
          <div className="ticketBody">
            <h2>ゲームに参加</h2>
            <p className="subcopy">コードとニックネームを入力してください。</p>
            <form onSubmit={enter} className="entryForm">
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
              <button className="primary" disabled={busy}>
                <Ticket size={20} />
                {busy ? 'カードを発行中…' : 'ビンゴカードを受け取る'}
              </button>
            </form>
          </div>
          <div className="ticketStub">
            <Radio size={14} />
            {api.demo
              ? 'デモの進行はこのブラウザに保存されます。'
              : '同じブラウザでカードを復元できます。'}
            <i className="barcode" aria-hidden="true" />
          </div>
        </section>
        <section className="guide panel">
          <div className="sectiontag">
            <span className="shortline" /> HOW TO PLAY
          </div>
          <h2>遊び方</h2>
          <Steps />
        </section>
      </div>
    </main>
  )
}
export function HostLobby({ open }: { open: (code: string) => void }) {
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
    <main className="wrap narrow">
      <a className="backlink" href="#/">
        参加画面に戻る
      </a>
      <section className="panel hostlobby">
        <div className="sectiontag">
          <MicVocal size={16} /> HOST DESK
        </div>
        <h1>司会者ページ</h1>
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
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
    </main>
  )
}
