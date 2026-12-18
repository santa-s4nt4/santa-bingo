import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  Bell,
  Check,
  CirclePlay,
  Copy,
  Dices,
  History,
  List,
  Pause,
  Radio,
  Settings2,
  Sparkles,
  Ticket,
  Trophy,
  Users,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react'
import * as api from './api'
import { addDemoPlayers } from './demo'
import {
  balls,
  cardHint,
  drawAnnouncement,
  drawPhase,
  evaluate,
  letter,
  roulette,
  statusText,
  type Action,
  type Draw,
  type Player,
  type Snapshot,
} from './game'
import { bingoCall, bingoLogo, errorText, Modal, Spark } from './Entry'
import { profileLine } from './profileFacts'
import { localTime, useRoom, useWakeLock } from './useRoom'

let audio: AudioContext | undefined
function unlockAudio() {
  const Audio =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!Audio) return
  audio ??= new Audio()
  void audio.resume().catch(() => {})
}
function chime() {
  if (!audio || audio.state !== 'running') return
  for (const [i, hz] of [660, 880].entries()) {
    const start = audio.currentTime + i * 0.12
    const note = audio.createOscillator(),
      gain = audio.createGain()
    note.frequency.value = hz
    gain.gain.setValueAtTime(0.065, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22)
    note.connect(gain)
    gain.connect(audio.destination)
    note.start(start)
    note.stop(start + 0.24)
  }
}
function DrawShow({
  draw,
  card,
  offset,
  sound,
  done,
}: {
  draw: Draw
  card?: readonly number[]
  offset: number
  sound: boolean
  done: () => void
}) {
  const [frame, setFrame] = useState(() => localTime() + offset)
  const rang = useRef(false),
    doneRef = useRef(done)
  doneRef.current = done
  useEffect(() => {
    let timer = 0,
      raf = 0
    function tick() {
      const now = localTime() + offset
      const phase = drawPhase(draw, now)
      setFrame(now)
      if (phase === 'done') {
        doneRef.current()
        return
      }
      if (phase === 'pending') {
        timer = window.setTimeout(tick, Math.max(1, draw.start_at - now))
        return
      }
      if (phase === 'reveal' && !rang.current) {
        rang.current = true
        if (sound) chime()
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    document.addEventListener('visibilitychange', tickOnReturn)
    function tickOnReturn() {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      tick()
    }
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', tickOnReturn)
    }
  }, [draw.start_at, draw.duration, offset, sound])
  const phase = drawPhase(draw, frame)
  const stage = useRef<HTMLDialogElement>(null)
  const visible = phase === 'spinning' || phase === 'reveal'
  useLayoutEffect(() => {
    const node = stage.current
    if (!visible || !node) return
    node.showModal()
    return () => node.close()
  }, [visible])
  if (!visible) return null
  const n = roulette(draw, frame)
  const intro = profileLine(draw)
  return (
    <dialog
      ref={stage}
      className="showOverlay"
      aria-label="抽選演出"
      onCancel={(e) => e.preventDefault()}
    >
      <div className="showTicket">
        <div className="party">
          <i /> DRAW {String(draw.idx).padStart(2, '0')} <i />
        </div>
        <div
          className={'rouletteBall ' + (phase === 'reveal' ? 'revealed' : '')}
          aria-hidden="true"
        >
          <span>{letter(n)}</span>
          <b>{n}</b>
        </div>
        <p aria-live="polite" aria-atomic="true">
          {phase === 'spinning' ? (
            <>
              <span className="drawFactLabel">
                <Spark />
                {intro.isQuestion ? 'さんたに質問！' : 'さんたの自己紹介'}
                <Spark />
              </span>
              <span className="drawFact">{intro.text}</span>
            </>
          ) : (
            <span className="drawResult">
              {drawAnnouncement(draw.number, card)}
            </span>
          )}
        </p>
      </div>
    </dialog>
  )
}
function BingoParty({ close }: { close: () => void }) {
  return (
    <Modal title="BINGO!" close={close}>
      <div className="celebration">
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 32 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37) % 100) + '%',
                animationDelay: -(i * 0.19) + 's',
                background: ['#ed3a23', '#ffcc32', '#0a914e'][i % 3],
              }}
            />
          ))}
        </div>
        <img src={bingoLogo} alt="" />
        <p>{bingoCall}</p>
        <button className="primary" onClick={close}>
          <Ticket size={18} />
          カードに戻る
        </button>
      </div>
    </Modal>
  )
}
export function Card({
  p,
  opened,
  highlight,
  mark,
  disabled = false,
}: {
  p: Player
  opened: number[]
  highlight: boolean
  mark?: (n: number) => void
  disabled?: boolean
}) {
  const { near } = evaluate(p.card, p.marks)
  return (
    <div className="bingoGrid" aria-label={p.nickname + 'のビンゴカード'}>
      {Array.from('BINGO').map((c) => (
        <b className="colname" key={c}>
          {c}
        </b>
      ))}
      {p.card.map((n, i) => {
        const hit = p.marks.includes(n),
          available = opened.includes(n)
        return (
          <button
            key={i}
            className={[
              'cell',
              hit ? 'hit' : '',
              !n ? 'free' : '',
              highlight && available && !hit ? 'available' : '',
              near.has(i) ? 'near' : '',
            ].join(' ')}
            disabled={disabled || !mark || hit}
            aria-label={n === 0 ? 'FREE' : n + '番' + (hit ? ' 開封済み' : '')}
            onClick={() => mark?.(n)}
          >
            {n === 0 ? (
              <>
                <Spark />
                FREE
              </>
            ) : (
              n
            )}
          </button>
        )
      })}
    </div>
  )
}
function BallHistory({ list }: { list: Draw[] }) {
  return (
    <div className="balls">
      {list.length ? (
        [...list].reverse().map((d) => (
          <span key={d.idx} title={'第' + d.idx + '回'}>
            {d.number}
          </span>
        ))
      ) : (
        <p>最初の抽選を待っています。</p>
      )}
    </div>
  )
}
type Dialog =
  | 'settings'
  | 'history'
  | 'remaining'
  | 'invite'
  | 'end'
  | 'reset'
  | 'bingo'
  | null
