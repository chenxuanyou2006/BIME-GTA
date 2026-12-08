/**
 * 回合制戰鬥引擎（CombatEngine）
 * 所有傷害、命中、閃避、防禦、狀態效果、逃跑與死亡重生均由程式依固定公式計算，
 * LLM 僅負責招式合理性分類與戰鬥敘事。
 */

import { ITEMS, UNARMED_ATTACKS } from "../data/items.js";
import { MAPS } from "../data/maps.js";
import { llmService } from "../services/llmService.js";
import { audioService } from "../services/audioService.js";

const MOVE_MULTIPLIERS = {
  attack: { dmgMult: 1.0, staminaCost: 8, defBonus: 0, dodgeBonus: 0, label: "一般攻擊" },
  heavy_attack: { dmgMult: 1.35, staminaCost: 16, defBonus: -0.1, dodgeBonus: 0, label: "強力重擊" },
  special: { dmgMult: 1.2, staminaCost: 14, defBonus: 0.15, dodgeBonus: 0.08, label: "戰術特攻" },
  defend: { dmgMult: 0, staminaCost: 4, defBonus: 0.55, dodgeBonus: 0, label: "防禦格擋" },
  dodge: { dmgMult: 0, staminaCost: 6, defBonus: 0.15, dodgeBonus: 0.35, label: "專注閃避" },
  invalid: { dmgMult: 0.3, staminaCost: 6, defBonus: 0, dodgeBonus: 0, label: "勉強出手" },
};

export class CombatEngine {
  constructor(engine, questEngine) {
    this.engine = engine;
    this.questEngine = questEngine;
  }

  getAvailableWeapons() {
    const list = [
      { id: "fists", name: UNARMED_ATTACKS.fists.name, baseDamage: UNARMED_ATTACKS.fists.baseDamage, weaponKind: "unarmed", bleedChance: 0.02 },
      { id: "kick", name: UNARMED_ATTACKS.kick.name, baseDamage: UNARMED_ATTACKS.kick.baseDamage, weaponKind: "unarmed", bleedChance: 0.04 },
    ];
    for (const inv of this.engine.player.inventory) {
      const def = ITEMS[inv.itemId];
      if (def?.weaponStats) {
        list.push({
          id: def.itemId,
          name: def.name,
          baseDamage: def.weaponStats.baseDamage,
          weaponKind: def.weaponStats.weaponKind,
          bleedChance: def.weaponStats.bleedChance || 0.05,
        });
      }
    }
    return list;
  }

