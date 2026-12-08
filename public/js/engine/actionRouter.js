/**
 * 互動與自然語言路由層（ActionRouter）
 * 連接「玩家按 E 互動 / 文字輸入 / NPC 對話與行動 / 教授問答 / 秘密基地逃脫」與程式規則驗證。
 */

import { ITEMS } from "../data/items.js";
import { MAPS } from "../data/maps.js";
import { PROFESSOR_QUIZ_BANK } from "../data/quests.js";
import { llmService } from "../services/llmService.js";
import { audioService } from "../services/audioService.js";
import { dist, getDayNumber } from "./gameEngine.js";
import { findObjectInLocation, getObjectsInLocation } from "./worldObjects.js";
import { addNpcMemory, retrieveRelevantMemories, updateNpcRelationship } from "./memoryEngine.js";

export class ActionRouter {
  constructor(engine, questEngine, combatEngine) {
    this.engine = engine;
    this.questEngine = questEngine;
    this.combatEngine = combatEngine;
    this.activeQuiz = null; // { profId, question, options, answerIndex, explanation }
  }

  // === 按 E 鍵就近互動 ===
  interactNearest() {
    if (this.engine.mode !== "general" && this.engine.mode !== "secret_cell") {
      return { ok: false, message: "請先結束目前的互動或戰鬥模式。" };
    }

    const px = this.engine.player.positionX;
    const py = this.engine.player.positionY;

    const candidates = [];

    for (const door of this.engine.getNearbyDoors(56)) {
      candidates.push({ kind: "door", dist: dist(px, py, door.x, door.y), data: door });
    }
    for (const npc of this.engine.getNearbyNpcs(70)) {
      candidates.push({ kind: "npc", dist: dist(px, py, npc.x, npc.y), data: npc });
    }
    for (const obj of this.engine.getNearbyInteractables(66)) {
      candidates.push({ kind: "object", dist: dist(px, py, obj.x, obj.y), data: obj });
    }
    for (const veh of this.engine.getNearbyVehicles(68)) {
      candidates.push({ kind: "vehicle", dist: dist(px, py, veh.x, veh.y), data: veh });
    }

    if (candidates.length === 0) {
      this.engine.addLog("附近沒有可互動的門、人物或物件。", "system");
      return { ok: false, message: "附近沒有可互動目標。" };
    }

    candidates.sort((a, b) => a.dist - b.dist);
    const chosen = candidates[0];

    if (chosen.kind === "door") {
      return this.engine.enterDoor(chosen.data);
    }

    if (chosen.kind === "npc") {
      const npc = chosen.data;
      if (npc.type === "boss") {
        // 進入物品/Boss遭遇確認或直接開戰
        return this.combatEngine.startCombatWithNpc(npc, `你逼近了「${npc.name}」，對方立刻進入戰鬥姿態！`);
      }
      return this.enterNpcMode(npc.npcId);
    }

    if (chosen.kind === "object") {
      return this.enterObjectMode(chosen.data);
    }

    if (chosen.kind === "vehicle") {
      return this.enterVehicleMode(chosen.data);
    }

    return { ok: false };
  }

  enterNpcMode(npcId) {
    const npc = this.engine.npcs.find((n) => n.npcId === npcId && n.alive);
    if (!npc) return { ok: false, message: "找不到該 NPC。" };

    this.engine.mode = this.engine.world.secretRoute?.active && !this.engine.world.secretRoute?.escaped ? "secret_cell" : "npc_talk";
    this.engine.activeNpcId = npc.npcId;
    this.engine.activeObjectId = null;
    this.activeQuiz = null;
    if (!npc.lastDialogue) {
      npc.lastDialogue = `* ${npc.name}（${npc.title}）正看著你。`;
    }
    audioService.playSfx("interact");

    this.engine.addLog(`💬 開始與【${npc.name}（${npc.title}）】互動。你可以輸入自然語言「說話」、切換「行動」，或點擊「離開」。`, "dialogue");
    this.engine.emit("update");
    return { ok: true, npc };
  }

  setNpcSubMode(subMode) {
    if (!this.engine.activeNpcId) return;
    if (subMode === "talk") this.engine.mode = "npc_talk";
    else if (subMode === "action") this.engine.mode = "npc_action";
    this.engine.emit("update");
  }

  enterObjectMode(obj) {
    this.engine.mode = "item";
    this.engine.activeObjectId = obj.id;
    this.engine.activeNpcId = null;
    this._activeVehicleId = null;
    audioService.playSfx("interact");
    this.engine.addLog(`🔍 查看物件：【${obj.name}】— ${obj.description}`, "system");
    this.engine.emit("update");
    return { ok: true, object: obj };
  }

  enterVehicleMode(veh) {
    this.engine.mode = "item";
    this.engine.activeObjectId = `vehicle:${veh.vehicleId}`;
    this.engine.activeNpcId = null;
    this._activeVehicleId = veh.vehicleId;
    audioService.playSfx("interact");
    this.engine.addLog(
      `🚲 查看載具：【${veh.name}】（${veh.owned ? "已擁有，按 R 上車" : veh.locked ? "已上鎖" : "未上鎖"}）`,
      "system"
    );
    this.engine.emit("update");
    return { ok: true, vehicle: veh };
  }

