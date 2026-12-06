import {
  waitForEvenAppBridge,
  TextContainerProperty,
  TextContainerUpgrade,
  ListContainerProperty,
  ListItemContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  OsEventTypeList,
  StartUpPageCreateResult,
  AppLocationAccuracy,
  type EvenAppBridge,
  type List_ItemEvent,
} from '@evenrealities/even_hub_sdk'
import {
  SPOTS,
  distanceKm,
  distanceListLabel,
  fitLabel,
  formatDistance,
  glassesText,
  listLabel,
  orderSpots,
  questionFor,
  strataLabel,
  type GeoPoint,
  type SortMode,
  type Spot,
} from './spots'
import { VERSION_LABEL } from './version'
import './style.css'

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const TEXT_CONTAINER_ID = 1
const TEXT_CONTAINER_NAME = 'main'
const LIST_CONTAINER_ID = 1
const LIST_CONTAINER_NAME = 'list'
const BRIDGE_TIMEOUT_MS = 2500

/**
 * リストの上限は公式仕様で 20 項目/ページ（項目名は最大 63 バイト）。
 * 1 ページ目は先頭に並び替えトグルを置くため、トグル＋18 件＋ページ送り
 * 項目で 20 件に収め、残りを 2 ページ目に送る（並び順はそのまま維持）。
 */
const LIST_MAX_ITEMS = 20

type View = 'list' | 'card'

let view: View = 'list'
let listPage = 0
/** 起動ページの作成が済んだか（作成前の rebuildPageContainer を防ぐ） */
let glassesReady = false
/** orderedSpots 内の位置（カード表示・前後移動はこの順序に従う） */
let currentIndex = 0
let bridge: EvenAppBridge | null = null
let lastNavAt = 0

// ---------------------------------------------------------------------------
// 並び替え（近い順 / 厚みの順）と現在地
// ---------------------------------------------------------------------------

let sortMode: SortMode = 'thickness'
/** ユーザーがトグルで明示的にモードを選んだら、起動時の自動判定で上書きしない */
let modeTouched = false
let userLocation: GeoPoint | null = null
/** 現在のモードで並び替えた表示順 */
let orderedSpots: Spot[] = SPOTS
/** buildPages() の結果（ページごとの項目） */
let pages: ListEntry[][] = []

/** 現在表示中のスポット（カード用） */
function currentSpot(): Spot {
  return orderedSpots[currentIndex]
}

/** スポットまでの距離 (km)。近い順モード以外・座標なし・現在地なしは null */
function currentDistance(spot: Spot): number | null {
  return sortMode === 'distance' ? distanceKm(userLocation, spot) : null
}

/**
 * 表示順とページ構成を再計算する。カード表示中に順序が変わった場合は、
 * 同じスポットを表示し続けるよう currentIndex を追随させる。
 */
function refreshOrder(): void {
  const currentId = orderedSpots[currentIndex]?.id
  orderedSpots = orderSpots(sortMode, userLocation)
  if (currentId) {
    const idx = orderedSpots.findIndex((s) => s.id === currentId)
    if (idx >= 0) currentIndex = idx
  }
  pages = buildPages()
  if (listPage >= pages.length) listPage = pages.length - 1
}

/** 並び替えトグルのラベル（タップで切り替わる先のモードを示す） */
function toggleLabel(): string {
  return fitLabel(sortMode === 'distance' ? '並び替え：厚みの順 ⇄' : '並び替え：近い順 ⇄')
}

// ---------------------------------------------------------------------------
// リストのページ構成
// ---------------------------------------------------------------------------

interface ListEntry {
  label: string
  kind: 'toggle' | 'spot' | 'pager'
  /** orderedSpots 内の位置。スポット項目以外は null */
  spotIndex: number | null
  /** ページ送り先（0 始まり）。スポット項目・トグルなら null */
  goToPage: number | null
}

function spotLabel(spot: Spot): string {
  return sortMode === 'distance' ? distanceListLabel(spot, userLocation) : listLabel(spot)
}

