# ResoWorld 現場レンズ — Even Realities G2 アプリ v1

Even Realities G2 の HUD に、ResoWorld のスポットカードを表示する Even Hub アプリ。
現地で「携える一問」だけを視界の端に出すためのもので、チェックリスト／スタンプラリーにはしない設計。

## 中身

スポットカード **29 枚**（`src/data/spots.json`）をタップ／スワイプで順に切り替える。
各カードにはスポット名、時代層 × 祈り層の素性、要点、そして「携える一問」が載り、
現在位置が「3 / 29」のように表示される（グラス・DOM 両方）。末尾からは先頭へ回る。

**表示順**: フルハウス（時代層5 × 祈り層5）を先頭に、以後は祈り層の降順 → 時代層の降順。

**「携える一問」の決まり方**:

- スポット固有の `question` があればそれを使う（筑紫神社・勝馬沖津宮・宇美八幡宮の 3 枚は手書き）。
- なければマトリクス上の位置からテンプレートで生成する（`src/spots.ts` の `questionFor`）:
  - 祈り層 0 かつ時代層 3 以上 → 「これだけの時間が積もりながら、なぜ祈りは記録されていないのか？」
  - 祈り層 0 → 「この場所に、祈りの層が生まれるとしたら何からか？」
  - 時代層 2 以下かつ祈り層 4 以上 → 「歴史の層は薄いのに、なぜ祈りだけがこれほど厚いのか？」
  - 5 × 5 → 「五層の時間と五相の祈りは、境内のどこで重なって見えるか？」
  - 祈り層が P1 のみ → 「一点だけの祈りは、なぜ薄く感じないのか？」
  - それ以外 → 「この場所の厚みは、時代と祈りのどちらから来ているか？」

操作:

- グラス: タップ = 次のカード / スワイプ = 前後移動（テキストのスクロール境界イベントで検出）/ ダブルタップ = 終了確認ダイアログ
- ブラウザ / スマホ側 UI: ボタン、カードのクリック、矢印キー（← →）

## スポットデータ（`src/data/spots.json`）

スポットは JSON の配列で管理する。アプリ側は読み込み時に上記の順序へ並び替えるので、
ファイル内の記載順は表示順に影響しない。

| フィールド | 型 | 説明 |
|-----------|-----|------|
| `id` | string | 一意なスラッグ（例: `chikushi-jinja`） |
| `name` | string | スポット名 |
| `era` | number (0–5) | 時代層の数 |
| `devotion` | number (0–5) | 祈り層の数。**必ず `devotionLayers` の要素数と一致させる**（不一致はコンソールに警告が出る） |
| `devotionLayers` | string[] | 点灯している祈り層。`P1`（自然・依代）/ `P2`（暮らし・民俗）/ `P3`（領主・教団）/ `P4`（国家・公儀）/ `P5`（物語・記憶）の部分集合。祈り層 0 なら `[]` |
| `essence` | string | 要点の一行（短く。グラスでは約14字×最大2行に折られる） |
| `question` | string \| null | 固有の「携える一問」。`null` ならマトリクス位置から自動生成 |

**スポットの追加方法**: `spots.json` に 1 件追加して push するだけ。並び替え・一問の生成・
グラス表示の整形はアプリ側が面倒を見る。数値（era / devotion / devotionLayers）は
ResoWorld の STRATUM マトリクス（時代層 × 祈り層）の実測に合わせること。
根拠のない相を灯さないのがこのデータの約束である。

**HUD の行数予算**: グラス表示はスクロールさせないため、1 カードはおおむね 10 行以内に収める。
要点と一問は自動で折り返されるが、極端に長い `name` / `essence` は行数を押し上げるので短く保つ。

## デプロイ

**`main` へ push すると GitHub Actions が自動でビルド＆公開する**
（`.github/workflows/pages.yml`: `npm ci` → `npm run build` → GitHub Pages へデプロイ）。

- 公開先: https://takanakafumi.github.io/even-g2-resoworld-lens/
- 公開された URL を QR コード化すれば、Even アプリの Developer Mode（Scan QR）から
  実機 G2 にそのまま読み込ませることができる（自宅 LAN で開発サーバを立てる必要はない）。
- ローカル確認だけなら `npm run dev` / `npm run preview` で十分。

## 仕組み

- Vite + TypeScript（フレームワークなし）の Web アプリ。Even アプリの WebView 内で動き、
  `@evenrealities/even_hub_sdk` のブリッジ経由でグラスへ描画する。
- 起動時に `waitForEvenAppBridge()` → `createStartUpPageContainer()` を **1 回だけ** 呼び、
  576×288 全面のテキストコンテナ（`isEventCapture: 1`）を置く。以後のカード切り替えは
  `textContainerUpgrade` で行う（レイアウト変更時のみ `rebuildPageContainer` を使う想定）。
- イベントは `bridge.onEvenHubEvent` で受け、`sysEvent`（タップ系）と `textEvent`（スクロール境界）の
  両方を見る。1 回のジェスチャが両方に現れることがあるため、300ms のデバウンスを入れてある。
- **フォールバック**: 通常のブラウザではブリッジが存在せず `waitForEvenAppBridge()` が解決しないため、
  2.5 秒のタイムアウトとレースさせ、未検出なら同じカード内容をページ DOM に表示する
  （この DOM 表示はスマホ側プラグイン UI としてもそのまま使える）。