  leaveInteractionMode() {
    if (this.engine.mode === "combat") return;
    this.engine.mode = this.engine.world.secretRoute?.active && !this.engine.world.secretRoute?.escaped ? "secret_cell" : "general";
    this.engine.activeNpcId = null;
    this.engine.activeObjectId = null;
    this._activeVehicleId = null;
    this.activeQuiz = null;
    this.engine.emit("update");
  }

  // === 物件互動動作執行 ===
  performObjectAction(actionKey) {
    const objId = this.engine.activeObjectId;
    if (!objId) return { ok: false, message: "目前沒有選中的物件。" };

    if (objId.startsWith("vehicle:")) {
      const vehId = objId.slice("vehicle:".length);
      if (actionKey === "acquire_vehicle") {
        const res = this.engine.attemptAcquireVehicle(vehId);
        if (res.ok) this.leaveInteractionMode();
        return res;
      }
      if (actionKey === "mount_vehicle") {
        this.leaveInteractionMode();
        return this.engine.mountNearbyVehicle();
      }
      return { ok: false };
    }

    const obj = this.engine.getVisibleInteractables().find((o) => o.id === objId);
    if (!obj) {
      this.leaveInteractionMode();
      return { ok: false, message: "該物件已不存在。" };
    }

    if (actionKey === "pickup") {
      if (!obj.itemId) return { ok: false, message: "此物件無法拾取。" };
      this.engine.addItem(obj.itemId, obj.qty || 1);
      this.engine.world.collectedObjects.push(obj.id);
      this.engine.advanceGameTime(1);
      const itemName = obj.itemId === "four_leaf_clover" ? "四葉幸運草" : ITEMS[obj.itemId]?.name || obj.itemId;
      this.engine.addLog(`🎒 你拾取了「${itemName}」！`, "reward");
      this.leaveInteractionMode();
      this.engine.autoSave();
      return { ok: true };
    }

    if (actionKey === "rest") {
      return this.engine.restAtStudentSpace();
    }
    if (actionKey === "study") {
      return this.engine.studyAtLibrary();
    }
    if (actionKey === "gym") {
      return this.engine.trainAtGym();
    }
    if (actionKey === "clinic_heal") {
      return this.engine.healAtClinic();
    }
    if (actionKey === "open_shop") {
      this.engine.emit("open_shop_modal", obj.shopId);
      return { ok: true };
    }
    if (actionKey === "open_workbench") {
      this.engine.emit("open_workbench_modal");
      return { ok: true };
    }
    if (actionKey === "quest_interact") {
      const res = this.questEngine.handleMainDomainObject(obj.id);
      if (res.triggerCombatNpcId) {
        this.leaveInteractionMode();
        const boss = this.engine.npcs.find((n) => n.npcId === res.triggerCombatNpcId);
        if (boss) {
          this.combatEngine.startCombatWithNpc(boss, res.message);
        }
        return res;
      }
      if (!res.ok && res.message) {
        this.engine.addLog(`⚠️ ${res.message}`, "warning");
      }
      return res;
    }

    // 秘密牢房物件觀察（幫助逃脫進度）
    if (obj.type === "secret_obj") {
      const sr = this.engine.world.secretRoute;
      if (!sr.inspectedObjs) sr.inspectedObjs = [];
      if (!sr.inspectedObjs.includes(obj.id)) {
        sr.inspectedObjs.push(obj.id);
        this.engine.advanceGameTime(2);
        if (obj.id === "cell_shackle") {
          const iq = this.engine.getEffectiveIntelligence();
          const str = this.engine.getEffectiveStrength();
          if (iq >= 90 || str >= 90) {
            this.engine.advanceSecretEscape(
              1,
              "🔧 你仔細檢視電子腳銬接縫，利用極高的能力找出了卡榫結構弱點！（逃脫準備 +1）"
            );
          } else {
            this.engine.addLog("⛓️ 電子腳銬鎖得很緊，你需要找機會與黑衣人周旋或用巧勁突破。", "system");
          }
        } else if (obj.id === "cell_camera") {
          this.engine.advanceSecretEscape(
            1,
            "📹 你記下了紅外線監視器的擺動死角週期，大約每 12 秒會有一次 2 秒盲區！（逃脫準備 +1）"
          );
        } else {
          this.engine.addLog(`🔎 仔細檢查「${obj.name}」：${obj.description}`, "narrative");
        }
      } else {
        this.engine.addLog(`你已經檢查過「${obj.name}」了。`, "system");
      }
      return { ok: true };
    }

    return { ok: false };
  }

  // === 文字輸入分派 ===
  async submitPlayerText(rawText) {
    const text = (rawText || "").trim();
    if (!text) return { ok: false, message: "請輸入內容後再送出。" };

    const mode = this.engine.mode;
    if (mode === "combat") {
      return this.combatEngine.executePlayerMove(text);
    }
    if (mode === "npc_talk") {
      return this._handleNpcTalk(text);
    }
    if (mode === "npc_action") {
      return this._handleNpcAction(text);
    }
    if (mode === "secret_cell") {
      return this._handleSecretCellInput(text);
    }
    if (mode === "item") {
      return { ok: false, message: "物品互動模式下請使用右側物件操作按鈕，或先按「離開」。" };
    }
    return this._handleGeneralAction(text);
  }

