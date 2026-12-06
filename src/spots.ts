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
 *
 * 未訪問の NEXT 候補（visited: false）も混ざる。未訪問は記録がないので
 * 時代層・祈り層を持たない（era / devotion は null、devotionLayers は []）。
 * 厚みの順では訪問済みの後ろに JSON の記載順で並び、近い順では距離どおりに
 * 訪問済みと混ざって並ぶ。ラベルとカードでは「候補」「未訪問 · NEXT候補」と示す。
 */
import spotsData from './data/spots.json'
import { APP_VERSION, BUILD_STAMP } from './version'

export type DevotionLayer = 'P1' | 'P2' | 'P3' | 'P4' | 'P5'

export interface Spot {
  /** 一意なスラッグ */
  id: string
  /** スポット名 */
  name: string
  /** 訪問済みかどうか。false は未訪問の NEXT 候補 */
  visited: boolean
  /** 時代層の数（0–5）。未訪問は記録がないため null */
  era: number | null
  /** 祈り層の数（0–5）= devotionLayers の要素数。未訪問は null */
  devotion: number | null
  /** 点灯している祈り層（P1–P5 の部分集合）。未訪問は [] */
  devotionLayers: DevotionLayer[]
  /** 要点（短い一行） */
  essence: string
  /** 固有の「携える一問」。null ならマトリクス位置から生成する */
  question: string | null
  /** 緯度（距離ソート用、約 100 m 精度でよい）。不明なら null */
  lat: number | null
  /** 経度（距離ソート用）。不明なら null */
  lng: number | null
}

/** 現在地（緯度・経度） */
export interface GeoPoint {
  lat: number
  lng: number
}

/** 並び替えモード: 近い順（現在地からの距離）/ 厚みの順（従来順） */
export type SortMode = 'distance' | 'thickness'

// ---------------------------------------------------------------------------
// 読み込みと並び替え
// ---------------------------------------------------------------------------

export function isFullHouse(spot: Spot): boolean {
  return spot.era === 5 && spot.devotion === 5
}

/**
 * 厚みの順: 訪問済みを先に（フルハウス先頭 → 祈り層降順 → 時代層降順）、
 * 未訪問はその後ろに JSON の記載順で並べる。
 */
export function sortSpots(list: Spot[]): Spot[] {
  return list
    .map((spot, i) => ({ spot, i }))
    .sort((a, b) => {
      if (a.spot.visited !== b.spot.visited) return a.spot.visited ? -1 : 1
      if (!a.spot.visited) return a.i - b.i
      const fa = isFullHouse(a.spot) ? 0 : 1
      const fb = isFullHouse(b.spot) ? 0 : 1
      if (fa !== fb) return fa - fb
      const devA = a.spot.devotion ?? 0
      const devB = b.spot.devotion ?? 0
      if (devB !== devA) return devB - devA
      const eraA = a.spot.era ?? 0
      const eraB = b.spot.era ?? 0
      if (eraB !== eraA) return eraB - eraA
      return a.i - b.i
    })
    .map(({ spot }) => spot)
}

function loadSpots(): Spot[] {
  const raw = spotsData as Spot[]
  for (const spot of raw) {
    if (typeof spot.visited !== 'boolean') spot.visited = true
    if ((spot.devotion ?? 0) !== spot.devotionLayers.length) {
      console.warn(
        `[spots] ${spot.id}: devotion (${spot.devotion}) != devotionLayers の数 (${spot.devotionLayers.length})`,
      )
    }
    if (typeof spot.lat !== 'number' || typeof spot.lng !== 'number') {
      spot.lat = null
      spot.lng = null
    }
  }
  return sortSpots(raw)
}

/** 表示順に整列済みの全スポット */
export const SPOTS: Spot[] = loadSpots()

// ---------------------------------------------------------------------------
// 距離と並び替え（近い順）
// ---------------------------------------------------------------------------

const EARTH_RADIUS_KM = 6371

/** 現在地からスポットまでの直線距離 (km)。座標がなければ null */
export function distanceKm(from: GeoPoint | null, spot: Spot): number | null {
  if (!from || spot.lat === null || spot.lng === null) return null
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(spot.lat - from.lat)
  const dLng = toRad(spot.lng - from.lng)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(spot.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a))
}

/**
 * モードに応じた表示順を返す。
 * - thickness: SPOTS の順（訪問済み: フルハウス → 祈り層降順 → 時代層降順、
 *   その後に未訪問を記載順）
 * - distance: 距離の昇順（訪問済み・未訪問を混ぜて並べる）。座標のない
 *   スポットは最後尾（厚みの順を維持）。現在地がなければ厚みの順に
 *   フォールバックする。
 */
