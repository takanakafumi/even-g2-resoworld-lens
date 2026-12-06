/**
 * ResoWorld 現場レンズ — スポットデータと表示ロジック
 *
 * スポット定義は src/data/spots.json に分離してある（データ駆動）。
 * 各スポットは「時代層 × 祈り層」の素性、要点、そして現地で携える一問を持つ。
 * スタンプラリー化を避けるため、チェック項目ではなく一問だけを出す設計。
 *
 * 「携える一問」: スポットに固有の question があればそれを使い、
 * なければマトリクス上の位置（時代層×祈り層）からテンプレートで生成する。
 *
 * 表示順: フルハウス（5×5）を先頭に、以後は祈り層の降順 → 時代層の降順。
 */
import spotsData from './data/spots.json'
import { APP_VERSION, BUILD_STAMP } from './version'

export type DevotionLayer = 'P1' | 'P2' | 'P3' | 'P4' | 'P5'

export interface Spot {
  /** 一意なスラッグ */
  id: string
  /** スポット名 */
  name: string
  /** 時代層の数（0–5） */
  era: number
  /** 祈り層の数（0–5）= devotionLayers の要素数 */
  devotion: number
  /** 点灯している祈り層（P1–P5 の部分集合） */
  devotionLayers: DevotionLayer[]
  /** 要点（短い一行） */
  essence: string
  /** 固有の「携える一問」。null ならマトリクス位置から生成する */
  question: string | null
}

// ---------------------------------------------------------------------------
// 読み込みと並び替え
// ---------------------------------------------------------------------------

export function isFullHouse(spot: Spot): boolean {
  return spot.era === 5 && spot.devotion === 5
}

/** フルハウス先頭 → 祈り層降順 → 時代層降順（同点は JSON の記載順を維持） */
export function sortSpots(list: Spot[]): Spot[] {
  return list
    .map((spot, i) => ({ spot, i }))
    .sort((a, b) => {
      const fa = isFullHouse(a.spot) ? 0 : 1
      const fb = isFullHouse(b.spot) ? 0 : 1
      if (fa !== fb) return fa - fb
      if (b.spot.devotion !== a.spot.devotion) return b.spot.devotion - a.spot.devotion
      if (b.spot.era !== a.spot.era) return b.spot.era - a.spot.era
      return a.i - b.i
    })
    .map(({ spot }) => spot)
}

function loadSpots(): Spot[] {
  const raw = spotsData as Spot[]
  for (const spot of raw) {
    if (spot.devotion !== spot.devotionLayers.length) {
      console.warn(
        `[spots] ${spot.id}: devotion (${spot.devotion}) != devotionLayers の数 (${spot.devotionLayers.length})`,
      )
    }
  }
  return sortSpots(raw)
}

/** 表示順に整列済みの全スポット */
export const SPOTS: Spot[] = loadSpots()

// ---------------------------------------------------------------------------
// 「携える一問」の生成
// ---------------------------------------------------------------------------

export function questionFor(spot: Spot): string {
  if (spot.question) return spot.question
  const { era, devotion, devotionLayers } = spot
  if (devotion === 0 && era >= 3) {
    return 'これだけの時間が積もりながら、なぜ祈りは記録されていないのか？'
  }
  if (devotion === 0) {
    return 'この場所に、祈りの層が生まれるとしたら何からか？'
  }
  if (era <= 2 && devotion >= 4) {
    return '歴史の層は薄いのに、なぜ祈りだけがこれほど厚いのか？'
  }
  if (era === 5 && devotion === 5) {
    return '五層の時間と五相の祈りは、境内のどこで重なって見えるか？'
  }
  if (devotion === 1 && devotionLayers.length === 1 && devotionLayers[0] === 'P1') {
    return '一点だけの祈りは、なぜ薄く感じないのか？'
  }
  return 'この場所の厚みは、時代と祈りのどちらから来ているか？'
}

// ---------------------------------------------------------------------------
// 表示文字列
// ---------------------------------------------------------------------------

/** 祈り層の並び表記（全層なら P1-P5、単独なら P1 のみ、など） */
export function layersLabel(spot: Spot): string {
  const layers = spot.devotionLayers
  if (layers.length === 0) return ''
  if (layers.length === 5) return 'P1-P5'
  if (layers.length === 1) return `${layers[0]}のみ`
  return layers.join(' ')
}

/** DOM 表示用の素性表記 */
export function strataLabel(spot: Spot): string {
  const base = `時代層 ${spot.era} × 祈り層 ${spot.devotion}`
  const layers = layersLabel(spot)
  const withLayers = layers ? `${base}（${layers}）` : base
  return isFullHouse(spot) ? `${withLayers} ― フルハウス` : withLayers
}

/**
 * グラスのリスト表示用のラベル（名前＋素性の短縮形）。
 * リスト項目は最大 63 バイト（公式仕様）。全角は 3 バイト換算でも
 * 現在の最長ラベルは 46 バイトに収まる。
 */
export function listLabel(spot: Spot): string {
  return `${spot.name}（${spot.era}×${spot.devotion}）`
}

/** グラス表示用の素性表記（短く） */
function glassesStrata(spot: Spot): string {
  const base = `時代層${spot.era} × 祈り層${spot.devotion}`
  const layers = layersLabel(spot)
  return layers ? `${base}（${layers}）` : base
}

/**
 * 日本語テキストを HUD の行幅に合わせて折る。
 * なるべく「、」の直後で切り、最大 maxLines 行まで。
 */
function wrapJa(text: string, perLine: number, maxLines: number): string[] {
  const lines: string[] = []
  let rest = text
  while (rest.length > perLine && lines.length < maxLines - 1) {
    const window = rest.slice(0, perLine + 1)
    const idx = window.lastIndexOf('、')
    const cut = idx >= perLine - 5 && idx > 0 ? idx + 1 : perLine
    lines.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  lines.push(rest)
  return lines
}

/** グラス表示用のカード全文（576×288 にスクロールなしで収まる行数に抑える） */
export function glassesText(spot: Spot, index: number, total: number): string {
  const lines = [
    `${spot.name}（${index + 1}/${total}）`,
    glassesStrata(spot),
    '― 要点 ―',
    ...wrapJa(spot.essence, 14, 2),
    '― 携える一問 ―',
    ...wrapJa(questionFor(spot), 14, 3),
    `タップ:次へ · 2タップ:一覧へ · v${APP_VERSION} ${BUILD_STAMP}`,
  ]
  return lines.join('\n')
}
