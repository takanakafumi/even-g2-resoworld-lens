/**
* ResoWorld 現場レンズ — スポットカード定義
*
* 各カードは「時代層 × 祈り層」の素性、要点、そして現地で携える一問を持つ。
* スタンプラリー化を避けるため、チェック項目ではなく一問だけを出す設計。
*
* glassesLines は 576×288 のモノクロ HUD に収まるよう短く改行してある。
*/
export interface SpotCard {
/** スポット名 */
name: string
/** 時代層 × 祈り層の表記 */
strata: string
/** 要点（DOM 表示用） */
points: string
/** 携える一問 */
question: string
/** グラス表示用に整形済みの全文（改行含む） */
glassesLines: string[]
}

export const SPOT_CARDS: SpotCard[] = [
{
name: '筑紫神社',
strata: '時代層 5 × 祈り層 5（フルハウス）',
points: '峠の荒ぶる神、粥占、名神大社、筑後国風土記逸文',
question: '地味な境内のどこに、五相分の時間が積もっているか？',
glassesLines: [
'筑紫神社',
'時代層5 × 祈り層5',
'― 要点 ―',
'峠の荒ぶる神／粥占／',
'名神大社／風土記逸文',
'― 携える一問 ―',
'地味な境内のどこに、五相分の',
'時間が積もっているか？',
],
},
{
name: '勝馬沖津宮',
strata: '時代層 1 × 祈り層 1（P1のみ）',
points: '志賀島・勝馬の沖津宮、ひっそりと立つ原初の一点',
question: '一点だけの祈りは、なぜ薄く感じないのか？',
glassesLines: [
'勝馬沖津宮',
'時代層1 × 祈り層1（P1のみ）',
'― 要点 ―',
'志賀島・勝馬の沖津宮。',
'ひっそりと立つ原初の一点',
'― 携える一問 ―',
'一点だけの祈りは、なぜ',
'薄く感じないのか？',
],
},
{
name: '宇美八幡宮',
strata: '時代層 1 × 祈り層 4',
points: '神功皇后・応神天皇出産伝承（P5）、湯蓋の森、安産祈願',
question: '伝承の古さと地層の浅さは、なぜ両立するのか？',
glassesLines: [
'宇美八幡宮',
'時代層1 × 祈り層4',
'― 要点 ―',
'神功皇后・応神天皇の出産',
'伝承（P5）／湯蓋の森／安産祈願',
'― 携える一問 ―',
'伝承の古さと地層の浅さは、',
'なぜ両立するのか？',
],
},
]

/** グラス表示用のカード全文を組み立てる（ヘッダと操作ヒントを付ける） */
export function glassesText(card: SpotCard, index: number, total: number): string {
const header = ``
const footer = 'タップ:次へ / ダブルタップ:終了'
return [header,...card.glassesLines, footer].join('\n')
}
