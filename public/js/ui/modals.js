/**
 * 彈窗系統：可拖曳縮放地圖、設定頁（含音效與 API Key 修改）、背包、成就、商店、3D列印工作台、教授問答與結局視窗
 */

import { ITEMS, SHOPS, CRAFT_RECIPES } from "../data/items.js";
import { LANDMARKS } from "../data/maps.js";
import { getAsciiCampusOverview, getAsciiBuildingFloorMap } from "../data/worldHierarchy.js";
import { ACHIEVEMENTS } from "../data/achievements.js";
import { renderFullCampusMap, renderTravelPathMap } from "../renderer/canvasRenderer.js";
import { TRAVEL_DESTINATIONS, resolveDestinationQuery } from "../engine/travelService.js";
import { storageService } from "../services/storageService.js";
import { llmService, PROVIDER_PRESETS } from "../services/llmService.js";
import { audioService } from "../services/audioService.js";

export class ModalsController {
  constructor(engine, onReturnToSaves, onReplayTutorial = null) {
    this.engine = engine;
    this.onReturnToSaves = onReturnToSaves;
    this.onReplayTutorial = onReplayTutorial;
    this.backdrop = document.getElementById("modal-backdrop");
    this.titleEl = document.getElementById("modal-title");
    this.bodyEl = document.getElementById("modal-body");
    this.closeBtn = document.getElementById("btn-modal-close");
    this.activeModalType = null;
    this.isLockedModal = false;

    this.closeBtn.addEventListener("click", () => {
      if (!this.isLockedModal) this.close();
    });
    this.backdrop.addEventListener("click", (e) => {
      if (e.target === this.backdrop && !this.isLockedModal) this.close();
    });
  }

  isOpen() {
    return this.backdrop.style.display !== "none";
  }

  open(title, type, locked = false) {
    this.activeModalType = type;
    this.isLockedModal = locked;
    this.closeBtn.style.display = locked ? "none" : "inline-block";
    this.titleEl.textContent = title;
    this.backdrop.style.display = "flex";
    this.engine.uiPaused = true;
    audioService.playSfx("click");
  }

  close() {
    this.backdrop.style.display = "none";
    this.bodyEl.innerHTML = "";
    this.activeModalType = null;
    this.isLockedModal = false;
    this.engine.uiPaused = false;
  }

