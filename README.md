# BIME GTA｜台大生機系開放世界 RPG

以國立臺灣大學生物機電工程學系（BIME）及台大校園為舞台的 2D 俯視角開放世界文字 × 像素風 RPG 單人網頁遊戲。

## 專案特色

- **無須 Node.js / 額外套件**：僅依賴 Python 3.10+ 內建標準函式庫即可啟動本機伺服器與 LLM 本機代理，雙擊 `start.bat` 即自動開啟瀏覽器遊玩。
- **LLM API 實作參考 `nlp_lab`**：
  - 支援 OpenAI 官方 API（預設 `gpt-5-nano`，依 `nlp_lab` 設定自動帶入 `reasoning_effort: "minimal"` 與 `max_completion_tokens`）及任何 OpenAI-Compatible Endpoint。
  - API Key 僅存於玩家瀏覽器本機 `localStorage`，絕不寫入程式碼、存檔檔或匯出 JSON。
  - 支援結構化 JSON 解析與自動重試一次機制；所有遊戲數值、位置、碰撞、金錢、道具與任務皆由程式端引擎驗證並掌控。
- **完整可玩系統**：
  - 開始畫面、API 設定與測試連線、4 個獨立存檔槽（IndexedDB + 匯出/匯入 JSON 備份）、角色創建（含全能力 >90 隱藏綁架劇情）。
  - 台大校園 2.5D 俯視地圖（校門口、椰林大道、農機館、知武館、生機館鄭江樓、綜合體育館、醉月湖、總圖書館、活大、保健中心、共同教學館、電機／資工系館）與 Undertale 風格室內多樓層場景。
  - 載具系統（未上鎖／上鎖腳踏車、汽車破窗）、通緝星級（0–5 星與校警追捕）、回合制戰鬥、狀態效果（受傷／流血／飢餓／中毒／醉酒與幸運／大力士／快樂增益）、死亡校門口重生。
  - 主線「生機崛起」（四大領域核心收集與最終外星 Boss 戰）、6 位特殊 NPC 三階段支線、農機館教授問答賺錢、一般 NPC 隨機委託與 8 項可解鎖成就。

## 資料夾結構

```text
bime_gta/
├── start.bat                 # Windows 一鍵雙擊啟動本機伺服器並開啟瀏覽器
├── server.py                 # Python 本機靜態檔案伺服器與 /api/llm 代理介面
├── .env.example              # API 設定範例（不含任何真實金鑰）
├── README.md                 # 專案說明文件
├── tests/
│   └── test_server.py        # 伺服器、API 代理、資料完整性與靜態檔案自動化測試
└── public/
    ├── index.html            # 遊戲主頁面與 split-screen UI
    ├── css/style.css         # 畫面樣式
    └── js/
        ├── main.js           # 遊戲啟動與主迴圈
        ├── data/             # 物品、商店、地圖、NPC、任務與成就靜態資料表
        ├── services/         # storageService (IndexedDB)、llmService、audioService (Web Audio)
        ├── engine/           # gameEngine、combatEngine、questEngine、actionRouter
        ├── renderer/         # pixelSprites、canvasRenderer（2.5D 校園與室內像素繪製）
        └── ui/               # screens、hud、rightPanel、modals
```

## 快速啟動方式

1. 確認電腦已安裝 Python 3.10 以上版本（Windows 支援 `python`、`py -3` 或 Miniconda/Anaconda）。
2. 直接雙擊 `bime_gta\start.bat`：
   - 自動在本機 `http://127.0.0.1:8000/`（若埠號被佔用會自動順延）啟動伺服器。
   - 自動開啟預設瀏覽器進入 **BIME GTA** 開始畫面。
3. 或於終端機執行：
   ```bash
   cd C:\Users\user\iai_hw5\bime_gta
   python server.py
   ```

## API Key 設定說明

1. 進入遊戲按 **Enter** 來到「LLM API 設定」畫面。
2. 選擇 Provider（預設 OpenAI，Endpoint 為 `https://api.openai.com/v1`，模型為 `gpt-5-nano`）。
3. 輸入自己的 API Key，點擊「測試連線」驗證成功後即可進入存檔選擇。
4. 亦可先點「稍後設定」體驗移動、探索、商店與基礎戰鬥，但自然語言行動、NPC AI 自由對話與招式解析會提示你至左上角「設定」填寫 API Key。
5. 請勿將任何真實 API Key 寫入 `.env.example`、程式碼或公開檔案庫。

## 執行自動化測試

```bash
cd C:\Users\user\iai_hw5\bime_gta
python -m unittest discover -s tests -v
```
