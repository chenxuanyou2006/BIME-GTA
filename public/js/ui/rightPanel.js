/**
 * 右側互動區（模式橫幅、NPC/物件/戰鬥情境卡、文字日誌、快捷提示、防重複送出輸入框）
 */

import { ITEMS } from "../data/items.js";
import { audioService } from "../services/audioService.js";
import { drawNpcPortrait } from "../renderer/pixelSprites.js";

export class RightPanelController {
  constructor(engine, questEngine, combatEngine, actionRouter) {
    this.engine = engine;
    this.questEngine = questEngine;
    this.combatEngine = combatEngine;
    this.actionRouter = actionRouter;
    this.isSubmitting = false;

    this.inputEl = document.getElementById("player-input");
    this.sendBtn = document.getElementById("btn-send-input");
    this.loadingEl = document.getElementById("input-loading");
    this.logEl = document.getElementById("narrative-log");
    this.modeBannerEl = document.getElementById("mode-banner");
    this.nearbyBarEl = document.getElementById("location-nearby-bar");
    this.npcBoxEl = document.getElementById("npc-dialogue-box");
    this.npcPortraitCanvas = document.getElementById("npc-portrait-canvas");
    this.npcBoxNameEl = document.getElementById("npc-box-name");
    this.npcBoxMetaEl = document.getElementById("npc-box-meta");
    this.npcBoxSpeechEl = document.getElementById("npc-box-speech");
    this.contextCardEl = document.getElementById("context-card");
    this.chipsEl = document.getElementById("quick-chips");

    this._bindInputEvents();
  }