  // === 0. 像素風移動規劃與路徑動畫彈窗 ===
  openTravelModal() {
    if (this.engine.mode === "combat") {
      alert("戰鬥中無法移動！");
      return;
    }
    this.open("🚶 選擇移動目的地（台大 1:1 像素路徑導航）", "travel");

    const curLoc = this.engine.player.currentLocation;
    const mounted = this.engine.getMountedVehicle();

    this.bodyEl.innerHTML = `
      <div class="notice-box" style="margin-bottom:10px;">
        目前位置：<strong>${curLoc}</strong> ｜ 當前交通方式：<strong>${
      mounted ? `${mounted.type === "car" ? "🚗" : "🚲"} ${mounted.name}` : "🚶 步行"
    }</strong> ｜ 剩餘體力：<strong>${Math.round(this.engine.player.stamina)}/${this.engine.player.maxStamina}</strong>
      </div>
      <div class="inline-row" style="margin-bottom:10px;">
        <input id="travel-query-input" type="text" placeholder="輸入目的地（例如：農機館 3F、總圖、醉月湖、活大、知武館 2F、生機館）..." list="travel-dest-datalist" />
        <button id="btn-travel-go" class="btn-primary" type="button">規劃並移動</button>
      </div>
      <datalist id="travel-dest-datalist">
        ${TRAVEL_DESTINATIONS.map((d) => `<option value="${d.name}"></option>`).join("")}
      </datalist>
      <div id="travel-error" class="status-msg error" style="margin:4px 0 8px;"></div>
      <div style="font-size:12px;color:#9aa5c4;margin-bottom:6px;">快速選擇常用地點：</div>
      <div id="travel-quick-list" class="btn-row compact" style="margin-bottom:12px;max-height:130px;overflow-y:auto;">
        ${TRAVEL_DESTINATIONS.map(
          (d) => `<button type="button" class="btn-secondary travel-dest-btn" data-did="${d.id}" style="padding:4px 8px;font-size:12px;">${d.name}</button>`
        ).join("")}
      </div>
      <div id="travel-anim-wrap" style="display:none;">
        <div id="travel-summary" class="notice-box warning-notice" style="margin-bottom:8px;"></div>
        <div class="map-modal-wrap">
          <canvas id="travel-map-canvas" width="800" height="400"></canvas>
        </div>
      </div>
    `;

    const queryInput = this.bodyEl.querySelector("#travel-query-input");
    const errEl = this.bodyEl.querySelector("#travel-error");
    const animWrap = this.bodyEl.querySelector("#travel-anim-wrap");
    const summaryEl = this.bodyEl.querySelector("#travel-summary");
    const canvas = this.bodyEl.querySelector("#travel-map-canvas");

    const startTravel = (destObj) => {
      errEl.textContent = "";
      if (!destObj) {
        errEl.textContent = "❌ 找不到該台大校園地點，請從下方清單選擇或輸入正確名稱。";
        return;
      }
      const plan = this.engine.planTravel(destObj);
      if (!plan.ok) {
        audioService.playSfx("error");
        errEl.textContent = `🔒 ${plan.message}`;
        return;
      }

      // 顯示像素地圖並播放紅線路徑動畫（綠星出發 → 紅星抵達）
      this.isLockedModal = true;
      this.closeBtn.style.display = "none";
      this.bodyEl.querySelector("#btn-travel-go").disabled = true;
      queryInput.disabled = true;
      this.bodyEl.querySelectorAll(".travel-dest-btn").forEach((b) => (b.disabled = true));

      animWrap.style.display = "block";
      summaryEl.innerHTML = `🟢 出發：<strong>${curLoc}</strong> ➔ 🔴 目的地：<strong>${destObj.name}</strong><br/>📏 真實距離：約 <strong>${plan.distanceMeters} 公尺</strong> ｜ ⚡ 消耗體力：<strong>${plan.staminaCost}</strong>（${plan.vehicleLabel}） ｜ 🕒 耗時：<strong>${plan.timeCost} 分鐘</strong>`;

      const startTs = performance.now();
      const durationMs = 1350;
      const step = (now) => {
        if (this.activeModalType !== "travel") return;
        const p = Math.min(1, (now - startTs) / durationMs);
        renderTravelPathMap(canvas, plan, p);
        if (p < 1) {
          requestAnimationFrame(step);
        } else {
          setTimeout(() => {
            if (this.activeModalType !== "travel") return;
            this.isLockedModal = false;
            this.close();
            this.engine.executeTravel(plan);
          }, 320);
        }
      };
      requestAnimationFrame(step);
    };

    this.bodyEl.querySelector("#btn-travel-go").onclick = () => {
      startTravel(resolveDestinationQuery(queryInput.value));
    };
    queryInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        startTravel(resolveDestinationQuery(queryInput.value));
      }
    });
    this.bodyEl.querySelectorAll(".travel-dest-btn").forEach((btn) => {
      btn.onclick = () => {
        const destObj = TRAVEL_DESTINATIONS.find((d) => d.id === btn.dataset.did);
        startTravel(destObj);
      };
    });
  }

  // === 1. 完整可拖曳、可縮放地圖 ===
  openMapModal() {
    this.open("🗺️ 國立臺灣大學校園地圖（可拖曳／滾輪縮放／點擊地標）", "map");
    const state = { zoom: 0.21, offsetX: 10, offsetY: -60, dragging: false, lastX: 0, lastY: 0 };

    this.bodyEl.innerHTML = `
      <div class="map-controls">
        <div class="btn-row compact">
          <button id="map-zoom-in" class="btn-secondary" type="button">＋ 放大</button>
          <button id="map-zoom-out" class="btn-secondary" type="button">－ 縮小</button>
          <button id="map-reset" class="btn-secondary" type="button">↺ 重置視角</button>
          <button id="map-toggle-ascii" class="btn-primary" type="button">🗺️ ASCII 文字平面圖</button>
        </div>
        <div class="muted">🔴 玩家位置 ｜ ⭐ 任務目標 ｜ 🚲/🚗 你的載具</div>
      </div>
      <div id="ascii-map-panel" class="notice-box" style="display:none;margin-bottom:10px;background:#0f172a;border:1px solid #334155;">
        <pre id="ascii-map-pre" style="margin:0;white-space:pre;overflow-x:auto;font-family:monospace;font-size:12px;line-height:1.35;color:#e2e8f0;"></pre>
      </div>
      <div class="map-modal-wrap">
        <canvas id="full-map-canvas" width="800" height="440"></canvas>
      </div>
      <div id="map-landmark-info" class="notice-box" style="margin-top:10px;background:#1e293b;border:1px solid #334155;">
        點擊地圖上的地標或建築物可查看詳細說明。
      </div>
    `;

    const canvas = this.bodyEl.querySelector("#full-map-canvas");
    const infoEl = this.bodyEl.querySelector("#map-landmark-info");
    const redraw = () => renderFullCampusMap(canvas, this.engine, state);
    redraw();

    this.bodyEl.querySelector("#map-zoom-in").onclick = () => {
      state.zoom = Math.min(1.1, state.zoom * 1.25);
      redraw();
    };
    this.bodyEl.querySelector("#map-zoom-out").onclick = () => {
      state.zoom = Math.max(0.2, state.zoom * 0.8);
      redraw();
    };
    this.bodyEl.querySelector("#map-reset").onclick = () => {
      state.zoom = 0.21;
      state.offsetX = 10;
      state.offsetY = -60;
      redraw();
    };
    const asciiPanel = this.bodyEl.querySelector("#ascii-map-panel");
    const asciiPre = this.bodyEl.querySelector("#ascii-map-pre");
    this.bodyEl.querySelector("#map-toggle-ascii").onclick = () => {
      const show = asciiPanel.style.display === "none";
      asciiPanel.style.display = show ? "block" : "none";
      if (show) {
        const floorMap = getAsciiBuildingFloorMap(this.engine.player.currentScene, this.engine.player.currentGameDateTime);
        const overview = getAsciiCampusOverview(this.engine.player.currentScene);
        asciiPre.textContent = floorMap ? `${floorMap}\n\n${overview}` : overview;
      }
    };

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.88;
      state.zoom = Math.max(0.2, Math.min(1.2, state.zoom * factor));
      redraw();
    });

    let movedDist = 0;
    canvas.addEventListener("mousedown", (e) => {
      state.dragging = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      movedDist = 0;
    });
    window.addEventListener("mousemove", (e) => {
      if (!state.dragging || this.activeModalType !== "map") return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      movedDist += Math.hypot(dx, dy);
      state.offsetX += dx;
      state.offsetY += dy;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      redraw();
    });
    window.addEventListener("mouseup", (e) => {
      if (!state.dragging) return;
      state.dragging = false;
      if (movedDist < 6 && this.activeModalType === "map") {
        const rect = canvas.getBoundingClientRect();
        const cx = ((e.clientX - rect.left) * (canvas.width / rect.width) - state.offsetX) / state.zoom;
        const cy = ((e.clientY - rect.top) * (canvas.height / rect.height) - state.offsetY) / state.zoom;
        let best = null;
        let bestD = Infinity;
        for (const lm of LANDMARKS) {
          const d = Math.hypot(cx - lm.x, cy - lm.y);
          if (d < bestD) { bestD = d; best = lm; }
        }
        if (best && bestD < 170) {
          infoEl.innerHTML = `<strong>📍 ${best.name}</strong><br/><span class="muted">${best.desc}</span>`;
        }
      }
    });
  }

  // === 2. 背包視窗 ===
  openInventoryModal() {
    this.open("🎒 玩家背包", "inventory");
    const renderInv = () => {
      const inv = this.engine.player.inventory;
      const inCombat = this.engine.mode === "combat";
      if (inv.length === 0) {
        this.bodyEl.innerHTML = `<p class="muted">背包空空如也。</p>`;
        return;
      }
      const combatBanner = inCombat
        ? `<div class="notice-box warning-notice">⚔️ <strong>戰鬥模式鎖定：</strong>戰鬥中不可從背包免費使用道具！請關閉背包，改用右側戰鬥面板的「使用道具 (1回合)」按鈕。</div>`
        : "";
      this.bodyEl.innerHTML = combatBanner + inv
        .map((entry) => {
          const def = ITEMS[entry.itemId];
          if (!def) return "";
          const isEquipped = this.engine.player.equippedWeapon === entry.itemId;
          return `
            <div class="inv-item-row">
              <div>
                <strong>${def.icon || "📦"} ${def.name} × ${entry.qty}</strong>
                ${isEquipped ? `<span class="effect-badge badge-buff">已裝備</span>` : ""}
                <div class="muted">${def.description}</div>
              </div>
              <div>
                ${
                  def.usable
                    ? `<button class="btn-primary btn-use-inv" data-id="${def.itemId}" type="button" ${
                        inCombat ? "disabled title='戰鬥中請使用戰鬥面板消耗回合使用道具'" : ""
                      }>${
                        def.equipSlot === "weapon" ? (isEquipped ? "卸下" : "裝備") : "使用"
                      }</button>`
                    : `<span class="muted" style="font-size:12px;">任務/材料</span>`
                }
              </div>
            </div>
          `;
        })
        .join("");

      this.bodyEl.querySelectorAll(".btn-use-inv").forEach((btn) => {
        btn.addEventListener("click", () => {
          const res = this.engine.useItem(btn.dataset.id);
          if (!res.ok) {
            audioService.playSfx("error");
            alert(res.message);
          } else if (res.message && (btn.dataset.id === "bime_student_id" || btn.dataset.id === "ancient_research_note" || btn.dataset.id === "mysterious_letter")) {
            this.engine.addLog(res.message, "system");
          }
          renderInv();
        });
      });
    };
    renderInv();
  }

  // === 3. 成就視窗 ===
  openAchievementsModal() {
    this.open("🏆 校園成就清單", "achievements");
    const unlockedMap = new Map(this.engine.player.achievements.map((a) => [a.id, a]));
    this.bodyEl.innerHTML = ACHIEVEMENTS.map((ach) => {
      const rec = unlockedMap.get(ach.id);
      if (rec) {
        return `
          <div class="ach-row">
            <div>
              <strong>${ach.icon} ${ach.name}</strong> <span class="effect-badge badge-buff">已解鎖</span>
              <div class="muted">${ach.description}</div>
              <div style="font-size:11px;color:#93c5fd;">解鎖時間：${rec.gameTimeText}（${rec.unlockedAt}）</div>
            </div>
          </div>
        `;
      }
      return `
        <div class="ach-row ach-locked">
          <div>
            <strong>🔒 ？？？</strong> <span class="muted">未解鎖</span>
            <div class="muted">線索：${ach.hiddenHint}</div>
          </div>
        </div>
      `;
    }).join("");
  }

  // === 4. 設定視窗（音量、操作說明、存檔、API Key 管理） ===
  openSettingsModal() {
    this.open("⚙️ 遊戲設定與系統管理", "settings");
    const ui = storageService.getUiSettings();
    const api = storageService.getApiSettings();

    this.bodyEl.innerHTML = `
      <div class="create-sections">
        <div class="create-block">
          <h3>🔊 音效與畫面設定</h3>
          <div class="form-grid two-col">
            <label>
              <span>背景音樂音量 (${Math.round(ui.bgmVolume * 100)}%)</span>
              <input id="set-bgm-vol" type="range" min="0" max="1" step="0.05" value="${ui.bgmVolume}" />
            </label>
            <label>
              <span>音效音量 (${Math.round(ui.sfxVolume * 100)}%)</span>
              <input id="set-sfx-vol" type="range" min="0" max="1" step="0.05" value="${ui.sfxVolume}" />
            </label>
          </div>
          <div class="btn-row">
            <label style="flex-direction:row;align-items:center;">
              <input id="set-muted" type="checkbox" ${ui.muted ? "checked" : ""} /> 全部靜音
            </label>
            <label style="flex-direction:row;align-items:center;">
              <input id="set-hints" type="checkbox" ${ui.showTutorialHints ? "checked" : ""} /> 顯示新手提示列
            </label>
          </div>
        </div>

        <div class="create-block">
          <div class="header-between">
            <h3>🎮 控制方式一覽</h3>
            <button id="btn-replay-tutorial" type="button" class="btn-secondary" style="padding:4px 10px;font-size:12px;">🎓 重播新手教學</button>
          </div>
          <p class="muted" style="margin-bottom:0;">
            • <strong>🚶 移動</strong>：點擊「移動」選擇台大校園或系館樓層目的地<br/>
            • <strong>🗺️ 地圖 (M) ／ 🎒 背包 (B)</strong>：快速查看地圖與背包物品<br/>
            • <strong>Enter</strong>：送出自由文字行動或對話（<strong>Shift + Enter</strong> 換行）<br/>
            • <strong>W / A / S / D</strong> 或方向鍵：僅於通緝 Undertale 閃避戰中操控紅心閃避
          </p>
        </div>

        <div class="create-block">
          <h3>🔑 LLM API 設定與金鑰管理</h3>
          <div class="form-grid two-col">
            <label>
              <span>Provider</span>
              <select id="set-api-provider">
                ${Object.values(PROVIDER_PRESETS).map((p) => `<option value="${p.id}" ${p.id === api.provider ? "selected" : ""}>${p.label}</option>`).join("")}
              </select>
            </label>
            <label>
              <span>Model</span>
              <input id="set-api-model" type="text" value="${api.model}" />
            </label>
            <label>
              <span>Endpoint</span>
              <input id="set-api-endpoint" type="text" value="${api.endpoint}" />
            </label>
            <label>
              <span>API Key（遮蔽）</span>
              <input id="set-api-key" type="password" value="${api.apiKey}" placeholder="sk-..." />
            </label>
          </div>
          <div id="set-api-status" class="status-msg"></div>
          <div class="btn-row">
            <button id="btn-set-save-api" class="btn-primary" type="button">儲存並測試 API</button>
            <button id="btn-set-clear-api" class="btn-danger-outline" type="button">清除 API Key</button>
          </div>
        </div>

        <div class="create-block">
          <h3>💾 存檔管理（Slot ${this.engine.slotId}）</h3>
          <div class="btn-row">
            <button id="btn-manual-save" class="btn-success" type="button">立即手動存檔</button>
            <button id="btn-export-cur" class="btn-secondary" type="button">匯出當前存檔 JSON</button>
            <button id="btn-back-slots" class="btn-danger-outline" type="button">儲存並返回存檔選擇</button>
          </div>
        </div>
      </div>
    `;

    const bgmInput = this.bodyEl.querySelector("#set-bgm-vol");
    const sfxInput = this.bodyEl.querySelector("#set-sfx-vol");
    const muteBox = this.bodyEl.querySelector("#set-muted");
    const hintBox = this.bodyEl.querySelector("#set-hints");

    const syncAudio = () => {
      storageService.saveUiSettings({
        bgmVolume: Number(bgmInput.value),
        sfxVolume: Number(sfxInput.value),
        muted: muteBox.checked,
        showTutorialHints: hintBox.checked,
      });
      audioService.applySettings();
      document.getElementById("tutorial-toast").style.display = hintBox.checked ? "flex" : "none";
    };
    bgmInput.oninput = syncAudio;
    sfxInput.oninput = syncAudio;
    const replayTutBtn = this.bodyEl.querySelector("#btn-replay-tutorial");
    if (replayTutBtn && this.onReplayTutorial) {
      replayTutBtn.onclick = () => {
        this.close();
        this.onReplayTutorial();
      };
    }

    muteBox.onchange = syncAudio;
    hintBox.onchange = syncAudio;

    this.bodyEl.querySelector("#btn-set-clear-api").onclick = () => {
      storageService.clearApiKey();
      this.bodyEl.querySelector("#set-api-key").value = "";
      this.bodyEl.querySelector("#set-api-status").textContent = "已清除 API Key。";
    };

    this.bodyEl.querySelector("#btn-set-save-api").onclick = async () => {
      const cfg = {
        provider: this.bodyEl.querySelector("#set-api-provider").value,
        model: this.bodyEl.querySelector("#set-api-model").value.trim() || "gpt-5-nano",
        endpoint: this.bodyEl.querySelector("#set-api-endpoint").value.trim(),
        apiKey: this.bodyEl.querySelector("#set-api-key").value.trim(),
        connectionMode: api.connectionMode || "proxy",
      };
      const st = this.bodyEl.querySelector("#set-api-status");
      st.textContent = "⏳ 測試連線中...";
      const res = await llmService.testConnection(cfg);
      if (res.ok) {
        storageService.saveApiSettings({ ...cfg, verified: true });
        st.className = "status-msg ok";
        st.textContent = `✅ ${res.message}`;
      } else {
        storageService.saveApiSettings({ ...cfg, verified: false });
        st.className = "status-msg error";
        st.textContent = `❌ ${res.message}`;
      }
    };

    this.bodyEl.querySelector("#btn-manual-save").onclick = async () => {
      await this.engine.autoSave();
      audioService.playSfx("pickup");
      alert(`已成功手動儲存至 Slot ${this.engine.slotId}！`);
    };

    this.bodyEl.querySelector("#btn-export-cur").onclick = () => {
      const obj = this.engine.exportSaveObject();
      const jsonText = storageService.exportSaveToJson(obj);
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bime_gta_slot${this.engine.slotId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    };

    this.bodyEl.querySelector("#btn-back-slots").onclick = async () => {
      await this.engine.autoSave();
      this.close();
      this.onReturnToSaves();
    };
  }

  // === 5. 商店視窗 ===
  openShopModal(shopId) {
    const shop = SHOPS[shopId];
    if (!shop) return;
    this.open(`🛒 ${shop.name}`, "shop");

    const renderShop = () => {
      const blockedByWanted = this.engine.player.wantedLevel >= 2;
      const lockedQuest = shop.requiresQuestCompleted && !this.engine.player.completedQuestIds.includes(shop.requiresQuestCompleted);
      this.bodyEl.innerHTML = `
        <div class="header-between" style="margin-bottom:10px;">
          <span class="money-tag">持有現金：$${this.engine.player.money}</span>
          ${blockedByWanted ? `<span style="color:#f87171;">⚠️ 二星以上通緝中，禁止交易！</span>` : ""}
        </div>
        ${
          lockedQuest
            ? `<div class="notice-box warning-notice">🔒 尚未解鎖此商店！請先完成 Mike 的「說說怪」健身挑戰支線。</div>`
            : shop.items
                .map((it) => {
                  const def = ITEMS[it.itemId];
                  return `
                    <div class="shop-item-row">
                      <div>
                        <strong>${def.icon} ${def.name}</strong> <span class="money-tag">$${it.price}</span>
                        <div class="muted">${def.description}</div>
                      </div>
                      <button class="btn-primary btn-buy-item" data-id="${it.itemId}" type="button" ${
                        blockedByWanted || this.engine.player.money < it.price ? "disabled" : ""
                      }>購買</button>
                    </div>
                  `;
                })
                .join("")
        }
      `;
      this.bodyEl.querySelectorAll(".btn-buy-item").forEach((btn) => {
        btn.onclick = () => {
          const res = this.engine.buyShopItem(shopId, btn.dataset.id);
          if (!res.ok) alert(res.message);
          renderShop();
        };
      });
    };
    renderShop();
  }

  // === 6. 原創工作室 3D 列印工作台 ===
  openWorkbenchModal() {
    this.open("🖨️ 知武館 201 原創工作室・3D 列印武器台", "workbench");
    const renderBench = () => {
      const iq = this.engine.getEffectiveIntelligence();
      const stage = this.engine.world.sideQuestProgress.side_lijin.stage;
      const filamentCount = this.engine.getItemCount("workshop_filament");

      this.bodyEl.innerHTML = `
        <div class="header-between" style="margin-bottom:10px;">
          <span>你的有效智商：<strong>${iq}</strong>（自製門檻：90）｜ 碳纖線材：<strong>${filamentCount}</strong></span>
          <span class="money-tag">現金：$${this.engine.player.money}</span>
        </div>
        ${
          stage < 3
            ? `<div class="notice-box warning-notice">⚠️ 請先帶 1 份「碳纖列印線材」與工作室門外的李晉完成「軍火之王」第二階段教學後才可啟動列印！</div>`
            : ""
        }
        ${CRAFT_RECIPES.map((r) => {
          const def = ITEMS[r.resultItemId];
          const matNeed = r.materials.map((m) => `${ITEMS[m.itemId].name}×${m.qty}`).join("、");
          return `
            <div class="shop-item-row">
              <div>
                <strong>${def.icon} ${r.name}</strong>（基礎傷害 ${def.weaponStats.baseDamage}）
                <div class="muted">${def.description}</div>
                <div style="font-size:12px;color:#93c5fd;">材料需求：${matNeed}</div>
              </div>
              <div class="btn-row compact">
                <button class="btn-primary btn-craft-self" data-rid="${r.recipeId}" type="button" ${
                  stage < 3 || iq < r.requiredSelfIQ ? "disabled" : ""
                }>自行列印 ($${r.selfCostMoney})</button>
                <button class="btn-secondary btn-craft-comm" data-rid="${r.recipeId}" type="button" ${
                  stage < 3 ? "disabled" : ""
                }>李晉代製 ($${r.commissionCostMoney})</button>
              </div>
            </div>
          `;
        }).join("")}
      `;

      this.bodyEl.querySelectorAll(".btn-craft-self").forEach((b) => {
        b.onclick = () => {
          const res = this.engine.craftWeapon(b.dataset.rid, "self");
          if (!res.ok) alert(res.message);
          renderBench();
        };
      });
      this.bodyEl.querySelectorAll(".btn-craft-comm").forEach((b) => {
        b.onclick = () => {
          const res = this.engine.craftWeapon(b.dataset.rid, "commission");
          if (!res.ok) alert(res.message);
          renderBench();
        };
      });
    };
    renderBench();
  }

  // === 7. 農機館教授問答 ===
  openQuizModal(quiz, actionRouter) {
    this.open(`🎓 ${quiz.profName}・隨堂專業問答（答對 +200元）`, "quiz");
    this.bodyEl.innerHTML = `
      <p style="font-size:16px;font-weight:700;margin-top:0;">${quiz.question}</p>
      <div id="quiz-options" style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
        ${quiz.options
          .map(
            (opt, idx) =>
              `<button type="button" class="btn-secondary quiz-opt-btn" data-idx="${idx}" style="text-align:left;">${String.fromCharCode(
                65 + idx
              )}. ${opt}</button>`
          )
          .join("")}
      </div>
      <div id="quiz-feedback" style="margin-top:14px;"></div>
    `;

    this.bodyEl.querySelectorAll(".quiz-opt-btn").forEach((btn) => {
      btn.onclick = () => {
        const res = actionRouter.submitProfessorQuizAnswer(Number(btn.dataset.idx));
        this.bodyEl.querySelectorAll(".quiz-opt-btn").forEach((b) => (b.disabled = true));
        const fb = this.bodyEl.querySelector("#quiz-feedback");
        fb.innerHTML = `
          <div class="notice-box" style="background:${res.correct ? "rgba(34,197,94,0.16)" : "rgba(239,68,68,0.16)"};border:1px solid ${
          res.correct ? "#22c55e" : "#ef4444"
        };">
            <strong>${res.correct ? "✅ 回答正確！獲得 200 元獎勵！" : "❌ 回答錯誤！"}</strong><br/>
            ${res.explanation || ""}
          </div>
          <button id="quiz-done-btn" class="btn-primary" type="button">確認關閉</button>
        `;
        fb.querySelector("#quiz-done-btn").onclick = () => this.close();
      };
    });
  }

  // === 8. 死亡重生／主線勝利／隱藏 Bad Ending 彈窗 ===
  openDeathModal(notice) {
    this.open("💀 重傷倒地・台大校門口重生", "death", true);
    this.bodyEl.innerHTML = `
      <p style="line-height:1.6;">${notice.narrative}</p>
      <div class="notice-box warning-notice">
        • 損失身上全部現金：<strong>$${notice.lostMoney}</strong>（金錢歸零）<br/>
        • 生命與體力已恢復至上限，暫時性負面效果已清除<br/>
        • 背包物品、武器、學生證、載具、任務與成就 <strong>全數保留</strong>
      </div>
      <button id="btn-respawn-ok" class="btn-primary" type="button">重新站起來繼續冒險</button>
    `;
    this.bodyEl.querySelector("#btn-respawn-ok").onclick = () => this.close();
  }

  openVictoryModal() {
    this.open("🚀 生機崛起・主線結局達成！", "victory", true);
    this.bodyEl.innerHTML = `
      <p style="line-height:1.7;">
        隨著最後一記重擊落下，外星意識體「艾克索斯 Prime」的共振矩陣在生機館頂樓徹底崩解！
        四大領域核心的光芒逐漸柔和，校園內的異常警報也隨之解除。<br/>
        系主任欣慰地拍了拍你的肩膀：「干得漂亮，生機系的未來有你們真是太好了。」
      </p>
      <div class="notice-box" style="background:rgba(34,197,94,0.15);border:1px solid #22c55e;">
        🏆 已解鎖主線成就【生機崛起】！通關後你依然可以自由探索台大校園、完成未完支線與收集全成就。
      </div>
      <div id="victory-review-box" class="notice-box" style="background:#1e293b;border:1px solid #475569;">
        <div class="muted">可以點擊下方按鈕，讓 LLM 根據本次真實冒險紀錄撰寫專屬回顧短文（靈感源自 nlp_lab）：</div>
        <div id="victory-review-text" style="margin-top:8px;white-space:pre-wrap;line-height:1.6;"></div>
      </div>
      <div class="btn-row">
        <button id="btn-gen-review" class="btn-primary" type="button">✨ 生成本次 AI 冒險回顧</button>
        <button id="btn-continue-postgame" class="btn-success" type="button">繼續探索台大校園</button>
      </div>
    `;

    this.bodyEl.querySelector("#btn-gen-review").onclick = async (e) => {
      const btn = e.target;
      const out = this.bodyEl.querySelector("#victory-review-text");
      if (!llmService.hasApiKey()) {
        out.textContent = "尚未設定 API Key，無法呼叫 LLM 生成冒險回顧。";
        return;
      }
      btn.disabled = true;
      out.textContent = "⏳ 正在整理你的冒險紀錄並生成回顧...";
      const facts = (this.engine.world.factLog || []).join("\n") || `玩家 ${this.engine.player.name} 完成台大生機崛起主線。`;
      const res = await llmService.generateJourneyReview(facts);
      btn.disabled = false;
      out.textContent = res.ok ? res.data || res.content : `生成失敗：${res.message}`;
    };

    this.bodyEl.querySelector("#btn-continue-postgame").onclick = () => {
      this.engine.gameEndedState = null;
      this.close();
      this.engine.autoSave();
    };
  }

  openBadEndingModal() {
    this.open("💉 Bad Ending・意識替換", "bad_ending", true);
    this.bodyEl.innerHTML = `
      <p style="line-height:1.7;color:#fca5a5;">
        你選擇與神秘組織「合作」並進入了實驗艙。在麻醉氣體與意識傳輸設備啟動的瞬間，你終於明白真相——
        組織老大要的從來不是地球救世主，而是一具全能力突破 90 的完美長生載體。<br/><br/>
        你的意識已經被徹底覆寫。這不是普通的戰鬥倒地，而是無法重生的終局（Game Over）。
      </p>
      <div class="btn-row">
        <button id="btn-bad-end-back" class="btn-danger" type="button">返回存檔選擇畫面</button>
      </div>
    `;
    this.bodyEl.querySelector("#btn-bad-end-back").onclick = () => {
      this.close();
      this.onReturnToSaves();
    };
  }
}