  startCombatWithNpc(npc, reason = "你主動發起了戰鬥！") {
    if (!npc || !npc.alive) return { ok: false, message: "目標不存在或已倒下。" };

    // GDD: 攻擊 Yeeha 或系主任直接觸發 5 星通緝
    if (npc.npcId === "yeeha" || npc.npcId === "dean") {
      this.engine.setWantedLevel(5, `你竟敢試圖攻擊「${npc.name}」！全校駐衛警車輛全面出動！`);
      if (npc.npcId === "yeeha") {
        this.engine.addLog("🕶️ Yeeha 推了推眼鏡：『喂喂，把開發者寫進不可攻擊名單可是基本常識吧？』", "warning");
        return { ok: false, message: "Yeeha 受到系統規則保護無法被攻擊，且你已觸發 5 星通緝！" };
      }
      // 系主任也不該直接被隨便打死而破壞主線
      this.engine.addLog("🏛️ 系主任怒斥：『你在胡鬧什麼！』校警警報瞬間響徹農機館！", "warning");
      return { ok: false, message: "試圖攻擊系主任已觸發 5 星通緝！" };
    }

    const isBoss = npc.type === "boss";
    if (!isBoss && npc.npcId !== "mib_agent") {
      // 主動攻擊一般 NPC 觸發至少二星通緝
      this.engine.setWantedLevel(Math.max(this.engine.player.wantedLevel, 2), `你攻擊了 ${npc.name}！`);
      npc.friendliness = Math.max(0, npc.friendliness - 35);
      npc.fear = Math.min(100, npc.fear + 30);
    }

    const defaultWeapon = this.engine.player.equippedWeapon || "fists";
    this.engine.mode = "combat";
    this.engine.activeNpcId = npc.npcId;
    this.engine.combatState = {
      enemyKind: "npc",
      enemyId: npc.npcId,
      enemyName: npc.name,
      enemyTitle: npc.title || "",
      enemyHealth: npc.health,
      enemyMaxHealth: npc.maxHealth,
      enemyStrength: npc.strength,
      enemyDefense: npc.combatProfile?.defense ?? 0.9,
      enemyDodgeBonus: npc.combatProfile?.dodgeBonus ?? 0.05,
      enemyBaseAttack: npc.combatProfile?.baseAttack ?? Math.round(npc.strength / 4),
      specialChance: npc.combatProfile?.specialChance ?? 0.2,
      specialName: npc.combatProfile?.specialName ?? "奮力反擊",
      specialMultiplier: npc.combatProfile?.specialMultiplier ?? 1.25,
      inflictEffect: npc.combatProfile?.inflictEffect ?? null,
      escapeDifficulty: npc.combatProfile?.escapeDifficulty ?? 0.25,
      phases: npc.combatProfile?.phases || null,
      currentPhaseIndex: 0,
      turn: 1,
      selectedWeaponId: defaultWeapon,
      playerHitCount: 0,
      deanAssistedThisFight: false,
    };

    audioService.setBgmTheme("combat");
    audioService.playSfx("wanted");
    this.engine.addLog(`⚔️ 【進入回合制戰鬥】對手：${npc.name}（HP ${npc.health}/${npc.maxHealth}）\n${reason}`, "combat");
    this.engine.emit("update");
    return { ok: true };
  }

  startCombatWithPursuer(pursuer) {
    this.engine.mode = "combat";
    this.engine.combatState = {
      enemyKind: "pursuer",
      enemyId: pursuer.pursuerId,
      enemyName: pursuer.name,
      enemyTitle: `${this.engine.player.wantedLevel}★ 通緝追捕單位`,
      enemyHealth: pursuer.health,
      enemyMaxHealth: pursuer.maxHealth,
      enemyStrength: pursuer.strength,
      enemyDefense: pursuer.isCar ? 0.72 : 0.85,
      enemyDodgeBonus: 0.08,
      enemyBaseAttack: pursuer.isCar ? 24 : 18,
      specialChance: 0.3,
      specialName: pursuer.isCar ? "警車衝撞與電擊壓制" : "警棍制伏連擊",
      specialMultiplier: 1.35,
      inflictEffect: { id: "injured", chance: 0.3 },
      escapeDifficulty: 0.45,
      phases: null,
      currentPhaseIndex: 0,
      turn: 1,
      selectedWeaponId: this.engine.player.equippedWeapon || "fists",
      playerHitCount: 0,
      deanAssistedThisFight: false,
    };
    audioService.setBgmTheme("combat");
    this.engine.addLog(`🚔 【進入通緝戰鬥】${pursuer.name}（HP ${pursuer.health}/${pursuer.maxHealth}）攔截了你的去路！`, "combat");
    this.engine.emit("update");
  }

  selectWeapon(weaponId) {
    if (!this.engine.combatState) return;
    const avail = this.getAvailableWeapons();
    if (!avail.some((w) => w.id === weaponId)) return;
    this.engine.combatState.selectedWeaponId = weaponId;
    this.engine.emit("update");
  }

