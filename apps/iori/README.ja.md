# iori（庵）

Fediverseに接続された個人向けナレッジ管理プラットフォーム

> **庵（いおり）** — 静かに思索し、知を紡ぎ、世界と繋がる小さな隠れ家

## 配備

次の1コマンドで、iori を自分の Cloudflare アカウントに配備できます。リポジトリの clone は不要です。

```bash
npx github:iwasa-kosui/iori deploy
```

### 前提条件

- macOS または Linux。Windows では WSL を使用してください。
- Node.js 24.x
- git
- Cloudflare アカウント
- Workers Paid プラン。料金は月額5ドルからです。
- R2 の有効化
- 独自ドメイン。任意です。

API トークンの発行は不要です。セットアップの途中でブラウザが開くので、ログインを承認してください。

公開後にドメインを変更すると、iori は他のサーバーとのフォロー関係を引き継げず、利用者はパスキーを使えなくなります。ドメインは最初に決めてください。

### 配備の処理

- 依存の導入とビルド
- D1、KV、R2、Queue の作成
- データベースの準備
- 配備
- 鍵の生成と登録
- 最初の管理者を登録する URL の表示

表示された URL をブラウザで開き、最初の管理者を登録してください。

管理者の登録前に登録用 URL を再発行するときは、次のコマンドを実行します。

```bash
npx github:iwasa-kosui/iori invite
```

### オプション

`deploy` コマンドには、次のオプションを指定できます。

- `--name <名前>`: 配備する iori の名前を指定。既定は `iori`
- `--domain <ホスト名>`: Cloudflare に追加済みのドメインで公開。省略時は `workers.dev`
- `--workers-dev`: 独自ドメインの指定を取り消し、`workers.dev` に配備します。最初の配備が成功する前に限り指定できます。
- `--ai-bot`: AI bot を有効化。既定は無効
- `--no-ai-bot`: AI bot を無効化
- `--time-zone <IANA 名>`: 既定のタイムゾーンを指定。初回に省略した場合は実行した端末の設定
- `--yes`: 確認を省略

### 再実行と更新

途中で失敗したときは、同じコマンドを再実行してください。CLI は続きから処理を進めます。

iori を更新するときは、次のコマンドを実行します。このコマンドは最新の main を取得して、保存した設定で配備します。

```bash
npx github:iwasa-kosui/iori update
```

CLI は既存の鍵を上書きしません。CLI はソースを `~/.iori/source` に、選んだ設定を `~/.iori/setup.json` に保存します。この設定ファイルに鍵は含まれません。別の端末で更新するときは、`~/.iori/setup.json` をその端末の同じ場所にコピーしてください。保存先の `~/.iori` は、環境変数 `IORI_HOME` で変更できます。

### 削除

次のコマンドは、Cloudflare に作成した iori を削除します。

```bash
npx github:iwasa-kosui/iori destroy
```

投稿・アカウント・画像はすべて消えます。削除は元に戻せません。他のサーバーに届いた投稿は残ります。同じ URL で作り直しても、フォロー関係は戻りません。

途中で止まった削除は、すべてのリソースが残っていれば `destroy --cancel` で取り消せます。

CLI は削除の対象を表示してから、iori の名前の入力を求めます。自動化する場合は `--confirm <名前>` を指定してください。CLI は `setup.json` に記録した iori だけを削除します。途中で失敗したときは、もう一度実行してください。

独自ドメインを使っていた場合は、ドメインの割り当てと DNS レコードが残っていないかをダッシュボードで確認してください。

### clone からの実行

リポジトリを clone した開発者は、`node bin/iori.mjs <コマンド>` で同じ処理を実行できます。この場合は、次のコマンドで更新します。

```bash
git pull && node bin/iori.mjs deploy
```

## ローカルでの試用

次のコマンドで、iori を手元の端末で起動できます。Cloudflare アカウントは不要です。

