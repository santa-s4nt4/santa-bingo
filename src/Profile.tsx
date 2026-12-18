import { useEffect, useRef } from 'react'
import { Star } from 'lucide-react'
import { BackToBingo, SantaLogo } from './Entry'

export function Profile({ backTo }: { backTo: string }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const previous = document.title
    document.title = 'さんたの自己紹介 | SANTA BINGO'
    title.current?.focus({ preventScroll: true })
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <main className="wrap profile">
      <SantaLogo />
      <article className="panel profileTicket">
        <div className="stripes" aria-hidden="true" />
        <div className="profileBody">
          <h1 ref={title} tabIndex={-1}>
            <Star aria-hidden="true" />
            さんたの自己紹介
            <Star aria-hidden="true" />
          </h1>
          <p>
            2000年生まれ。大阪生まれ、長野育ち。
            <span>趣味はGoogle Mapの編集。</span>
          </p>
          <p>
            ラガーマンの父親のもとスキー、水泳、野球、空手を習うも全てに挫折し、家で勉強とTwitterをやるようになる。
          </p>
          <p>
            そこからは親の名采配で、そんなにパソコンが好きならなんか作れ！と言われてプログラミング教室に通う。
          </p>
          <p>
            iPhoneアプリを作っていたがなんやかんやあってPerfumeにハマり、映像を作ったりする。
          </p>
          <p>
            好きなことを続けていたら大学にも合格し、そのまま大学院まで進学。
          </p>
          <p>
            好きなことを続けるつもりで電通に入社したが、今はコピーライティングに興味を持っている。
          </p>
          <div className="ticketCut" aria-hidden="true" />
          <div className="profileClosing">
            <p>
              好きなことを続けてどんどんすきなものを増やす会社員生活を送っています！
            </p>
            <p>
              なので、テクノロジスト！な<span>お仕事以外の</span>
              <span>お仕事も待ってます！</span>
            </p>
            <p>よろしくお願い致します！</p>
          </div>
          <BackToBingo href={backTo} />
        </div>
      </article>
    </main>
  )
}
