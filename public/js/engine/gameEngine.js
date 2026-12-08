/**
 * 核心遊戲狀態與規則引擎（GameEngine）
 * 所有遊戲數值、位置、碰撞、道具、金錢、NPC、任務、時間與通緝皆由此模組管理。
 * LLM 與 UI 不可繞過此引擎直接變更狀態。
 */

import { ITEMS, NEGATIVE_EFFECT_DEFS, BUFF_DEFS, SHOPS, CRAFT_RECIPES } from "../data/items.js";
import { MAPS, INITIAL_VEHICLES, LANDMARKS } from "../data/maps.js";
import { checkBuildingEntranceRule } from "../data/worldHierarchy.js";
import { NTU_ROAD_GRID_META, NTU_ROAD_MASK_B64, NTU_BUILDINGS } from "../data/ntuCampusGeo.js";
import { computeRoadPath, getOutdoorAnchorForScene, findDoorById } from "./travelService.js";
import { INITIAL_NPCS } from "../data/npcs.js";
import { MAIN_QUEST_STAGES, SIDE_QUESTS } from "../data/quests.js";
import { ACHIEVEMENT_MAP } from "../data/achievements.js";
import { storageService, SAVE_VERSION } from "../services/storageService.js";
import { audioService } from "../services/audioService.js";
import { createInitialWorldObjects, getObjectsInLocation } from "./worldObjects.js";
import { EventEngine } from "./eventEngine.js";
import { tickNpcSchedules } from "./npcScheduler.js";
import { ensureNpcCognitiveFields } from "./memoryEngine.js";

const ROAD_MASK_BYTES = (() => {
  const bin = atob(NTU_ROAD_MASK_B64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
})();

export function isOnRoad(x, y) {
  const { cell, gw, gh } = NTU_ROAD_GRID_META;
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  if (gx < 0 || gy < 0 || gx >= gw || gy >= gh) return false;
  const idx = gy * gw + gx;
  return Boolean((ROAD_MASK_BYTES[idx >> 3] >> (idx & 7)) & 1);
}

export function pointInPolygon(x, y, pts) {
  let inside = false;
  const n = pts.length >> 1;
  let j = n - 1;
  for (let i = 0; i < n; i++) {
    const xi = pts[i * 2];
    const yi = pts[i * 2 + 1];
    const xj = pts[j * 2];
    const yj = pts[j * 2 + 1];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi)) {
      inside = !inside;
    }
    j = i;
  }
  return inside;
}

export function formatGameDateTime(totalMinutes) {
  const m = Math.max(0, Math.floor(totalMinutes));
  const day = Math.floor(m / 1440) + 1;
  const rem = m % 1440;
  const hour = Math.floor(rem / 60);
  const minute = rem % 60;
  const period =
    hour >= 5 && hour < 12 ? "上午" :
    hour >= 12 && hour < 18 ? "下午" :
    hour >= 18 && hour < 22 ? "傍晚" : "深夜";
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return `第 ${day} 天 ${hh}:${mm} (${period})`;
}

export function getDayNumber(totalMinutes) {
  return Math.floor(Math.max(0, totalMinutes) / 1440) + 1;
}

export function getHourOfDay(totalMinutes) {
  return (Math.floor(Math.max(0, totalMinutes)) % 1440) / 60;
}