  // === 通用自然語言行動（Universal Action Interpreter） ===
  async _handleGeneralAction(text) {
    if (!llmService.hasApiKey()) {
      return {
        ok: false,
        message: "一般自然語言行動需要 LLM 解析！請先點擊上方「設定」輸入你的 API Key。",
      };
    }

    const nearbyNpcs = this.engine.getNearbyNpcs().map((n) => ({
      npcId: n.npcId,
      name: n.name,
      title: n.title,
      type: n.type,
      currentActivity: n.currentActivity || "在附近活動",
    }));
    const staticObjs = this.engine.getNearbyInteractables().map((o) => ({
      id: o.id,
      name: o.name,
      type: o.type,
      kind: "scene_interactable",
    }));
    const worldObjs = getObjectsInLocation(this.engine.world, this.engine.player.currentScene).map((o) => ({
      id: o.id,
      name: o.name,
      type: o.type,
      state: o.state,
      isOpen: o.isOpen,
      durability: o.durability,
      writtenText: o.writtenText || undefined,
      affordances: o.affordances,
      kind: "world_object",
    }));
    const nearbyObjects = [...worldObjs, ...staticObjs];

    const nearbyVehicles = this.engine.getNearbyVehicles().map((v) => ({
      vehicleId: v.vehicleId,
      name: v.name,
      locked: v.locked,
      owned: v.owned,
    }));

    const inventorySummary = this.engine.player.inventory.map((i) => ({
      itemId: i.itemId,
      name: ITEMS[i.itemId]?.name || i.itemId,
      qty: i.qty,
    }));

    const eq = this.engine.player.equippedWeapon ? ITEMS[this.engine.player.equippedWeapon]?.name : null;
    const context = {
      locationName: this.engine.getCurrentMap()?.name || this.engine.player.currentLocation,
      mapId: this.engine.player.currentScene,
      gameTimeText: `${this.engine.player.currentGameDateTime} 分`,
      playerName: this.engine.player.name,
      grade: this.engine.player.grade,
      personality: this.engine.player.personality,
      health: Math.round(this.engine.player.health),
      maxHealth: this.engine.player.maxHealth,
      stamina: Math.round(this.engine.player.stamina),
      maxStamina: this.engine.player.maxStamina,
      strength: this.engine.getEffectiveStrength(),
      intelligence: this.engine.getEffectiveIntelligence(),
      wantedLevel: this.engine.player.wantedLevel,
      inventorySummary,
      equippedWeaponName: eq,
      nearbyNpcs,
      nearbyObjects,
      nearbyVehicles,
      inSecretCell: false,
    };

    const res = await llmService.interpretGeneralAction(context, text);
    if (!res.ok) {
      return { ok: false, message: res.message };
    }

    return this.executeActionPlan(res.data, text);
  }

  /**
   * 驗證並交易式執行 Action Plan（亦可供自動化測試直接驗證）
   */
  async executeActionPlan(plan, rawInput = "") {
    if (rawInput) this.engine.addLog(`> 你：${rawInput}`, "system");

    if (plan.requires_clarification && plan.clarification_question) {
      this.engine.addLog(`❓ ${plan.clarification_question}`, "system");
      return { ok: true, clarification: true };
    }

    if (!plan.feasible || (plan.steps || []).some((s) => s.verb === "rejected")) {
      this.engine.addLog(`❌ ${plan.narrative}\n（原因：${plan.reason || "不符合現場條件或世界規則"}）`, "warning");
      return { ok: true, rejected: true };
    }

    const steps = Array.isArray(plan.steps) && plan.steps.length > 0 ? plan.steps : [{ verb: "roleplay", target_id: null, detail: "" }];
    const actionId = `act_${Date.now()}`;
    const stateChanges = [];
    let switchedMode = false;

    for (const step of steps) {
      const verb = step.verb;
      const tid = step.target_id;
      const detail = step.detail || "";

      if (verb === "inspect_surroundings") {
        this._executeInspectSurroundings(plan.narrative);
        continue;
      }

      if (verb === "talk" && tid) {
        const npc = this.engine.getNearbyNpcs().find((n) => n.npcId === tid || n.name === tid);
        if (!npc) {
          this.engine.addLog(`⚠️ 找不到「${tid}」，對方目前不在此處。`, "warning");
          return { ok: true, failed: true };
        }
        this.enterNpcMode(npc.npcId);
        switchedMode = true;
        if (detail && llmService.hasApiKey()) {
          await this._handleNpcTalk(detail);
        }
        continue;
      }

      if (verb === "attack" && tid) {
        const npc = this.engine.getNearbyNpcs().find((n) => n.npcId === tid || n.name === tid);
        if (npc) {
          this.combatEngine.startCombatWithNpc(npc, `你對 ${npc.name} 發起攻擊！`);
          switchedMode = true;
          continue;
        }
      }

      if (verb === "rob" && tid) {
        const npc = this.engine.getNearbyNpcs().find((n) => n.npcId === tid || n.name === tid);
        if (npc) {
          this._executeRobNpc(npc);
          switchedMode = true;
          continue;
        }
      }

      // 統一持久物件互動驗證
      const objRes = this._executeObjectStep(verb, tid, detail, stateChanges);
      if (!objRes.ok) {
        this.engine.addLog(`⚠️ ${objRes.message}`, "warning");
        return { ok: true, failed: true };
      }
      if (objRes.switchedMode) switchedMode = true;
    }

    const stamCost = Math.max(0, Math.min(20, Math.round(Number(plan.stamina_cost) || 0)));
    if (stamCost > 0) {
      this.engine.player.stamina = Math.max(0, this.engine.player.stamina - stamCost);
    }
    const timeCost = Math.max(1, Math.min(45, Math.round(Number(plan.time_cost_minutes) || 2)));
    this.engine.advanceGameTime(timeCost);

    const crimeLevel = Math.max(0, Math.min(3, Math.round(Number(plan.crime_level) || 0)));
    if (!switchedMode && plan.narrative) {
      this.engine.addLog(plan.narrative, crimeLevel > 0 ? "warning" : "narrative");
    }

    // 記錄 ActionRecord 與 WorldEvent（供目擊者記憶與因果連鎖）
    this.engine.world.actionRecords.push({
      id: actionId,
      actor_id: "player",
      raw_input: rawInput,
      interpreted_intent: plan.action_summary || "",
      outcome: "success",
      time_cost: timeCost,
      state_changes: stateChanges,
      created_at: this.engine.player.currentGameDateTime,
    });

    if (plan.memory_summary || crimeLevel > 0 || stateChanges.length > 0) {
      this.engine.eventEngine.emitWorldEvent({
        eventType: crimeLevel > 0 ? "crime" : "player_action",
        title: plan.action_summary || "玩家行動",
        description: plan.memory_summary || plan.action_summary || rawInput,
        locationId: this.engine.player.currentScene,
        actors: ["player"],
        visibility: "local",
        importance: crimeLevel > 0 ? 3 : 2,
        stateChanges,
        sourceActionId: actionId,
        crimeLevel,
      });
    }

    this.engine.autoSave();
    return { ok: true };
  }