function buildPages(): ListEntry[][] {
  const result: ListEntry[][] = []
  let pos = 0
  let page = 0
  while (pos < orderedSpots.length) {
    const entries: ListEntry[] = []
    if (page === 0) {
      entries.push({ label: toggleLabel(), kind: 'toggle', spotIndex: null, goToPage: null })
    }
    const room = LIST_MAX_ITEMS - entries.length
    const remaining = orderedSpots.length - pos
    // ページ送り項目の 1 枠を確保する（全件収まる場合だけ確保しない）
    const take =
      page === 0
        ? remaining <= room
          ? remaining
          : room - 1
        : Math.min(remaining, room - 1)
    for (let i = 0; i < take; i++) {
      const spot = orderedSpots[pos + i]
      entries.push({ label: spotLabel(spot), kind: 'spot', spotIndex: pos + i, goToPage: null })
    }
    pos += take
    if (pos < orderedSpots.length) {
      entries.push({
        label: fitLabel(`次のページへ ▶（${pos + 1}〜${orderedSpots.length}件目）`),
        kind: 'pager',
        spotIndex: null,
        goToPage: page + 1,
      })
    } else if (page > 0) {
      entries.push({ label: '◀ 前のページへ', kind: 'pager', spotIndex: null, goToPage: page - 1 })
    }
    result.push(entries)
    page++
  }
  if (result.length === 0) {
    result.push([{ label: toggleLabel(), kind: 'toggle', spotIndex: null, goToPage: null }])
  }
  return result
}

function listEntries(page: number): ListEntry[] {
  return pages[page] ?? pages[0]
}

// ---------------------------------------------------------------------------
// DOM fallback rendering (plain browser / phone-side plugin UI)
// ---------------------------------------------------------------------------

const els = {
  status: document.getElementById('bridge-status')!,
  subtitle: document.getElementById('spot-count')!,
  listView: document.getElementById('list-view')!,
  sortToggle: document.getElementById('sort-toggle')!,
  listItems: document.getElementById('spot-list')!,
  listVersion: document.getElementById('list-version')!,
  cardView: document.getElementById('card-view')!,
  name: document.getElementById('card-name')!,
  index: document.getElementById('card-index')!,
  strata: document.getElementById('card-strata')!,
  points: document.getElementById('card-points')!,
  question: document.getElementById('card-question')!,
  card: document.getElementById('card')!,
  prev: document.getElementById('prev-btn')!,
  next: document.getElementById('next-btn')!,
  back: document.getElementById('back-btn')!,
}

/** DOM 一覧用のラベル。未訪問は「候補」バッジで示すため、本文には入れない */
function domListLabel(spot: Spot): string {
  if (spot.visited) return spotLabel(spot)
  if (sortMode === 'distance') {
    const d = distanceKm(userLocation, spot)
    return d !== null ? `${spot.name} · ${formatDistance(d)}` : spot.name
  }
  return spot.name
}

function renderDomList(): void {
  els.sortToggle.textContent =
    sortMode === 'distance'
      ? '並び替え：近い順（タップで厚みの順）'
      : userLocation
        ? '並び替え：厚みの順（タップで近い順）'
        : '並び替え：厚みの順（タップで近い順・位置情報を取得）'
  els.listItems.replaceChildren(
    ...orderedSpots.map((spot, i) => {
      const li = document.createElement('li')
      const btn = document.createElement('button')
      btn.type = 'button'
      if (spot.visited) {
        btn.textContent = domListLabel(spot)
      } else {
        btn.classList.add('unvisited')
        const label = document.createElement('span')
        label.textContent = domListLabel(spot)
        const badge = document.createElement('span')
        badge.className = 'badge'
        badge.textContent = '候補'
        btn.append(label, badge)
      }
      btn.addEventListener('click', () => openCard(i))
      li.appendChild(btn)
      return li
    }),
  )
  els.listVersion.textContent = VERSION_LABEL
}

function renderDomCard(): void {
  const spot = currentSpot()
  const d = currentDistance(spot)
  els.name.textContent = spot.name
  els.index.textContent = `${currentIndex + 1} / ${orderedSpots.length}`
  els.strata.textContent =
    d !== null ? `${strataLabel(spot)} · 現在地から${formatDistance(d)}` : strataLabel(spot)
  els.points.textContent = `要点：${spot.essence}`
  els.question.textContent = questionFor(spot)
}

