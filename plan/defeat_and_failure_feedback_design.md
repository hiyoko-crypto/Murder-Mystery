# 敗北ルール（起訴回数制限）と敗因提示の設計

プレイヤーの起訴（推理）が誤っていた場合に、**「どこが誤っていたか」**と**「何が根拠として足りなかったか」**を知識グラフ（KG）に基づいて客観的に提示し、あわせて**難易度設定（起訴可能回数 1〜3 回）による敗北ルール**を導入するためのバックエンド設計およびフロントエンド連携仕様。

---

## 1. 基本方針

1. **判定と敗因分類は Python のルールベースで行う**
   - [reasoning_verification_design.md](./reasoning_verification_design.md) の大原則を踏襲し、LLM の役割は **自然言語（プレイヤーの推理文）と KG エッジの対応付けのみ** に限定する。
   - 勝敗判定・敗因カテゴリ分類・不足根拠の選定はすべて Python 側の決定論的ロジックで行い、LLM が根拠のない敗因を捏造することを防ぐ。
2. **スコア（点数）はプレイヤーに見せない**
   - `proof_graph` の `score` / `minimum_score` / `weight` は裏側の勝敗判定および「提示する補足根拠の優先順位付け」にのみ使用する。
   - プレイヤー向けフィードバックには点数を出さず、**「必須で足りなかった根拠」**と**「あれば良かった補足根拠の例」**を自然文で提示する。
3. **ヒントの段階制御は今回スコープ外**
   - まずは敗因分析ロジックと敗北状態の管理をバックエンドで完成させ、既存の API フィールドとの後方互換性を維持したまま拡張する。
4. **シナリオ非依存の汎用設計**
   - `the_final_act.json` および `z_The_Four_Pillars_of_Murder.json` を含む任意の KG シナリオでハードコードなしに動作させる。

---

## 2. 敗北ルール（起訴回数制限）

- ユーザーは難易度として **起訴可能回数 `max_indict_attempts` を 1〜3 回の範囲** で設定できる（デフォルト：`3`）。
- `GameSession` が以下の状態を保持する：
  - `max_indict_attempts: int`（1〜3）
  - `indict_attempts_used: int`（初期値 `0`）
  - `remaining_indict_attempts: int`（`max(0, max_indict_attempts - indict_attempts_used)`）
  - `game_status: str`（`"playing"` / `"won"` / `"lost"`）
- 起訴時の状態遷移：
  - `game_status != "playing"` の状態で再度起訴された場合はエラー（HTTP 409）。
  - LLM の JSON パースが全リトライ失敗した（`extraction_error`）場合は、プレイヤーに不公平にならないよう **起訴回数を消費しない**。
  - 正常に判定できた場合は `indict_attempts_used += 1`：
    - `won == True` → `game_status = "won"`
    - `won == False` かつ `indict_attempts_used >= max_indict_attempts` → `game_status = "lost"`（敗北確定）
    - それ以外 → `game_status = "playing"`（残回数あり）

---

## 3. 敗因分析パイプライン

```
プレイヤーの起訴（accused_node_id, reason_text）
   │
   ▼
① 抽出スコープの構築（modules/indictment_evaluator.py）
   proof_graph.groups のエッジ集合 ∪ solution.red_herring_edges
   │
   ▼
② LLM による構造化抽出（modules/reason_edge_extractor.py, temperature=0.0）
   - claims              : プレイヤーの主張を原子文に分解
   - mentioned_edges     : プレイヤーが言及・肯定した KG エッジ（confidence 付き）
   - contradicted_edges  : プレイヤーの主張が KG の事実と明確に矛盾するエッジ（confidence 付き）
   │
   ▼
③ Python ルールベースによる 2 軸の敗因分析（modules/indictment_evaluator.py）
   - 軸A「どこが誤っていたか」（wrong_points）
   - 軸B「何が根拠として足りなかったか」（missing_points）
   - 補足「成立していた論点」（passed_points）
   │
   ▼
④ 表示言語への変換・レスポンス生成（game_session.py → api.py）
   日本語モード時は未キャッシュの文言をまとめてバッチ翻訳（1 回の LLM 呼び出し）
```

