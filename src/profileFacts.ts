import type { Draw } from './game'

const fact = (text: string) => ({ text, isQuestion: false })
const question = (text: string) => ({ text, isQuestion: true })

// 同じエピソードは1球にまとめ、日常の話やその場で答えるお題を挟む。
// アプリの自己紹介、本人からの補足、https://poin7s.com/about.html などを参照。
const lines = [
  fact('「陽太」と書いて、さんたです。'),
  fact('好きな食べ物はカレーです。'),
  question('子どもの頃の夢は？'),
  fact('休日は自転車に乗っています。'),
  question('最近、一番笑ったのはどんなとき？'),
  fact('大阪生まれ、長野育ちです。'),
  question('カラオケでよく歌う曲は？'),
  fact('『ToLOVEる』の屋外広告が初案件。'),
  question('自分を動物にたとえると？'),
  fact('趣味はGoogleマップの編集です。'),
  question('今年、買ってよかったものは？'),
  fact('父はラグビーをやっていました。'),
  question('昔からちょっと苦手なものは？'),
  fact('映像を始めたきっかけはPerfumeです。'),
  question('一度は行ってみたい国は？'),

  fact('2000年生まれです。'),
  fact('ライブで映像の演出をしています。'),
  question('人生で一番緊張した瞬間は？'),
  fact('親に勧められてプログラミング教室へ。'),
  question('ひとつだけ超能力を選ぶなら？'),
  fact('金魚の泳ぎを音楽にしました。'),
  question('朝起きて最初にすることは？'),
  fact('大学は慶應SFCです。'),
  question('人に驚かれる特技は？'),
  fact('今はキャッチコピーに興味があります。'),
  question('何度でも観たい映画は？'),
  fact('岐阜の昔話を伝える展示に参加。'),
  question('家にひとつだけ部屋を足すなら？'),
  fact('学生の頃はTwitterに夢中でした。'),
  question('クリスマスの思い出は？'),

  fact('以前はソニーで研究をしていました。'),
  fact('プラレールにカメラを載せました。'),
  question('無人島にひとつ持っていくなら？'),
  fact('電通に入ったのは2026年の春です。'),
  question('どんなときに幸せを感じる？'),
  fact('ロボットが歌うオペラに参加しました。'),
  question('最近、初めて挑戦したことは？'),
  fact('習い事はスキー、水泳、野球、空手。'),
  question('友達からはどんな人って言われる？'),
  fact('街を歩いて作品のヒントを探します。'),
  question('今だから笑える失敗談は？'),
  fact('情報科学芸術大学院大学(IAMAS)修了。'),
  question('頑張った日の自分へのご褒美は？'),
  fact('音楽イベントで照明も担当しました。'),
  question('有名人とごはんに行くなら誰と？'),

  fact('普段は広告を作る仕事をしています。'),
  fact('顔が入れ替わる作品を作りました。'),
  question('つい言ってしまう口ぐせは？'),
  fact('好きなことを増やすのが目標です。'),
  question('タイムマシンでいつに行きたい？'),
  fact('昔はiPhoneアプリを作っていました。'),
  question('一年で一番好きな季節は？'),
  fact('京都のカフェで作品を展示しました。'),
  question('冷蔵庫にいつも入っているものは？'),
  fact('大学院で二人組のユニットを結成。'),
  question('学校で一番好きだった授業は？'),
  fact('学生の頃、電通でインターンを経験。'),
  question('最近、思わず感動したことは？'),
  fact('学生の頃にトークイベントに登壇。'),
  question('宝くじで1億円当たったら？'),

  fact('研究のきっかけは夜の車窓です。'),
  fact('作家仲間の作品づくりも手伝います。'),
  question('小さい頃の宝物は？'),
  fact('大学院を出たあと、母校で働きました。'),
  question('初めてのお給料、何に使った？'),
  fact('大学時代にAIとライブをしました。'),
  question('今、おすすめの漫画や本は？'),
  fact('技術以外のお仕事も大歓迎です！'),
  question('今、集めているものはある？'),
  fact('デザインの道具も自分で作ります。'),
  question('好きなおにぎりの具は？'),
  fact('身近な景色の面白さを伝えたいです。'),
  question('今年を漢字一文字で表すと？'),
  fact('今日のためにビンゴを用意しました。'),
  question('来年、叶えたいことは？'),
]

// 司会・参加者と再接続時の表示を、同じゲームの抽選順から再現する。
export function profileLine({ round, idx }: Pick<Draw, 'round' | 'idx'>) {
  return lines[((round - 1) * 31 + idx - 1) % lines.length]
}