/** DOM 側の表示状態を view に同期する（グラス側は呼び出し側で別途描画） */
function syncDom(): void {
  els.subtitle.textContent =
    view === 'list'
      ? `Even Realities G2 — スポット ${SPOTS.length} 件から選ぶ · ${VERSION_LABEL}`
      : `Even Realities G2 — スポットカード ${SPOTS.length} 枚 · ${VERSION_LABEL}`
  els.listView.hidden = view !== 'list'
  els.cardView.hidden = view !== 'card'
  if (view === 'card') renderDomCard()
}

// ---------------------------------------------------------------------------
// Glasses rendering
// ---------------------------------------------------------------------------

function buildListContainer(page: number): ListContainerProperty {
  const entries = listEntries(page)
  return new ListContainerProperty({
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 288,
    borderWidth: 0,
    borderColor: 5,
    paddingLength: 8,
    containerID: LIST_CONTAINER_ID,
    containerName: LIST_CONTAINER_NAME,
    itemContainer: new ListItemContainerProperty({
      itemCount: entries.length,
      itemWidth: 0, // 0 = auto
      isItemSelectBorderEn: 1,
      itemName: entries.map((e) => e.label),
    }),
    isEventCapture: 1, // this container receives tap/swipe input
  })
}

function buildTextContainer(): TextContainerProperty {
  const spot = currentSpot()
  return new TextContainerProperty({
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 288,
    borderWidth: 0,
    borderColor: 5,
    paddingLength: 8,
    containerID: TEXT_CONTAINER_ID,
    containerName: TEXT_CONTAINER_NAME,
    content: glassesText(spot, currentIndex, orderedSpots.length, currentDistance(spot)),
    isEventCapture: 1, // this container receives tap/swipe input
  })
}

async function rebuildToList(): Promise<void> {
  if (!bridge) return
  await bridge.rebuildPageContainer(
    new RebuildPageContainer({
      containerTotalNum: 1,
      listObject: [buildListContainer(listPage)],
    }),
  )
}

async function rebuildToCard(): Promise<void> {
  if (!bridge) return
  await bridge.rebuildPageContainer(
    new RebuildPageContainer({
      containerTotalNum: 1,
      textObject: [buildTextContainer()],
    }),
  )
}

/** カード表示中の内容更新（ページ再構築なし） */
async function upgradeCardText(): Promise<void> {
  if (!bridge || view !== 'card') return
  const spot = currentSpot()
  await bridge.textContainerUpgrade(
    new TextContainerUpgrade({
      containerID: TEXT_CONTAINER_ID,
      containerName: TEXT_CONTAINER_NAME,
      content: glassesText(spot, currentIndex, orderedSpots.length, currentDistance(spot)),
    }),
  )
}

// ---------------------------------------------------------------------------
// View transitions (shared by glasses events and DOM controls)
// ---------------------------------------------------------------------------

function openCard(index: number): void {
  currentIndex = index
  view = 'card'
  syncDom()
  void rebuildToCard()
}

function backToList(): void {
  view = 'list'
  // 一覧に戻るときは、開いていたカードを含むページを表示する
  const pageIdx = pages.findIndex((entries) =>
    entries.some((e) => e.kind === 'spot' && e.spotIndex === currentIndex),
  )
  if (pageIdx >= 0) listPage = pageIdx
  syncDom()
  void rebuildToList()
}

// ---------------------------------------------------------------------------
// Card navigation (shared by glasses events, buttons, clicks and keys)
// ---------------------------------------------------------------------------

/** Debounce: one physical gesture can surface as both a sysEvent and a
 *  textEvent, so ignore navigation repeats within a short window. */
function navigate(delta: number): void {
  const now = Date.now()
  if (now - lastNavAt < 300) return
  lastNavAt = now
  const total = orderedSpots.length
  currentIndex = (currentIndex + delta + total) % total
  if (view === 'card') {
    renderDomCard()
    void upgradeCardText()
  }
}

function next(): void {
  navigate(1)
}

function prev(): void {
  navigate(-1)
}