  _executeObjectStep(verb, tid, detail, stateChanges) {
    const sceneId = this.engine.player.currentScene;
    const world = this.engine.world;

    // 先檢查靜態互動點（如採集/商店/休息等）
    if (tid) {
      const staticObj = this.engine.getNearbyInteractables().find((o) => o.id === tid || o.name === tid);
      if (staticObj && (verb === "inspect" || verb === "use_facility" || verb === "take")) {
        if (staticObj.itemId && verb === "take") {
          this.engine.addItem(staticObj.itemId, staticObj.qty || 1);
          world.collectedObjects.push(staticObj.id);
          stateChanges.push(`picked_up:${staticObj.itemId}`);
          return { ok: true };
        }
        this.enterObjectMode(staticObj);
        return { ok: true, switchedMode: true };
      }
    }

    // 丟棄背包物品到目前場景（成為持久物件）
    if (verb === "drop") {
      const targetName = detail || tid || "";
      const invEntry = this.engine.player.inventory.find(
        (i) => i.itemId === targetName || (ITEMS[i.itemId]?.name || "").includes(targetName)
      );
      if (!invEntry) {
        return { ok: false, message: `你背包中沒有「${targetName}」可以放下。` };
      }
      const def = ITEMS[invEntry.itemId];
      if (def?.questItem) {
        return { ok: false, message: `「${def.name}」是重要關鍵物品，不能隨意丟棄。` };
      }
      this.engine.removeItem(invEntry.itemId, 1);
      world.objects.push({
        id: `drop_${invEntry.itemId}_${Date.now()}`,
        name: def?.name || invEntry.itemId,
        aliases: [def?.name || invEntry.itemId],
        type: "dropped_item",
        itemId: invEntry.itemId,
        locationId: sceneId,
        visible: true,
        reachable: true,
        state: "on_ground",
        weight: 1,
        durability: 100,
        maxDurability: 100,
        movable: true,
        takeable: true,
        openable: false,
        isOpen: false,
        locked: false,
        containerItems: [],
        writable: false,
        writtenText: "",
        ownerId: "player",
        affordances: ["inspect", "take"],
        description: `被你放在這裡的「${def?.name || invEntry.itemId}」。`,
        history: ["dropped_by_player"],
      });
      stateChanges.push(`dropped:${invEntry.itemId}`);
      return { ok: true };
    }

    if (!["open", "close", "take", "write", "erase", "sit", "move_obj", "break", "repair", "use_facility", "inspect"].includes(verb)) {
      return { ok: true };
    }
    if (!tid && verb === "inspect") return { ok: true };

    const { match: obj, ambiguous } = findObjectInLocation(world, sceneId, tid || detail);
    if (ambiguous.length > 1) {
      return { ok: false, message: `附近有多個類似物件（${ambiguous.map((a) => a.name).join("、")}），請更明確指定名稱。` };
    }
    if (!obj) {
      if (verb === "roleplay") return { ok: true };
      return { ok: false, message: `目前位置找不到目標物件「${tid || detail}」，無法憑空操作。` };
    }

    if (verb === "inspect") {
      let info = `🔎 【${obj.name}】${obj.description}（狀態：${obj.state}，耐久 ${obj.durability}/${obj.maxDurability}）`;
      if (obj.writable && obj.writtenText) info += `\n📝 上面寫著：「${obj.writtenText}」`;
      if (obj.openable && obj.isOpen && obj.containerItems?.length) {
        info += `\n📦 裡面有：${obj.containerItems.map((c) => `${ITEMS[c.itemId]?.name || c.itemId}×${c.qty}`).join("、")}`;
      }
      this.engine.addLog(info, "system");
      return { ok: true };
    }

    if (verb === "open") {
      if (!obj.openable) return { ok: false, message: `「${obj.name}」無法被打開。` };
      if (obj.locked) return { ok: false, message: `「${obj.name}」已經上鎖。` };
      obj.isOpen = true;
      obj.state = "open";
      obj.history.push(`opened@${this.engine.player.currentGameDateTime}`);
      stateChanges.push(`opened:${obj.id}`);
      if (obj.containerItems?.length) {
        const itemsText = obj.containerItems.map((c) => `${ITEMS[c.itemId]?.name || c.itemId}×${c.qty}`).join("、");
        this.engine.addLog(`📂 你打開了「${obj.name}」，發現裡面有：${itemsText}！（可直接輸入拿取）`, "reward");
      }
      return { ok: true };
    }

    if (verb === "close") {
      if (!obj.openable) return { ok: false, message: `「${obj.name}」無法關閉。` };
      obj.isOpen = false;
      obj.state = "closed";
      stateChanges.push(`closed:${obj.id}`);
      return { ok: true };
    }

    if (verb === "take") {
      // 若是從已開啟容器拿東西，或直接拿取地面掉落物品
      if (obj.takeable && obj.itemId) {
        this.engine.addItem(obj.itemId, 1);
        obj.visible = false;
        obj.locationId = "inventory";
        stateChanges.push(`took:${obj.itemId}`);
        return { ok: true };
      }
      if (obj.openable) {
        if (!obj.isOpen) return { ok: false, message: `請先打開「${obj.name}」才能拿取裡面的東西。` };
        if (!obj.containerItems || obj.containerItems.length === 0) {
          return { ok: false, message: `「${obj.name}」裡面已經空了。` };
        }
        const taken = obj.containerItems.shift();
        this.engine.addItem(taken.itemId, taken.qty);
        stateChanges.push(`took_from_container:${taken.itemId}`);
        this.engine.addLog(`🎒 從「${obj.name}」拿取了「${ITEMS[taken.itemId]?.name || taken.itemId}」x${taken.qty}！`, "reward");
        return { ok: true };
      }
      return { ok: false, message: `「${obj.name}」太重或固定在現場，無法直接拿走放進背包。` };
    }

    if (verb === "write" || verb === "erase") {
      if (!obj.writable) return { ok: false, message: `「${obj.name}」無法書寫或擦拭。` };
      obj.writtenText = verb === "erase" ? "" : detail || "（留下了一個記號）";
      obj.history.push(`${verb}@${this.engine.player.currentGameDateTime}`);
      stateChanges.push(`${verb}:${obj.id}`);
      return { ok: true };
    }

    if (verb === "move_obj" || verb === "sit") {
      if (verb === "move_obj" && !obj.movable) return { ok: false, message: `「${obj.name}」固定於建築結構上，無法搬動。` };
      obj.state = verb === "sit" ? "occupied" : `moved:${detail || "旁側"}`;
      obj.history.push(`${verb}@${this.engine.player.currentGameDateTime}`);
      stateChanges.push(`${verb}:${obj.id}`);
      return { ok: true };
    }

    if (verb === "break") {
      obj.durability = Math.max(0, obj.durability - 40);
      if (obj.durability === 0) obj.state = "broken";
      obj.history.push(`damaged@${this.engine.player.currentGameDateTime}`);
      stateChanges.push(`damaged:${obj.id}`);
      return { ok: true };
    }

    if (verb === "repair") {
      if (this.engine.getEffectiveIntelligence() < 65) {
        return { ok: false, message: "你的有效智商不足 65，暫時無法順利修復該設備。" };
      }
      obj.durability = obj.maxDurability;
      obj.state = "normal";
      obj.history.push(`repaired@${this.engine.player.currentGameDateTime}`);
      stateChanges.push(`repaired:${obj.id}`);
      return { ok: true };
    }

    if (verb === "use_facility") {
      if (obj.id === "obj_bime1f_dispenser") {
        this.engine.player.stamina = Math.min(this.engine.player.maxStamina, this.engine.player.stamina + 6);
        this.engine.addLog("💧 你在生機館飲水機裝了一杯溫開水喝下，體力微幅恢復 +6。", "reward");
      }
      stateChanges.push(`used:${obj.id}`);
      return { ok: true };
    }

    return { ok: true };
  }

