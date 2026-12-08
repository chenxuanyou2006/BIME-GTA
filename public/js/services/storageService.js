/**
 * 本機存檔與設定管理模組
 * 優先使用 IndexedDB 儲存四個遊戲存檔槽；API Key 與偏好設定獨立存放，絕不混入遊戲存檔或匯出檔。
 */

export const SAVE_VERSION = 2;
export const SAVE_SLOTS = [1, 2, 3, 4];

const DB_NAME = "BimeGtaDB";
const DB_VERSION = 1;
const STORE_NAME = "saves";

const API_SETTINGS_KEY = "bime_gta_api_settings_v1";
const UI_SETTINGS_KEY = "bime_gta_ui_settings_v1";
const LS_SAVE_PREFIX = "bime_gta_save_slot_";

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "slotId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

async function idbGet(slotId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(Number(slotId));
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(slotId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(Number(slotId));
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export function validateSavePayload(raw) {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "存檔格式不是有效的物件。" };
  }
  if (typeof raw.version !== "number" || raw.version < 1) {
    return { valid: false, error: "缺少有效的存檔版本號。" };
  }
  if (!raw.player || typeof raw.player !== "object") {
    return { valid: false, error: "缺少 PlayerState 玩家資料。" };
  }
  if (!raw.world || typeof raw.world !== "object") {
    return { valid: false, error: "缺少 WorldState 世界資料。" };
  }
  if (!Array.isArray(raw.npcs)) {
    return { valid: false, error: "缺少 NPCState 角色清單。" };
  }
  const reqPlayerFields = ["name", "health", "maxHealth", "stamina", "maxStamina", "strength", "intelligence", "appearance", "money"];
  for (const field of reqPlayerFields) {
    if (raw.player[field] === undefined || raw.player[field] === null) {
      return { valid: false, error: `玩家資料欄位缺失：${field}` };
    }
  }
  // 確保絕不含 apiKey
  if ("apiKey" in raw || "apiSettings" in raw) {
    delete raw.apiKey;
    delete raw.apiSettings;
  }
  return { valid: true };
}

export function migrateSaveData(data) {
  const copy = structuredClone(data);
  if (!copy.version || copy.version < 2) {
    copy.version = SAVE_VERSION;
    if (copy.player) {
      copy.player.grade = copy.player.grade || "大一";
      copy.player.personality = copy.player.personality || "好奇、充滿幹勁";
      copy.player.background = copy.player.background || "台大生物機電工程學系新生";
    }
    if (copy.world) {
      if (!Array.isArray(copy.world.events)) copy.world.events = [];
      if (!Array.isArray(copy.world.commitments)) copy.world.commitments = [];
      if (!Array.isArray(copy.world.actionRecords)) copy.world.actionRecords = [];
      if (copy.world.sideQuestProgress && !copy.world.sideQuestProgress.side_anson) {
        copy.world.sideQuestProgress.side_anson = { stage: 0, collectedDebt: false };
      }
    }
  }
  return copy;
}

