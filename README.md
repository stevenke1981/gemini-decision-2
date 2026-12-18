# Gemini Decision 2

用一個 Google Decisions API 請求，同時判斷是否符合條件、從候選項中單選、依量表評分。提供 Node.js CLI、9 個 stdio MCP 工具、可攜式 agent skill、診斷和可執行範例。需要 Node.js **22.15+**，沒有第三方執行相依套件。

**七個決策命令預設直接呼叫 Google 的 `gemini-decision-2`，可能產生費用。** 缺金鑰或 API 失敗會明確報錯。離線檢查請指定 CLI `--dry-run` 或 MCP 工具參數 `live: false`。預覽會顯示完整請求內容，請勿把含有敏感資料的輸出貼到公開紀錄。

## 三步上手

```sh
git clone https://github.com/stevenke1981/gemini-decision-2.git
cd gemini-decision-2
node bin/gemini-decision-2.js help
node bin/gemini-decision-2.js doctor
```

在父程序或主機的密鑰管理功能設定 [Google API key](https://aistudio.google.com/apikey)。優先取用非空的 `GEMINI_API_KEY`，其次為 `GOOGLE_API_KEY`。程式不讀取 .env 或其他專案的設定。若使用 PowerShell 7，可在目前工作階段輸入隱藏的金鑰。

```powershell
$env:GEMINI_API_KEY = Read-Host "Gemini API key" -MaskInput
```

確認連線並跑第一組決策。以下兩行各送出一次請求。

```sh
node bin/gemini-decision-2.js doctor --live
node bin/gemini-decision-2.js decide --file examples/support.json
```

[繁中客服範例](examples/support.json) 描述已付款卻無法下載的客戶。一次實測得到 `paid.noul ≈ 0.990`、`queue.choice = "delivery"` 和 `impact.score ≈ 1.904`（0–2 分）。答案位於 `answers`，另有 `source`、`model` 和 `usage`。模型結果可能變動。

## CLI 與 MCP 對照

| CLI | MCP | 用途與輸入範例 |
|---|---|---|
| decide | gd2_decide | [共用輸入與多題](examples/support.json) 或 [PNG 色塊](examples/image.json) |
| noul | gd2_noul | [是非題](examples/noul.json)，`noul` 是肯定答案的機率 |
| choice | gd2_choice | [單選](examples/choice.json)，`criteria` 是 ID 到描述的對照表 |
| score | gd2_score | [量表](examples/score.json)，`criteria` 依序從 0 分起算 |
| route | gd2_route | [依任務挑選代理或模型](examples/route.json) |
| skills | gd2_skills | [依提供的能力描述推薦技能](examples/skills.json) |
| locate | gd2_locate | [從目前介面的候選標籤選 ID](examples/locate.json) |
| doctor | gd2_doctor | 預設離線顯示執行環境和金鑰來源。用 `--live` 或 `live: true` 送出固定短題 |
| help | gd2_help | 離線列出用法與工具。CLI 的 `help score` 顯示輸入規格 |

```sh
node bin/gemini-decision-2.js noul --input "Build failed" --instructions "Did the build fail?"
node bin/gemini-decision-2.js choice --file examples/choice.json
node bin/gemini-decision-2.js score --file examples/score.json
node bin/gemini-decision-2.js decide --file examples/image.json
node bin/gemini-decision-2.js route --file examples/route.json
node bin/gemini-decision-2.js skills --file examples/skills.json
node bin/gemini-decision-2.js locate --file examples/locate.json
node bin/gemini-decision-2.js decide --file examples/support.json --dry-run
```

CLI 接受 UTF-8 JSON，`--file -` 從標準輸入讀取。檔案內省略 `live`，由旗標控制。單題答案在 `answers.result`。高信心也可能代表「否」，例如 `noul=0.01` 的信心值為 0.99。評分為各級機率加權的期望值，可能帶小數。Decision 2 的評分信心反映分布集中程度。

### 任務路由與介面定位

提供 2–254 個候選 ID 與描述，程式另加保留選項 `none`。即使標籤完全吻合，仍使用 Gemini 決策。結果保留 `answers.pick` 和前兩名機率差 `margin`。

- `recommended` 才會填入 `selected`。執行之前請核對候選項是否仍有效及是否已取得授權。
- `ambiguous` 表示信心低於 0.65、領先差距低於 0.15，或選中的 UI 標籤有重複。門檻是此專案的預設值。
- `no_match` 表示 Gemini 選擇 `none`。這兩種未採用建議的狀態都會回傳 `selected: null`。

工具只提供建議。它們不切換模型、不掃描技能目錄、不擷取桌面或操作鍵鼠。請提供經授權的文字或媒體，避免上傳機密、憑證及不必要的個資。

## 接到 MCP 主機

將 [Codex TOML](examples/codex.toml) 或 [通用 MCP JSON](examples/mcp.json) 的腳本路徑換成實際絕對路徑，Windows 也可使用正斜線。讓主機從環境傳入金鑰。直接啟動 `node bin/gemini-decision-2.js mcp`，避免 npm 啟動訊息混入標準輸出。支援逐行 JSON-RPC，循序處理請求。

[完整 MCP 客戶端範例](examples/mcp-client.js) 會啟動子程序、初始化、列出工具、呼叫 `gd2_route` 並關閉連線。

```sh
node examples/mcp-client.js --dry-run
node examples/mcp-client.js
```

完成初始化後，可用以下 `tools/call` 參數預覽。要送交 Google，移除 `arguments.live` 或設為 `true`。

```json
{
  "name": "gd2_choice",
  "arguments": {
    "input": "Invoice number is incorrect",
    "instructions": "Which team should handle this?",
    "criteria": { "billing": "Invoices", "shipping": "Delivery" },
    "live": false
  }
}
```

讀取 `result.structuredContent`，也可解析 `result.content[0].text`。工具失敗時 `isError` 為 true。安裝 agent skill 時，將 [skills/gemini-decision-2](skills/gemini-decision-2) 整個資料夾放入主機的技能目錄，例如 `~/.codex/skills/`。重新載入後用 `$gemini-decision-2` 指定技能。技能和 MCP 註冊各自獨立，專案不會自動改動全域設定。

## 限制與排錯

- 固定使用 `POST https://generativelanguage.googleapis.com/v1beta/decisions`。只經由 `x-goog-api-key` 標頭傳送金鑰，拒絕重新導向。30 秒逾時，沒有自動重試。逾時後先檢查用量。
- 每批 1–1,000 個獨立問題。Google 的輸入上限為 262,144 tokens，選項和評分級數為 2–255。請給各選項非空描述，問題指令使用純文字。問題彼此看不到答案。
- 共用輸入可用文字或內容陣列。媒體使用 `type`、`mime_type` 與標準 Base64 `data`。支援 image、audio、video、document（PDF）。本機檔案、MCP 單行、請求和回應各限制 16 MiB。媒體格式、權限與 token 數由 Google 最終檢查。
- CLI 成功退出碼 0，輸入錯誤 2，其餘失敗 1。錯誤 JSON 寫至 stderr。依 `error.fix` 排除問題。遇到 `NO_KEY` 請檢查父程序環境，`PERMISSION` 檢查專案存取權，`QUOTA` 檢查用量，`BLOCKED` 停下檢查輸入，`BAD_RESPONSE` 不要採用部分答案。

## 開發與參考

`npm test` 跑離線測試，`npm run bench` 比較本機預覽的核心函式與 MCP 處理時間。見 [驗證紀錄](VERIFICATION.md)。原始碼可直接執行，package.json 的 private 欄位防止誤發至 npm。

本專案參考 [Gemini Decision 1](https://github.com/stevenke1981/gemini-decision-1) 的任務路由和技能推薦，以及 [Luna Desktop Decision MCP](https://github.com/stevenke1981/luna-desktop-decision-mcp) 的候選元素和不確定狀態處理。

官方資料包含 [模型規格](https://aistudio.google.com/docs/models/gemini-decision-2)、[Decisions 指南](https://aistudio.google.com/docs/decisions-api)、[API 參考](https://aistudio.google.com/api-reference)、[Decisions REST 契約](https://aistudio.google.com/api-reference/decisions)、[AI Studio Learn](https://aistudio.google.com/learn) 與 [MCP 工具協定](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。