  _bindInputEvents() {
    const handleSend = async () => {
      if (this.isSubmitting) return;
      const text = this.inputEl.value;
      if (!text.trim()) {
        this.engine.addLog("⚠️ 輸入內容不可為空白。", "warning");
        return;
      }

      this._setLoading(true);
      try {
        const res = await this.actionRouter.submitPlayerText(text);
        if (res.ok) {
          this.inputEl.value = "";
        } else {
          // API 失敗或條件錯誤時保留玩家輸入文字，方便直接重試
          audioService.playSfx("error");
          this.engine.addLog(`❌ ${res.message || "操作失敗，請重試。"}`, "error");
        }
      } catch (err) {
        audioService.playSfx("error");
        this.engine.addLog(`❌ 發生未預期錯誤：${err.message}`, "error");
      } finally {
        this._setLoading(false);
        this.render();
      }
    };

    this.sendBtn.addEventListener("click", handleSend);
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });
  }

  _setLoading(loading) {
    this.isSubmitting = loading;
    this.sendBtn.disabled = loading;
    this.inputEl.disabled = loading;
    this.loadingEl.style.display = loading ? "block" : "none";
  }

  render() {
    if (!this.engine.player) return;
    this._renderNpcPortraitBox();
    this._renderNearbyBar();
    this._renderModeAndContext();
    this._renderQuickChips();
    this.renderLogs();
  }

  _renderNpcPortraitBox() {
    const mode = this.engine.mode;
    if ((mode === "npc_talk" || mode === "npc_action") && this.engine.activeNpcId) {
      const npc = this.engine.npcs.find((n) => n.npcId === this.engine.activeNpcId);
      if (npc) {
        this.npcBoxEl.style.display = "flex";
        drawNpcPortrait(this.npcPortraitCanvas, npc);
        this.npcBoxNameEl.textContent = `${npc.name}（${npc.title}）`;
        this.npcBoxMetaEl.textContent = `友好 ${npc.friendliness}/100 ｜ 恐懼 ${npc.fear}/100`;
        this.npcBoxSpeechEl.textContent = npc.lastDialogue || `* ${npc.name} 正在看著你。`;
        return;
      }
    }
    if (mode === "combat" && this.engine.combatState?.enemyNpcId) {
      const npc = this.engine.npcs.find((n) => n.npcId === this.engine.combatState.enemyNpcId);
      if (npc) {
        this.npcBoxEl.style.display = "flex";
        drawNpcPortrait(this.npcPortraitCanvas, npc);
        this.npcBoxNameEl.textContent = `⚔️ ${npc.name}（${npc.title || "敵對目標"}）`;
        this.npcBoxMetaEl.textContent = `HP ${Math.round(this.engine.combatState.enemyHealth)}/${this.engine.combatState.enemyMaxHealth}`;
        this.npcBoxSpeechEl.textContent = npc.lastDialogue || `* ${npc.name} 正虎視眈眈地盯著你！`;
        return;
      }
    }
    this.npcBoxEl.style.display = "none";
  }

  _renderNearbyBar() {
    if (this.engine.mode !== "general" && this.engine.mode !== "secret_cell") {
      this.nearbyBarEl.style.display = "none";
      this.nearbyBarEl.innerHTML = "";
      return;
    }

    const npcs = this.engine.getNearbyNpcs();
    const objs = this.engine.getNearbyInteractables();
    const vehs = this.engine.getNearbyVehicles();
    const doors = this.engine.getNearbyDoors();

    this.nearbyBarEl.style.display = "flex";
    this.nearbyBarEl.innerHTML = "";

    const addBtn = (label, cls, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `nearby-btn ${cls || ""}`;
      b.textContent = label;
      b.onclick = onClick;
      this.nearbyBarEl.appendChild(b);
    };

    for (const n of npcs) {
      if (n.type === "boss") {
        addBtn(`⚔️ 挑戰 ${n.name}`, "boss-btn", () => {
          this.combatEngine.startCombatWithNpc(n, `你主動向「${n.name}」發起挑戰！`);
          this.render();
        });
      } else {
        addBtn(`💬 ${n.name}`, "", () => {
          this.actionRouter.enterNpcMode(n.npcId);
          this.render();
        });
      }
    }
    for (const o of objs) {
      addBtn(`${o.icon || "📦"} ${o.name}`, "", () => {
        this.actionRouter.enterObjectMode(o);
        this.render();
      });
    }
    for (const v of vehs) {
      addBtn(`${v.type === "car" ? "🚗" : "🚲"} ${v.name}`, "", () => {
        this.actionRouter.enterVehicleMode(v);
        this.render();
      });
    }
    for (const d of doors) {
      addBtn(`🚪 ${d.label}`, "", () => {
        this.engine.enterDoor(d);
        this.render();
      });
    }
  }

  renderLogs() {
    const logs = this.engine.logs || [];
    this.logEl.innerHTML = "";
    for (const entry of logs) {
      const div = document.createElement("div");
      div.className = `log-entry ${entry.kind || "narrative"}`;
      div.innerHTML = `<div class="log-time">${this._esc(entry.timeText)}</div><div>${this._esc(entry.text)}</div>`;
      this.logEl.appendChild(div);
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  _renderModeAndContext() {
    const mode = this.engine.mode;
    const card = this.contextCardEl;

    if (mode === "general") {
      this.modeBannerEl.textContent = "🧭 一般行動模式（可自由輸入行動，或按 E 互動）";
      this.modeBannerEl.style.borderLeftColor = "#14b8a6";
      card.style.display = "none";
      this.inputEl.placeholder = "輸入你想做的行動（例如：檢查四周、對醉月湖大喊、觀察周遭學生...）";
      return;
    }

    if (mode === "npc_talk" || mode === "npc_action") {
      const npc = this.engine.npcs.find((n) => n.npcId === this.engine.activeNpcId);
      if (!npc) {
        this.actionRouter.leaveInteractionMode();
        return;
      }
      this.modeBannerEl.textContent =
        mode === "npc_talk" ? `💬 NPC 對話模式：${npc.name}` : `⚡ NPC 行動模式：${npc.name}`;
      this.modeBannerEl.style.borderLeftColor = "#a78bfa";
      this.inputEl.placeholder =
        mode === "npc_talk"
          ? `輸入你想對 ${npc.name} 說的話...`
          : `輸入你想對 ${npc.name} 採取的行動（例如：說服、打招呼、搶劫、攻擊）...`;

      card.style.display = "block";
      card.innerHTML = `
        <div class="header-between">
          <div>
            <strong>${this._esc(npc.name)}</strong> <span class="muted">(${this._esc(npc.title)})</span><br/>
            <span class="muted">${this._esc(npc.personality)}</span><br/>
            <span style="font-size:12px;color:#93c5fd;">友好度：${npc.friendliness}/100 ｜ 恐懼度：${npc.fear}/100 ｜ HP：${npc.health}/${npc.maxHealth}</span>
          </div>
        </div>
        <div class="btn-row" style="margin-top:8px;">
          <button id="ctx-btn-talk" class="${mode === "npc_talk" ? "btn-primary" : "btn-secondary"}" type="button">1. 說話</button>
          <button id="ctx-btn-act" class="${mode === "npc_action" ? "btn-primary" : "btn-secondary"}" type="button">2. 行動</button>
          ${npc.type === "professor" ? `<button id="ctx-btn-quiz" class="btn-success" type="button">🎓 教授專業問答 (+200元)</button>` : ""}
          ${npc.type === "general" ? `<button id="ctx-btn-randquest" class="btn-success" type="button">📋 詢問／回報委託</button>` : ""}
          ${npc.npcId === "li_jin" && this.engine.world.sideQuestProgress.side_lijin.stage === 1 ? `<button id="ctx-btn-feast" class="btn-success" type="button">🍽️ 請吃饗食天堂 (1000元)</button>` : ""}
          ${npc.npcId === "stu_union_1" && this.engine.world.sideQuestProgress?.side_anson?.stage === 1 ? `<button id="ctx-btn-collect-debt" class="btn-success" type="button">💴 收回系學會欠款 (400元)</button>` : ""}
          <button id="ctx-btn-attack" class="btn-danger-outline" type="button">⚔️ 攻擊</button>
          <button id="ctx-btn-leave" class="btn-secondary" type="button">3. 離開</button>
        </div>
      `;

      card.querySelector("#ctx-btn-talk").onclick = () => this.actionRouter.setNpcSubMode("talk");
      card.querySelector("#ctx-btn-act").onclick = () => this.actionRouter.setNpcSubMode("action");
      card.querySelector("#ctx-btn-leave").onclick = () => this.actionRouter.leaveInteractionMode();
      card.querySelector("#ctx-btn-attack").onclick = () =>
        this.combatEngine.startCombatWithNpc(npc, `你決定直接對 ${npc.name} 出手！`);

      const quizBtn = card.querySelector("#ctx-btn-quiz");
      if (quizBtn) {
        quizBtn.onclick = async () => {
          quizBtn.disabled = true;
          const res = await this.actionRouter.startProfessorQuiz(npc);
          quizBtn.disabled = false;
          if (!res.ok) this.engine.addLog(`⚠️ ${res.message}`, "warning");
        };
      }
      const rqBtn = card.querySelector("#ctx-btn-randquest");
      if (rqBtn) {
        rqBtn.onclick = () => {
          const res = this.questEngine.offerOrCompleteRandomQuest(npc);
          if (!res.ok) this.engine.addLog(`💬 ${res.message}`, "dialogue");
          else if (res.message) this.engine.addLog(res.message, "system");
        };
      }
      const feastBtn = card.querySelector("#ctx-btn-feast");
      if (feastBtn) {
        feastBtn.onclick = () => {
          const res = this.questEngine.payLiJinFeast();
          if (!res.ok) this.engine.addLog(`⚠️ ${res.message}`, "warning");
          this.render();
        };
      }
      const debtBtn = card.querySelector("#ctx-btn-collect-debt");
      if (debtBtn) {
        debtBtn.onclick = () => {
          const res = this.questEngine.collectClubDebtFrom(npc.npcId);
          if (!res.ok) this.engine.addLog(`⚠️ ${res.message}`, "warning");
          this.render();
        };
      }
      return;
    }

    if (mode === "item") {
      const objId = this.engine.activeObjectId || "";
      card.style.display = "block";
      this.modeBannerEl.textContent = "📦 物品／物件互動模式";
      this.modeBannerEl.style.borderLeftColor = "#f59e0b";
      this.inputEl.placeholder = "物件互動中請點選上方操作按鈕或「離開」...";

      if (objId.startsWith("vehicle:")) {
        const vehId = objId.slice("vehicle:".length);
        const v = this.engine.world.vehicles.find((item) => item.vehicleId === vehId);
        if (!v) {
          this.actionRouter.leaveInteractionMode();
          return;
        }
        card.innerHTML = `
          <strong>${v.type === "car" ? "🚗" : "🚲"} ${this._esc(v.name)}</strong>
          <div class="muted" style="margin-top:4px;">狀態：${v.owned ? "你已擁有此載具" : v.locked ? "已上鎖" : "未上鎖"}</div>
          <div class="btn-row" style="margin-top:8px;">
            ${
              v.owned
                ? `<button id="obj-mount" class="btn-primary" type="button">騎乘／駕駛 (R)</button>`
                : `<button id="obj-acquire" class="btn-primary" type="button">${
                    v.type === "car" ? "嘗試破窗偷車（須持鈍器/石頭）" : v.locked ? "嘗試用迴紋針開鎖 (IQ>85)" : "偷走腳踏車 (+1★通緝)"
                  }</button>`
            }
            <button id="obj-leave" class="btn-secondary" type="button">離開</button>
          </div>
        `;
        const acqBtn = card.querySelector("#obj-acquire");
        if (acqBtn) {
          acqBtn.onclick = () => {
            const res = this.actionRouter.performObjectAction("acquire_vehicle");
            if (!res.ok && res.message) this.engine.addLog(`⚠️ ${res.message}`, "warning");
          };
        }
        const mountBtn = card.querySelector("#obj-mount");
        if (mountBtn) {
          mountBtn.onclick = () => {
            const res = this.actionRouter.performObjectAction("mount_vehicle");
            if (!res.ok && res.message) this.engine.addLog(`⚠️ ${res.message}`, "warning");
          };
        }
        card.querySelector("#obj-leave").onclick = () => this.actionRouter.leaveInteractionMode();
        return;
      }

      const obj = this.engine.getVisibleInteractables().find((o) => o.id === objId);
      if (!obj) {
        this.actionRouter.leaveInteractionMode();
        return;
      }

      let actionButtonHtml = "";
      if (obj.type === "pickup" || obj.type === "pickup_once" || obj.type === "clover" || obj.type === "quest_pickup") {
        actionButtonHtml = `<button id="obj-act" data-act="pickup" class="btn-success" type="button">🖐️ 拾取「${this._esc(obj.name)}」</button>`;
      } else if (obj.type === "rest") {
        actionButtonHtml = `<button id="obj-act" data-act="rest" class="btn-success" type="button">🛋️ 學生空間免費休息 (60分)</button>`;
      } else if (obj.type === "study") {
        actionButtonHtml = `<button id="obj-act" data-act="study" class="btn-primary" type="button">📚 讀書提升智商 (+5~15，30分)</button>`;
      } else if (obj.type === "gym") {
        const fee = this.engine.hasItem("bime_student_id", 1) ? 50 : 200;
        actionButtonHtml = `<button id="obj-act" data-act="gym" class="btn-primary" type="button">🏋️ 付費健身 (${fee}元，60分)</button>`;
      } else if (obj.type === "clinic_heal") {
        const quote = this.engine.getClinicHealQuote();
        actionButtonHtml = `<button id="obj-act" data-act="clinic_heal" class="btn-success" type="button">${
          quote.needed ? `🩺 付費治療傷勢 (${quote.cost}元)` : "🩺 目前非常健康"
        }</button>`;
      } else if (obj.type === "shop") {
        actionButtonHtml = `<button id="obj-act" data-act="open_shop" class="btn-primary" type="button">🛒 開啟商店櫃台</button>`;
      } else if (obj.type === "workbench") {
        actionButtonHtml = `<button id="obj-act" data-act="open_workbench" class="btn-primary" type="button">🖨️ 開啟 3D 列印武器工作台</button>`;
      } else if (obj.type === "quest_object") {
        actionButtonHtml = `<button id="obj-act" data-act="quest_interact" class="btn-primary" type="button">🔬 調查／操作核心設備</button>`;
      } else if (obj.type === "secret_obj") {
        actionButtonHtml = `<button id="obj-act" data-act="secret_inspect" class="btn-primary" type="button">🔎 仔細檢查找尋逃脫線索</button>`;
      }

      card.innerHTML = `
        <strong>${obj.icon || "📦"} ${this._esc(obj.name)}</strong>
        <div class="muted" style="margin-top:4px;">${this._esc(obj.description)}</div>
        <div class="btn-row" style="margin-top:8px;">
          ${actionButtonHtml}
          <button id="obj-leave" class="btn-secondary" type="button">離開</button>
        </div>
      `;
      const actBtn = card.querySelector("#obj-act");
      if (actBtn) {
        actBtn.onclick = () => {
          const res = this.actionRouter.performObjectAction(actBtn.dataset.act);
          if (!res.ok && res.message) this.engine.addLog(`⚠️ ${res.message}`, "warning");
          this.render();
        };
      }
      card.querySelector("#obj-leave").onclick = () => this.actionRouter.leaveInteractionMode();
      return;
    }

    if (mode === "combat") {
      const cs = this.engine.combatState;
      if (!cs) return;
      this.modeBannerEl.textContent = `⚔️ 回合制戰鬥模式（第 ${cs.turn} 回合）`;
      this.modeBannerEl.style.borderLeftColor = "#ef4444";
      this.inputEl.placeholder = "輸入你想使出的戰鬥招式（例如：瞄準對方重心橫掃、側翻閃躲並反擊）...";

      const weapons = this.combatEngine.getAvailableWeapons();
      const consumables = this.engine.player.inventory.filter((i) => ITEMS[i.itemId]?.category === "consumable");
      const phaseText = cs.phases && cs.phases[cs.currentPhaseIndex] ? `｜${cs.phases[cs.currentPhaseIndex].name}` : "";

      card.style.display = "block";
      card.innerHTML = `
        <div class="header-between">
          <strong>${this._esc(cs.enemyName)}</strong>
          <span style="color:#fca5a5;font-size:12px;">HP ${cs.enemyHealth}/${cs.enemyMaxHealth}${phaseText}</span>
        </div>
        <div class="progress-track" style="margin:5px 0 8px;">
          <div class="progress-fill hp-fill" style="width:${Math.max(0, (cs.enemyHealth / cs.enemyMaxHealth) * 100)}%"></div>
        </div>
        <div style="font-size:12px;color:#cbd5e1;margin-bottom:4px;">選擇武器／攻擊方式：</div>
        <div class="btn-row compact" id="combat-weapons">
          ${weapons
            .map(
              (w) =>
                `<button type="button" data-wid="${w.id}" class="${
                  cs.selectedWeaponId === w.id ? "btn-primary" : "btn-secondary"
                }" style="padding:4px 9px;font-size:12px;">${this._esc(w.name)} (傷${w.baseDamage})</button>`
            )
            .join("")}
        </div>
        <div class="muted" style="font-size:12px;margin-top:6px;">⚔️ 請於下方輸入文字使出攻擊招式或創意行動；也可使用防禦、逃跑或道具。</div>
        <div class="btn-row" style="margin-top:8px;">
          <button id="cbt-quick-def" type="button" class="btn-secondary">🛡️ 防禦架勢</button>
          <button id="cbt-escape" type="button" class="btn-secondary">🏃 嘗試逃跑</button>
          ${
            consumables.length > 0
              ? `<select id="cbt-item-sel" style="padding:4px 8px;font-size:12px;">
                  ${consumables.map((c) => `<option value="${c.itemId}">${ITEMS[c.itemId].name} x${c.qty}</option>`).join("")}
                 </select>
                 <button id="cbt-use-item" type="button" class="btn-success" style="padding:5px 10px;font-size:12px;">使用道具(1回合)</button>`
              : ""
          }
        </div>
      `;

      card.querySelectorAll("#combat-weapons button").forEach((btn) => {
        btn.onclick = () => this.combatEngine.selectWeapon(btn.dataset.wid);
      });
      card.querySelector("#cbt-quick-def").onclick = () => this.combatEngine.executePlayerMove("", "defend");
      card.querySelector("#cbt-escape").onclick = () => this.combatEngine.attemptEscape();
      const useBtn = card.querySelector("#cbt-use-item");
      if (useBtn) {
        useBtn.onclick = () => {
          const itemId = card.querySelector("#cbt-item-sel").value;
          const res = this.combatEngine.useConsumableInCombat(itemId);
          if (!res.ok && res.message) this.engine.addLog(`⚠️ ${res.message}`, "warning");
        };
      }
      return;
    }

    if (mode === "secret_cell") {
      this.modeBannerEl.textContent = `🕶️ 地下收容室自由行動中`;
      this.modeBannerEl.style.borderLeftColor = "#f43f5e";
      this.inputEl.placeholder = "輸入你在收容室裡的任何行動、觀察或對黑衣特工說的話...";

      card.style.display = "block";
      card.innerHTML = `
        <strong>神秘組織地下收容室</strong>
        <div class="muted" style="margin-top:4px;">你因能力過於異常而被神秘組織帶到此處。後續完全由你自由決定：你可以與黑衣特工對話、觀察環境物件、尋找逃脫方法，或直接反抗。</div>
      `;
    }
  }

  _renderQuickChips() {
    const mode = this.engine.mode;
    let suggestions = [];
    if (mode === "general") {
      suggestions = [
        "檢查四周",
        "向附近的人打聽生機系系館的位置",
        "原地大喊一聲提振精神",
        "觀察周遭有沒有異常的現象",
      ];
    } else if (mode === "npc_talk") {
      suggestions = [
        "請問最近生機系附近有發生什麼怪事嗎？",
        "你有什麼事情需要我幫忙的嗎？",
        "聊聊台大校園生活與最近的心情",
      ];
    } else if (mode === "npc_action") {
      suggestions = [
        "禮貌地說服對方提供協助",
        "試圖套出對方知道的秘密",
        "威脅並搶劫對方身上的物品",
      ];
    } else if (mode === "combat") {
      suggestions = [
        "集中力量正面猛擊對方破綻",
        "側身閃避並觀察對方動作",
        "利用周圍地形掩護發動奇襲",
      ];
    } else if (mode === "secret_cell") {
      suggestions = [
        "假裝有興趣合作，套問這是哪裡以及逃生出口方向",
        "仔細觀察監視器死角與電子腳銬結構",
      ];
    }

    this.chipsEl.innerHTML = "";
    for (const text of suggestions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip-btn";
      btn.textContent = text;
      btn.title = "點擊填入輸入框（不會直接送出）";
      btn.addEventListener("click", () => {
        // 僅填入輸入框，不直接送出（符合 GDD 第 5 章規範）
        this.inputEl.value = text;
        this.inputEl.focus();
      });
      this.chipsEl.appendChild(btn);
    }
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }
}