  _executeInspectSurroundings(llmNarrative) {
    const px = this.engine.player.positionX;
    const py = this.engine.player.positionY;
    const objs = this.engine.getNearbyInteractables(220);
    const npcs = this.engine.getNearbyNpcs(220);
    const vehs = this.engine.getNearbyVehicles(220);

    const lines = [llmNarrative || "你停下腳步仔細環顧四周。"];
    if (objs.length > 0) {
      lines.push(
        "🔍 附近物件：" +
          objs.map((o) => `${o.icon || "📦"} ${o.name}（距離 ${Math.round(dist(px, py, o.x, o.y))}px）`).join("、")
      );
    }
    if (npcs.length > 0) {
      lines.push(
        "🧑 附近人物：" +
          npcs.map((n) => `${n.name}（距離 ${Math.round(dist(px, py, n.x, n.y))}px）`).join("、")
      );
    }
    if (vehs.length > 0) {
      lines.push(
        "🚲 附近載具：" +
          vehs.map((v) => `${v.name}（距離 ${Math.round(dist(px, py, v.x, v.y))}px）`).join("、")
      );
    }
    if (objs.length === 0 && npcs.length === 0 && vehs.length === 0) {
      lines.push("周遭一片安靜，目前沒有發現特別可拾取或互動的物件。");
    }
    this.engine.addLog(lines.join("\n"), "system");
  }

