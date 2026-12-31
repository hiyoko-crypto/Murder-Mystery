# シナリオ生成 API

作業ブランチ `feat/scenario-generation` のバックエンド仕様。既存の4段階シナリオ生成と推理可能性検証を利用する。生成対象のLLMはリクエストごとに選択できる。

## 生成モデルの選択

`GET /scenario_generation/models` は接続方式と設定状況の一覧を返す。各要素の形式は以下の通り。

```json
{
  "id": "ollama",
  "label": "Ollama",
  "default_model": "qwen3.5:9b",
  "model_required": false,
  "configured": true
}
```

`configured` はCLIの存在やAPIキーなどの設定状況を表す。モデルの稼働やログインの有効性まで確認する処理ではない。`model_required` が `true` の場合、モデル名を入力する。モデル名の指定がない場合は `default_model` を使う。Codexで両方が空の場合はCLIの既定モデルを使う。

### バックエンドの環境変数

| ID | 方式 | 接続先の設定（既定値） | モデル名の設定（既定値） | 認証 |
|---|---|---|---|---|
| `ollama` | Ollama | `SCENARIO_OLLAMA_BASE_URL` (`http://127.0.0.1:11434/v1`) | `SCENARIO_OLLAMA_MODEL` (`OLLAMA_MODEL` または `qwen3.5:9b`) | `SCENARIO_OLLAMA_API_KEY`（任意） |
| `vllm` | vLLM | `SCENARIO_VLLM_BASE_URL` (`http://127.0.0.1:8001/v1`) | `SCENARIO_VLLM_MODEL` (`scenario-model`) | `SCENARIO_VLLM_API_KEY`（任意） |
| `lmstudio` | LM Studio | `SCENARIO_LMSTUDIO_BASE_URL` (`http://127.0.0.1:1234/v1`) | `SCENARIO_LMSTUDIO_MODEL` | `SCENARIO_LMSTUDIO_API_KEY`（任意） |
| `openai` | OpenAI互換API | `SCENARIO_API_BASE_URL` (`https://api.openai.com/v1`) | `SCENARIO_API_MODEL` | `SCENARIO_API_KEY`（公式OpenAI接続先の場合は `OPENAI_API_KEY` も可） |
| `qwen` | Qwen API | `SCENARIO_QWEN_BASE_URL` (`https://dashscope-intl.aliyuncs.com/compatible-mode/v1`) | `SCENARIO_QWEN_MODEL` (`qwen-plus`) | `DASHSCOPE_API_KEY` |
| `codex` | Codex CLI | `SCENARIO_CODEX_COMMAND` (`codex`、またはCLIの実行ファイルへのパス) | `SCENARIO_CODEX_MODEL` | CLIでログイン済みであること |

- 接続先やAPIキーはバックエンド側で設定する。ブラウザから送信する項目は方式・モデル名・生成条件。
- vLLMはゲームAPIの8000番ポートと重複しないよう、既定で8001番を使う。Dockerを使う場合もホスト側8001番をコンテナ側8000番に割り当てる。
- `SCENARIO_GENERATION_TIMEOUT` は1回のモデル呼び出しのタイムアウト（秒、既定300）。`SCENARIO_GENERATION_MAX_TOKENS` はChat Completionsの1段階あたりの出力上限（既定16000）。OpenAI互換APIでは、この呼び出し方式とパラメータに対応するモデルを指定する。
- Codexは `codex exec` でJSONを受け取る。CLIのログイン情報を利用し、独立した一時ディレクトリで読み取り専用の非対話実行を行う。ローカルでCLIを起動するため、このAPIは信頼できる開発環境で利用する。
- このモデル選択はシナリオ生成時に適用される。ゲーム開始後の尋問・翻訳・起訴判定のモデルは既存の設定を使用する。

## 生成開始

`POST /scenario_generation` にJSONを送る。`provider` のみ必須。その他は任意。

```json
{
  "provider": "codex",
  "model": null,
  "seed": "嵐の夜、孤立した洋館で密室殺人が発生する",
  "setting": "1930年代の英国",
  "suspect_count": 4,
  "generation_difficulty": "normal"
}
```

- `seed` は自由入力（最大8000文字）。空の場合はオリジナルの事件を生成する。
- `setting` は舞台の追加指定（最大1000文字）。
- `suspect_count` は3〜5人。
- `generation_difficulty` は `easy` / `normal` / `hard`。シナリオの手がかりと推理の複雑さに対する生成条件であり、既存の起訴可能回数の難易度は別途指定する。

HTTP `202 Accepted` でジョブを返す。

```json
{
  "job_id": "<uuid>",
  "provider": "codex",
  "model": null,
  "status": "queued",
  "stage": "queued",
  "completed_steps": 0,
  "total_steps": 6,
  "scenario_id": null,
  "validation": null,
  "error": null
}
```

APIキー未設定やモデル名未入力の場合は `400`、要求形式が不正な場合は `422`。別のジョブを実行中の場合は `409` となり、`detail` に `message` と実行中の `job_id` を返す。そのIDで状態確認を再開できる。