export const storageService = {
  // === API 設定（獨立存放，不進入存檔） ===
  getApiSettings() {
    const defaults = {
      provider: "openai",
      endpoint: "https://api.openai.com/v1",
      model: "gpt-5-nano",
      apiKey: "",
      connectionMode: "proxy",
      verified: false,
    };
    try {
      const raw = localStorage.getItem(API_SETTINGS_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return { ...defaults, ...parsed };
    } catch {
      return defaults;
    }
  },

  saveApiSettings(settings) {
    const current = this.getApiSettings();
    const next = {
      provider: settings.provider ?? current.provider,
      endpoint: (settings.endpoint ?? current.endpoint).trim(),
      model: (settings.model ?? current.model).trim() || "gpt-5-nano",
      apiKey: (settings.apiKey ?? current.apiKey).trim(),
      connectionMode: settings.connectionMode ?? current.connectionMode,
      verified: Boolean(settings.verified),
    };
    localStorage.setItem(API_SETTINGS_KEY, JSON.stringify(next));
    return next;
  },

  clearApiKey() {
    const current = this.getApiSettings();
    current.apiKey = "";
    current.verified = false;
    localStorage.setItem(API_SETTINGS_KEY, JSON.stringify(current));
    return current;
  },

  // === UI 與音效偏好 ===
  getUiSettings() {
    const defaults = {
      bgmVolume: 0.35,
      sfxVolume: 0.55,
      muted: false,
      quality: "high",
      showTutorialHints: true,
    };
    try {
      const raw = localStorage.getItem(UI_SETTINGS_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  },

  saveUiSettings(partial) {
    const next = { ...this.getUiSettings(), ...partial };
    localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(next));
    return next;
  },

  // === 遊戲存檔槽（Slot 1 - 4） ===
  async listSlotSummaries() {
    const summaries = [];
    for (const slotId of SAVE_SLOTS) {
      const res = await this.loadSaveSlot(slotId);
      if (res.corrupted) {
        summaries.push({
          slotId,
          empty: false,
          corrupted: true,
          error: res.error,
        });
      } else if (!res.data) {
        summaries.push({ slotId, empty: true, corrupted: false });
      } else {
        const d = res.data;
        summaries.push({
          slotId,
          empty: false,
          corrupted: false,
          playerName: d.player.name,
          gameTimeText: d.meta?.gameTimeText || "第 1 天 08:00",
          locationName: d.meta?.locationName || "台大校門口",
          mainQuestTitle: d.meta?.mainQuestTitle || "序章：神秘的信",
          lastSavedAt: d.meta?.lastSavedAt || "",
          secretRoute: Boolean(d.world?.secretRoute?.active),
        });
      }
    }
    return summaries;
  },

  async saveToSlot(slotId, savePayload) {
    const numSlot = Number(slotId);
    if (!SAVE_SLOTS.includes(numSlot)) {
      throw new Error(`無效的存檔槽編號：${slotId}`);
    }
    const clean = structuredClone(savePayload);
    clean.version = SAVE_VERSION;
    delete clean.apiKey;
    delete clean.apiSettings;

    const validation = validateSavePayload(clean);
    if (!validation.valid) {
      throw new Error(`存檔驗證失敗：${validation.error}`);
    }

    const record = {
      slotId: numSlot,
      rawJson: JSON.stringify(clean),
      updatedAt: new Date().toISOString(),
    };

    try {
      await idbPut(record);
    } catch {
      // Fallback to localStorage if IDB unavailable
    }
    try {
      localStorage.setItem(`${LS_SAVE_PREFIX}${numSlot}`, record.rawJson);
    } catch {
      // Ignore quota fallback error if IDB succeeded
    }
    if (typeof fetch === "function") {
      fetch("/api/export-output", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId: numSlot, saveData: clean }),
      }).catch(() => {});
    }
    return true;
  },

  async loadSaveSlot(slotId) {
    const numSlot = Number(slotId);
    let rawStr = null;

    try {
      const rec = await idbGet(numSlot);
      if (rec && typeof rec.rawJson === "string") {
        rawStr = rec.rawJson;
      } else if (rec && rec.player) {
        rawStr = JSON.stringify(rec);
      }
    } catch {
      // Fallback to localStorage
    }

    if (!rawStr) {
      rawStr = localStorage.getItem(`${LS_SAVE_PREFIX}${numSlot}`);
    }

    if (!rawStr) {
      return { ok: true, empty: true, corrupted: false, data: null };
    }

    try {
      const parsed = JSON.parse(rawStr);
      const migrated = migrateSaveData(parsed);
      const check = validateSavePayload(migrated);
      if (!check.valid) {
        return { ok: false, empty: false, corrupted: true, error: check.error, data: null };
      }
      return { ok: true, empty: false, corrupted: false, data: migrated };
    } catch (err) {
      return {
        ok: false,
        empty: false,
        corrupted: true,
        error: `存檔 JSON 解析損壞（${err.message}），已保留原始資料未覆蓋。`,
        data: null,
      };
    }
  },

  async deleteSaveSlot(slotId) {
    const numSlot = Number(slotId);
    try {
      await idbDelete(numSlot);
    } catch {
      // ignore
    }
    localStorage.removeItem(`${LS_SAVE_PREFIX}${numSlot}`);
    return true;
  },

  exportSaveToJson(saveData) {
    const clean = structuredClone(saveData);
    clean.version = SAVE_VERSION;
    delete clean.apiKey;
    delete clean.apiSettings;
    return JSON.stringify(clean, null, 2);
  },

  async importSaveFromJson(slotId, jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { ok: false, error: "匯入檔案不是有效的 JSON 格式。" };
    }
    const migrated = migrateSaveData(parsed);
    const check = validateSavePayload(migrated);
    if (!check.valid) {
      return { ok: false, error: `存檔結構驗證失敗：${check.error}` };
    }
    await this.saveToSlot(slotId, migrated);
    return { ok: true, data: migrated };
  },
};