els.next.addEventListener('click', next)
els.prev.addEventListener('click', prev)
els.card.addEventListener('click', next)
els.back.addEventListener('click', backToList)
els.sortToggle.addEventListener('click', () => toggleSortMode())
window.addEventListener('keydown', (e) => {
  if (view === 'card') {
    if (e.key === 'ArrowRight') next()
    else if (e.key === 'ArrowLeft') prev()
    else if (e.key === 'Escape') backToList()
  }
})

// ---------------------------------------------------------------------------
// Single-click vs double-click disambiguation
// ---------------------------------------------------------------------------

/**
 * ダブルタップの 1 回目が CLICK として先に届くことがあるため、
 * CLICK 由来のアクションは少し遅らせ、DOUBLE_CLICK が来たら取り消す。
 */
const CLICK_DELAY_MS = 280
let pendingClickTimer: ReturnType<typeof setTimeout> | null = null

function scheduleClick(action: () => void): void {
  cancelPendingClick()
  pendingClickTimer = setTimeout(() => {
    pendingClickTimer = null
    action()
  }, CLICK_DELAY_MS)
}

function cancelPendingClick(): void {
  if (pendingClickTimer !== null) {
    clearTimeout(pendingClickTimer)
    pendingClickTimer = null
  }
}

// ---------------------------------------------------------------------------
// 並び替えの切替と現在地の取得
// ---------------------------------------------------------------------------

/** モードを切り替えて一覧を 1 ページ目から描き直す */
function setSortMode(mode: SortMode): void {
  sortMode = mode
  listPage = 0
  refreshOrder()
  renderDomList()
  syncDom()
  if (view === 'list') void rebuildToList()
  else if (view === 'card') {
    renderDomCard()
    void upgradeCardText()
  }
}

/** 並び替えトグルの選択（グラスの一覧先頭項目 / DOM ボタン共通） */
function toggleSortMode(): void {
  modeTouched = true
  if (sortMode === 'distance') {
    setSortMode('thickness')
  } else if (userLocation) {
    setSortMode('distance')
  } else {
    // 現在地がまだない場合は取得を試み、取れたら近い順に切り替える
    void acquireLocation().then((loc) => {
      if (loc) setSortMode('distance')
    })
  }
}

/**
 * 現在地が取れたときの反映。ユーザーが手動でモードを選んでいなければ
 * 近い順をデフォルトにする。
 */
function applyLocation(loc: GeoPoint): void {
  userLocation = loc
  if (!modeTouched) sortMode = 'distance'
  refreshOrder()
  renderDomList()
  syncDom()
  if (!glassesReady) return
  if (view === 'list' && bridge) void rebuildToList()
  else if (view === 'card') {
    renderDomCard()
    void upgradeCardText()
  }
}

/**
 * ブリッジ経由でスマホの現在地を 1 回だけ取得する。
 * 宿主が結果を返さない・座標が無効な場合は null（SDK 側の仕様）。
 * こちらのタイムアウトでも打ち切り、起動を長くブロックしない。
 */
async function fetchBridgeLocation(b: EvenAppBridge): Promise<GeoPoint | null> {
  try {
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000))
    const loc = await Promise.race([
      b.getAppLocation({ accuracy: AppLocationAccuracy.Medium, timeoutMs: 5000 }),
      timeout,
    ])
    if (loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)) {
      return { lat: loc.latitude, lng: loc.longitude }
    }
  } catch {
    // 位置情報が使えない環境では厚みの順のまま続行する
  }
  return null
}

/** ブラウザ（DOM フォールバック）側の Geolocation を 1 回だけ取得する */
function fetchBrowserLocation(): Promise<GeoPoint | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve(null)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { timeout: 8000, maximumAge: 600000 },
    )
  })
}

/** ブリッジ優先、なければブラウザ Geolocation で現在地を取得する */
async function acquireLocation(): Promise<GeoPoint | null> {
  const loc = bridge ? await fetchBridgeLocation(bridge) : await fetchBrowserLocation()
  if (loc) applyLocation(loc)
  return loc
}

// ---------------------------------------------------------------------------
// Even Hub bridge
// ---------------------------------------------------------------------------

/**
 * Try to obtain the Even App bridge. In a plain browser there is no host
 * WebView, so waitForEvenAppBridge() may never resolve — race it against a
 * timeout and fall back to the DOM preview.
 */
