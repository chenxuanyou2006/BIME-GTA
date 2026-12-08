/**
 * 畫面切換與流程管理（開始畫面、API 設定、四個存檔槽、角色創建）
 */

import { storageService } from "../services/storageService.js";
import { llmService, PROVIDER_PRESETS } from "../services/llmService.js";
import { audioService } from "../services/audioService.js";

export class ScreensController {
  constructor(engine, onEnterGame) {
    this.engine = engine;
    this.onEnterGame = onEnterGame;
    this.currentScreen = "screen-title";
    this.pendingSlotId = null;
    this.manualStatsMode = false;
    this.titleAnimId = null;
    this.pendingImportSlotId = null;

    this._bindTitleScreen();
    this._bindApiScreen();
    this._bindSavesScreen();
    this._bindCreateScreen();
    this.showScreen("screen-title");
  }

  showScreen(screenId) {
    document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
    const target = document.getElementById(screenId);
    if (target) target.classList.add("active");
    this.currentScreen = screenId;

    if (screenId === "screen-api") {
      this._populateApiFields();
    }
    if (screenId === "screen-saves") {
      this.refreshSaveSlots();
    }
  }

  // === 1. 開始畫面（純淨封面圖，按任意鍵開始） ===
  _bindTitleScreen() {
    const titleEl = document.getElementById("screen-title");
    const proceed = () => {
      if (this.currentScreen !== "screen-title") return;
      audioService.unlock();
      audioService.playSfx("interact");
      this.showScreen("screen-api");
    };
    titleEl.addEventListener("click", proceed);
    window.addEventListener("keydown", (e) => {
      if (this.currentScreen === "screen-title") {
        e.preventDefault();
        proceed();
      }
    });
  }

  // === 2. API 設定畫面 ===
  _bindApiScreen() {
    const provSel = document.getElementById("api-provider");
    const modelPresetSel = document.getElementById("api-model-preset");
    const endpointInput = document.getElementById("api-endpoint");
    const modelInput = document.getElementById("api-model");
    const keyInput = document.getElementById("api-key");
    const connSel = document.getElementById("api-conn-mode");
    const statusEl = document.getElementById("api-test-status");
    const btnTest = document.getElementById("btn-test-api");
    const btnContinue = document.getElementById("btn-api-continue");
    const btnSkip = document.getElementById("btn-api-skip");
    const btnToggleKey = document.getElementById("btn-toggle-key");
    const btnClearKey = document.getElementById("btn-clear-key");

    provSel.innerHTML = Object.values(PROVIDER_PRESETS)
      .map((p) => `<option value="${p.id}">${p.label}</option>`)
      .join("");

    const syncModelPresets = (providerId, keepCurrentModel = false) => {
      const preset = PROVIDER_PRESETS[providerId] || PROVIDER_PRESETS.openai;
      modelPresetSel.innerHTML =
        preset.suggestedModels.map((m) => `<option value="${m}">${m}</option>`).join("") +
        `<option value="__custom__">自行輸入模型名稱</option>`;
      if (!keepCurrentModel) {
        endpointInput.value = preset.endpoint;
        modelInput.value = preset.defaultModel;
      }
      if (preset.suggestedModels.includes(modelInput.value)) {
        modelPresetSel.value = modelInput.value;
      } else {
        modelPresetSel.value = "__custom__";
      }
    };

    provSel.addEventListener("change", () => syncModelPresets(provSel.value, false));
    modelPresetSel.addEventListener("change", () => {
      if (modelPresetSel.value !== "__custom__") {
        modelInput.value = modelPresetSel.value;
      }
    });

    btnToggleKey.addEventListener("click", () => {
      const hidden = keyInput.type === "password";
      keyInput.type = hidden ? "text" : "password";
      btnToggleKey.textContent = hidden ? "隱藏" : "顯示";
    });

    btnClearKey.addEventListener("click", () => {
      storageService.clearApiKey();
      keyInput.value = "";
      btnContinue.disabled = true;
      statusEl.className = "status-msg";
      statusEl.textContent = "已清除本機保存的 API Key。";
    });

    const readFormCfg = () => ({
      provider: provSel.value,
      endpoint: endpointInput.value.trim(),
      model: modelInput.value.trim() || "gpt-5-nano",
      apiKey: keyInput.value.trim(),
      connectionMode: connSel.value,
    });

    btnTest.addEventListener("click", async () => {
      const cfg = readFormCfg();
      if (!cfg.apiKey) {
        statusEl.className = "status-msg error";
        statusEl.textContent = "❌ 請先輸入 API Key 再進行連線測試。";
        return;
      }
      btnTest.disabled = true;
      statusEl.className = "status-msg";
      statusEl.textContent = "⏳ 正在測試 LLM API 連線...";
      const res = await llmService.testConnection(cfg);
      btnTest.disabled = false;

      if (res.ok) {
        storageService.saveApiSettings({ ...cfg, verified: true });
        statusEl.className = "status-msg ok";
        statusEl.textContent = `✅ ${res.message}`;
        btnContinue.disabled = false;
        audioService.playSfx("pickup");
      } else {
        storageService.saveApiSettings({ ...cfg, verified: false });
        statusEl.className = "status-msg error";
        statusEl.textContent = `❌ ${res.message}`;
        btnContinue.disabled = true;
        audioService.playSfx("error");
      }
    });

    btnContinue.addEventListener("click", () => {
      audioService.playSfx("click");
      this.showScreen("screen-saves");
    });

    btnSkip.addEventListener("click", () => {
      const cfg = readFormCfg();
      storageService.saveApiSettings({ ...cfg, verified: Boolean(cfg.apiKey) });
      audioService.playSfx("click");
      this.showScreen("screen-saves");
    });

    this._syncModelPresets = syncModelPresets;
  }