export function orderSpots(mode: SortMode, from: GeoPoint | null): Spot[] {
  if (mode !== 'distance' || !from) return SPOTS
  return SPOTS.map((spot) => ({ spot, d: distanceKm(from, spot) })).sort((a, b) => {
    if (a.d === null && b.d === null) return 0
    if (a.d === null) return 1
    if (b.d === null) return -1
    return a.d - b.d
  }).map(({ spot }) => spot)
}

/** 距離の表示形: 1 km 未満は m、10 km 未満は小数 1 桁、それ以上は整数 */
export function formatDistance(km: number): string {
  if (km < 1) return `約${Math.round((km * 1000) / 10) * 10}m`
  if (km < 10) return `約${km.toFixed(1)}km`
  return `約${Math.round(km)}km`
}

// ---------------------------------------------------------------------------
// 「携える一問」の生成
// ---------------------------------------------------------------------------

export function questionFor(spot: Spot): string {
  if (spot.question) return spot.question
  const { era, devotion, devotionLayers } = spot
  if (era === null || devotion === null) {
    // 未訪問はマトリクス上の位置がないため、テンプレートは使わない
    return '未訪問のこの場所に、どんな時間と祈りが積もっているか？'
  }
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
  if (!spot.visited) return '未訪問 · NEXT候補'
  const base = `時代層 ${spot.era} × 祈り層 ${spot.devotion}`
  const layers = layersLabel(spot)
  const withLayers = layers ? `${base}（${layers}）` : base
  return isFullHouse(spot) ? `${withLayers} ― フルハウス` : withLayers
}

const textEncoder = new TextEncoder()

/** リスト項目名の上限（公式仕様: 63 バイト、UTF-8） */
export const LIST_LABEL_MAX_BYTES = 63

/** ラベルをバイト上限に収める（文字単位で切り詰め、サロゲートペアは壊さない） */
export function fitLabel(label: string, maxBytes: number = LIST_LABEL_MAX_BYTES): string {
  if (textEncoder.encode(label).length <= maxBytes) return label
  let out = ''
  let bytes = 0
  for (const ch of label) {
    const b = textEncoder.encode(ch).length
    if (bytes + b > maxBytes) break
    out += ch
    bytes += b
  }
  return out
}

/**
 * グラスのリスト表示用のラベル（名前＋素性の短縮形）。
 * リスト項目は最大 63 バイト（公式仕様）。全角は 3 バイト換算でも
 * 現在の最長ラベルは 46 バイトに収まる。
 * 未訪問は素性がないため「名前 · 候補」とする。
 */
export function listLabel(spot: Spot): string {
  if (!spot.visited) return fitLabel(`${spot.name} · 候補`)
  return fitLabel(`${spot.name}（${spot.era}×${spot.devotion}）`)
}

/**
 * 近い順モードのリストラベル（名前＋距離）。距離が取れない場合は「距離不明」。
 * 未訪問は「候補」を優先して残し、距離を後ろに足す。
 */
export function distanceListLabel(spot: Spot, from: GeoPoint | null): string {
  const d = distanceKm(from, spot)
  if (!spot.visited) {
    return fitLabel(d === null ? `${spot.name} · 候補` : `${spot.name} · 候補 · ${formatDistance(d)}`)
  }
  return fitLabel(d === null ? `${spot.name} · 距離不明` : `${spot.name} · ${formatDistance(d)}`)
}

/** グラス表示用の素性表記（短く）。未訪問は「未訪問 · NEXT候補」 */
function glassesStrata(spot: Spot): string {
  if (!spot.visited) return '未訪問 · NEXT候補'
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

/**
 * グラス表示用のカード全文（576×288 にスクロールなしで収まる行数に抑える）。
 * 近い順モードでは distKm に現在地からの距離を渡すと、素性行の末尾に
 * 距離を足す（行数は増やさない）。
 */
export function glassesText(
  spot: Spot,
  index: number,
  total: number,
  distKm?: number | null,
): string {
  const strata =
    distKm !== undefined && distKm !== null
      ? `${glassesStrata(spot)} · ${formatDistance(distKm)}`
      : glassesStrata(spot)
  const lines = [
    `${spot.name}（${index + 1}/${total}）`,
    strata,
    '― 要点 ―',
    ...wrapJa(spot.essence, 14, 2),
    '― 携える一問 ―',
    ...wrapJa(questionFor(spot), 14, 3),
    `タップ:次へ · 2タップ:一覧へ · v${APP_VERSION} ${BUILD_STAMP}`,
  ]
  return lines.join('\n')
}