  async executePlayerMove(moveText, useQuickCategory = null) {
    const cs = this.engine.combatState;
    if (!cs || this.engine.mode !== "combat") return { ok: false, message: "目前不在戰鬥模式。" };

    const weapons = this.getAvailableWeapons();
    const weapon = weapons.find((w) => w.id === cs.selectedWeaponId) || weapons[0];

    let category = useQuickCategory || "attack";
    let moveNarrative = `你舉起「${weapon.name}」發動攻勢！`;
    let validMove = true;

    if (!useQuickCategory) {
      const trimmed = (moveText || "").trim();
      if (!trimmed) return { ok: false, message: "請輸入戰鬥招式描述（例如：攻擊、防禦、閃避、逃跑或具體招式）。" };

      if (/^(逃跑|撤退|逃離|落跑|flee|escape|run away)$/i.test(trimmed) || /(嘗試|轉身|準備)?(逃跑|撤退|逃離)/.test(trimmed)) {
        return this.attemptEscape();
      }

      // 呼叫 LLM 分類招式
      if (!llmService.hasApiKey()) {
        return {
          ok: false,
          message: "尚未設定 LLM API Key，無法解析自訂招式文字。請先至「設定」填寫 API Key。",
        };
      }

      const llmRes = await llmService.classifyCombatMove(
        {
          weaponName: weapon.name,
          weaponKind: weapon.weaponKind,
          enemyName: cs.enemyName,
          playerHealth: Math.round(this.engine.player.health),
          playerStamina: Math.round(this.engine.player.stamina),
          playerIQ: this.engine.getEffectiveIntelligence(),
          playerStrength: this.engine.getEffectiveStrength(),
        },
        trimmed
      );
      if (!llmRes.ok) {
        return { ok: false, message: llmRes.message };
      }
      category = llmRes.data.move_category;
      moveNarrative = llmRes.data.narrative;
      validMove = llmRes.data.valid;
      if (!validMove || category === "invalid") {
        category = "invalid";
        this.engine.addLog(`⚠️ 系統判定招式受限（${llmRes.data.reason || "超出角色能力或條件"}），改以勉強動作出手！`, "warning");
      }
    } else {
      const quickNarratives = {
        attack: `你穩住架勢，以「${weapon.name}」乾脆俐落地擊向 ${cs.enemyName}！`,
        defend: `你壓低重心，用雙臂與「${weapon.name}」擺出防禦架勢。`,
      };
      moveNarrative = quickNarratives[useQuickCategory] || moveNarrative;
    }

    const spec = MOVE_MULTIPLIERS[category] || MOVE_MULTIPLIERS.attack;
    if (this.engine.player.stamina < spec.staminaCost && spec.dmgMult > 0) {
      this.engine.addLog("😮‍💨 體力不足，本回合攻勢力道大幅減弱！", "warning");
    }

    const staminaUsed = Math.min(this.engine.player.stamina, spec.staminaCost);
    this.engine.player.stamina = Math.max(0, this.engine.player.stamina - staminaUsed);

    // 計算玩家傷害（公式：有效力量 / 50 * 基礎武器傷害 * 招式倍率 * 敵人防禦修正）
    let playerDefenseBonus = spec.defBonus;
    let playerDodgeBonus = spec.dodgeBonus;

    this.engine.addLog(`🗡️ [第 ${cs.turn} 回合] ${moveNarrative}`, "combat");

    if (spec.dmgMult > 0) {
      const effStr = this.engine.getEffectiveStrength();
      const atkMult = effStr / 50;
      const staminaPenalty = staminaUsed < spec.staminaCost ? 0.5 : 1.0;
      const enemyDodged = Math.random() < (cs.enemyDodgeBonus || 0.05);

      if (enemyDodged) {
        this.engine.addLog(`💨 ${cs.enemyName} 側身閃開了這次攻擊！`, "combat");
      } else {
        const raw = weapon.baseDamage * atkMult * spec.dmgMult * cs.enemyDefense * staminaPenalty;
        const dmg = Math.max(0, Math.round(raw * (0.92 + Math.random() * 0.16)));
        cs.enemyHealth = Math.max(0, cs.enemyHealth - dmg);
        audioService.playSfx("attack");
        this.engine.addLog(`💥 命中 ${cs.enemyName}！造成 ${dmg} 點傷害（對方剩餘 HP：${cs.enemyHealth}/${cs.enemyMaxHealth}）。`, "combat");
      }
    }

    // 同步 NPC 血量
    if (cs.enemyKind === "npc") {
      const npc = this.engine.npcs.find((n) => n.npcId === cs.enemyId);
      if (npc) npc.health = cs.enemyHealth;
    }

    // 檢查最終 Boss 階段轉換與系主任支援
    if (cs.phases && cs.enemyHealth > 0) {
      const ratio = cs.enemyHealth / cs.enemyMaxHealth;
      if (cs.currentPhaseIndex === 0 && ratio <= 0.5) {
        cs.currentPhaseIndex = 1;
        cs.enemyDefense = cs.phases[1].defMult;
        this.engine.addLog(`🌌 【Boss 進入第二階段：${cs.phases[1].name}】艾克索斯 Prime 釋放高維星際護盾與更強烈的意識衝擊波！`, "warning");
      }
      // 若已完成系主任「比工程更大的夢」支線，在危機時系主任提供一次強援
      if (
        cs.enemyId === "boss_alien_prime" &&
        !cs.deanAssistedThisFight &&
        this.engine.world.sideQuestProgress.side_dean?.stage >= 3 &&
        this.engine.player.health < this.engine.player.maxHealth * 0.55
      ) {
        cs.deanAssistedThisFight = true;
        this.engine.player.health = Math.min(this.engine.player.maxHealth, this.engine.player.health + 45);
        cs.enemyHealth = Math.max(0, cs.enemyHealth - 55);
        this.engine.addLog(
          "🏛️ 【系主任緊急援護】生機系系主任啟動生機館備用逆共振矩陣！對艾克索斯 Prime 造成 55 點破防傷害，並為你恢復 45 點生命！",
          "reward"
        );
      }
    }

    // 檢查敵人是否倒下
    if (cs.enemyHealth <= 0) {
      this._handleEnemyDefeated();
      return { ok: true };
    }

    // 敵人反擊回合
    this._executeEnemyTurn(playerDefenseBonus, playerDodgeBonus);
    return { ok: true };
  }

