/**
 * バージョン表示 — 実機で「いま読み込めている版」を一目で確かめるため。
 * BUILD_TIME は vite.config.ts がビルド時に JST で埋め込む。
 */
declare const __BUILD_TIME__: string
declare const __BUILD_STAMP__: string

export const APP_VERSION = '1.1.0'
/** 例: 2026-12-06 16:45 JST */
export const BUILD_TIME: string = __BUILD_TIME__
/** HUD 用の短い刻印。例: 12/6 16:45 */
export const BUILD_STAMP: string = __BUILD_STAMP__
export const VERSION_LABEL = `v${APP_VERSION} · ${BUILD_TIME}`
