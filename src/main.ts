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
  type EvenAppBridge,
  type List_ItemEvent,
} from '@evenrealities/even_hub_sdk'
import { SPOTS, glassesText, listLabel, questionFor, strataLabel } from './spots'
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
 * 29 スポットは 1 ページに収まらないため、19 件＋ページ送り項目 1 件の
 * 2 ページに分割する（並び順はそのまま維持）。
 */
const LIST_PAGE_SIZE = 19
const LIST_PAGE_COUNT = Math.ceil(SPOTS.length / LIST_PAGE_SIZE)

type View = 'list' | 'card'

let view: View = 'list'
let listPage = 0
let currentIndex = 0
let bridge: EvenAppBridge | null = null
let lastNavAt = 0

// ---------------------------------------------------------------------------
// リストのページ構成
// ---------------------------------------------------------------------------

interface ListEntry {
  label: string
  /** スポットのインデックス。ページ送り項目なら null */
  spotIndex: number | null
  /** ページ送り先（0 始まり）。スポット項目なら null */
  goToPage: number | null
}

function listEntries(page: number): ListEntry[] {
  const start = page * LIST_PAGE_SIZE
  const entries: ListEntry[] = SPOTS.slice(start, start + LIST_PAGE_SIZE).map(
    (spot, i) => ({ label: listLabel(spot), spotIndex: start + i, goToPage: null }),
  )
  if (page < LIST_PAGE_COUNT - 1) {
    entries.push({
      label: `次のページへ ▶（${start + LIST_PAGE_SIZE + 1}〜${SPOTS.length}件目）`,
      spotIndex: null,
      goToPage: page + 1,
    })
  } else if (page > 0) {
    entries.push({ label: '◀ 前のページへ', spotIndex: null, goToPage: page - 1 })
  }
  return entries
}

// ---------------------------------------------------------------------------
// DOM fallback rendering (plain browser / phone-side plugin UI)
// ---------------------------------------------------------------------------

const els = {
  status: document.getElementById('bridge-status')!,
  subtitle: document.getElementById('spot-count')!,
  listView: document.getElementById('list-view')!,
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

function renderDomList(): void {
  els.listItems.replaceChildren(
    ...SPOTS.map((spot, i) => {
      const li = document.createElement('li')
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.textContent = listLabel(spot)
      btn.addEventListener('click', () => openCard(i))
      li.appendChild(btn)
      return li
    }),
  )
  els.listVersion.textContent = VERSION_LABEL
}

function renderDomCard(): void {
  const spot = SPOTS[currentIndex]
  els.name.textContent = spot.name
  els.index.textContent = `${currentIndex + 1} / ${SPOTS.length}`
  els.strata.textContent = strataLabel(spot)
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
  const spot = SPOTS[currentIndex]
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
    content: glassesText(spot, currentIndex, SPOTS.length),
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
  const spot = SPOTS[currentIndex]
  await bridge.textContainerUpgrade(
    new TextContainerUpgrade({
      containerID: TEXT_CONTAINER_ID,
      containerName: TEXT_CONTAINER_NAME,
      content: glassesText(spot, currentIndex, SPOTS.length),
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
  listPage = Math.floor(currentIndex / LIST_PAGE_SIZE)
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
  const total = SPOTS.length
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
    if (entry.spotIndex !== null) {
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
    return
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

  els.status.textContent =
    'グラス接続済み — 一覧でタップして選択 / カードでダブルタップすると一覧へ戻ります'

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

renderDomList()
syncDom()
void initGlasses()