  useConsumableInCombat(itemId) {
    if (!this.engine.combatState || this.engine.mode !== "combat") {
      return { ok: false, message: "不在戰鬥中。" };
    }
    const def = ITEMS[itemId];
    if (!def || def.category !== "consumable") {
      return { ok: false, message: "戰鬥中僅可使用消耗品。" };
    }
    const res = this.engine.useItem(itemId, { fromCombat: true });
    if (!res.ok) return res;

    // 消耗一回合，敵人仍會行動
    this._executeEnemyTurn(0, 0);
    return { ok: true };
  }

  attemptEscape() {
    const cs = this.engine.combatState;
    if (!cs || this.engine.mode !== "combat") return { ok: false, message: "不在戰鬥中。" };

    const iq = this.engine.getEffectiveIntelligence();
    const dodge = this.engine.getDodgeRate();
    const chance = Math.max(0.2, Math.min(0.9, 0.55 + dodge - (cs.escapeDifficulty || 0.3) + (iq - 60) * 0.003));
    this.engine.advanceGameTime(1);

    if (Math.random() <= chance) {
      this.engine.addLog(`🏃 逃跑成功！（成功率 ${Math.round(chance * 100)}%）你迅速拉開距離脫離了戰鬥。`, "system");
      this._exitCombat();
      this.engine.autoSave();
      return { ok: true, escaped: true };
    }

    this.engine.addLog(`⚠️ 逃跑失敗！（成功率 ${Math.round(chance * 100)}%）${cs.enemyName} 攔住了你的退路！`, "warning");
    this._executeEnemyTurn(-0.05, 0);
    return { ok: true, escaped: false };
  }