async function tryBridge(): Promise<EvenAppBridge | null> {
  try {
    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), BRIDGE_TIMEOUT_MS),
    )
    return await Promise.race([waitForEvenAppBridge(), timeout])
  } catch {
    return null
  }
}

function exitApp(): void {
  cancelPendingClick()
  // Mode 1 = system exit-confirmation dialog (required on the root page).
  void bridge?.shutDownPageContainer(1)
}

function handleListEvent(event: List_ItemEvent): void {
  if (view !== 'list') return
  // Hosts may omit the protobuf zero value (CLICK_EVENT).
  const type = event.eventType ?? OsEventTypeList.CLICK_EVENT
  if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    // ルートページ（一覧）でのダブルタップ = 終了確認
    exitApp()
    return
  }
  if (type !== OsEventTypeList.CLICK_EVENT) return // スクロールは選択移動のみ
  const entries = listEntries(listPage)
  const idx = event.currentSelectItemIndex
  if (idx === undefined || idx < 0 || idx >= entries.length) return
  const entry = entries[idx]
  scheduleClick(() => {
    if (entry.kind === 'toggle') {
      toggleSortMode()
    } else if (entry.spotIndex !== null) {
      openCard(entry.spotIndex)
    } else if (entry.goToPage !== null) {
      listPage = entry.goToPage
      void rebuildToList()
    }
  })
}

function handleGestureEvent(eventType: OsEventTypeList | undefined, isSys: boolean): void {
  // Hosts may omit the protobuf zero value (CLICK_EVENT) on sysEvents.
  const type = eventType ?? (isSys ? OsEventTypeList.CLICK_EVENT : undefined)
  switch (type) {
    case OsEventTypeList.CLICK_EVENT:
      // 一覧では選択は listEvent 経由。カードでは「次へ」を遅延実行し、
      // ダブルタップだった場合は一覧へ戻る。
      if (isSys && view === 'card') scheduleClick(next)
      break
    case OsEventTypeList.SCROLL_BOTTOM_EVENT:
      if (view === 'card') next()
      break
    case OsEventTypeList.SCROLL_TOP_EVENT:
      if (view === 'card') prev()
      break
    case OsEventTypeList.DOUBLE_CLICK_EVENT:
      cancelPendingClick()
      if (view === 'card') backToList()
      else exitApp()
      break
    default:
      break
  }
}

async function initGlasses(): Promise<void> {
  bridge = await tryBridge()
  if (!bridge) {
    els.status.textContent =
      'ブラウザプレビュー中（Even ブリッジ未検出 — グラス表示は実機/シミュレータで有効）'
    // DOM フォールバックではブラウザの Geolocation で近い順を試みる
    void acquireLocation()
    return
  }

  // 起動ページを作る前に現在地を 1 回だけ取得し、取れれば近い順で始める。
  // 取得はタイムアウトで打ち切るため、起動が長くブロックされることはない。
  const loc = await fetchBridgeLocation(bridge)
  if (loc) {
    userLocation = loc
    if (!modeTouched) sortMode = 'distance'
    refreshOrder()
    renderDomList()
    syncDom()
  }

  // 起動ページはスポット一覧（ルートページ）。createStartUpPageContainer は
  // 起動時に 1 回だけ。以後の画面遷移は rebuildPageContainer で行う。
  const result = await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 1,
      listObject: [buildListContainer(listPage)],
    }),
  )
  if (result !== StartUpPageCreateResult.success) {
    els.status.textContent = `グラス初期化に失敗しました（コード: ${String(result)}）`
    bridge = null
    return
  }
  glassesReady = true

  els.status.textContent = userLocation
    ? 'グラス接続済み — 現在地から近い順で表示中（一覧先頭で並び替え可能）'
    : 'グラス接続済み — 一覧でタップして選択 / カードでダブルタップすると一覧へ戻ります'

  bridge.onEvenHubEvent((event) => {
    if (event.listEvent) {
      handleListEvent(event.listEvent)
    } else if (event.sysEvent) {
      handleGestureEvent(event.sysEvent.eventType, true)
    } else if (event.textEvent) {
      handleGestureEvent(event.textEvent.eventType, false)
    }
  })
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

refreshOrder()
renderDomList()
syncDom()
void initGlasses()