## 進捗確認・結果取得

`GET /scenario_generation/{job_id}` を生成完了まで定期的に呼ぶ（目安2秒）。存在しないジョブは `404`。

`status` は `queued`、`running`、`succeeded`、`failed`。`stage` は次のように遷移する。

| stage | completed_steps | 内容 |
|---|---:|---|
| `queued` / `foundation` | 0 | 事件設定・基本ノード |
| `relationships` | 1 | 関係・証拠・調査ルール |
| `suspects` | 2 | 容疑者の知識・隠された関係 |
| `solution` | 3 | 真相・証明グラフ |
| `validating` | 4 | 構造・推理可能性・ゲーム読み込みの確認 |
| `saving` | 5 | 保存・登録 |
| `completed` | 6 | 生成完了 |

`completed_steps / total_steps` で進捗を表示できる。各段階の所要時間はモデルによって異なる。

成功時の例。

```json
{
  "job_id": "<uuid>",
  "provider": "codex",
  "model": null,
  "status": "succeeded",
  "stage": "completed",
  "completed_steps": 6,
  "total_steps": 6,
  "scenario_id": "z_generated_<uuid>",
  "validation": {"status": "SOLVABLE", "score": 6, "minimum_score": 5},
  "error": null
}
```

失敗時は `status` が `failed` となり、`error` に `code` と `message` を返す。コードは `generation_failed`（モデル呼び出しまたは生成失敗）、`validation_failed`（検証失敗）、`registration_failed`（保存失敗）。`stage` は失敗した段階を示す。フロントでは再試行ボタンから同じ条件で新規ジョブを開始できる。モデル呼び出し・JSON解析の再試行には既存の生成処理を使う。推理可能性の検証に不合格となった場合は登録せず、ジョブを失敗として終了する。

ジョブの状態はサーバーのメモリに保持する。バックエンドを再起動するとジョブ履歴は消えるが、登録済みのシナリオファイルは維持される。同時生成は1件とし、進行中のゲームのセッションを変更しない。

## 保存とゲーム開始

合格したシナリオのみ `scenarios/z_generated_<uuid>.json` に登録する。ファイル名とシナリオ内の `scenario_id` は同じ値とし、ブラウザのキャッシュキーやシナリオ選択に再利用できる。検証用ファイルは一時ファイルで作成し、ゲーム一覧に公開する直前に移動する。

成功後は `GET /scenarios` を再取得する。既存の `id`、`path`、`active` に次の情報が加わる。

| 項目 | 型 | 内容 |
|---|---|---|
| `generated` | boolean | 自動生成された事件か |
| `title` | string または null | 事件名 |
| `setting` | string または null | 公開される舞台設定 |
| `suspect_count` | number または null | 容疑者数 |

生成した事件を選ぶ際は既存の `POST /select_scenario` を使う。

```json
{"scenario_id":"z_generated_<uuid>","max_indict_attempts":3}
```

検証は既存の知識グラフの推理可能性判定と、ゲーム用のノード・容疑者・初期ロケーション・プロンプトの構造確認を行う。実際の自然言語による尋問でプレイヤーが証拠を入手できることは、別途プレイ確認が必要となる。

### 実際の生成テストと互換性の課題

Codex CLIで『The Last Snow Report』の生成に成功した。42ノード・210エッジ・容疑者4人のシナリオで、既存の推理可能性検証は22点（合格基準12点）。APIからの登録、英語・日本語セッションの読み込み、英語の調査APIの動作を確認した。

現行の生成処理は `examine_rules` を出力する一方、ゲームの調査処理はKGの `FOUND_IN`・`REVEALS` とLocationノードのプロパティを参照する。生成テストでは31個の証拠のうち9個を発見できず、6か所の調査時の説明も表示されなかった。

一時ファイルで調査情報をKGに移す検証を行ったところ、元の真相、容疑者、既存の証拠とエッジを保持したまま、9本の `FOUND_IN` エッジとLocationの `room_description` などを補うことで、31個すべての証拠を発見できた。今後は生成テンプレートと生成プロンプトをKGの仕様に統一し、保存前に実際のゲームで証拠へ到達できることを検証する必要がある。テストシナリオは互換性修正前のため、このブランチのコミットに含めていない。

## フロントエンド担当への引き継ぎ

1. `frontend/vite.config.ts` に `/scenario_generation` のプロキシ設定を追加する（既存の転送先 `http://127.0.0.1:8000`）。
2. 事件ファイル一覧から生成設定画面を開き、モデル一覧APIの結果を選択肢に使う。
3. 生成開始API、進捗確認API、エラー表示、再試行を接続する。
4. 生成成功後に事件一覧を再取得し、追加された事件の `title`・`setting`・`suspect_count` を表示する。
5. 生成事件には事前作成済みの画像・briefingキャッシュがないため、汎用表示と既存の `/briefing` フォールバックを利用する。