  // === NPC 對話模式 ===
  async _handleNpcTalk(text) {
    const npc = this.engine.npcs.find((n) => n.npcId === this.engine.activeNpcId && n.alive);
    if (!npc) {
      this.leaveInteractionMode();
      return { ok: false, message: "對話對象已不在場或已倒下。" };
    }

    if (!llmService.hasApiKey()) {
      return {
        ok: false,
        message: "尚未設定 LLM API Key，無法進行 AI 自由對話！請至左上角「設定」輸入 API Key，或使用右側特殊功能按鈕。",
      };
    }

    // 使用分層記憶檢索（僅注入相關記憶並保留來源標籤）
    const relevantMemories = retrieveRelevantMemories(npc, {
      queryText: text,
      locationId: this.engine.player.currentScene,
      limit: 6,
    });
    const eqName = this.engine.player.equippedWeapon ? ITEMS[this.engine.player.equippedWeapon]?.name : null;

    let questSummary = "";
    if (npc.sideQuestId) {
      const sq = this.engine.world.sideQuestProgress[npc.sideQuestId];
      questSummary = `支線進度階段：${sq?.stage ?? 0}`;
    }
    if (npc.npcId === "dean") {
      questSummary += `；主線階段：${this.engine.world.mainQuestProgress.stage}，核心數：${this.engine.world.mainQuestProgress.coresCollected.length}/4`;
    }

    const res = await llmService.generateNpcDialogue(
      {
        npc,
        relevantMemories,
        relationship: npc.relationships?.player || {},
        questSummary,
        locationName: this.engine.getCurrentMap()?.name || "",
        player: {
          name: this.engine.player.name,
          genderPresentation: this.engine.player.genderPresentation,
          appearance: this.engine.player.appearance,
          intelligence: this.engine.getEffectiveIntelligence(),
          wantedLevel: this.engine.player.wantedLevel,
          equippedWeaponName: eqName,
          buffNames: this.engine.player.buffs.map((b) => b.id),
        },
      },
      text
    );

    if (!res.ok) {
      return { ok: false, message: res.message };
    }

    npc.lastDialogue = res.data.dialogue;
    this.engine.addLog(`🗣️ 你對 ${npc.name} 說：「${text}」`, "system");
    this.engine.addLog(`${npc.name}：「${res.data.dialogue}」`, "dialogue");

    // 程式端篩選並寫入專屬私有記憶（來源：told_by_player）
    for (const cand of res.data.memory_candidates || []) {
      if (cand && typeof cand.event === "string" && cand.event.trim() && (cand.importance || 1) >= 2) {
        addNpcMemory(npc, {
          summary: cand.event.trim().slice(0, 120),
          memoryType: "long_term",
          source: "told_by_player",
          confidence: 0.95,
          importance: Math.min(3, Math.max(1, cand.importance)),
          participants: ["player", npc.npcId],
          locationId: this.engine.player.currentScene,
          gameTime: this.engine.player.currentGameDateTime,
        });
      }
    }

    // 程式依據態度提示與魅力更新多維度人際關係
    const hint = res.data.attitude_hint;
    if (hint === "friendly") {
      const bonus = this.engine.player.appearance >= 75 ? 4 : 2;
      updateNpcRelationship(npc, "player", { affinityDelta: bonus, trustDelta: 2 });
    } else if (hint === "annoyed") {
      updateNpcRelationship(npc, "player", { affinityDelta: -3, resentmentDelta: 3 });
    } else if (hint === "afraid") {
      npc.fear = Math.min(100, npc.fear + 5);
    }

    // 感情線與「快樂」增益檢查（一般/特殊人類 NPC 友好度 >= 85 且容貌 >= 70）
    if (
      !this.engine.hasBuff("happy") &&
      npc.friendliness >= 85 &&
      this.engine.player.appearance >= 70 &&
      npc.npcId !== "mib_agent" &&
      npc.type !== "boss"
    ) {
      this.engine.world.romanceNpcId = npc.npcId;
      this.engine.addBuff("happy");
      this.engine.addLog(`💖 你與 ${npc.name} 建立了特別的情感羈絆！獲得【快樂】增益！`, "reward");
      this.engine.recordFact(`與 ${npc.name} 開啟感情線，獲得「快樂」增益。`);
    }

    // 記錄對話次數：先與特殊 NPC 對話 1–2 次後才開啟或推進任務，並將任務請求顯示在對話中
    npc.talkCount = (npc.talkCount || 0) + 1;
    if (npc.npcId === "stu_union_1" && this.engine.world.sideQuestProgress?.side_anson?.stage === 1 && /(欠|錢|系學會|費|催|收款|黃彥程|總務)/.test(text)) {
      const debtRes = this.questEngine.collectClubDebtFrom("stu_union_1");
      if (debtRes.ok) {
        npc.lastDialogue = `${npc.lastDialogue}\n\n💴 吳阿明把 400 元系學會欠款交給了你，請帶回知武館 2F 交給黃彥程！`;
      }
    }
    if (npc.type === "special" && npc.talkCount >= 2) {
      const questUpdates = this.questEngine.processSpecialNpcCheckIn(npc.npcId);
      if (questUpdates && questUpdates.length > 0) {
        npc.lastDialogue = `${npc.lastDialogue}\n\n${questUpdates.join("\n")}`;
      }
    } else if (npc.type === "special" && npc.talkCount === 1) {
      this.engine.addLog(`💡 （先繼續和 ${npc.name} 對話幾句，聽聽對方有什麼請求或委託吧。）`, "system");
    }

    this.engine.autoSave();
    return { ok: true };
  }

