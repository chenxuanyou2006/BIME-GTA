/**
 * HUD 狀態列、左上圖示、右上時鐘與任務進度追蹤渲染器
 */

import { ITEMS, NEGATIVE_EFFECT_DEFS, BUFF_DEFS } from "../data/items.js";
import { formatGameDateTime } from "../engine/gameEngine.js";
import { storageService } from "../services/storageService.js";

export class HudController {
  constructor(engine, questEngine) {
    this.engine = engine;
    this.questEngine = questEngine;
    this._bindTutorial();
  }

  _bindTutorial() {
    const toast = document.getElementById("tutorial-toast");
    const uiSettings = storageService.getUiSettings();
    toast.style.display = uiSettings.showTutorialHints ? "flex" : "none";

    document.getElementById("btn-close-tutorial").addEventListener("click", () => {
      toast.style.display = "none";
      storageService.saveUiSettings({ showTutorialHints: false });
    });
  }

  render() {
    const p = this.engine.player;
    if (!p) return;

    // 左側時鐘與地點
    document.getElementById("hud-game-time").textContent = formatGameDateTime(p.currentGameDateTime);
    const mapDef = this.engine.getCurrentMap();
    document.getElementById("hud-location-name").textContent = mapDef?.isOutdoor
      ? p.currentLocation
      : mapDef?.name || p.currentLocation;

    // 載具狀態標籤與上/下車按鈕
    const vBadge = document.getElementById("hud-vehicle-badge");
    const vToggleBtn = document.getElementById("btn-vehicle-toggle");
    const mounted = this.engine.getMountedVehicle();
    const nearbyOwned = this.engine.getNearbyVehicles(250).filter((v) => v.owned);
    if (mounted) {
      vBadge.style.display = "inline-block";
      vBadge.textContent = `${mounted.type === "car" ? "🚗" : "🚲"} ${mounted.name}`;
      if (vToggleBtn) {
        vToggleBtn.style.display = "inline-block";
        vToggleBtn.textContent = "下車";
      }
    } else {
      vBadge.style.display = "none";
      if (vToggleBtn) {
        if (nearbyOwned.length > 0 && p.currentScene === "ntu_campus") {
          vToggleBtn.style.display = "inline-block";
          vToggleBtn.textContent = `${nearbyOwned[0].type === "car" ? "🚗" : "🚲"} 上車`;
        } else {
          vToggleBtn.style.display = "none";
        }
      }
    }

    // 右側狀態列
    const nameEl = document.getElementById("hud-player-name");
    nameEl.textContent = p.name;
    nameEl.title = `${p.name}（${p.genderPresentation}・${p.identity}）`;

    document.getElementById("hud-money").textContent = `$${p.money}`;

    const stars = "★".repeat(p.wantedLevel) + "☆".repeat(5 - p.wantedLevel);
    const wantedEl = document.getElementById("hud-wanted");
    wantedEl.textContent = stars;
    wantedEl.style.color = p.wantedLevel >= 4 ? "#ef4444" : p.wantedLevel >= 2 ? "#f97316" : "#facc15";

    const hpCur = Math.round(p.health);
    const stamCur = Math.round(p.stamina);
    document.getElementById("hud-hp-text").textContent = `${hpCur}/${p.maxHealth}`;
    document.getElementById("hud-hp-bar").style.width = `${Math.min(100, Math.max(0, (hpCur / p.maxHealth) * 100))}%`;

    document.getElementById("hud-stam-text").textContent = `${stamCur}/${p.maxStamina}`;
    document.getElementById("hud-stam-bar").style.width = `${Math.min(100, Math.max(0, (stamCur / p.maxStamina) * 100))}%`;

    const effStr = this.engine.getEffectiveStrength();
    const effIq = this.engine.getEffectiveIntelligence();
    document.getElementById("hud-str").textContent = effStr !== p.strength ? `${effStr}(原${p.strength})` : `${p.strength}`;
    document.getElementById("hud-iq").textContent = effIq !== p.intelligence ? `${effIq}(原${p.intelligence})` : `${p.intelligence}`;
    document.getElementById("hud-app").textContent = `${p.appearance}`;
    document.getElementById("hud-weapon").textContent = p.equippedWeapon ? ITEMS[p.equippedWeapon]?.name || "武器" : "徒手";

    // 負面效果與增益（附帶 hover 說明）
    const debuffBox = document.getElementById("hud-debuffs");
    debuffBox.innerHTML = "";
    for (const eff of p.negativeEffects) {
      const def = NEGATIVE_EFFECT_DEFS[eff.id];
      if (!def) continue;
      const span = document.createElement("span");
      span.className = `effect-badge ${def.badgeClass}`;
      span.textContent = `⚠ ${def.name}`;
      span.title = def.description;
      debuffBox.appendChild(span);
    }

    const buffBox = document.getElementById("hud-buffs");
    buffBox.innerHTML = "";
    for (const b of p.buffs) {
      const def = BUFF_DEFS[b.id];
      if (!def) continue;
      const span = document.createElement("span");
      span.className = `effect-badge ${def.badgeClass}`;
      span.textContent = `✨ ${def.name}`;
      span.title = def.description;
      buffBox.appendChild(span);
    }

    // 任務清單
    const questLines = this.questEngine.getQuestSummaryLines();
    document.getElementById("hud-quest-summary").textContent = `📜 任務進度（核心 ${this.engine.world.mainQuestProgress.coresCollected.length}/4）`;
    const listEl = document.getElementById("hud-quest-list");
    listEl.innerHTML = questLines.map((line) => `<li>${this._escape(line)}</li>`).join("");
  }

  _escape(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
  }
}