  _executeEnemyTurn(playerDefenseBonus, playerDodgeBonus) {
    const cs = this.engine.combatState;
    if (!cs || this.engine.mode !== "combat") return;

    this.engine.advanceGameTime(1);
    cs.turn += 1;

    // 閃避判定
    const totalDodge = Math.min(0.75, this.engine.getDodgeRate() + playerDodgeBonus);
    if (Math.random() < totalDodge) {
      this.engine.addLog(`🌀 你靈活閃開了 ${cs.enemyName} 的攻擊！（總閃避率 ${Math.round(totalDodge * 100)}%）`, "reward");
      this.engine.emit("update");
      return;
    }

    const isSpecial = Math.random() < (cs.specialChance || 0.25);
    const phaseAtkMult = cs.phases && cs.phases[cs.currentPhaseIndex] ? cs.phases[cs.currentPhaseIndex].atkMult : 1.0;
    const specialMult = isSpecial ? (cs.specialMultiplier || 1.35) : 1.0;
    const poisonVuln = this.engine.hasNegativeEffect("poisoned") ? 1.5 : 1.0;
    const defScale = Math.max(0.25, 1 - playerDefenseBonus);

    const rawEnemyDmg = cs.enemyBaseAttack * phaseAtkMult * specialMult * poisonVuln * defScale;
    const finalDmg = Math.max(0, Math.round(rawEnemyDmg * (0.9 + Math.random() * 0.2)));

    this.engine.player.health = Math.max(0, this.engine.player.health - finalDmg);
    cs.playerHitCount += 1;
    audioService.playSfx("hit");

    this.engine.addLog(
      `💢 ${cs.enemyName} 使出「${isSpecial ? cs.specialName : "攻擊"}」！對你造成 ${finalDmg} 點傷害${poisonVuln > 1 ? "（中毒脆弱 x1.5）" : ""}（生命剩餘：${Math.round(this.engine.player.health)}/${this.engine.player.maxHealth}）。`,
      "warning"
    );

    // 多次受擊觸發「受傷」狀態
    if (cs.playerHitCount >= 3 && !this.engine.hasNegativeEffect("injured") && this.engine.player.health > 0) {
      this.engine.addNegativeEffect("injured");
    }

    // 敵人特殊狀態效果（中毒 / 流血 / 受傷）
    if (this.engine.player.health > 0 && cs.inflictEffect && Math.random() < cs.inflictEffect.chance) {
      this.engine.addNegativeEffect(cs.inflictEffect.id);
    } else if (this.engine.player.health > 0 && Math.random() < 0.12 && cs.enemyKind === "npc") {
      const npc = this.engine.npcs.find((n) => n.npcId === cs.enemyId);
      if (npc?.equippedWeapon && ITEMS[npc.equippedWeapon]?.weaponStats?.bleedChance) {
        if (Math.random() < ITEMS[npc.equippedWeapon].weaponStats.bleedChance) {
          this.engine.addNegativeEffect("bleeding");
        }
      }
    }

    // 檢查玩家死亡
    if (this.engine.player.health <= 0) {
      this._handlePlayerDeath();
    } else {
      this.engine.emit("update");
    }
  }