```bash
npx github:iwasa-kosui/iori dev
```

起動したら、ブラウザで `http://localhost:8787/sign-up?invite=local-dev-owner-invite-code` を開いて登録してください。手元の環境では、Bluesky 連携と他のサーバーへの配送は動きません。

## コンセプト

ioriは、日々の思考を記録・整理するだけでなく、Fediverseを通じて**他者の知識を収集**し、自分の知識を**発信**もできる「**集合知に接続されたセカンドブレイン**」を提供します。

### なぜ作るのか

- 大規模プラットフォームに依存せず、**自分だけの知識基盤**を持ちたい
- 思考を流さず、**蓄積・整理・体系化**したい
- Fediverseから**他者の知識を収集**し、自分の知識と融合させたい
- 必要に応じて、蓄積した知識を**発信・共有**したい

## 主要機能

### 知識の収集

| 機能                | 説明                                             | 状態   |
| ------------------- | ------------------------------------------------ | ------ |
| フォロー            | 興味のあるユーザーを購読し、継続的にノートを受信 | 実装済 |
| ブックマーク        | 有用なノートを保存し、後で参照・整理             | 実装済 |
| 引用                | 他者のノートに自分の思考を加えて取り込み         | 実装済 |
| Blueskyタイムライン | Blueskyのタイムラインを取り込み                  | 実装済 |
| タイムライン要約    | AIでタイムラインを要約                           | 実装済 |
| 翻訳                | AIでノートを翻訳                                 | 実装済 |
| 日次ダイジェスト    | AIで日次ダイジェストを生成                       | 実装済 |

### 知識の蓄積・整理

| 機能     | 説明                             | 状態   |
| -------- | -------------------------------- | ------ |
| ノート   | 思いつきの記録、メモ（短文）     | 実装済 |
| スレッド | ノートへのリプライで思考を展開   | 実装済 |
| 手記     | スレッドをまとめた長文コンテンツ | 実装済 |
| 検索     | 投稿本文を部分一致で検索         | 実装済 |
| タグ     | ノート・手記をタグで分類         | 未実装 |

### 知識の発信

| 機能               | 説明                                         | 状態   |
| ------------------ | -------------------------------------------- | ------ |
| ActivityPub連携    | Mastodon、Misskeyなどと相互運用              | 実装済 |
| いいね・リポスト   | 他者のノートに反応                           | 実装済 |
| 絵文字リアクション | カスタム絵文字で反応                         | 実装済 |
| 通知               | フォロー・いいね・リプライ通知、Web Push対応 | 実装済 |
| Bluesky同時投稿    | ノートをBlueskyへ同時に投稿                  | 実装済 |
| Mastodon互換API    | Mastodon用クライアントアプリから利用可能     | 実装済 |
| AI bot             | メンションにAIが答える                       | 実装済 |

### アカウントと安全

| 機能         | 説明                           | 状態   |
| ------------ | ------------------------------ | ------ |
| パスキー認証 | パスキーでログイン             | 実装済 |
| ミュート     | ユーザーの投稿を非表示にする   | 実装済 |
| ブロック     | ユーザーとのやり取りを拒否する | 実装済 |

## 技術スタック