export function Play({ initial, host }: { initial: Snapshot; host: boolean }) {
  const code = initial.room.code
  const { state, refresh, connection, offset, clockReady, add } = useRoom(
    code,
    host,
    initial,
  )
  const { room, players, draws, winners } = state
  const p = players[0],
    last = draws.at(-1)
  const [dialog, setDialog] = useState<Dialog>(null),
    [inspect, setInspect] = useState<string | null>(null)
  const [busy, setBusy] = useState(false),
    latch = useRef(false)
  const [notice, setNotice] = useState(''),
    [error, setError] = useState('')
  const [sound, setSound] = useState(
    () => localStorage.getItem('santa.sound') === 'on',
  )
  const [highlight, setHighlight] = useState(
    () => localStorage.getItem('santa.highlight') === 'on',
  )
  const [finished, setFinished] = useState('')
  const key = last ? [last.room_code, last.round, last.idx].join('.') : ''
  const now = localTime() + offset
  const showDraw = !!(
    last &&
    clockReady &&
    finished !== key &&
    drawPhase(last, now) !== 'done'
  )
  const locked = !!last && (!clockReady || showDraw)
  const complete = draws.filter(
    (d) =>
      clockReady &&
      (localTime() + offset >= d.start_at + d.duration ||
        (d === last && finished === key)),
  )
  const latest = complete.at(-1),
    opened = complete.map((d) => d.number)
  const hostIntro = host && latest ? profileLine(latest) : null
  const previous = useRef({
    round: room.round,
    winners: winners.length,
    reach: p?.reach ?? 0,
    lines: p?.lines ?? 0,
  })
  const playerInspect = players.find((v) => v.id === inspect)
  useEffect(() => {
    if (!sound) return
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    window.addEventListener('keydown', unlockAudio, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlockAudio)
      window.removeEventListener('keydown', unlockAudio)
    }
  }, [sound])
  useWakeLock(room.status === 'playing')
  useEffect(() => {
    const prev = previous.current
    if (room.round === prev.round) {
      if (host && winners.length > prev.winners) {
        const w = winners.at(-1)!
        setNotice(
          'BINGO! ' +
            (players.find((v) => v.id === w.participant_id)?.nickname ??
              '参加者') +
            'さんがビンゴしました！',
        )
        if (sound) chime()
      } else if (!host && p) {
        if (p.lines > 0 && prev.lines === 0) {
          setDialog('bingo')
          if (sound) chime()
        } else if (p.reach > prev.reach && !p.lines)
          setNotice('リーチ！ あとひとマスです。')
      }
    } else {
      setDialog(null)
      setNotice('新しいゲームのカードを発行しました。')
    }
    previous.current = {
      round: room.round,
      winners: winners.length,
      reach: p?.reach ?? 0,
      lines: p?.lines ?? 0,
    }
  }, [room.round, winners, players, p, host, sound])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 6500)
    return () => clearTimeout(timer)
  }, [notice])
  async function run(fn: () => Promise<unknown>) {
    if (latch.current) return
    latch.current = true
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
    } finally {
      await refresh()
      latch.current = false
      setBusy(false)
    }
  }
  const canDraw =
    room.status === 'playing' &&
    !busy &&
    !locked &&
    draws.length < 75 &&
    (api.demo || connection !== 'オフライン')
  const next = () => run(async () => add(await api.draw(state)))
  const change = (a: Action) =>
    run(async () => {
      await api.action(room, a)
      setDialog(null)
    })
  function tap(n: number) {
    if (!opened.includes(n)) {
      setNotice('この数字はまだ抽選されていません。')
      return
    }
    void run(() => api.mark(room, n))
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(api.joinUrl(code))
      setNotice('参加用URLをコピーしました。')
    } catch {
      setNotice('下の参加用URLを選択してコピーしてください。')
    }
  }
  const message = {
    waiting: 'サンタの準備を待っています。',
    playing:
      !host && p && latest
        ? cardHint(latest.number, p)
        : '抽選された数字を見つけてタップ！',
    paused: 'サンタはひと休み中です。',
    ended: '来年も、さんたをよろしくお願いします。',
  }[room.status]
  const statusBtn =
    room.status === 'waiting'
      ? 'start'
      : room.status === 'playing'
        ? 'pause'
        : room.status === 'paused'
          ? 'resume'
          : null
  return (
    <main className="wrap game">
      <div className="gameTop">
        <div>
          <div className="sectiontag">
            {host ? <Radio size={16} /> : <Ticket size={16} />}{' '}
            {host ? 'HOST DESK' : 'BINGO ROOM'}
          </div>
          <h1>{room.name}</h1>
        </div>
        <div className="tools">
          <span className="connected">
            {connection === 'オフライン' ? <WifiOff /> : <Wifi />}
            {connection}
          </span>
          <button
            className="iconbtn"
            onClick={() => setDialog('settings')}
            aria-label="設定"
          >
            <Settings2 />
          </button>
        </div>
      </div>
      {connection === 'オフライン' && (
        <p className="error">
          サンタを見失いました。通信が戻ると自動で同期します。
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {notice && (
        <div className="toast" role="status">
          <Bell size={18} />
          {notice}
          <button aria-label="通知を閉じる" onClick={() => setNotice('')}>
            ×
          </button>
        </div>
      )}
      <div className="gameLayout">
        <div className={host ? 'hostColumn' : undefined}>
          {host ? (
            <section className="panel hostbox">
              <div className="sectiontag">
                <Dices size={17} /> DRAW CONTROL
              </div>
              <h2>抽選コントロール</h2>
              <div className="statusline">
                <span className="pill">{statusText[room.status]}</span> 第
                {room.round}ゲーム
              </div>
              <button className="primary" disabled={!canDraw} onClick={next}>
                <Dices size={22} />
                {locked
                  ? '抽選演出中…'
                  : draws.length === 75
                    ? 'すべて抽選しました'
                    : '次の数字を抽選'}
              </button>
              {latest && hostIntro && (
                <div
                  className="hostRecap"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  <div className="recapBall">
                    <span>{letter(latest.number)}</span>
                    {latest.number}
                  </div>
                  <div>
                    <h3>
                      第{latest.idx}球の
                      {hostIntro.isQuestion ? 'お題' : 'ひとこと'}
                    </h3>
                    <p className="hostFact">{hostIntro.text}</p>
                  </div>
                </div>
              )}
              <div className="actions">
                {statusBtn && (
                  <button onClick={() => change(statusBtn)} disabled={busy}>
                    {statusBtn === 'pause' ? <Pause /> : <CirclePlay />}
                    {
                      {
                        start: 'ゲーム開始',
                        pause: '一時停止',
                        resume: '再開',
                      }[statusBtn]
                    }
                  </button>
                )}
                {room.status !== 'ended' && (
                  <button disabled={busy} onClick={() => setDialog('end')}>
                    ゲーム終了
                  </button>
                )}
                <button onClick={() => setDialog('reset')} disabled={busy}>
                  リセット
                </button>
              </div>
              <hr />
              <button className="secondary" onClick={() => setDialog('invite')}>
                <Ticket size={18} />
                参加用QRコード・URL
              </button>
              <a className="textbtn" href="#/host">
                ルーム一覧・新規作成
              </a>
            </section>
          ) : (
            p && (
              <section className="panel cardPanel">
                <div className="ticketHead">
                  <div className="sectiontag">
                    <Ticket size={16} /> MY BINGO CARD
                  </div>
                  <span className="ticketStars">✦ ✦ ✦</span>
                </div>
                <div className="cardBody">
                  <div className="cardTitle">
                    <h2>{p.nickname}さんのカード</h2>
                    <span className="pill">{statusText[room.status]}</span>
                  </div>
                  <p className="subcopy" aria-live="polite">
                    {message}
                  </p>
                  <Card
                    p={p}
                    opened={opened}
                    highlight={highlight}
                    mark={tap}
                    disabled={
                      busy || !['playing', 'paused'].includes(room.status)
                    }
                  />
                  <div className="score">
                    <span>
                      <Sparkles size={17} /> リーチ <b>{p.reach}</b>
                    </span>
                    <span>
                      <Trophy size={17} /> ビンゴ <b>{p.lines}</b>
                    </span>
                  </div>
                </div>
              </section>
            )
          )}
          {host && (
            <section className="panel players">
              <div className="sectiontag">
                <Users size={16} /> PLAYERS
              </div>
              <h2>参加者一覧</h2>
              <div className="counts">
                <div>
                  <b>{players.length}</b>参加者
                </div>
                <div>
                  <b>
                    {
                      players.filter((v) => now - Date.parse(v.seen_at) < 90000)
                        .length
                    }
                  </b>
                  接続中目安
                </div>
                <div>
                  <b>{players.filter((v) => v.reach > 0 && !v.lines).length}</b>
                  リーチ
                </div>
                <div>
                  <b>{winners.length}</b>ビンゴ
                </div>
              </div>
              {winners.length > 0 && (
                <>
                  <h3>ビンゴ成立順</h3>
                  {winners.map((w) => (
                    <div className="winnerRow" key={w.participant_id}>
                      <button onClick={() => setInspect(w.participant_id)}>
                        {w.rank}位　
                        {
                          players.find((v) => v.id === w.participant_id)
                            ?.nickname
                        }
                      </button>
                      <label>
                        <input
                          type="checkbox"
                          checked={w.awarded}
                          disabled={busy}
                          onChange={(e) =>
                            run(() =>
                              api.award(
                                room,
                                w.participant_id,
                                e.target.checked,
                              ),
                            )
                          }
                        />
                        景品済み
                      </label>
                    </div>
                  ))}
                </>
              )}
              <div className="roster">
                {players.length ? (
                  players.map((v) => (
                    <button key={v.id} onClick={() => setInspect(v.id)}>
                      <span>{v.nickname}</span>
                      <small>
                        {v.lines ? 'BINGO!' : v.reach ? 'リーチ' : 'カード確認'}
                      </small>
                    </button>
                  ))
                ) : (
                  <p>参加者を待っています。</p>
                )}
              </div>
              {api.demo && (
                <button
                  className="textbtn"
                  onClick={() => run(() => addDemoPlayers(code))}
                  disabled={busy}
                >
                  テスト参加者を5人追加
                </button>
              )}
            </section>
          )}
        </div>
        <aside>
          <section className="panel latest">
            <div className="sectiontag">
              <Radio size={16} /> LATEST DRAW
            </div>
            <h2>最新の抽選番号</h2>
            <div className="numberball">
              <small>{latest ? letter(latest.number) : 'FREE'}</small>
              <strong>{latest?.number ?? '–'}</strong>
            </div>
            <p>
              抽選回数 <b>{complete.length}</b> / 75
            </p>
          </section>
          <section className="panel history">
            <div className="sideTitle">
              <h2>
                <History size={20} />
                抽選履歴
              </h2>
              <button className="textbtn" onClick={() => setDialog('history')}>
                すべて表示
              </button>
            </div>
            <BallHistory list={complete.slice(-10)} />
            {host && (
              <button
                className="textbtn"
                onClick={() => setDialog('remaining')}
              >
                <List size={16} />
                残りの数字（{75 - complete.length}）
              </button>
            )}
          </section>
          {api.demo && !host && (
            <section className="demoTools">
              <span className="sectiontag">DEMO</span>
              <button className="secondary" disabled={!canDraw} onClick={next}>
                <Dices size={18} />
                {locked ? '抽選演出中…' : 'デモ抽選を試す'}
              </button>
              <a className="textbtn" href={'#/host/' + code}>
                このルームの司会者画面
              </a>
            </section>
          )}
        </aside>
      </div>
      {showDraw && last && (
        <DrawShow
          key={key}
          draw={last}
          card={host ? undefined : p?.card}
          offset={offset}
          sound={sound}
          done={() => setFinished(key)}
        />
      )}
      {dialog === 'bingo' && <BingoParty close={() => setDialog(null)} />}
      {dialog === 'settings' && (
        <Modal title="ゲーム設定" close={() => setDialog(null)}>
          <label className="toggle">
            <span>
              <Volume2 /> 抽選音・お祝い音
            </span>
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                if (e.target.checked) unlockAudio()
                setSound(e.target.checked)
                localStorage.setItem(
                  'santa.sound',
                  e.target.checked ? 'on' : 'off',
                )
              }}
            />
          </label>
          {!host && (
            <label className="toggle">
              <span>開けられるマスを強調</span>
              <input
                type="checkbox"
                checked={highlight}
                onChange={(e) => {
                  setHighlight(e.target.checked)
                  localStorage.setItem(
                    'santa.highlight',
                    e.target.checked ? 'on' : 'off',
                  )
                }}
              />
            </label>
          )}
          <p>
            ルームコード　<code>{code}</code>
          </p>
          <button
            className="secondary"
            onClick={() =>
              run(async () => {
                await refresh()
                setDialog(null)
              })
            }
          >
            状態を再取得
          </button>
        </Modal>
      )}
      {dialog === 'invite' && (
        <Modal title="参加用チケット" close={() => setDialog(null)}>
          <p>スマートフォンでQRコードを読み取ってください。</p>
          <div className="qr">
            <QRCodeSVG
              value={api.joinUrl(code)}
              size={218}
              marginSize={4}
              fgColor="#173f32"
            />
          </div>
          <p className="center">
            ルームコード　<strong>{code}</strong>
          </p>
          <input
            aria-label="参加用URL"
            value={api.joinUrl(code)}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <button className="primary" onClick={copy}>
            <Copy size={18} />
            参加用URLをコピー
          </button>
          {notice && <p role="status">{notice}</p>}
          {api.demo && (
            <small>デモルームは同じブラウザ内で共有されます。</small>
          )}
        </Modal>
      )}
      {dialog === 'history' && (
        <Modal
          title={'抽選履歴（' + complete.length + '回）'}
          close={() => setDialog(null)}
        >
          <BallHistory list={complete} />
        </Modal>
      )}
      {dialog === 'remaining' && (
        <Modal
          title={'残りの数字（' + (75 - complete.length) + '個）'}
          close={() => setDialog(null)}
        >
          <div className="balls">
            {balls
              .filter((n) => !opened.includes(n))
              .map((n) => (
                <span key={n}>{n}</span>
              ))}
          </div>
        </Modal>
      )}
      {(dialog === 'reset' || dialog === 'end') && (
        <Modal
          title={
            dialog === 'reset'
              ? 'ゲームをリセットしますか？'
              : 'ゲームを終了しますか？'
          }
          close={() => setDialog(null)}
        >
          <p>
            {dialog === 'reset'
              ? '同じルームの全員に新しいカードを配り、抽選と景品の記録を次のゲームに切り替えます。'
              : '全員のカードを確定し、抽選とマスの操作を終了します。'}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => change(dialog === 'reset' ? 'reset' : 'end')}
          >
            <Check size={18} />
            {dialog === 'reset'
              ? '新しいゲームに切り替える'
              : 'ゲームを終了する'}
          </button>
          <button className="secondary" onClick={() => setDialog(null)}>
            キャンセル
          </button>
        </Modal>
      )}
      {playerInspect && (
        <Modal
          title={playerInspect.nickname + 'さんのカード'}
          close={() => setInspect(null)}
        >
          <Card p={playerInspect} opened={opened} highlight={false} />
        </Modal>
      )}
    </main>
  )
}