  // === NPC 行動模式 ===
  async _handleNpcAction(text) {
    const npc = this.engine.npcs.find((n) => n.npcId === this.engine.activeNpcId && n.alive);
    if (!npc) {
      this.leaveInteractionMode();
      return { ok: false, message: "目標角色已不在場。" };
    }

    if (!llmService.hasApiKey()) {
      return {
        ok: false,
        message: "尚未設定 LLM API Key，請先至「設定」填寫 API Key，或使用「說話 / 攻擊 / 離開」按鈕。",
      };
    }

    const eqName = this.engine.player.equippedWeapon ? ITEMS[this.engine.player.equippedWeapon]?.name : null;
    const res = await llmService.evaluateNpcAction(
      {
        npc,
        locationName: this.engine.getCurrentMap()?.name || "",
        player: {
          strength: this.engine.getEffectiveStrength(),
          intelligence: this.engine.getEffectiveIntelligence(),
          appearance: this.engine.player.appearance,
          equippedWeaponName: eqName,
        },
      },
      text
    );

    if (!res.ok) return { ok: false, message: res.message };
    const ev = res.data;
    this.engine.addLog(`⚡ 你對 ${npc.name} 採取行動：${text}`, "system");

    if (!ev.feasible || ev.action_type === "invalid") {
      this.engine.addLog(`❌ ${ev.narrative}（${ev.reason || "不符合世界規則"}）`, "warning");
      return { ok: true };
    }

    if (ev.memory_event) {
      npc.memoryEvents.push({
        event: String(ev.memory_event).slice(0, 80),
        importance: 2,
        gameTime: this.engine.player.currentGameDateTime,
      });
    }

    if (ev.action_type === "attack" || ev.action_type === "provoke") {
      this.engine.addLog(ev.narrative, "combat");
      this.combatEngine.startCombatWithNpc(npc, `因為你的舉動，${npc.name} 進入戰鬥狀態！`);
      return { ok: true };
    }

    if (ev.action_type === "rob") {
      this.engine.addLog(ev.narrative, "warning");
      this._executeRobNpc(npc);
      return { ok: true };
    }

    if (ev.action_type === "persuade") {
      const iq = this.engine.getEffectiveIntelligence();
      const app = this.engine.player.appearance;
      const rollChance = Math.min(0.88, Math.max(0.2, 0.25 + (iq - 50) * 0.005 + (app - 50) * 0.004 + npc.friendliness * 0.002));
      this.engine.advanceGameTime(3);
      if (Math.random() <= rollChance) {
        npc.friendliness = Math.min(100, npc.friendliness + 8);
        this.engine.addLog(`✨ ${ev.narrative}\n（遊說成功！${npc.name} 對你的態度更友善了。）`, "reward");
      } else {
        this.engine.addLog(`💬 ${ev.narrative}\n（但對方並沒有完全被說服。）`, "narrative");
      }
      this.engine.autoSave();
      return { ok: true };
    }

    if (ev.action_type === "friendly_gesture") {
      npc.friendliness = Math.min(100, npc.friendliness + 6);
      this.engine.advanceGameTime(2);
      this.engine.addLog(`😊 ${ev.narrative}`, "narrative");
      this.engine.autoSave();
      return { ok: true };
    }

    return { ok: true };
  }