| カテゴリ        | 技術                                                     |
| --------------- | -------------------------------------------------------- |
| Runtime         | Cloudflare Workers                                       |
| Framework       | [Hono](https://hono.dev/)                                |
| Federation      | [Fedify](https://fedify.dev/)                            |
| Database        | Cloudflare D1 + [Drizzle ORM](https://orm.drizzle.team/) |
| Storage / Queue | Cloudflare R2, KV, Queues                                |
| AI              | Workers AI                                               |
| Validation      | [Zod](https://zod.dev/)                                  |
| Build           | [Vite](https://vite.dev/)                                |

## セットアップ

この節は、iori を開発する人向けのローカル手順です。

### 必要環境

- Node.js 24.x
- pnpm

ローカルの Worker は、`wrangler dev` が提供するローカルの D1、R2、KV、Queues のエミュレーションで動作します。Cloudflare アカウントと外部のデータベースは必要ありません。

### インストール

以下のコマンドは `apps/iori` ディレクトリで実行します。

1. 依存関係をインストール

```bash
pnpm install
```

2. ワークスペースパッケージ `result` と `iori-plugin-api` をビルド

```bash
pnpm --filter result run build
pnpm --filter @iwasa-kosui/iori-plugin-api run build
```

3. ローカルの D1 に D1 マイグレーションを適用

```bash
pnpm d1:migrate:local
```

このコマンドは、`drizzle-d1/` のマイグレーションをローカルの D1 データベース `iori-local` に適用します。

4. ローカルの Worker を起動

```bash
pnpm dev:worker
```

このコマンドは、クライアントのアセットをビルドしてから、`workers/iori/wrangler.local.jsonc` を指定して `wrangler dev` を起動します。ローカル用の設定では、`ORIGIN` を `http://localhost:8787` にしています。

5. 最初のアカウントを登録

ブラウザで `http://localhost:8787/sign-up?invite=local-dev-owner-invite-code` を開き、ユーザー名とパスワードを入力します。`local-dev-owner-invite-code` は、`workers/iori/wrangler.local.jsonc` の `IORI_OWNER_INVITE_CODE` の値です。最初のアカウントは管理者になります。このコードはローカルの開発だけに使います。

## 開発

```bash
# ローカルの Worker を起動
pnpm dev:worker

# ローカルの D1 にマイグレーションを適用
pnpm d1:migrate:local

# result ワークスペースパッケージをビルド
pnpm --filter result run build

# iori-plugin-api ワークスペースパッケージをビルド
pnpm --filter @iwasa-kosui/iori-plugin-api run build

# Pull Request を出す前に実行するチェック
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test:ci
pnpm test:workerd
pnpm build
```

Lint とフォーマットのエラーは、`pnpm lint:fix` と `pnpm format` で直せます。

自分の Cloudflare アカウントに iori を配備する手順は、[iori の配備](docs/operations/deploy.md)を参照してください。

## アーキテクチャ

```
src/
├── adaptor/       # インフラ層（ルーティング、DB、フェデレーション）
├── domain/        # ドメインモデル、ビジネスロジック
├── useCase/       # アプリケーションユースケース
├── ui/            # UIコンポーネント、ページ
├── federation.ts  # ActivityPub設定
└── worker.ts      # Worker のエントリポイント
```

## ドキュメント

詳細なドキュメントは `docs/` ディレクトリを参照してください。

### RDRA（要件定義）

| ドキュメント                                          | 内容                                     |
| ----------------------------------------------------- | ---------------------------------------- |
| [System Value](docs/rdra/system-value.md)             | プロダクトビジョン、アクター、要求・要件 |
| [System Environment](docs/rdra/system-environment.md) | 利用シーン、ビジネスユースケース         |
| [Information Model](docs/rdra/information-model.md)   | ドメインモデル、集約、イベント           |
| [State Model](docs/rdra/state-model.md)               | 状態遷移、ビジネスルール                 |

### 開発者向け

| ドキュメント     | 内容                   |
| ---------------- | ---------------------- |
| [ADR](docs/adr/) | アーキテクチャ決定記録 |

## 用語集

| 用語         | 定義                                 |
| ------------ | ------------------------------------ |
| **ノート**   | 日々の思考を記録する短いテキスト     |
| **スレッド** | ノートへのリプライの連鎖。思考の展開 |
| **手記**     | スレッドをまとめたもの。思考の軌跡   |

## ライセンス

iori は [MIT License](LICENSE) で公開しています。同梱している第三者の著作物は [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) を参照してください。

脆弱性の報告は [SECURITY.md](SECURITY.md) を、貢献の方法は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。