### 3.1 抽出スコープ（Step ①）
- 現行の `proof_graph.groups[*].edge_ids` に加えて、`solution.red_herring_edges` をスコープに含める。
- `the_final_act.json` では 19 本 + 2 本 = 21 本、`z_The_Four_Pillars_of_Murder.json` でも 8 本 + 3 本 = 11 本となり、コンテキスト長（`NUM_CTX=4096`）に十分収まる。

### 3.2 LLM 抽出スキーマの拡張（Step ②）
- `CONFIDENCE_THRESHOLD = 0.6`：確定エッジ（`mentioned_edge_ids` / `contradicted_edge_ids`）の閾値。
- `WEAK_MATCH_THRESHOLD = 0.4`：未達グループ内で「触れてはいたが曖昧だった言及」（`weak_mentioned_edges`）の閾値。
- `contradicted_edges` の誤検出防止ルールをプロンプトに明記する：
  - プレイヤーの主張が KG エッジと **論理的に両立しない場合のみ** 出力する。
  - 単なる未言及（書いていないだけ）は矛盾に含めない。

### 3.3 2 軸の敗因分類ルール（Step ③）

#### 軸A：どこが誤っていたか（`wrong_points`）
1. **犯人の誤認（`type: "wrong_culprit"`）**
   - 条件：`accused_node_id != solution["killer_node"]`
   - 内容：指名した容疑者が犯人ではないことを明示。さらに `proof_graph.groups` のうち `required: false` かつ `accused_node_id` に接続するエッジを含むグループを自動検索し、その容疑者に関するアリバイ・状況証拠（`description`）を自動で添える。
2. **ミスリードへの引っかかり（`type: "red_herring"`）**
   - 条件：`mentioned_edge_ids & set(solution["red_herring_edges"])` が非空
   - 内容：言及したミスリードエッジを自然文に変換し、「犯行の直接的な決め手にならないミスリードである」ことを指摘。
3. **事実誤認・KG との矛盾（`type: "contradiction"`）**
   - 条件：`contradicted_edges` のうち `confidence >= 0.6` が存在
   - 内容：プレイヤーの主張（`claim` / `quote`）と、それに反する KG の事実（エッジの自然文化）を対比して提示。

#### 軸B：何が根拠として足りなかったか（`missing_points`）※スコア非表示
1. **必須で足りなかった根拠（`importance: "required"`）**
   - 条件：`failed_required_groups` が非空
   - 内容：各必須グループについて、論点説明（`detail`）、言及できた事実（`matched_facts`）、欠けていた事実（`missing_facts`）、曖昧な言及（`weak_mentions`）、未発見アイテム（`undiscovered_items`、`LocationTracker` 連携）を提示。
2. **あれば良かった根拠の例（`importance: "supporting"`）**
   - 条件：
     - 必須グループをすべて満たしたが裏付けが足りない場合（`not failed_required_groups and not reason_accepted`）：未達の非必須グループを `weight` 降順で上位 3 件まで提示。
     - 必須グループも未達かつ、仮に必須グループだけを満たしても裏付けが足りない場合（`score + sum(failed_required.weight) < minimum_score`）：未達の非必須グループを `weight` 降順で上位 2 件まで提示。
     - 逆に、必須グループさえ補えば成立する状態（例：`vent_route` と `locked_room` を押さえた上で `compact_link` のみ欠落）では不要な補足例を出さず、必須根拠の欠落に焦点を絞る。

---

### 3.4 ゲーム進行状態による情報開示

ゲーム継続時（`game_status: "playing"`）は，判定結果を次の3分類に整理して返す。

- `wrong_points` — 誤指名の通知，推理文中の矛盾，ミスリードへの依存。引用は実際の入力文に含まれるものを使い，正しいアリバイや事実の詳細は決着時に開示する。
- `passed_points` — 入力文で述べた事実のうち，解決グラフに照合できた内容。証明グループの説明や未言及の事実は決着時に開示する。
- `missing_points` — 必須根拠または補足根拠の不足を示す一般的な文言。`importance` は従来通り `required` / `supporting` とし，画面では同じ「根拠の不足」にまとめる。