  _executeRobNpc(npc) {
    if (npc.npcId === "yeeha" || npc.npcId === "dean") {
      this.engine.setWantedLevel(5, `你試圖搶劫「${npc.name}」，觸發最高五星通緝！`);
      return;
    }
    this.engine.setWantedLevel(Math.max(this.engine.player.wantedLevel, 3), `你對 ${npc.name} 進行搶劫！校警已接獲報案出動！`);
    npc.friendliness = 0;
    npc.fear = Math.min(100, npc.fear + 45);
    npc.memoryEvents.push({
      event: "曾遭到玩家當面搶劫",
      importance: 3,
      gameTime: this.engine.player.currentGameDateTime,
    });

    const str = this.engine.getEffectiveStrength();
    const robChance = Math.min(0.85, Math.max(0.2, 0.35 + (str - npc.strength) * 0.008 + npc.fear * 0.003));
    if (Math.random() <= robChance && (npc.inventory || []).length > 0) {
      const stolen = npc.inventory.shift();
      this.engine.addItem(stolen.itemId, stolen.qty);
      const gainMoney = 80 + Math.floor(Math.random() * 120);
      this.engine.player.money += gainMoney;
      this.engine.addLog(
        `💰 搶劫得手！你從驚恐的 ${npc.name} 身上奪走了「${ITEMS[stolen.itemId]?.name}」與 ${gainMoney} 元現金！（目前通緝 ${this.engine.player.wantedLevel} ★）`,
        "warning"
      );
      this.engine.recordFact(`搶劫了 ${npc.name}，奪得 ${ITEMS[stolen.itemId]?.name}。`);
      this.leaveInteractionMode();
      this.engine.autoSave();
    } else {
      this.engine.addLog(`🚨 ${npc.name} 拒絕屈服並激烈反抗！進入戰鬥模式！`, "combat");
      this.combatEngine.startCombatWithNpc(npc, `${npc.name} 為保護財物挺身反擊！`);
    }
  }

  // === 秘密基地（全能力 > 90 強制綁架觸發，後續完全自由互動、無寫死劇本） ===
  async _handleSecretCellInput(text) {
    return this._handleGeneralAction(text);
  }

  // === 農機館教授問答 ===
  async startProfessorQuiz(profNpc) {
    const currentDay = getDayNumber(this.engine.player.currentGameDateTime);
    const stats = this.engine.world.profQuizStats[profNpc.npcId] || { day: currentDay, count: 0, askedQuestions: [] };
    if (stats.day !== currentDay) {
      stats.day = currentDay;
      stats.count = 0;
      stats.askedQuestions = [];
    }
    this.engine.world.profQuizStats[profNpc.npcId] = stats;

    if (stats.count >= 3) {
      return { ok: false, message: `${profNpc.name}：「今天你已經答過 3 題有獎問答了，明天再來挑戰吧！」` };
    }

    const domainLabels = {
      bio: "生物科學與生物技術",
      mech: "農業機械與機構自動化",
      elec: "電子感測與訊號控制",
      cs: "資訊工程與人工智慧",
    };
    const domainLabel = domainLabels[profNpc.domain] || "生物機電工程";

    let quiz = null;
    if (llmService.hasApiKey()) {
      const llmRes = await llmService.generateProfessorQuiz(domainLabel, this.engine.getEffectiveIntelligence());
      if (llmRes.ok && !stats.askedQuestions.includes(llmRes.data.question)) {
        quiz = llmRes.data;
      }
    }

    if (!quiz) {
      const bank = PROFESSOR_QUIZ_BANK[profNpc.domain] || PROFESSOR_QUIZ_BANK.bio;
      const available = bank.filter((q) => !stats.askedQuestions.includes(q.question));
      const pool = available.length > 0 ? available : bank;
      quiz = pool[Math.floor(Math.random() * pool.length)];
    }

    this.activeQuiz = {
      profId: profNpc.npcId,
      profName: profNpc.name,
      question: quiz.question,
      options: quiz.options,
      answerIndex: quiz.answerIndex,
      explanation: quiz.explanation,
    };
    this.engine.emit("quiz_started", this.activeQuiz);
    return { ok: true, quiz: this.activeQuiz };
  }

  submitProfessorQuizAnswer(selectedIndex) {
    if (!this.activeQuiz) return { ok: false, message: "目前沒有進行中的教授題目。" };
    const q = this.activeQuiz;
    const currentDay = getDayNumber(this.engine.player.currentGameDateTime);
    const stats = this.engine.world.profQuizStats[q.profId] || { day: currentDay, count: 0, askedQuestions: [] };

    if (stats.day !== currentDay) {
      stats.day = currentDay;
      stats.count = 0;
      stats.askedQuestions = [];
    }
    if (stats.count >= 3) {
      this.activeQuiz = null;
      return { ok: false, message: "今天該教授的問答獎勵次數已達上限（3 題）。" };
    }
    if (stats.askedQuestions.includes(q.question)) {
      this.activeQuiz = null;
      return { ok: false, message: "同一題不得於同一天重複領取獎勵。" };
    }

    stats.count += 1;
    stats.askedQuestions.push(q.question);
    this.engine.world.profQuizStats[q.profId] = stats;

    const correct = Number(selectedIndex) === Number(q.answerIndex);
    this.engine.advanceGameTime(10);

    if (correct) {
      this.engine.player.money += 200;
      audioService.playSfx("pickup");
      this.engine.addLog(
        `🎓 答對 ${q.profName} 的專業問題！獲得獎金 200 元！（今日該教授進度 ${stats.count}/3）\n解析：${q.explanation}`,
        "reward"
      );
      this.engine.recordFact(`答對 ${q.profName} 的專業問答獲得 200 元。`);
    } else {
      audioService.playSfx("error");
      this.engine.addLog(
        `❌ 答錯了！正確答案是「${q.options[q.answerIndex]}」。本次無獎金。（今日該教授進度 ${stats.count}/3）\n解析：${q.explanation}`,
        "warning"
      );
    }

    this.activeQuiz = null;
    this.engine.emit("update");
    this.engine.autoSave();
    return { ok: true, correct, explanation: q.explanation };
  }
}