  _populateApiFields() {
    const cfg = storageService.getApiSettings();
    const provSel = document.getElementById("api-provider");
    const endpointInput = document.getElementById("api-endpoint");
    const modelInput = document.getElementById("api-model");
    const keyInput = document.getElementById("api-key");
    const connSel = document.getElementById("api-conn-mode");
    const btnContinue = document.getElementById("btn-api-continue");
    const statusEl = document.getElementById("api-test-status");

    provSel.value = PROVIDER_PRESETS[cfg.provider] ? cfg.provider : "openai";
    endpointInput.value = cfg.endpoint;
    modelInput.value = cfg.model;
    keyInput.value = cfg.apiKey || "";
    keyInput.type = "password";
    connSel.value = cfg.connectionMode || "proxy";
    this._syncModelPresets(provSel.value, true);
    btnContinue.disabled = !(cfg.verified && cfg.apiKey);
    statusEl.textContent = cfg.verified && cfg.apiKey ? "✅ 上次測試已通過，可直接進入存檔選擇或重新測試。" : "";
    statusEl.className = cfg.verified && cfg.apiKey ? "status-msg ok" : "status-msg";
  }

  // === 3. 四個存檔槽 ===
  _bindSavesScreen() {
    document.getElementById("btn-back-to-api").addEventListener("click", () => {
      audioService.playSfx("click");
      this.showScreen("screen-api");
    });

    const importInput = document.getElementById("import-file-input");
    importInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      importInput.value = "";
      if (!file || !this.pendingImportSlotId) return;
      const text = await file.text();
      const res = await storageService.importSaveFromJson(this.pendingImportSlotId, text);
      if (!res.ok) {
        alert(`匯入失敗：${res.error}`);
      } else {
        audioService.playSfx("pickup");
        await this.refreshSaveSlots();
      }
      this.pendingImportSlotId = null;
    });
  }

  async refreshSaveSlots() {
    const grid = document.getElementById("save-slots-grid");
    const summaries = await storageService.listSlotSummaries();
    grid.innerHTML = "";

    for (const s of summaries) {
      const card = document.createElement("div");
      card.className = "save-slot-card";

      if (s.empty) {
        card.innerHTML = `
          <div>
            <h4><span>Slot ${s.slotId}</span><span class="muted">空存檔</span></h4>
            <div class="slot-meta">尚未建立冒險紀錄。點擊下方「建立新角色」展開生機系冒險！</div>
          </div>
          <div class="btn-row">
            <button class="btn-primary btn-new-slot" type="button">建立新角色</button>
            <button class="btn-secondary btn-import-slot" type="button">匯入 JSON</button>
          </div>
        `;
        card.querySelector(".btn-new-slot").addEventListener("click", () => {
          audioService.playSfx("click");
          this.pendingSlotId = s.slotId;
          this._resetCreateForm();
          this.showScreen("screen-create");
        });
      } else if (s.corrupted) {
        card.innerHTML = `
          <div>
            <h4><span>Slot ${s.slotId}</span><span style="color:#f87171;">⚠️ 存檔損壞</span></h4>
            <div class="slot-meta" style="color:#fca5a5;">${s.error}<br/>已保留原始資料未自動覆蓋，可選擇匯入備份或手動刪除。</div>
          </div>
          <div class="btn-row">
            <button class="btn-secondary btn-import-slot" type="button">匯入備份覆蓋</button>
            <button class="btn-danger-outline btn-del-slot" type="button">刪除</button>
          </div>
        `;
      } else {
        card.innerHTML = `
          <div>
            <h4>
              <span>Slot ${s.slotId}・${this._escapeHtml(s.playerName.slice(0, 14))}${s.playerName.length > 14 ? "…" : ""}</span>
              <span style="font-size:12px;color:#93c5fd;">${s.secretRoute ? "🕶️ 隱藏路線" : "正常冒險"}</span>
            </h4>
            <div class="slot-meta">
              🕒 遊戲時間：${this._escapeHtml(s.gameTimeText)}<br/>
              📍 目前位置：${this._escapeHtml(s.locationName)}<br/>
              📜 主線進度：${this._escapeHtml(s.mainQuestTitle)}<br/>
              💾 最後存檔：${this._escapeHtml(s.lastSavedAt || "剛剛")}
            </div>
          </div>
          <div class="btn-row">
            <button class="btn-success btn-load-slot" type="button">讀取遊玩</button>
            <button class="btn-secondary btn-export-slot" type="button">匯出</button>
            <button class="btn-secondary btn-import-slot" type="button">匯入</button>
            <button class="btn-danger-outline btn-del-slot" type="button">刪除</button>
          </div>
        `;
        card.querySelector(".btn-load-slot").addEventListener("click", async () => {
          const res = await storageService.loadSaveSlot(s.slotId);
          if (!res.ok || !res.data) {
            alert(res.error || "讀檔失敗");
            return;
          }
          audioService.playSfx("interact");
          this.engine.loadFromSaveData(s.slotId, res.data);
          this.showScreen("screen-game");
          this.onEnterGame();
        });
        card.querySelector(".btn-export-slot").addEventListener("click", async () => {
          const res = await storageService.loadSaveSlot(s.slotId);
          if (!res.ok || !res.data) return;
          const jsonText = storageService.exportSaveToJson(res.data);
          const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `bime_gta_slot${s.slotId}.json`;
          a.click();
          URL.revokeObjectURL(url);
        });
      }

      const importBtn = card.querySelector(".btn-import-slot");
      if (importBtn) {
        importBtn.addEventListener("click", () => {
          this.pendingImportSlotId = s.slotId;
          document.getElementById("import-file-input").click();
        });
      }
      const delBtn = card.querySelector(".btn-del-slot");
      if (delBtn) {
        delBtn.addEventListener("click", async () => {
          const firstConfirm = confirm(`確定要刪除「Slot ${s.slotId}」的存檔嗎？`);
          if (!firstConfirm) return;
          const secondConfirm = confirm(`再次確認：刪除後無法復原 Slot ${s.slotId} 的角色與世界進度，確定刪除？`);
          if (!secondConfirm) return;
          await storageService.deleteSaveSlot(s.slotId);
          audioService.playSfx("click");
          await this.refreshSaveSlots();
        });
      }

      grid.appendChild(card);
    }
  }

  // === 4. 角色創建 ===
  _bindCreateScreen() {
    const customGender = document.getElementById("create-gender-custom");
    document.querySelectorAll('input[name="gender"]').forEach((r) => {
      r.addEventListener("change", () => {
        customGender.style.display = r.value === "自訂" && r.checked ? "block" : "none";
      });
    });

    document.getElementById("btn-create-back").addEventListener("click", () => {
      audioService.playSfx("click");
      this.showScreen("screen-saves");
    });

    const statIds = ["stat-health", "stat-stamina", "stat-strength", "stat-intelligence", "stat-appearance"];
    const commentEl = document.getElementById("create-stats-comment");
    const errEl = document.getElementById("create-error");

    const setInputsEditable = (editable) => {
      this.manualStatsMode = editable;
      statIds.forEach((id) => {
        document.getElementById(id).disabled = !editable;
      });
    };

    document.getElementById("btn-manual-stats").addEventListener("click", () => {
      setInputsEditable(true);
      commentEl.textContent = "✍️ 自訂命運模式：請輸入 0 至 100 的整數（注意：若五項全部大於 90，可能會發生意想不到的事……）。";
      errEl.textContent = "";
    });

    document.getElementById("btn-roll-stats").addEventListener("click", async () => {
      setInputsEditable(false);
      errEl.textContent = "";
      const name = document.getElementById("create-name").value.trim() || "生機系新生";
      const gender = this._getSelectedGender();
      const btn = document.getElementById("btn-roll-stats");
      btn.disabled = true;
      commentEl.textContent = "🎲 正在擲骰生成初始能力值（50–90）...";

      let stats = null;
      if (llmService.hasApiKey()) {
        const res = await llmService.generateCharacterStats(name, gender);
        if (res.ok) {
          stats = res.stats;
          commentEl.textContent = `🤖 LLM 評語：${stats.comment}`;
        } else {
          commentEl.textContent = `⚠️ LLM 連線失敗（${res.message}），已改用本機隨機骰點（50–90）。`;
        }
      } else {
        commentEl.textContent = "🎲 尚未設定 API Key，已使用本機隨機骰點（50–90）。";
      }

      if (!stats) {
        const r = () => 50 + Math.floor(Math.random() * 41);
        stats = { health: r(), stamina: r(), strength: r(), intelligence: r(), appearance: r() };
      }

      document.getElementById("stat-health").value = stats.health;
      document.getElementById("stat-stamina").value = stats.stamina;
      document.getElementById("stat-strength").value = stats.strength;
      document.getElementById("stat-intelligence").value = stats.intelligence;
      document.getElementById("stat-appearance").value = stats.appearance;
      btn.disabled = false;
      audioService.playSfx("interact");
    });

    document.getElementById("btn-confirm-create").addEventListener("click", () => {
      errEl.textContent = "";
      const name = document.getElementById("create-name").value.trim();
      if (!name) {
        errEl.textContent = "❌ 角色名稱不可為空！";
        return;
      }

      const gender = this._getSelectedGender();
      if (!gender) {
        errEl.textContent = "❌ 請輸入自訂性別稱呼！";
        return;
      }

      const parsed = {};
      const mapFields = {
        health: "stat-health",
        stamina: "stat-stamina",
        strength: "stat-strength",
        intelligence: "stat-intelligence",
        appearance: "stat-appearance",
      };
      for (const [key, id] of Object.entries(mapFields)) {
        const raw = document.getElementById(id).value.trim();
        if (!/^\d+$/.test(raw)) {
          errEl.textContent = "❌ 五項能力值皆必須為 0 至 100 的整數！";
          return;
        }
        const num = Number(raw);
        if (!Number.isInteger(num) || num < 0 || num > 100) {
          errEl.textContent = "❌ 五項能力值必須介於 0 至 100 之間！";
          return;
        }
        parsed[key] = num;
      }

      const grade = document.getElementById("create-grade")?.value || "大二";
      const personality = document.getElementById("create-personality")?.value.trim() || "好奇、實事求是";
      const background = document.getElementById("create-background")?.value.trim() || "台大生機系學生";

      audioService.playSfx("achievement");
      this.engine.createNewGame({
        slotId: this.pendingSlotId || 1,
        name,
        genderPresentation: gender,
        grade,
        personality,
        background,
        stats: parsed,
        isManualStats: this.manualStatsMode,
      });
      this.showScreen("screen-game");
      this.onEnterGame();
    });
  }

  _getSelectedGender() {
    const selected = document.querySelector('input[name="gender"]:checked')?.value || "男性";
    if (selected === "自訂") {
      return document.getElementById("create-gender-custom").value.trim();
    }
    return selected;
  }

  _resetCreateForm() {
    document.getElementById("create-name").value = "";
    const gradeEl = document.getElementById("create-grade");
    if (gradeEl) gradeEl.value = "大二";
    const persEl = document.getElementById("create-personality");
    if (persEl) persEl.value = "";
    const bgEl = document.getElementById("create-background");
    if (bgEl) bgEl.value = "";
    document.getElementById("create-gender-custom").value = "";
    document.getElementById("create-gender-custom").style.display = "none";
    document.querySelector('input[name="gender"][value="男性"]').checked = true;
    document.getElementById("create-error").textContent = "";
    this.manualStatsMode = false;
    ["stat-health", "stat-stamina", "stat-strength", "stat-intelligence", "stat-appearance"].forEach((id, idx) => {
      const el = document.getElementById(id);
      el.disabled = true;
      el.value = [75, 75, 65, 78, 70][idx];
    });
    document.getElementById("create-stats-comment").textContent =
      "預設可由 LLM 依角色設定生成 50 至 90 之間的數值，或自行輸入 0 至 100 的整數。";
  }

  _escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }
}