継続時の各項目は `detail` を中心に返す。グループID，エッジID，具体的なKG上の事実，未発見アイテム名を含む詳細は，決着時（`"won"` / `"lost"`）のフィードバックに含める。抽出エラー時は従来通り再試行を促し，起訴回数を消費しない。採点と勝敗条件は従来のルールを使用する。

## 4. バックエンド変更対象ファイル

| ファイル | 変更内容 |
|---|---|
| `modules/reason_edge_extractor.py` | プロンプト・パーサに `contradicted_edges` と `weak_mentioned_edges` を追加 |
| `modules/indictment_evaluator.py` | `red_herring_edges` をスコープ追加、エッジ自然文化、2 軸の敗因分析（`feedback` 生成）、`found_item_ids` 連携 |
| `modules/translator.py` | 複数テキストを 1 回の LLM 呼び出しで翻訳する `translate_display_texts()` を追加 |
| `game_session.py` | `max_indict_attempts`（1〜3）・`indict_attempts_used`・`game_status` の管理、`IndictResult` / `GameState` 拡張、`feedback` の日本語化 |
| `api.py` | `POST /select_scenario`・`POST /reset`・新規 `POST /settings` で回数設定を受け付け、`GET /state` と `POST /indict` に敗北状態・`feedback` を追加 |

---

## 5. API 仕様（フロントエンド連携用）

### 難易度（起訴回数）設定
- `POST /select_scenario`: `{ "scenario_id": "the_final_act", "max_indict_attempts": 3 }`（`max_indict_attempts` は省略可、1〜3）
- `POST /reset`: 任意ボディ `{ "max_indict_attempts": 3 }`（ボディなしでも後方互換で動作、選択中シナリオを維持してリセット）
- `POST /settings`: `{ "max_indict_attempts": 2 }`（1〜3。起訴実行前のみ変更可）

### `GET /state`（追加フィールド）
```json
{
  "max_indict_attempts": 3,
  "indict_attempts_used": 1,
  "remaining_attempts": 2,
  "game_status": "playing"
}
```

### `POST /indict`（既存 5 フィールドを維持＋追加）
```json
{
  "correct": false,
  "accused_name": "ジュリアン・ワイルド医師",
  "reason_accepted": false,
  "won": false,
  "message": "...",
  "game_status": "lost",
  "attempts_used": 3,
  "max_attempts": 3,
  "remaining_attempts": 0,
  "feedback": {
    "failure_reasons": ["wrong_culprit", "red_herring", "contradiction", "missing_required_evidence"],
    "summary": "...",
    "passed_points": [
      { "group_id": "...", "detail": "..." }
    ],
    "wrong_points": [
      { "type": "wrong_culprit", "accused_id": "n_julian", "detail": "..." },
      { "type": "red_herring", "edge_id": "e15", "quote": "...", "detail": "..." },
      { "type": "contradiction", "edge_id": "e120", "claim": "...", "quote": "...", "fact": "...", "detail": "..." }
    ],
    "missing_points": [
      {
        "importance": "required",
        "group_id": "compact_link",
        "detail": "...",
        "matched_facts": ["..."],
        "missing_facts": ["..."],
        "weak_mentions": [],
        "undiscovered_items": ["..."]
      },
      {
        "importance": "supporting",
        "group_id": "vent_route",
        "detail": "..."
      }
    ],
    "solution_explanation": "..."
  }
}
```
※ `solution_explanation` は `game_status` が `"won"` または `"lost"`（決着時）のみ付与する。

---

## 6. フロントエンド担当への依頼事項（参考）

1. **起訴タイミングの変更**（`frontend/src/pages/InterrogationPage.tsx`）：追及モード中の毎ターン自動 `/indict` 呼び出しを廃止し、明示的な「起訴を確定する」操作時のみ `/indict` を 1 回呼ぶ。
2. **難易度選択・残回数表示**：開始前に起訴回数（1〜3 回）を選択してバックエンドへ送信し、画面上に残り起訴回数を表示する。
3. **敗因表示・敗北画面の追加**：`frontend/src/api/examine.ts` の型を更新し、失敗時の `feedback`（`wrong_points` / `missing_points` / `passed_points`）および `game_status === "lost"` 時の敗北エンディング画面を表示する。