  _handleEnemyDefeated() {
    const cs = this.engine.combatState;
    const enemyId = cs.enemyId;
    const enemyName = cs.enemyName;
    const enemyKind = cs.enemyKind;

    this._exitCombat();

    if (enemyKind === "pursuer") {
      const p = this.engine.world.wantedPursuers.find((item) => item.pursuerId === enemyId);
      if (p) p.alive = false;
      this.engine.world.wantedState.policeKilled = (this.engine.world.wantedState.policeKilled || 0) + 1;
      this.engine.player.money += 120;
      this.engine.addLog(`🥊 你擊倒了 ${enemyName}！獲得 120 元。`, "combat");
      if (this.engine.world.wantedState.policeKilled > 10) {
        this.engine.setWantedLevel(5, "你擊倒超過 10 名校警，全校警戒升至最高五星！");
      } else {
        this.engine.setWantedLevel(4, "你擊倒了執法中的校警，通緝升至四星！");
      }
      this.engine.autoSave();
      return;
    }

    const npc = this.engine.npcs.find((n) => n.npcId === enemyId);
    if (npc) {
      npc.alive = false;
      npc.health = 0;

      if (npc.type === "general" || npc.type === "professor") {
        this.engine.setWantedLevel(Math.max(this.engine.player.wantedLevel, 4), `你擊殺了「${npc.name}」！武裝校警開始追捕你！`);
        // 掉落 NPC 實際持有道具（例如電機系 / 資工系學生證！）
        for (const item of npc.inventory || []) {
          if (item.qty > 0) {
            this.engine.addItem(item.itemId, item.qty);
            this.engine.addLog(`🎒 從 ${npc.name} 身上取得了「${ITEMS[item.itemId]?.name || item.itemId}」x${item.qty}！`, "reward");
          }
        }
        npc.inventory = [];
        this.engine.recordFact(`在衝突中擊敗了 ${npc.name}。`);
      } else if (npc.type === "boss") {
        const reward = npc.combatProfile?.rewardMoney || 300;
        this.engine.player.money += reward;
        this.engine.addLog(`🎉 勝利！你擊敗了【${enemyName}】，獲得獎勵 ${reward} 元！`, "reward");
        this.engine.recordFact(`擊敗了 Boss「${enemyName}」`);
        this.questEngine.onBossDefeated(npc);
      } else if (npc.npcId === "mib_agent") {
        this.engine.player.money += 400;
        this.engine.addLog(`🥋 你放倒了黑衣組織特工，取得 400 元與牢房門禁鑰匙卡！`, "reward");
        this.engine.advanceSecretEscape(3, "特工倒地後，牢房電子鎖與逃生通道同步解除！");
      }
    }

    this.engine.autoSave();
  }

  _handlePlayerDeath() {
    const lostMoney = this.engine.player.money;
    this.engine.player.money = 0;

    // 清除當前戰鬥與暫時性負面效果
    this.combatState = null;
    this.engine.combatState = null;
    this.engine.mode = "general";
    this.engine.activeNpcId = null;
    this.engine.activeObjectId = null;

    for (const debuff of ["bleeding", "poisoned", "injured", "drunk"]) {
      this.engine.removeNegativeEffect(debuff);
    }

    // 在台大校門口重生（保留所有背包、武器、學生證、載具、任務進度、成就與已死亡 Boss）
    this.engine.player.currentScene = "ntu_campus";
    this.engine.world.currentMap = "ntu_campus";
    this.engine.player.currentLocation = "台大校門口";
    this.engine.player.positionX = MAPS.ntu_campus.defaultSpawn.x;
    this.engine.player.positionY = MAPS.ntu_campus.defaultSpawn.y;
    this.engine.player.health = this.engine.player.maxHealth;
    this.engine.player.stamina = this.engine.player.maxStamina;
    this.engine.player.mountedVehicleId = null;
    if (this.engine.player.wantedLevel >= 4) {
      this.engine.clearWanted("重傷重生後，暫時脫離了當下的追捕衝突。");
    }

    audioService.playSfx("death");
    audioService.setBgmTheme("outdoor");

    const notice = {
      lostMoney,
      narrative: `你在激戰中體力透支倒下，被路過的熱心同學與校護送回台大校門口急救。身上的 ${lostMoney} 元現金在混亂中遺失，但所有裝備、學生證、任務進度與記憶都完好保留！`,
    };
    this.engine.deathNotice = notice;
    this.engine.recordFact(`在戰鬥中倒下並於台大校門口重生（遺失現金 ${lostMoney} 元）。`);
    this.engine.addLog(`💀 【重傷倒地與校門口重生】\n${notice.narrative}`, "error");
    this.engine.emit("player_death", notice);
    this.engine.autoSave();
  }

  _exitCombat() {
    this.engine.combatState = null;
    this.engine.mode = this.engine.world.secretRoute?.active && !this.engine.world.secretRoute?.escaped ? "secret_cell" : "general";
    this.engine.activeNpcId = null;
    const mapDef = MAPS[this.engine.player.currentScene];
    audioService.setBgmTheme(mapDef?.isOutdoor ? "outdoor" : "indoor");
    this.engine.emit("update");
  }
}
