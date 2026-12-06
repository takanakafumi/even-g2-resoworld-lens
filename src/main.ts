import {
  waitForEvenAppBridge,
  TextContainerProperty,
  TextContainerUpgrade,
  CreateStartUpPageContainer,
  OsEventTypeList,
  StartUpPageCreateResult,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'
import { SPOTS, glassesText, questionFor, strataLabel } from './spots'
import { VERSION_LABEL } from './version'
import './style.css'

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const CONTAINER_ID = 1
const CONTAINER_NAME = 'main'
const BRIDGE_TIMEOUT_MS = 2500

let currentIndex = 0
let bridge: EvenAppBridge | null = null
let lastNavAt = 0

// ---------------------------------------------------------------------------
// DOM fallback rendering (plain browser / phone-side plugin UI)
// ---------------------------------------------------------------------------

const els = {
  status: document.getElementById('bridge-status')!,
  subtitle: document.getElementById('spot-count')!,
  name: document.getElementById('card-name')!,
  index: document.getElementById('card-index')!,
  strata: document.getElementById('card-strata')!,
  points: document.getElementById('card-points')!,
  question: document.getElementById('card-question')!,
  card: document.getElementById('card')!,
  prev: document.getElementById('prev-btn')!,
  next: document.getElementById('next-btn')!,
}

function renderDom(): void {
  const spot = SPOTS[currentIndex]
  els.subtitle.textContent = `Even Realities G2 — スポットカード ${SPOTS.length} 枚 · ${VERSION_LABEL}`
  els.name.textContent = spot.name
  els.index.textContent = `${currentIndex + 1} / ${SPOTS.length}`
  els.strata.textContent = strataLabel(spot)
  els.points.textContent = `要点：${spot.essence}`
  els.question.textContent = questionFor(spot)
}

// ---------------------------------------------------------------------------
// Glasses rendering
// ---------------------------------------------------------------------------

async function renderGlasses(): Promise<void> {
  if (!bridge) return
  const spot = SPOTS[currentIndex]
  await bridge.textContainerUpgrade(
    new TextContainerUpgrade({
      containerID: CONTAINER_ID,
      containerName: CONTAINER_NAME,
      content: glassesText(spot, currentIndex, SPOTS.length),
    }),
  )
}

function renderAll(): void {
  renderDom()
  void renderGlasses()
}

// ---------------------------------------------------------------------------
// Navigation (shared by glasses events, buttons, clicks and keys)
// ---------------------------------------------------------------------------

/** Debounce: one physical gesture can surface as both a sysEvent and a
 *  textEvent, so ignore navigation repeats within a short window. */
function navigate(delta: number): void {
  const now = Date.now()
  if (now - lastNavAt < 300) return
  lastNavAt = now
  const total = SPOTS.length
  currentIndex = (currentIndex + delta + total) % total
  renderAll()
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
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') next()
  else if (e.key === 'ArrowLeft') prev()
})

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

function handleEventType(eventType: OsEventTypeList | undefined, isSys: boolean): void {
  // Hosts may omit the protobuf zero value (CLICK_EVENT) on sysEvents.
  const type = eventType ?? (isSys ? OsEventTypeList.CLICK_EVENT : undefined)
  switch (type) {
    case OsEventTypeList.CLICK_EVENT:
      if (isSys) next()
      break
    case OsEventTypeList.SCROLL_BOTTOM_EVENT:
      next()
      break
    case OsEventTypeList.SCROLL_TOP_EVENT:
      prev()
      break
    case OsEventTypeList.DOUBLE_CLICK_EVENT:
      // Mode 1 = system exit-confirmation dialog (required on the root page).
      void bridge?.shutDownPageContainer(1)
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

  const first = SPOTS[0]
  const mainText = new TextContainerProperty({
    xPosition: 0,
    yPosition: 0,
    width: 576,
    height: 288,
    borderWidth: 0,
    borderColor: 5,
    paddingLength: 8,
    containerID: CONTAINER_ID,
    containerName: CONTAINER_NAME,
    content: glassesText(first, 0, SPOTS.length),
    isEventCapture: 1, // this container receives tap/swipe input
  })

  // Exactly once at startup (per SDK docs); later updates use
  // textContainerUpgrade, layout changes would use rebuildPageContainer.
  const result = await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 1,
      textObject: [mainText],
    }),
  )
  if (result !== StartUpPageCreateResult.success) {
    els.status.textContent = `グラス初期化に失敗しました（コード: ${String(result)}）`
    bridge = null
    return
  }

  els.status.textContent = 'グラス接続済み — タップ/スワイプでカードを切り替えます'

  bridge.onEvenHubEvent((event) => {
    if (event.sysEvent) {
      handleEventType(event.sysEvent.eventType, true)
    } else if (event.textEvent) {
      handleEventType(event.textEvent.eventType, false)
    }
  })
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

renderDom()
void initGlasses()