## 開発コマンド

```bash
npm install        # 依存を取得（SDK 0.0.12 / simulator 0.9.5 / cli 0.3.1）
npm run dev        # Vite 開発サーバ http://localhost:5173（LAN 公開, strictPort）
npm run build      # 型チェック（tsc --noEmit）+ 本番ビルド → dist/
npm run typecheck  # 型チェックのみ
npm run preview    # 本番ビルドをローカル配信
```

## シミュレータで試す

公式ドキュメントはグローバル導入を推奨している:

```bash
npm install -g @evenrealities/evenhub-simulator
npm run dev                                  # ターミナル 1
evenhub-simulator http://localhost:5173      # ターミナル 2
```

このプロジェクトにはシミュレータを devDependency としても入れてあるので、
グローバル導入なしでも次で起動できる（別ターミナルで `npm run dev` を先に起動）:

```bash
npm run sim
```

576×288 の緑キャンバスが開き、クリック = タップ、ダブルクリック = 終了確認として効く。

## 実機 G2 で試す（QR サイドロード）

公開済みの GitHub Pages を使う方法が一番簡単（上記「デプロイ」参照）。
開発中の変更を即見たい場合は、公式 Quickstart（hub.evenrealities.com/docs）の手順で
開発サーバを QR 化する:

1. **Even アカウントでログイン**（ユーザー本人の作業）
   - スマホの Even Realities アプリで使っているのと同じアカウントで
     `hub.evenrealities.com/login` にサインインする。
   - アプリを強制終了して開き直すと、Even Hub タブ右上に開発者セクションが現れ、
     **Developer Mode** が有効になって **Scan QR** ボタンが出る。
2. **同じ Wi-Fi に**: 開発サーバを動かす PC とスマホを同じ LAN につなぐ。
   G2 はスマホのアプリとペアリング済みにしておく（ファームウェア更新も先に済ませる）。
3. **開発サーバを起動**（このプロジェクトを置いた PC で）: `npm run dev`
4. **LAN IP を確認**（Linux: `hostname -I` / macOS: `ipconfig getifaddr en0`）して QR を出す:
   ```bash
   npx evenhub qr --url "http://<YOUR-LAN-IP>:5173"
   ```
5. スマホアプリの **Scan QR** でターミナルの QR を読む。1 秒ほどでグラスにカードが出る。
   コードを編集すれば再スキャンなしでホットリロードされる。

> 注意: 開発サーバ方式の QR が指すのは「開発サーバを動かしている PC の LAN アドレス」。
> Muse の VM は自宅 LAN の外にあるため、この方式の実機プレビューはプロジェクトを
> 手元の PC にコピーして、そこで `npm run dev` を動かす必要がある。
> 公開済み Pages の QR ならこの制約はない。

## ユーザー本人のアカウントが必要な場面

- `hub.evenrealities.com` へのサインイン（Developer Mode の有効化）— QR プレビューに必要。
- GitHub への push（PAT 等の認証はユーザー本人が管理）。
- `evenhub login` — `.ehpk` の作成後にアプリ登録（create）やベータ配布（upload）をする段階で必要。
  QR での開発プレビュー／Pages 公開には不要。
- ストアへの提出・公開は行っていない（公式の審査フローが必要）。

## ファイル構成

```
├── app.json            # Even Hub マニフェスト（package_id: jp.resoworld.fieldlens）
├── index.html          # Vite エントリ + スマホ側/DOM フォールバック UI
├── public/icon.png     # 24×24 グレースケールのアプリアイコン
├── src/
│   ├── main.ts         # ブリッジ初期化、イベント処理、描画
│   ├── spots.ts        # データ読み込み・並び替え・一問生成・表示整形
│   ├── data/
│   │   └── spots.json  # スポットデータ 29 件（データ駆動）
│   └── style.css       # DOM フォールバックのスタイル（HUD 風 2:1 カード）
├── vite.config.ts      # base: './'（パッケージ時の相対パス解決に必須）
└── tsconfig.json       # resolveJsonModule 有効（spots.json の import 用）
```

## SDK で分かったこと・制約（2026-12-06 時点、SDK 0.0.12）

- **スワイプ専用のイベント型はない。** `OsEventTypeList` は CLICK / SCROLL_TOP / SCROLL_BOTTOM /
  DOUBLE_CLICK など 9 種のみで、テキストコンテナ上のスワイプはスクロール境界イベントとして届く。
  カード文がはみ出してスクロール可能だと、まずスクロールが起きて境界で初めてイベントが来るため、
  カード文はスクロール不要な長さ（10 行以内）に収めてある。
- `createStartUpPageContainer` の戻り値は数値ではなく `StartUpPageCreateResult` 列挙型（0 = success）。
- ダブルタップでの終了は `shutDownPageContainer(1)`（システムの終了確認ダイアログ）がルートページで必須。
  モード 0 の無言終了は QA で落ちる、と公式ドキュメントにある。
- シミュレータはプラットフォーム別のネイティブバイナリ（`@evenrealities/sim-<platform>-<arch>`）を
  ラップした npm パッケージで、この環境では `node_modules/.bin` にリンクされなかったため
  `npm run sim` ではラッパーを直接呼んでいる。
- HUD はモノクロ緑 16 階調・576×288。フォントやアニメーションの制御はできず、
  テキスト／リスト／画像コンテナの組み合わせだけで画面を作る。
