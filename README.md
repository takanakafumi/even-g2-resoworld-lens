# ResoWorld 現場レンズ — Even Realities G2 プロトタイプ

Even Realities G2 の HUD に、ResoWorld のスポットカードを表示する Even Hub アプリの最小プロトタイプ。
現地で「携える一問」だけを視界の端に出すための実験であり、チェックリスト／スタンプラリーにはしない設計。

## 中身

スポットカード 3 枚をタップ／スワイプで切り替える。

| # | スポット | 時代層 × 祈り層 | 携える一問 |
|---|---------|----------------|-----------|
| 1 | 筑紫神社 | 5 × 5（フルハウス） | 地味な境内のどこに、五相分の時間が積もっているか？ |
| 2 | 勝馬沖津宮 | 1 × 1（P1のみ） | 一点だけの祈りは、なぜ薄く感じないのか？ |
| 3 | 宇美八幡宮 | 1 × 4 | 伝承の古さと地層の浅さは、なぜ両立するのか？ |

操作:

- グラス: タップ = 次のカード / スワイプ = 前後移動（テキストのスクロール境界イベントで検出）/ ダブルタップ = 終了確認ダイアログ
- ブラウザ / スマホ側 UI: ボタン、カードのクリック、矢印キー（← →）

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

公式 Quickstart（hub.evenrealities.com/docs）の手順どおり:

1. **Even アカウントでログイン**（ユーザー本人の作業）
   - スマホの Even Realities アプリで使っているのと同じアカウントで
     `hub.evenrealities.com/login` にサインインする。
   - アプリを強制終了して開き直すと、Even Hub タブ右上に開発者セクションが現れ、
     **Developer Mode** が有効になって **Scan QR** ボタンが出る。
2. **同じ Wi-Fi に**: 開発サーバを動かす PC とスマホを同じ LAN につなぐ。
   G2 はスマホのアプリとペアリング済みにしておく（ファームウェア更新も先に済ませる）。
3. **開発サーバを起動**（このプロジェクトを置いた PC で）:
   ```bash
   npm run dev
   ```
4. **LAN IP を確認**（Linux: `hostname -I` / macOS: `ipconfig getifaddr en0`）して QR を出す:
   ```bash
   npx evenhub qr --url "http://<YOUR-LAN-IP>:5173"
   ```
5. スマホアプリの **Scan QR** でターミナルの QR を読む。1 秒ほどでグラスにカードが出る。
   コードを編集すれば再スキャンなしでホットリロードされる。

> 注意: QR が指すのは「開発サーバを動かしている PC の LAN アドレス」。
> Muse の VM は自宅 LAN の外にあるため、実機プレビューはこのプロジェクトを
> 手元の PC にコピーして、そこで `npm run dev` を動かす必要がある。

## ユーザー本人のアカウントが必要な場面

- `hub.evenrealities.com` へのサインイン（Developer Mode の有効化）— QR プレビューに必要。
- `evenhub login` — `.ehpk` の作成後にアプリ登録（create）やベータ配布（upload）をする段階で必要。
  今回のプロトタイプ（QR での開発プレビュー）には不要。
- ストアへの提出・公開は今回行っていない（公式の審査フローが必要）。

## ファイル構成

```
├── app.json            # Even Hub マニフェスト（package_id: jp.resoworld.fieldlens）
├── index.html          # Vite エントリ + スマホ側/DOM フォールバック UI
├── public/icon.png     # 24×24 グレースケールのアプリアイコン
├── src/
│   ├── main.ts         # ブリッジ初期化、イベント処理、描画
│   ├── cards.ts        # スポットカード 3 枚のデータ
│   └── style.css       # DOM フォールバックのスタイル（HUD 風 2:1 カード）
├── vite.config.ts      # base: './'（パッケージ時の相対パス解決に必須）
└── tsconfig.json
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