export function rectContains(rect, x, y, pad = 0) {
  return (
    x >= rect.x - pad &&
    x <= rect.x + rect.w + pad &&
    y >= rect.y - pad &&
    y <= rect.y + rect.h + pad
  );
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export class GameEngine {
  constructor() {
    this.slotId = null;
    this.player = null;
    this.npcs = [];
    this.world = null;
    this.eventEngine = new EventEngine(this);
    this.mode = "general"; // general | npc_talk | npc_action | item | combat | secret_cell
    this.activeNpcId = null;
    this.activeObjectId = null;
    this.combatState = null;
    this.logs = [];
    this.listeners = new Set();

    // Real-time accumulators (not persisted directly)
    this._timeAccumSec = 0;
    this._staminaMoveAccum = 0;
    this._stepSfxAccum = 0;
    this._lastBoundaryMsgTime = 0;
    this.uiPaused = false;
    this.gameEndedState = null; // null | "victory" | "bad_ending"
    this.deathNotice = null;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event = "update", payload = null) {
    for (const fn of this.listeners) {
      try {
        fn(event, payload, this);
      } catch (e) {
        console.error("Listener error:", e);
      }
    }
  }

  addLog(text, kind = "narrative") {
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timeText: this.player ? formatGameDateTime(this.player.currentGameDateTime) : "",
      kind, // narrative | system | dialogue | combat | error | reward | warning
      text,
    };
    this.logs.push(entry);
    this.emit("log", entry);
  }

  recordFact(factText) {
    if (!this.world) return;
    if (!Array.isArray(this.world.factLog)) this.world.factLog = [];
    const stamp = formatGameDateTime(this.player.currentGameDateTime);
    this.world.factLog.push(`[${stamp}] ${factText}`);
    if (this.world.factLog.length > 80) {
      this.world.factLog = this.world.factLog.slice(-80);
    }
  }

  createNewGame({ slotId, name, genderPresentation, grade, personality, background, stats, isManualStats }) {
    const startTime = 8 * 60; // Day 1 08:00
    const allAbove90 =
      isManualStats &&
      stats.health > 90 &&
      stats.stamina > 90 &&
      stats.strength > 90 &&
      stats.intelligence > 90 &&
      stats.appearance > 90;

    this.slotId = Number(slotId);
    this.gameEndedState = null;
    this.deathNotice = null;
    this.mode = "general";
    this.activeNpcId = null;
    this.activeObjectId = null;
    this.combatState = null;
    this.logs = [];

    this.player = {
      playerId: `player_${Date.now()}`,
      name: name.trim(),
      genderPresentation: genderPresentation.trim() || "不指定",
      grade: (grade || "大一").trim(),
      personality: (personality || "好奇、行動派").trim(),
      background: (background || "對生機系跨領域科技充滿興趣").trim(),
      identity: "台大生物機電工程學系學生",
      currentLocation: "台大校門口",
      currentScene: "ntu_campus",
      positionX: MAPS.ntu_campus.defaultSpawn.x,
      positionY: MAPS.ntu_campus.defaultSpawn.y,
      facing: "up",
      health: stats.health,
      maxHealth: stats.health,
      stamina: stats.stamina,
      maxStamina: stats.stamina,
      strength: stats.strength,
      intelligence: stats.intelligence,
      appearance: stats.appearance,
      money: 500,
      wantedLevel: 0,
      negativeEffects: [], // [{ id, startedAt, expiresAt? }]
      buffs: [], // [{ id, startedAt, expiresAt? }]
      inventory: [
        { itemId: "bime_student_id", qty: 1 },
        { itemId: "mysterious_letter", qty: 1 },
      ],
      equippedWeapon: null,
      ownedVehicles: [],
      mountedVehicleId: null,
      currentQuestIds: ["main_quest"],
      completedQuestIds: [],
      achievements: [], // [{ id, unlockedAt, gameTimeText }]
      lastMealGameTime: startTime,
      lastRestGameTime: -999,
      currentGameDateTime: startTime,
    };

    this.npcs = INITIAL_NPCS.map((n) => {
      const npcObj = {
        ...structuredClone(n),
        homeLocation: n.location,
        statusEffects: [],
        memoryEvents: [],
        questState: {},
        lastRandomQuestDay: 0,
      };
      ensureNpcCognitiveFields(npcObj);
      return npcObj;
    });

    this.world = {
      gameDateTime: startTime,
      currentMap: "ntu_campus",
      unlockedDoors: [],
      discoveredItems: [],
      collectedObjects: [],
      objects: createInitialWorldObjects(),
      events: [],
      commitments: [],
      actionRecords: [],
      vehicles: structuredClone(INITIAL_VEHICLES),
      wantedPursuers: [],
      wantedState: {
        hiddenMinutes: 0,
        fourStarMinutes: 0,
        policeKilled: 0,
        lastCatchGameTime: -999,
      },
      activeEvents: [],
      mainQuestProgress: {
        stage: 0, // 0: prologue, 1: 4 cores, 2: return to dean, 3: final boss, 4: postgame
        letterRead: false,
        coresCollected: [],
        bioSampleCollected: false,
        mechRigDefeated: false,
        signalDecrypted: false,
        mindPuzzleSolved: false,
      },
      sideQuestProgress: {
        side_liao: { stage: 0 },
        side_lijin: { stage: 0 },
        side_anson: { stage: 0, collectedDebt: false },
        side_mike: { stage: 0, trainingCount: 0, lastTrainTime: -999 },
        side_mystery: { stage: 0, cluesFound: [], sharedEscape: false },
        side_yeeha: { stage: 0, bugsDefeated: [] },
        side_dean: { stage: 0, bioObserved: false },
      },
      randomQuests: [], // active & completed
      profQuizStats: {}, // { profId: { day: 1, count: 0, askedQuestions: [] } }
      secretRoute: {
        eligible: allAbove90,
        triggered: false,
        active: false,
        stage: 0, // 0: none, 1: woken in cell, 2: agent talked, 3: resisting/escaped, 4: bad_ending
        resistProgress: 0,
        escaped: false,
        confiscatedMoney: 0,
        confiscatedInventory: [],
      },
      romanceNpcId: null,
      factLog: [],
    };

    this.recordFact(`玩家「${this.player.name}」以台大生機系學生身分於台大校門口展開冒險。`);
    this.addLog(
      `歡迎來到國立臺灣大學！你是生機系學生「${this.player.name}」。\n你站在台大校門口，口袋裡放著「生機學生證」與一封「神秘的信」。\n💡 提示：先打開左上角「背包」閱讀「神秘的信」吧！`,
      "system"
    );
    if (allAbove90) {
      this.addLog("（一股詭異的視線似乎從校門口陰影處掃過你的背脊……）", "warning");
    }

    audioService.setBgmTheme("outdoor");
    this.emit("state_loaded");
    this.autoSave();
  }

  exportSaveObject() {
    if (!this.player || !this.world) return null;
    const mapDef = MAPS[this.player.currentScene];
    const mainStage = this.world.mainQuestProgress?.stage ?? 0;
    return {
      version: SAVE_VERSION,
      meta: {
        playerName: this.player.name,
        gameTimeText: formatGameDateTime(this.player.currentGameDateTime),
        locationName: mapDef?.name || this.player.currentLocation,
        mainQuestTitle: MAIN_QUEST_STAGES[mainStage]?.title || "主線進行中",
        lastSavedAt: new Date().toLocaleString("zh-TW"),
      },
      player: structuredClone(this.player),
      npcs: structuredClone(this.npcs),
      world: structuredClone(this.world),
      logs: structuredClone(this.logs),
    };
  }

  async autoSave() {
    if (!this.slotId || !this.player || this.gameEndedState === "bad_ending") return;
    const payload = this.exportSaveObject();
    if (!payload) return;
    try {
      await storageService.saveToSlot(this.slotId, payload);
      this.emit("saved");
    } catch (err) {
      console.error("Auto-save failed:", err);
    }
  }

  loadFromSaveData(slotId, saveData) {
    this.slotId = Number(slotId);
    this.player = structuredClone(saveData.player);
    this.npcs = structuredClone(saveData.npcs);
    // 補齊改版後新增的 NPC（如黃彥程），讓舊存檔也能遇見新角色與新支線
    for (const def of INITIAL_NPCS) {
      const existing = this.npcs.find((n) => n.npcId === def.npcId);
      if (!existing) {
        this.npcs.push(structuredClone(def));
      } else if (def.npcId === "anson_huang" && existing.type !== "special") {
        existing.type = def.type;
        existing.title = def.title;
        existing.equippedWeapon = def.equippedWeapon;
        existing.sideQuestId = def.sideQuestId;
        if (!existing.inventory?.some((i) => i.itemId === "paintbrush")) {
          existing.inventory = [...(existing.inventory || []), { itemId: "paintbrush", qty: 1 }];
        }
      }
    }
    this.world = structuredClone(saveData.world);
    if (this.world.sideQuestProgress && !this.world.sideQuestProgress.side_anson) {
      this.world.sideQuestProgress.side_anson = { stage: 0, collectedDebt: false };
    }
    if (!Array.isArray(this.world.objects)) this.world.objects = createInitialWorldObjects();
    if (!Array.isArray(this.world.events)) this.world.events = [];
    if (!Array.isArray(this.world.commitments)) this.world.commitments = [];
    if (!Array.isArray(this.world.actionRecords)) this.world.actionRecords = [];
    for (const npc of this.npcs) ensureNpcCognitiveFields(npc);
    this.logs = Array.isArray(saveData.logs) ? structuredClone(saveData.logs) : [];
    this.mode = this.world.secretRoute?.active ? "secret_cell" : "general";
    this.activeNpcId = null;
    this.activeObjectId = null;
    this.combatState = null;
    this.gameEndedState = null;
    this.deathNotice = null;

    const mapDef = MAPS[this.player.currentScene];
    audioService.setBgmTheme(mapDef?.isOutdoor ? "outdoor" : "indoor");
    this.addLog(`已讀取存檔槽 ${slotId}：${this.player.name}（${mapDef?.name || this.player.currentLocation}）。`, "system");
    this.emit("state_loaded");
  }

  // === 數值與狀態計算 ===
  hasNegativeEffect(effectId) {
    return this.player.negativeEffects.some((e) => e.id === effectId);
  }

  hasBuff(buffId) {
    return this.player.buffs.some((b) => b.id === buffId);
  }

  addNegativeEffect(effectId, durationMinutes = null) {
    if (!NEGATIVE_EFFECT_DEFS[effectId]) return false;
    const now = this.player.currentGameDateTime;
    const existing = this.player.negativeEffects.find((e) => e.id === effectId);
    const expiresAt = durationMinutes ? now + durationMinutes : null;
    if (existing) {
      if (expiresAt) existing.expiresAt = Math.max(existing.expiresAt || 0, expiresAt);
      return false;
    }
    this.player.negativeEffects.push({ id: effectId, startedAt: now, expiresAt });
    this.addLog(`⚠️ 獲得負面效果：【${NEGATIVE_EFFECT_DEFS[effectId].name}】`, "warning");
    this.emit("update");
    return true;
  }

  removeNegativeEffect(effectId) {
    const before = this.player.negativeEffects.length;
    this.player.negativeEffects = this.player.negativeEffects.filter((e) => e.id !== effectId);
    if (this.player.negativeEffects.length < before) {
      this.emit("update");
      return true;
    }
    return false;
  }

  addBuff(buffId, durationMinutes = null) {
    if (!BUFF_DEFS[buffId]) return false;
    const now = this.player.currentGameDateTime;
    const existing = this.player.buffs.find((b) => b.id === buffId);
    const expiresAt = durationMinutes ? now + durationMinutes : null;
    if (existing) {
      if (expiresAt) existing.expiresAt = now + durationMinutes;
      return true;
    }
    this.player.buffs.push({ id: buffId, startedAt: now, expiresAt });
    this.addLog(`✨ 獲得增益：【${BUFF_DEFS[buffId].name}】`, "reward");
    this.emit("update");
    return true;
  }

  getEffectiveStrength() {
    let val = this.player.strength;
    if (this.hasNegativeEffect("hungry")) val *= 0.5;
    if (this.hasNegativeEffect("drunk")) val *= 1.5;
    if (this.hasBuff("strongman")) val *= 2.0;
    return Math.max(1, Math.round(val));
  }

  getEffectiveIntelligence() {
    let val = this.player.intelligence;
    if (this.hasNegativeEffect("drunk")) val *= 0.5;
    return Math.max(1, Math.round(val));
  }

  getDodgeRate() {
    const base = (this.getEffectiveIntelligence() / 100) * 0.3;
    const bonus = this.hasBuff("lucky") ? 0.1 : 0;
    return Math.min(0.6, base + bonus);
  }

  // === 背包與道具規則 ===
  getItemCount(itemId) {
    const entry = this.player.inventory.find((i) => i.itemId === itemId);
    return entry ? entry.qty : 0;
  }

  hasItem(itemId, qty = 1) {
    return this.getItemCount(itemId) >= qty;
  }

  addItem(itemId, qty = 1) {
    if (qty <= 0) return false;
    // 四葉幸運草規則：取得後立即觸發「幸運」增益，物品不留在背包
    if (itemId === "four_leaf_clover") {
      this.addBuff("lucky");
      this.recordFact("拾獲四葉幸運草並獲得「幸運」增益");
      audioService.playSfx("pickup");
      this.emit("update");
      return true;
    }
    const def = ITEMS[itemId];
    if (!def) return false;
    const existing = this.player.inventory.find((i) => i.itemId === itemId);
    if (existing && def.stackable) {
      existing.qty += qty;
    } else if (existing && !def.stackable) {
      // Non-stackable unique item already owned
      if (def.questItem) return true;
      existing.qty += qty;
    } else {
      this.player.inventory.push({ itemId, qty });
    }
    audioService.playSfx("pickup");
    this.emit("update");
    return true;
  }

  removeItem(itemId, qty = 1) {
    if (qty <= 0) return false;
    const idx = this.player.inventory.findIndex((i) => i.itemId === itemId);
    if (idx === -1 || this.player.inventory[idx].qty < qty) return false;
    this.player.inventory[idx].qty -= qty;
    if (this.player.inventory[idx].qty <= 0) {
      this.player.inventory.splice(idx, 1);
      if (this.player.equippedWeapon === itemId) {
        this.player.equippedWeapon = null;
      }
    }
    this.emit("update");
    return true;
  }

  useItem(itemId, options = {}) {
    if (this.mode === "combat" && !options.fromCombat) {
      return { ok: false, message: "戰鬥中請使用右側戰鬥面板的「使用道具 (1回合)」，不可從背包繞過回合數！" };
    }
    const def = ITEMS[itemId];
    if (!def || !this.hasItem(itemId, 1)) {
      return { ok: false, message: "背包中沒有此物品。" };
    }
    if (!def.usable || !def.useEffect) {
      return { ok: false, message: `「${def.name}」無法直接使用。` };
    }

    const eff = def.useEffect;
    switch (eff.type) {
      case "inspect_id":
        return {
          ok: true,
          message: `🪪 【生機學生證】\n姓名：${this.player.name}\n系所：${this.player.identity}\n功能：刷卡進入台大總圖書館、生機館授權區域，於體育館與保健中心享學生優惠。`,
        };
      case "inspect_dept_id":
        return {
          ok: true,
          message: `🪪 這張「${def.name}」可用於感應開啟對應系館的門禁大門。`,
        };
      case "inspect_core":
        return {
          ok: true,
          message: `${def.icon} 【${def.name}】屬於「${eff.domain}」的關鍵核心，集齊四顆後請帶回農機館 3F 交給系主任。`,
        };
      case "read_note":
        if (!this.world.sideQuestProgress.side_mystery.cluesFound.includes("research_note")) {
          this.world.sideQuestProgress.side_mystery.cluesFound.push("research_note");
        }
        this.autoSave();
        return {
          ok: true,
          message: `📓 【長生計畫加密筆記】\n筆記內容寫道：「外星波形正尋覓高相容性神經載體；秘密組織則藉此開發意識覆寫艙以圖永生。真正的代價，是原本人格的抹除……」\n（已記錄為「長生之術」支線線索！）`,
        };
      case "read_letter": {
        const wasRead = this.world.mainQuestProgress.letterRead;
        this.world.mainQuestProgress.letterRead = true;
        this.addLog(
          "✉️ 【神秘的信】內容：\n「致生機系的新血：一股來自星際的異常共振正在滲透台大校園，四大領域的基礎技術將是唯一的防線。請立刻前往『農機館 3F 系主任辦公室』尋找系主任，切勿讓此事洩漏給不明組織。」",
          "reward"
        );
        if (!wasRead) {
          this.recordFact("閱讀了神秘的信，得知需前往農機館尋找系主任。");
        }
        this.advanceGameTime(1);
        this.autoSave();
        return { ok: true, message: "已閱讀「神秘的信」，主線提示已更新！請前往農機館 3F 尋找系主任。" };
      }
      case "tool_hint":
        return { ok: true, message: eff.text };
      case "equip_weapon": {
        if (this.player.equippedWeapon === itemId) {
          this.player.equippedWeapon = null;
          this.addLog(`你收起了手中的「${def.name}」。`, "system");
          this.emit("update");
          return { ok: true, message: `已卸下「${def.name}」。` };
        }
        this.player.equippedWeapon = itemId;
        this.addLog(`你將「${def.name}」裝備到手上！`, "system");
        // 拿出武器使附近 NPC 產生合理反應（不會自動增加通緝值）
        const nearby = this.getNearbyNpcs(220).filter((n) => n.alive && n.type === "general");
        if (nearby.length > 0) {
          const reactor = nearby[0];
          reactor.fear = Math.min(100, reactor.fear + 12);
          this.addLog(`😨 附近的 ${reactor.name} 看到你亮出「${def.name}」，嚇得往後退了一步！`, "warning");
        }
        this.emit("update");
        this.autoSave();
        return { ok: true, message: `已裝備「${def.name}」。` };
      }
      case "food": {
        const needsFood = this.hasNegativeEffect("hungry") || this.player.stamina < this.player.maxStamina || (eff.health > 0 && this.player.health < this.player.maxHealth);
        if (!needsFood) {
          return { ok: false, message: "你目前既不餓、體力與生命也都是滿的，暫時不需要浪費食物。" };
        }
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        if (eff.clearHunger) this.removeNegativeEffect("hungry");
        this.player.lastMealGameTime = this.player.currentGameDateTime;
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (eff.stamina || 0));
        if (eff.health) {
          this.player.health = Math.min(this.player.maxHealth, this.player.health + eff.health);
        }
        this.advanceGameTime(eff.timeCost || 10);
        audioService.playSfx("heal");
        this.addLog(`🍽️ 你享用了「${def.name}」，飢餓感消退，體力恢復至 ${Math.round(this.player.stamina)}/${this.player.maxStamina}！`, "reward");
        this.autoSave();
        return { ok: true, message: `使用了「${def.name}」。` };
      }
      case "drink_heal": {
        if (this.player.health >= this.player.maxHealth && this.player.stamina >= this.player.maxStamina) {
          return { ok: false, message: "你的生命與體力皆已全滿，現在喝太浪費了。" };
        }
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        this.player.health = Math.min(this.player.maxHealth, this.player.health + (eff.health || 30));
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (eff.stamina || 0));
        this.advanceGameTime(eff.timeCost || 1);
        audioService.playSfx("heal");
        this.addLog(`🧪 你喝下「${def.name}」，奇特的熱流湧遍全身，生命恢復至 ${Math.round(this.player.health)}/${this.player.maxHealth}！`, "reward");
        this.autoSave();
        return { ok: true, message: `喝下了「${def.name}」。` };
      }
      case "cure_bleed": {
        if (!this.hasNegativeEffect("bleeding") && this.player.health >= this.player.maxHealth) {
          return { ok: false, message: "你目前沒有流血也沒有外傷，無需使用繃帶。" };
        }
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        this.removeNegativeEffect("bleeding");
        this.player.health = Math.min(this.player.maxHealth, this.player.health + (eff.health || 10));
        this.advanceGameTime(eff.timeCost || 1);
        audioService.playSfx("heal");
        this.addLog(`🩹 你使用「${def.name}」止住了傷口，流血狀態已解除！`, "reward");
        this.autoSave();
        return { ok: true, message: "已使用醫用繃帶，解除流血狀態。" };
      }
      case "cure_poison": {
        if (!this.hasNegativeEffect("poisoned") && this.player.health >= this.player.maxHealth) {
          return { ok: false, message: "你目前沒有中毒且生命全滿，無需使用血清。" };
        }
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        this.removeNegativeEffect("poisoned");
        this.player.health = Math.min(this.player.maxHealth, this.player.health + (eff.health || 10));
        this.advanceGameTime(eff.timeCost || 1);
        audioService.playSfx("heal");
        this.addLog(`💉 你注射「${def.name}」，體內毒素被迅速中和！`, "reward");
        this.autoSave();
        return { ok: true, message: "已注射解毒血清，解除中毒狀態。" };
      }
      case "stamina": {
        if (this.player.stamina >= this.player.maxStamina) {
          return { ok: false, message: "你的體力已經全滿！" };
        }
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (eff.stamina || 35));
        this.advanceGameTime(eff.timeCost || 1);
        audioService.playSfx("heal");
        this.addLog(`⚡ 喝完「${def.name}」精神百倍！體力恢復至 ${Math.round(this.player.stamina)}/${this.player.maxStamina}。`, "reward");
        this.autoSave();
        return { ok: true, message: `使用了「${def.name}」。` };
      }
      case "buff_strongman": {
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (eff.stamina || 15));
        this.addBuff("strongman", eff.durationMinutes || 5);
        this.advanceGameTime(eff.timeCost || 1);
        audioService.playSfx("heal");
        this.addLog(`💪 喝下「${def.name}」！力量暫時變為兩倍（持續 5 分鐘遊戲時間）！`, "reward");
        this.autoSave();
        return { ok: true, message: "獲得大力士增益（5 分鐘）！" };
      }
      case "alcohol": {
        if (!this.removeItem(itemId, 1)) return { ok: false, message: "物品數量不足。" };
        this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + (eff.stamina || 20));
        if (Math.random() < (eff.drunkChance || 0.75)) {
          this.addNegativeEffect("drunk", eff.durationMinutes || 60);
          this.addLog(`🍶 喝下「${def.name}」後頭暈目眩，進入【醉酒】狀態（智商減半、力量x1.5，持續 60 分鐘）！`, "warning");
        } else {
          this.addLog(`🍶 你小酌了「${def.name}」，神清氣爽地恢復了體力！`, "narrative");
        }
        this.advanceGameTime(eff.timeCost || 5);
        this.autoSave();
        return { ok: true, message: `飲用了「${def.name}」。` };
      }
      default:
        return { ok: false, message: "此道具目前沒有可觸發的效果。" };
    }
  }

  // === 時間推進與狀態效果／通緝追捕 ===
  advanceGameTime(minutes) {
    if (!this.player || !this.world || minutes <= 0) return;
    const wholeSteps = Math.max(1, Math.round(minutes));
    for (let i = 0; i < wholeSteps; i++) {
      this.player.currentGameDateTime += 1;
      this.world.gameDateTime = this.player.currentGameDateTime;
      const now = this.player.currentGameDateTime;

      // 飢餓檢查：超過 12 小時（720 分鐘）未進食
      if (now - this.player.lastMealGameTime > 720 && !this.hasNegativeEffect("hungry")) {
        this.addNegativeEffect("hungry");
      }

      // 流血檢查：每分鐘扣 5 點生命，直到生命 <= 30 停止扣血並解除
      if (this.hasNegativeEffect("bleeding")) {
        if (this.player.health > 30) {
          this.player.health = Math.max(30, this.player.health - 5);
          if (this.player.health <= 30) {
            this.removeNegativeEffect("bleeding");
            this.addLog("🩸 失血量暫時止住（生命降至 30），流血狀態已自然停止。", "system");
          }
        } else {
          this.removeNegativeEffect("bleeding");
        }
      }

      // 限時 Buff 與 Debuff 到期移除
      this.player.buffs = this.player.buffs.filter((b) => {
        if (b.expiresAt && now >= b.expiresAt) {
          this.addLog(`⏳ 增益【${BUFF_DEFS[b.id]?.name || b.id}】效果已結束。`, "system");
          return false;
        }
        return true;
      });
      this.player.negativeEffects = this.player.negativeEffects.filter((e) => {
        if (e.expiresAt && now >= e.expiresAt) {
          this.addLog(`✅ 負面效果【${NEGATIVE_EFFECT_DEFS[e.id]?.name || e.id}】已自然解除。`, "system");
          return false;
        }
        return true;
      });

      // 通緝系統：四星持續 30 分鐘升五星；脫離視線連續 10 分鐘解除通緝
      if (this.player.wantedLevel > 0) {
        if (this.player.wantedLevel === 4) {
          this.world.wantedState.fourStarMinutes += 1;
          if (this.world.wantedState.fourStarMinutes >= 30) {
            this.setWantedLevel(5, "四星通緝持續超過 30 分鐘，校警出動車輛全面包圍！");
          }
        }
        const inLineOfSight = this._isPursuerInSight();
        if (inLineOfSight) {
          this.world.wantedState.hiddenMinutes = 0;
        } else {
          this.world.wantedState.hiddenMinutes += 1;
          if (this.world.wantedState.hiddenMinutes >= 10) {
            this.clearWanted("你成功甩開追捕者視線達 10 分鐘，通緝已解除！");
          }
        }
      }
      // 推進 NPC 自主行程與檢查承諾/失約
      tickNpcSchedules(this, this.player.currentGameDateTime);
      this.eventEngine.checkCommitmentsOnTimeAdvance(this.player.currentGameDateTime);
    }
    this.emit("update");
  }

  _isPursuerInSight() {
    if (this.player.currentScene !== "ntu_campus") return false;
    return this.world.wantedPursuers.some(
      (p) => p.alive && p.mapId === this.player.currentScene && dist(p.x, p.y, this.player.positionX, this.player.positionY) < 350
    );
  }

  setWantedLevel(newLevel, reason = "") {
    const clamped = Math.max(0, Math.min(5, newLevel));
    if (clamped <= this.player.wantedLevel && clamped !== 0) return;
    const prev = this.player.wantedLevel;
    this.player.wantedLevel = clamped;
    this.world.wantedState.hiddenMinutes = 0;
    if (clamped > prev) {
      audioService.playSfx("wanted");
      this.addLog(`🚨 通緝等級上升至 ${clamped} ★！${reason}`, "warning");
      this.recordFact(`通緝升至 ${clamped} 星：${reason}`);
      this._spawnPursuersForWanted(clamped);
      // 推進 NPC 自主行程與檢查承諾/失約
      tickNpcSchedules(this, this.player.currentGameDateTime);
      this.eventEngine.checkCommitmentsOnTimeAdvance(this.player.currentGameDateTime);
    }
    this.emit("update");
  }

  clearWanted(message = "通緝狀態已解除。") {
    this.player.wantedLevel = 0;
    this.world.wantedState.hiddenMinutes = 0;
    this.world.wantedState.fourStarMinutes = 0;
    this.world.wantedPursuers = [];
    this.addLog(`🚓 ${message}`, "system");
    this.emit("update");
  }

  _spawnPursuersForWanted(level) {
    if (this.player.currentScene !== "ntu_campus") return;
    const existingCount = this.world.wantedPursuers.filter((p) => p.alive).length;
    const desired = level >= 5 ? 4 : level >= 3 ? 2 : 1;
    for (let i = existingCount; i < desired; i++) {
      const angle = (Math.PI * 2 * (i + 1)) / (desired + 1);
      const px = Math.max(80, Math.min(MAPS.ntu_campus.width - 80, this.player.positionX + Math.cos(angle) * 320));
      const py = Math.max(80, Math.min(MAPS.ntu_campus.height - 80, this.player.positionY + Math.sin(angle) * 320));
      const isCar = level >= 5;
      const isArmed = level >= 4;
      this.world.wantedPursuers.push({
        pursuerId: `pursuer_${Date.now()}_${i}`,
        name: isCar ? "台大校警巡邏車" : level === 2 ? "校園行政糾察人員" : isArmed ? "武裝駐衛警" : "台大校警",
        mapId: "ntu_campus",
        x: px,
        y: py,
        speed: isCar ? 205 : level >= 3 ? 135 : 108,
        isCar,
        alive: true,
        health: isArmed ? 140 : 95,
        maxHealth: isArmed ? 140 : 95,
        strength: isArmed ? 72 : 55,
      });
    }
  }

  // === 移動、碰撞與即時更新 ===
  tickRealtime(dtSec) {
    if (!this.player || !this.world || this.uiPaused || this.gameEndedState) return;
    if (this.mode === "npc_talk" || this.mode === "npc_action" || this.mode === "combat") return;

    // 1 real minute = 6 game minutes => 1 game minute per 10 real seconds
    this._timeAccumSec += dtSec;
    if (this._timeAccumSec >= 10) {
      const mins = Math.floor(this._timeAccumSec / 10);
      this._timeAccumSec -= mins * 10;
      this.advanceGameTime(mins);
      if (this.world.secretRoute?.eligible && !this.world.secretRoute.triggered) {
        // 創角全能力 > 90：遊玩約 3 分鐘遊戲時間（約 30 秒真實時間）觸發黑衣人綁架劇情
        if (this.player.currentGameDateTime - 480 >= 3 && this.player.currentScene === "ntu_campus") {
          this.triggerSecretAbduction();
        }
      }
    }

    // 追捕者移動與逮捕判定
    if (this.player.wantedLevel >= 2 && this.player.currentScene === "ntu_campus" && this.mode === "general") {
      this._updatePursuers(dtSec);
    }
  }

  _updatePursuers(dtSec) {
    if (this.player.currentGameDateTime - this.world.wantedState.lastCatchGameTime < 1) return;
    for (const p of this.world.wantedPursuers) {
      if (!p.alive || p.mapId !== "ntu_campus") continue;
      const dx = this.player.positionX - p.x;
      const dy = this.player.positionY - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 28 && d < 650) {
        p.x += (dx / d) * p.speed * dtSec;
        p.y += (dy / d) * p.speed * dtSec;
      }
      if (d <= 32) {
        this.world.wantedState.lastCatchGameTime = this.player.currentGameDateTime;
        this._handlePursuerCatch(p);
        break;
      }
    }
  }

  _handlePursuerCatch(pursuer) {
    const level = this.player.wantedLevel;
    if (level === 2) {
      const fine = 1000;
      const paid = Math.min(this.player.money, fine);
      this.player.money = Math.max(0, this.player.money - fine);
      this.clearWanted(`你被${pursuer.name}攔下處理！依規定罰款 ${fine} 元（實際扣除 ${paid} 元），通緝已解除。`);
      this.autoSave();
    } else if (level === 3) {
      const fine = 2000;
      const paid = Math.min(this.player.money, fine);
      this.player.money = Math.max(0, this.player.money - fine);
      this.clearWanted(`你被${pursuer.name}逮捕！罰款 ${fine} 元（實際扣除 ${paid} 元），通緝已解除。`);
      this.autoSave();
    } else if (level >= 4) {
      // 4星或5星：進入戰鬥，不無條件死亡
      this.addLog(`🚨 ${pursuer.name}逼近並對你展開武力壓制！準備迎戰或嘗試逃脫！`, "warning");
      this.emit("start_pursuer_combat", pursuer);
    }
  }

  movePlayer(dirX, dirY, dtSec) {
    if (!this.player || (this.mode !== "general" && this.mode !== "secret_cell") || this.uiPaused || this.gameEndedState) return;
    if (dirX === 0 && dirY === 0) return;

    const len = Math.hypot(dirX, dirY);
    const nx = dirX / len;
    const ny = dirY / len;

    if (Math.abs(nx) >= Math.abs(ny)) {
      this.player.facing = nx > 0 ? "right" : "left";
    } else {
      this.player.facing = ny > 0 ? "down" : "up";
    }

    const mountedVehicle = this.getMountedVehicle();
    let speed = 220;
    let staminaFactor = 1.0;

    if (mountedVehicle) {
      if (mountedVehicle.type === "bicycle") {
        speed = 380;
        staminaFactor = 0.25;
      } else if (mountedVehicle.type === "car") {
        speed = 540;
        staminaFactor = 0;
      }
    }

    if (this.player.stamina <= 0 && (!mountedVehicle || mountedVehicle.type !== "car")) {
      speed *= 0.45;
    }

    const mapDef = MAPS[this.player.currentScene];
    if (!mapDef) return;

    const stepX = nx * speed * dtSec;
    const stepY = ny * speed * dtSec;
    const isVeh = Boolean(mountedVehicle);
    const radius = mapDef.isOutdoor ? (isVeh ? 7 : 5) : 11;

    let moved = false;
    const nextX = this.player.positionX + stepX;
    if (!this._collidesWithMap(mapDef, nextX, this.player.positionY, radius, isVeh)) {
      this.player.positionX = nextX;
      moved = true;
    } else if (this._hitsMapEdge(mapDef, nextX, this.player.positionY, radius)) {
      this._notifyBoundary();
    }

    const nextY = this.player.positionY + stepY;
    if (!this._collidesWithMap(mapDef, this.player.positionX, nextY, radius, isVeh)) {
      this.player.positionY = nextY;
      moved = true;
    } else if (this._hitsMapEdge(mapDef, this.player.positionX, nextY, radius)) {
      this._notifyBoundary();
    }

    if (moved) {
      if (mountedVehicle) {
        mountedVehicle.x = this.player.positionX;
        mountedVehicle.y = this.player.positionY;
      }
      if (staminaFactor > 0 && this.player.stamina > 0) {
        this._staminaMoveAccum += dtSec * 0.22 * staminaFactor;
        if (this._staminaMoveAccum >= 1) {
          const drain = Math.floor(this._staminaMoveAccum);
          this._staminaMoveAccum -= drain;
          this.player.stamina = Math.max(0, this.player.stamina - drain);
        }
      }
      this._stepSfxAccum += dtSec;
      if (this._stepSfxAccum >= (mountedVehicle ? 0.22 : 0.34)) {
        this._stepSfxAccum = 0;
        audioService.playSfx("step");
      }
      // 更新地區名稱
      this._updateReadableLocation(mapDef);
      this.emit("move");
    }
  }

  _hitsMapEdge(mapDef, x, y, r) {
    return x - r < 8 || y - r < 8 || x + r > mapDef.width - 8 || y + r > mapDef.height - 8;
  }

  _notifyBoundary() {
    const now = Date.now();
    if (now - this._lastBoundaryMsgTime < 2500) return;
    this._lastBoundaryMsgTime = now;
    if (this.player.currentScene === "ntu_campus") {
      this.addLog("🚧 前方是台大校園邊界圍牆與羅斯福路車流，本次冒險範圍僅限台大校園內。", "system");
    }
  }

  _collidesWithMap(mapDef, x, y, r, isVehicle = false) {
    if (x - r < 8 || y - r < 8 || x + r > mapDef.width - 8 || y + r > mapDef.height - 8) {
      return true;
    }
    if (isVehicle && mapDef.useRealNtuRoads && !isOnRoad(x, y)) {
      return true;
    }
    const allRects = [
      ...(mapDef.buildings || []),
      ...(mapDef.waterBodies || []),
      ...(mapDef.obstacles || []),
    ];
    for (const box of allRects) {
      if (rectContains(box, x, y, r - 2)) {
        return true;
      }
    }
    if (mapDef.useOsmBuildings) {
      for (const b of NTU_BUILDINGS) {
        const [minX, minY, maxX, maxY] = b.bbox;
        if (x + r < minX || x - r > maxX || y + r < minY || y - r > maxY) continue;
        if (
          pointInPolygon(x, y, b.pts) ||
          pointInPolygon(x + r, y, b.pts) ||
          pointInPolygon(x - r, y, b.pts) ||
          pointInPolygon(x, y + r, b.pts) ||
          pointInPolygon(x, y - r, b.pts)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  _updateReadableLocation(mapDef) {
    if (!mapDef.isOutdoor) {
      this.player.currentLocation = mapDef.name;
      return;
    }
    let closest = LANDMARKS[0];
    let bestD = Infinity;
    for (const lm of LANDMARKS) {
      const d = dist(this.player.positionX, this.player.positionY, lm.x, lm.y);
      if (d < bestD) {
        bestD = d;
        closest = lm;
      }
    }
    this.player.currentLocation = bestD < 260 ? `${closest.name}附近` : "台大校園道路";
  }

  // === 載具系統（R 上車 / F 下車 / E 偷竊開鎖） ===
  getMountedVehicle() {
    if (!this.player?.mountedVehicleId) return null;
    return this.world.vehicles.find((v) => v.vehicleId === this.player.mountedVehicleId) || null;
  }

  mountNearbyVehicle() {
    if (this.mode !== "general") return { ok: false, message: "互動或戰鬥中無法上車。" };
    if (this.player.mountedVehicleId) return { ok: false, message: "你已經在載具上了（按「下車」即可離開載具）。" };
    if (this.player.currentScene !== "ntu_campus") {
      return { ok: false, message: "室內空間無法騎乘或駕駛載具。" };
    }
    const nearby = this.getNearbyVehicles(250).filter((v) => v.owned);
    if (nearby.length === 0) {
      const unowned = this.getNearbyVehicles(250);
      if (unowned.length > 0) {
        return { ok: false, message: `「${unowned[0].name}」尚未成為你的載具！請先按 E 進行解鎖／取得互動。` };
      }
      return { ok: false, message: "附近沒有你擁有的載具。" };
    }
    const v = nearby[0];
    this.player.mountedVehicleId = v.vehicleId;
    this.player.positionX = v.x;
    this.player.positionY = v.y;
    audioService.playSfx("door");
    this.addLog(`🚲 你乘上了「${v.name}」，移動速度大幅提升！按 F 可下車。`, "system");
    this.emit("update");
    return { ok: true };
  }

  dismountVehicle() {
    if (!this.player.mountedVehicleId) return { ok: false, message: "你目前沒有搭乘載具。" };
    const v = this.getMountedVehicle();
    const mapDef = MAPS[this.player.currentScene];
    const offsets = [
      [28, 0], [-28, 0], [0, 28], [0, -28], [38, 22], [-38, -22],
    ];
    let dropX = this.player.positionX;
    let dropY = this.player.positionY;
    for (const [ox, oy] of offsets) {
      const tx = this.player.positionX + ox;
      const ty = this.player.positionY + oy;
      if (!this._collidesWithMap(mapDef, tx, ty, 13)) {
        dropX = tx;
        dropY = ty;
        break;
      }
    }
    if (v) {
      v.x = this.player.positionX;
      v.y = this.player.positionY;
    }
    this.player.positionX = dropX;
    this.player.positionY = dropY;
    this.player.mountedVehicleId = null;
    audioService.playSfx("door");
    this.addLog(`你下了「${v?.name || "載具"}」，載具位置已標記於地圖上。`, "system");
    this.emit("update");
    this.autoSave();
    return { ok: true };
  }

  attemptAcquireVehicle(vehicleId) {
    const v = this.world.vehicles.find((item) => item.vehicleId === vehicleId);
    if (!v) return { ok: false, message: "找不到該載具。" };
    if (v.owned) return { ok: true, message: `你已擁有「${v.name}」，按 R 即可上車！` };

    if (v.type === "bicycle") {
      if (!v.locked) {
        v.owned = true;
        if (!this.player.ownedVehicles.includes(v.vehicleId)) {
          this.player.ownedVehicles.push(v.vehicleId);
        }
        this.setWantedLevel(1, "你偷走了一台未上鎖的腳踏車！");
        this.advanceGameTime(2);
        this.addLog(`🚲 你順手牽走了「${v.name}」！現在可按 R 騎乘，但要注意一星通緝！`, "warning");
        this.autoSave();
        return { ok: true, message: "成功取得腳踏車！" };
      }

      // 上鎖腳踏車：需要迴紋針且智商 > 85
      if (!this.hasItem("paperclip", 1)) {
        return { ok: false, message: "這台腳踏車已經上鎖，需要「迴紋針」才有機會開鎖。" };
      }
      const iq = this.getEffectiveIntelligence();
      if (iq <= 85) {
        return { ok: false, message: `你的有效智商目前為 ${iq}，必須大於 85 才能利用迴紋針破解此鎖頭！` };
      }
      this.advanceGameTime(3);
      const chance = Math.min(0.92, 0.45 + (iq - 85) * 0.03);
      if (Math.random() <= chance) {
        v.locked = false;
        v.owned = true;
        this.player.ownedVehicles.push(v.vehicleId);
        this.setWantedLevel(1, "你用迴紋針撬開並偷走了一台腳踏車！");
        this.addLog(`🔓 憑藉 ${iq} 的高智商與迴紋針，你成功解鎖並取得了「${v.name}」！`, "warning");
        this.autoSave();
        return { ok: true, message: "開鎖成功！" };
      } else {
        this.removeItem("paperclip", 1);
        this.addLog(`📎 迴紋針折斷了！開鎖失敗（本次成功率 ${Math.round(chance * 100)}%）。`, "warning");
        this.autoSave();
        return { ok: false, message: "開鎖失敗，迴紋針折斷了。" };
      }
    }

    if (v.type === "car") {
      // 檢查是否持有石頭或鈍器/槍械
      const eq = this.player.equippedWeapon ? ITEMS[this.player.equippedWeapon] : null;
      const hasToolInBag = this.hasItem("stone", 1) || this.hasItem("wrench_3d", 1) || this.hasItem("broomstick", 1) || this.hasItem("plasma_cutter", 1) || this.hasItem("precision_railgun", 1);
      const canBreak = eq?.weaponStats?.canBreakCarWindow || hasToolInBag;
      if (!canBreak) {
        return { ok: false, message: "汽車車門全部上鎖！你需要持有「石頭」或其他鈍器／槍械才能破窗。" };
      }
      this.advanceGameTime(4);
      const iq = this.getEffectiveIntelligence();
      const hotwireChance = Math.min(0.9, 0.48 + Math.max(0, iq - 50) * 0.008);
      if (Math.random() <= hotwireChance) {
        v.locked = false;
        v.owned = true;
        this.player.ownedVehicles.push(v.vehicleId);
        this.setWantedLevel(2, "你擊破車窗並強行發動偷走了一輛汽車！");
        this.addLog(`🚗 砰！你敲碎車窗並短接點火線成功發動「${v.name}」！汽車移動不消耗體力，但已觸發二星通緝！`, "warning");
        this.autoSave();
        return { ok: true, message: "成功破窗發動車輛！" };
      } else {
        this.setWantedLevel(1, "你試圖砸車窗偷車觸發了警報器！");
        this.addLog("🚨 警報大作！點火接線失敗，車輛暫時防盜鎖死，你最好先避避風頭。", "warning");
        this.autoSave();
        return { ok: false, message: "破窗發動失敗，警報響起！" };
      }
    }
    return { ok: false, message: "未知載具類型。" };
  }

  // === 門禁與場景切換 ===
  canEnterDoor(door) {
    if (!door.accessRule) return { allowed: true };

    switch (door.accessRule) {
      case "building_ag_machinery":
        return checkBuildingEntranceRule("ag_machinery", this);
      case "building_zhiwu":
        return checkBuildingEntranceRule("zhiwu", this);
      case "building_bime_building":
        return checkBuildingEntranceRule("bime_building", this);
      case "library": {
        if (this.hasItem("bime_student_id", 1)) {
          return { allowed: true, reason: "使用生機學生證刷卡進入總圖。" };
        }
        const iq = this.getEffectiveIntelligence();
        if (iq >= 80) {
          return {
            allowed: true,
            reason: `你沒有學生證，但憑藉 ${iq} 的智商精準抓準時機尾隨前方的學生混進總圖書館！`,
          };
        }
        return {
          allowed: false,
          reason: `總圖書館需要「生機學生證」刷卡進入；若無學生證，至少需要 80 智商才能嘗試尾隨進入（目前有效智商 ${iq}）。`,
        };
      }
      case "csie_id":
        if (this.hasItem("csie_student_id", 1)) {
          return { allowed: true, reason: "感應「資工系學生證」成功進入資工系館。" };
        }
        return { allowed: false, reason: "資工系館門禁森嚴！生機學生證無法刷開，必須取得「資工系學生證」。" };
      case "ee_id":
        if (this.hasItem("ee_student_id", 1)) {
          return { allowed: true, reason: "感應「電機系學生證」成功進入電機系館。" };
        }
        return { allowed: false, reason: "電機系館設有系所專屬門禁！必須持有「電機系學生證」才能進入。" };
      case "zhiwu_200":
        if (this.world.unlockedDoors.includes("zhiwu_200") || this.player.achievements.some((a) => a.id === "ach_club_member")) {
          return { allowed: true };
        }
        return { allowed: false, reason: "200 教室（系學會辦公室）已上鎖。需完成廖浩宇的「成為系學會」支線並取得「系學會成員」成就才可進入。" };
      case "zhiwu_201":
        if (this.world.unlockedDoors.includes("zhiwu_201")) {
          return { allowed: true };
        }
        return { allowed: false, reason: "201 教室（原創工作室）門禁未解鎖。需向李晉支付 1000 元請他吃饗食天堂以解鎖門禁。" };
      case "bime_labs":
        if (this.world.mainQuestProgress.stage >= 1 || this.world.unlockedDoors.includes("bime_labs")) {
          return { allowed: true };
        }
        return { allowed: false, reason: "生機館 2F–5F 實驗室門禁管制中！請先前往農機館 3F 向系主任報到並啟動調查委託。" };
      case "final_boss":
        if (this.world.mainQuestProgress.stage >= 3) {
          return { allowed: true };
        }
        return { allowed: false, reason: "頂樓異象決戰場尚未開放。須集齊四大領域核心並回報系主任開啟最終決戰！" };
      case "secret_escaped":
        if (this.world.secretRoute.escaped) {
          return { allowed: true };
        }
        return { allowed: false, reason: "通往外部的逃生門禁處於封鎖狀態！你必須先打破或說服黑衣人、完成逃脫流程。" };
      default:
        return { allowed: true };
    }
  }

  enterDoor(door) {
    if (this.player.mountedVehicleId) {
      return { ok: false, message: "請先按 F 下車再進入建築物或樓梯。" };
    }
    const check = this.canEnterDoor(door);
    if (!check.allowed) {
      audioService.playSfx("error");
      this.addLog(`🔒 ${check.reason}`, "warning");
      return { ok: false, message: check.reason };
    }
    const targetMap = MAPS[door.targetMap];
    if (!targetMap) return { ok: false, message: "目標場景不存在。" };

    this.player.currentScene = door.targetMap;
    this.world.currentMap = door.targetMap;
    this.player.positionX = door.targetX;
    this.player.positionY = door.targetY;
    this._updateReadableLocation(targetMap);

    // 若是從秘密基地逃出回到校園
    if (door.id === "secret_exit_ladder" && this.world.secretRoute.active) {
      this.world.secretRoute.active = false;
      this.mode = "general";
      this.addLog(
        "🕳️ 你推開沉重的鐵製水溝蓋爬出地面——驚訝地發現自己竟然在「台大總圖書館」旁草皮！地下基地就藏在總圖正下方！快去找總圖旁的「???」聊聊這件事！",
        "reward"
      );
      this.recordFact("成功逃出總圖地下的秘密組織基地，從總圖旁水溝蓋回到校園。");
    }

    audioService.playSfx("door");
    audioService.setBgmTheme(targetMap.isOutdoor ? "outdoor" : "indoor");
    if (check.reason) this.addLog(`🚪 ${check.reason}`, "system");
    this.addLog(`📍 進入【${targetMap.name}】`, "system");
    this.emit("scene_change", targetMap);
    this.autoSave();
    return { ok: true };
  }

  // === 鄰近查詢（給引擎與渲染/UI使用） ===
  getCurrentMap() {
    return MAPS[this.player.currentScene];
  }

  _isNpcVisible(n) {
    if (!n.alive) return false;
    if (n.bossTag === "yeeha_bug_1" || n.bossTag === "yeeha_bug_2" || n.bossTag === "yeeha_bug_3") {
      const sy = this.world?.sideQuestProgress?.side_yeeha;
      if (!sy) return false;
      if (n.bossTag === "yeeha_bug_1") return sy.stage === 1 && !sy.bugsDefeated.includes("yeeha_bug_1");
      if (n.bossTag === "yeeha_bug_2") return sy.stage === 2 && !sy.bugsDefeated.includes("yeeha_bug_2");
      if (n.bossTag === "yeeha_bug_3") return sy.stage === 3 && !sy.bugsDefeated.includes("yeeha_bug_3");
    }
    return true;
  }

  getNpcsInCurrentScene() {
    return this.npcs.filter((n) => n.location === this.player.currentScene && this._isNpcVisible(n));
  }

  getNearbyNpcs(maxDist = 250) {
    const mapDef = this.getCurrentMap();
    return this.npcs.filter(
      (n) =>
        n.location === this.player.currentScene &&
        this._isNpcVisible(n) &&
        (!mapDef?.isOutdoor || dist(n.x, n.y, this.player.positionX, this.player.positionY) <= maxDist)
    );
  }

  getNearbyDoors(maxDist = 220) {
    const mapDef = this.getCurrentMap();
    if (!mapDef?.doors) return [];
    return mapDef.doors.filter(
      (d) => !mapDef.isOutdoor || dist(d.x, d.y, this.player.positionX, this.player.positionY) <= maxDist
    );
  }

  getVisibleInteractables() {
    const mapDef = this.getCurrentMap();
    if (!mapDef?.interactables) return [];
    return mapDef.interactables.filter((obj) => {
      if (this.world.collectedObjects.includes(obj.id)) return false;
      if (obj.requiresSideQuest) {
        const st = this.world.sideQuestProgress[obj.requiresSideQuest.questId]?.stage || 0;
        if (st < obj.requiresSideQuest.minStage) return false;
      }
      return true;
    });
  }

  getNearbyWorldObjects() {
    return getObjectsInLocation(this.world, this.player.currentScene);
  }

  getNearbyInteractables(maxDist = 250) {
    const mapDef = this.getCurrentMap();
    return this.getVisibleInteractables().filter(
      (obj) => !mapDef?.isOutdoor || dist(obj.x, obj.y, this.player.positionX, this.player.positionY) <= maxDist
    );
  }

  getNearbyVehicles(maxDist = 250) {
    return this.world.vehicles.filter(
      (v) =>
        v.mapId === this.player.currentScene &&
        v.vehicleId !== this.player.mountedVehicleId &&
        dist(v.x, v.y, this.player.positionX, this.player.positionY) <= maxDist
    );
  }

  // === 全文字移動系統（必須按移動鈕才可移動，依真實台大路徑距離計算體力與時間） ===
  planTravel(dest) {
    if (!dest) return { ok: false, message: "找不到指定的目的地。" };
    if (this.mode === "combat") return { ok: false, message: "戰鬥中無法移動！" };
    if (this.world.secretRoute?.active && !this.world.secretRoute?.escaped) {
      return { ok: false, message: "你被電子腳銬鎖在地下牢房內，無法移動到其他地點！請先想辦法脫逃。" };
    }

    // 檢查所有門禁
    for (const doorId of dest.doorChain || []) {
      const door = findDoorById(doorId);
      if (door) {
        const check = this.canEnterDoor(door);
        if (!check.allowed) {
          return { ok: false, message: check.reason };
        }
      }
    }

    const [startX, startY] = getOutdoorAnchorForScene(this.player.currentScene, this.player.positionX, this.player.positionY);
    const [endX, endY] = dest.outdoorPos || [dest.x, dest.y];
    const { pathPoints, distanceMeters } = computeRoadPath(startX, startY, endX, endY);

    const floorSteps = (dest.doorChain?.length || 0) * 15;
    const totalMeters = distanceMeters + floorSteps;

    const mounted = this.getMountedVehicle();
    let staminaCost = Math.max(1, Math.round(totalMeters * 0.025));
    let timeCost = Math.max(1, Math.round(totalMeters / 75));
    let vehicleLabel = "步行";

    if (mounted) {
      if (mounted.type === "bicycle") {
        staminaCost = Math.max(0, Math.round(totalMeters * 0.025 * 0.25));
        timeCost = Math.max(1, Math.round(totalMeters / 200));
        vehicleLabel = `騎乘「${mounted.name}」(體力消耗 0.25x)`;
      } else if (mounted.type === "car") {
        staminaCost = 0;
        timeCost = Math.max(1, Math.round(totalMeters / 400));
        vehicleLabel = `駕駛「${mounted.name}」(不消耗體力)`;
      }
    }

    let slowWalk = false;
    if (this.player.stamina < staminaCost) {
      slowWalk = true;
      staminaCost = Math.round(this.player.stamina);
      timeCost = timeCost * 2;
    }

    return {
      ok: true,
      dest,
      startOutdoor: [startX, startY],
      endOutdoor: [endX, endY],
      pathPoints,
      distanceMeters: totalMeters,
      staminaCost,
      timeCost,
      vehicleLabel,
      slowWalk,
    };
  }

  executeTravel(plan) {
    if (!plan || !plan.ok || !plan.dest) return { ok: false };
    const dest = plan.dest;
    const targetMap = MAPS[dest.scene];
    if (!targetMap) return { ok: false, message: "目標場景不存在。" };

    // 若目的地為室內而玩家正騎乘/駕駛載具，將載具停放在建築門口
    const mounted = this.getMountedVehicle();
    if (mounted && dest.scene !== "ntu_campus") {
      mounted.x = plan.endOutdoor[0];
      mounted.y = plan.endOutdoor[1];
      this.player.mountedVehicleId = null;
      this.addLog(`🅿️ 你將「${mounted.name}」停放在建築物入口旁。`, "system");
    } else if (mounted && dest.scene === "ntu_campus") {
      mounted.x = dest.x;
      mounted.y = dest.y;
    }

    this.player.stamina = Math.max(0, this.player.stamina - plan.staminaCost);
    this.player.currentScene = dest.scene;
    this.world.currentMap = dest.scene;
    this.player.positionX = dest.x;
    this.player.positionY = dest.y;
    this.player.currentLocation = dest.scene === "ntu_campus" ? dest.name : targetMap.name;
    this.mode = "general";
    this.activeNpcId = null;
    this.activeObjectId = null;

    this.advanceGameTime(plan.timeCost);
    audioService.playSfx("door");
    audioService.setBgmTheme(targetMap.isOutdoor ? "outdoor" : "indoor");

    // 秘密基地逃出檢查
    if (this.world.secretRoute?.active && this.world.secretRoute?.escaped && dest.scene === "ntu_campus") {
      this.world.secretRoute.active = false;
    }

    this.addLog(
      `🚶 【移動完成】已透過${plan.vehicleLabel}抵達【${dest.name}】（距離約 ${plan.distanceMeters} 公尺，消耗體力 ${plan.staminaCost}，耗時 ${plan.timeCost} 分鐘${
        plan.slowWalk ? "，因體力不足緩慢前行" : ""
      }）。`,
      "system"
    );

    const nearbyNpcs = this.getNearbyNpcs();
    const nearbyObjs = this.getNearbyInteractables();
    if (nearbyNpcs.length > 0) {
      this.addLog(`🧑 此處人物：${nearbyNpcs.map((n) => `${n.name}（${n.title}）`).join("、")}`, "system");
    }
    if (nearbyObjs.length > 0) {
      this.addLog(`📦 可互動物件：${nearbyObjs.map((o) => `${o.icon || ""} ${o.name}`).join("、")}`, "system");
    }

    this.emit("scene_change", targetMap);
    this.autoSave();
    return { ok: true };
  }

  // === 建築服務互動（休息、讀書、健身、保健中心治療、商店、3D列印） ===
  restAtStudentSpace() {
    const now = this.player.currentGameDateTime;
    const cooldownLeft = 5 - (now - this.player.lastRestGameTime);
    if (cooldownLeft > 0) {
      return { ok: false, message: `剛休息過，還需等待 ${Math.ceil(cooldownLeft)} 分鐘遊戲時間才能再次休息回血。` };
    }
    const injured = this.hasNegativeEffect("injured");
    const healAmount = injured ? 7 : 15;
    this.player.health = Math.min(this.player.maxHealth, this.player.health + healAmount);
    this.player.stamina = this.player.maxStamina;
    this.player.lastRestGameTime = now;
    this.advanceGameTime(60);
    audioService.playSfx("heal");
    this.addLog(
      `🛋️ 你在學生空間小憩了 60 分鐘，體力恢復全滿！生命恢復 ${healAmount} 點${injured ? "（因「受傷」狀態回血效果減半）" : ""}。`,
      "reward"
    );
    this.autoSave();
    return { ok: true };
  }

  studyAtLibrary() {
    if (this.player.stamina < 15) {
      return { ok: false, message: "體力不足 15，腦袋昏沉無法專心讀書，請先補充體力或休息。" };
    }
    const gain = 5 + Math.floor(Math.random() * 11); // 5 to 15
    this.player.stamina = Math.max(0, this.player.stamina - 15);
    this.player.intelligence += gain;
    this.advanceGameTime(30);
    audioService.playSfx("heal");
    this.addLog(`📚 你在總圖埋頭苦讀 30 分鐘，感覺思緒清晰許多！智商永久提升 +${gain}（目前 ${this.player.intelligence}）。`, "reward");
    this.recordFact(`在台大總圖書館讀書，智商提升了 ${gain} 點。`);
    this.autoSave();
    return { ok: true, gain };
  }

  trainAtGym() {
    const hasId = this.hasItem("bime_student_id", 1);
    const fee = hasId ? 50 : 200;
    if (this.player.money < fee) {
      return { ok: false, message: `健身房費用為 ${fee} 元（${hasId ? "已享學生證優惠" : "無學生證價"}），你的金錢不足！` };
    }
    if (this.player.stamina < 30) {
      return { ok: false, message: "體力低於 30，無法進行高強度重訓！請先吃東西或休息恢復體力。" };
    }
    this.player.money -= fee;
    this.player.stamina = Math.max(0, this.player.stamina - 30);
    const strGain = 3 + Math.floor(Math.random() * 4);
    const stamGain = 3 + Math.floor(Math.random() * 4);
    this.player.strength += strGain;
    this.player.maxStamina += stamGain;

    // 更新 Mike 支線訓練紀錄
    const mikeProg = this.world.sideQuestProgress.side_mike;
    const timeSinceLast = this.player.currentGameDateTime - (mikeProg.lastTrainTime || -999);
    if (timeSinceLast >= 30) {
      mikeProg.trainingCount = (mikeProg.trainingCount || 0) + 1;
      mikeProg.lastTrainTime = this.player.currentGameDateTime;
    }

    this.advanceGameTime(60);
    audioService.playSfx("heal");
    this.addLog(
      `🏋️ 支付 ${fee} 元在健身房揮汗訓練 60 分鐘！力量 +${strGain}（目前 ${this.player.strength}），體力上限 +${stamGain}（目前 ${this.player.maxStamina}）。`,
      "reward"
    );
    this.recordFact(`在綜合體育館健身，力量 +${strGain}、體力上限 +${stamGain}。`);
    this.autoSave();
    return { ok: true, fee, strGain, stamGain };
  }

  getClinicHealQuote() {
    const missingHp = Math.max(0, this.player.maxHealth - this.player.health);
    const injured = this.hasNegativeEffect("injured");
    if (missingHp === 0 && !injured) {
      return { needed: false, cost: 0, tierLabel: "健康良好" };
    }
    let baseCost = 80;
    let tierLabel = "輕微外傷";
    if (missingHp > 50 || injured) {
      baseCost = 240;
      tierLabel = "中重度傷勢";
    } else if (missingHp > 20) {
      baseCost = 140;
      tierLabel = "一般外傷";
    }
    const hasId = this.hasItem("bime_student_id", 1);
    const finalCost = hasId ? baseCost : baseCost * 2;
    return { needed: true, cost: finalCost, baseCost, hasId, tierLabel };
  }

  healAtClinic() {
    const quote = this.getClinicHealQuote();
    if (!quote.needed) {
      return { ok: false, message: "護理師檢查後表示你非常健康，不需要治療。" };
    }
    if (this.player.money < quote.cost) {
      return { ok: false, message: `治療費用為 ${quote.cost} 元（${quote.tierLabel}${quote.hasId ? "，生機學生證優惠" : "，無學生證兩倍"}），金錢不足！` };
    }
    this.player.money -= quote.cost;
    this.player.health = this.player.maxHealth;
    this.removeNegativeEffect("injured");
    this.removeNegativeEffect("bleeding");
    this.advanceGameTime(15);
    audioService.playSfx("heal");
    this.addLog(`🩺 保健中心治療完成（花費 ${quote.cost} 元）！生命已完全恢復，並解除「受傷」狀態。`, "reward");
    this.autoSave();
    return { ok: true, cost: quote.cost };
  }

  buyShopItem(shopId, itemId) {
    if (this.player.wantedLevel >= 2) {
      return { ok: false, message: "⚠️ 你目前處於二星以上通緝狀態，校內店家拒絕與你交易！" };
    }
    const shop = SHOPS[shopId];
    if (!shop) return { ok: false, message: "找不到該商店。" };
    if (shop.requiresQuestCompleted && !this.player.completedQuestIds.includes(shop.requiresQuestCompleted)) {
      return { ok: false, message: "尚未解鎖此商店權限，請先完成相關 NPC 支線！" };
    }
    const listing = shop.items.find((i) => i.itemId === itemId);
    const itemDef = ITEMS[itemId];
    if (!listing || !itemDef) return { ok: false, message: "商店未販售此商品。" };
    if (this.player.money < listing.price) {
      return { ok: false, message: `購買「${itemDef.name}」需要 ${listing.price} 元，你的金錢不足。` };
    }
    this.player.money -= listing.price;
    this.addItem(itemId, 1);
    this.advanceGameTime(2);
    this.addLog(`🛒 花費 ${listing.price} 元購買了「${itemDef.name}」x1。`, "reward");
    this.autoSave();
    return { ok: true };
  }

  craftWeapon(recipeId, mode = "auto") {
    const recipe = CRAFT_RECIPES.find((r) => r.recipeId === recipeId);
    if (!recipe) return { ok: false, message: "無效的武器製作配方。" };
    if (!this.world.unlockedDoors.includes("zhiwu_201")) {
      return { ok: false, message: "需先解鎖知武館 201 原創工作室門禁。" };
    }
    if (this.world.sideQuestProgress.side_lijin.stage < 3) {
      return { ok: false, message: "請先完成李晉「軍火之王」第二階段工作室教學任務。" };
    }

    const iq = this.getEffectiveIntelligence();
    const isSelf = mode === "self" || (mode === "auto" && iq >= recipe.requiredSelfIQ);
    if (isSelf && iq < recipe.requiredSelfIQ) {
      return { ok: false, message: `自行操作 3D 列印製作武器需要智商至少 ${recipe.requiredSelfIQ}（目前 ${iq}），你可以改選「付費請李晉代製」。` };
    }

    const costMoney = isSelf ? recipe.selfCostMoney : recipe.commissionCostMoney;
    if (this.player.money < costMoney) {
      return { ok: false, message: `製作費用不足（需 ${costMoney} 元）。` };
    }
    for (const mat of recipe.materials) {
      if (!this.hasItem(mat.itemId, mat.qty)) {
        return { ok: false, message: `缺少材料：${ITEMS[mat.itemId]?.name} x${mat.qty}` };
      }
    }

    // 全部驗證通過，交易式扣除並產出
    this.player.money -= costMoney;
    for (const mat of recipe.materials) {
      this.removeItem(mat.itemId, mat.qty);
    }
    this.addItem(recipe.resultItemId, 1);
    this.advanceGameTime(recipe.timeCost);
    audioService.playSfx("pickup");
    this.addLog(
      `🖨️ ${isSelf ? "你親自操作 3D 列印機" : "你委託李晉代為加工"}，花費 ${costMoney} 元完成製造【${recipe.name}】！`,
      "reward"
    );
    this.recordFact(`於原創工作室製成了武器「${recipe.name}」。`);
    this.autoSave();
    return { ok: true };
  }

  // === 隱藏綁架劇情（全能力 > 90） ===
  triggerSecretAbduction() {
    const sr = this.world.secretRoute;
    if (!sr || sr.triggered) return;
    sr.triggered = true;
    sr.active = true;
    sr.stage = 1;
    sr.confiscatedMoney = this.player.money;
    sr.confiscatedInventory = structuredClone(this.player.inventory);

    // 沒收所有金錢與物品，保留永久能力與記憶
    this.player.money = 0;
    this.player.inventory = [];
    this.player.equippedWeapon = null;
    this.player.mountedVehicleId = null;

    this.player.currentScene = "secret_base";
    this.world.currentMap = "secret_base";
    this.player.currentLocation = "未知地下收容室";
    this.player.positionX = 180;
    this.player.positionY = 235;
    this.mode = "secret_cell";

    audioService.setBgmTheme("indoor");
    audioService.playSfx("wanted");
    this.recordFact("因創角五項能力全超過 90，遭神秘組織黑衣人迷暈綁架至地下秘密基地。");
    this.addLog(
      "🕶️ 【異常關注事件觸發】\n夜色般的黑影突然從四周包圍了你——幾名身穿黑西裝的男子以高濃度麻醉氣體將你迷暈！\n\n當你醒來時，發現自己被電子腳銬鎖在一間冰冷的地下牢房床腳，四周只有一張空桌子與牆角閃爍紅光的監視器。你身上的現金與所有背包物品全都消失了……",
      "warning"
    );
    this.emit("scene_change", MAPS.secret_base);
    this.autoSave();
  }

  resolveSecretChoiceCooperate() {
    this.world.secretRoute.stage = 4;
    this.world.secretRoute.active = false;
    this.gameEndedState = "bad_ending";
    audioService.playSfx("death");
    this.recordFact("選擇與神秘組織合作，最終在實驗室遭到麻醉並被組織老大奪取意識（Bad Ending）。");
    this.addLog(
      "💉 【秘密組織真相・Bad Ending】\n你答應配合「拯救地球」的計畫。黑衣人將你帶往深處的透明實驗艙，反覆灌輸你對抗外星危機的使命。當麻醉氣體注入艙內、你的意識逐漸沉入黑暗時，組織老大冷笑著走近控制台：\n「完美的五維滿級載體……外星人還沒來，這具身體就先由我永生接管了。」\n你的意識徹底消散於黑暗之中……",
      "error"
    );
    this.emit("bad_ending");
  }

  advanceSecretEscape(delta = 1, narrativeMsg = "") {
    const sr = this.world.secretRoute;
    if (!sr.active) return;
    sr.resistProgress = Math.min(3, (sr.resistProgress || 0) + delta);
    if (narrativeMsg) this.addLog(narrativeMsg, "system");
    if (sr.resistProgress >= 3 && !sr.escaped) {
      sr.escaped = true;
      this.mode = "general";
      this.addLog(
        "🔓 喀嚓！你成功解開電子腳銬並突破牢房監視死角！南側的地下逃生梯門禁已經解除，快移動到下方出口離開這裡！（按 E 攀爬逃生梯）",
        "reward"
      );
    }
    this.emit("update");
    this.autoSave();
  }

  // === 成就解鎖 ===
  unlockAchievement(achId) {
    if (!ACHIEVEMENT_MAP[achId]) return false;
    if (this.player.achievements.some((a) => a.id === achId)) return false;
    const def = ACHIEVEMENT_MAP[achId];
    this.player.achievements.push({
      id: achId,
      unlockedAt: new Date().toLocaleString("zh-TW"),
      gameTimeText: formatGameDateTime(this.player.currentGameDateTime),
    });
    audioService.playSfx("achievement");
    this.addLog(`🏆 解鎖成就：【${def.name}】— ${def.description}`, "reward");
    this.recordFact(`解鎖成就「${def.name}」`);
    this.emit("achievement", def);
    this.autoSave();
    return true;
  }
}
