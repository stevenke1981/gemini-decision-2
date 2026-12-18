# Gemini Decision 2 v0.1.0 驗證紀錄

2026-12-18，Windows x64，AMD Ryzen 9 3900X，Node.js 26.13.1，npm 11.20.0。只使用專案合成輸入。線上結果是當次觀察，未來的答案和計費可能不同。

| 項目 | 狀態 | 重現方式與觀察 |
|---|---|---|
| 離線測試 | PASS | `npm test` 共 19/19，包含 CLI 子程序、MCP 握手、輸入上下限、錯誤及恢復、金鑰遮蔽 |
| 預設線上 CLI | PASS | `node bin/gemini-decision-2.js decide --file examples/support.json` 取得 paid 0.9899、delivery 0.9564、impact 1.9037，229 input tokens |
| 單題與建議 | PASS | 依 README 執行 noul、choice、score、skills、locate，取得 0.0047、delivery、1.0055、media-inspect、e1 |
| 圖片 | PASS | `decide --file examples/image.json` 選 red，機率 0.9949 |
| 線上診斷 | PASS | `doctor --live` 取得 probe 0.9934、69 input tokens，輸出不含金鑰值 |
| MCP 實際通訊 | PASS | `node examples/mcp-client.js` 啟動獨立伺服器，列出工具後選 debugger，機率 0.9679、137 input tokens，正常關閉 |
| 離線說明和預覽 | PASS | `help`、`help choice`、`doctor`、八個資料範例的 `--dry-run` 及 MCP `live: false` 均可在無金鑰下執行 |
| 技能格式 | PASS | skill-creator 的 quick_validate.py 驗證 skills/gemini-decision-2 |
| 獨立審查 | PASS | 獨立 reviewer 審閱程式、CLI 與 MCP 可見結果。已拒絕錯層 live 旗標、補足答案一致性測試、記錄直接啟動 Node 的方式 |
| 本機效能 | PASS | `npm run bench`，同一 support.json 離線預覽，暖機 1,000 次後各測 10,000 次。核心函式含輸出序列化中位 7.0 µs、P95 8.4 µs。MCP 含 JSON 解析和回覆序列化中位 11.3 µs、P95 12.5 µs。排除程序啟動、管線與網路 |
| 其他環境與媒體 | NOT_RUN | 未實測 macOS、Linux、最低 Node 版本、第三方 MCP 主機、音訊、影片或 PDF 的線上辨識 |

線上驗證與重測合計 11 次成功請求，Google 回傳合計 2,520 個輸入 tokens、0 個輸出 tokens。測試不需要存取私人檔案或改動全域設定。
