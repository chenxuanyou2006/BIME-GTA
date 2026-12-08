/**
 * BIME GTA 主進入點（main.js）
 * 全文字冒險＋圖案輔助模式（純淨封面圖、NPC 頭像對話框、像素移動地圖動畫）
 */

import { GameEngine } from "./engine/gameEngine.js";
import { QuestEngine } from "./engine/questEngine.js";
import { CombatEngine } from "./engine/combatEngine.js";
import { ActionRouter } from "./engine/actionRouter.js";
import { WantedPursuitController } from "./engine/wantedPursuit.js";
import { ScreensController } from "./ui/screens.js";
import { HudController } from "./ui/hud.js";
import { RightPanelController } from "./ui/rightPanel.js";
import { ModalsController } from "./ui/modals.js";
import { TutorialGuideController } from "./ui/tutorialGuide.js";
import { audioService } from "./services/audioService.js";

const engine = new GameEngine();
const questEngine = new QuestEngine(engine);
const combatEngine = new CombatEngine(engine, questEngine);
const actionRouter = new ActionRouter(engine, questEngine, combatEngine);
const wantedPursuit = new WantedPursuitController(engine, combatEngine, actionRouter);

const hud = new HudController(engine, questEngine);
const rightPanel = new RightPanelController(engine, questEngine, combatEngine, actionRouter);
const tutorialGuide = new TutorialGuideController();

let screens = null;
const modals = new ModalsController(
  engine,
  () => {
    wantedPursuit.stop();
    tutorialGuide.finish();
    audioService.setBgmTheme("none");
    screens.showScreen("screen-saves");
  },
  () => tutorialGuide.start()
);

screens = new ScreensController(engine, () => {
  wantedPursuit.stop();
  hud.render();
  rightPanel.render();
  tutorialGuide.startIfFirstTime();
});

// === 訂閱引擎事件 ===
engine.subscribe((event, payload) => {
  if (screens.currentScreen !== "screen-game") return;

  if (event === "scene_change") {
    questEngine.checkVisitRandomQuests();
  } else if (event === "start_pursuer_combat") {
    wantedPursuit.stop();
    combatEngine.startCombatWithPursuer(payload);
  } else if (event === "quiz_started") {
    modals.openQuizModal(payload, actionRouter);
  } else if (event === "open_shop_modal") {
    modals.openShopModal(payload);
  } else if (event === "open_workbench_modal") {
    modals.openWorkbenchModal();
  } else if (event === "player_death") {
    wantedPursuit.stop();
    modals.openDeathModal(payload);
  } else if (event === "main_victory") {
    wantedPursuit.stop();
    modals.openVictoryModal();
  } else if (event === "bad_ending") {
    wantedPursuit.stop();
    modals.openBadEndingModal();
  }

  // 只要被通緝（>= 1★）且在一般模式、未開彈窗，即啟動上方 Undertale 風格追捕閃避小遊戲
  if (
    engine.player &&
    engine.player.wantedLevel >= 1 &&
    engine.mode === "general" &&
    !wantedPursuit.active &&
    !engine.gameEndedState &&
    !modals.isOpen()
  ) {
    wantedPursuit.start(engine.player.wantedLevel);
  } else if (engine.player && engine.player.wantedLevel < 1 && wantedPursuit.active) {
    wantedPursuit.stop();
  }

  hud.render();
  rightPanel.render();
});

// === 頂部工具列按鈕 ===
document.getElementById("btn-open-travel").addEventListener("click", () => modals.openTravelModal());
document.getElementById("btn-icon-map").addEventListener("click", () => modals.openMapModal());
document.getElementById("btn-icon-settings").addEventListener("click", () => modals.openSettingsModal());
document.getElementById("btn-icon-bag").addEventListener("click", () => modals.openInventoryModal());
document.getElementById("btn-icon-ach").addEventListener("click", () => modals.openAchievementsModal());
document.getElementById("btn-vehicle-toggle").addEventListener("click", () => {
  if (engine.getMountedVehicle()) {
    const res = engine.dismountVehicle();
    if (!res.ok && res.message) engine.addLog(`⚠️ ${res.message}`, "warning");
  } else {
    const res = engine.mountNearbyVehicle();
    if (!res.ok && res.message) engine.addLog(`⚠️ ${res.message}`, "warning");
  }
  hud.render();
});

// === 全域快捷鍵 ===
function isTypingInField(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

window.addEventListener("keydown", (e) => {
  if (screens.currentScreen !== "screen-game") return;

  if (e.key === "Escape") {
    if (modals.isOpen() && !modals.isLockedModal) {
      modals.close();
      return;
    }
    if (engine.mode === "npc_talk" || engine.mode === "npc_action" || engine.mode === "item") {
      actionRouter.leaveInteractionMode();
      return;
    }
  }

  if (isTypingInField(e.target) || modals.isOpen() || wantedPursuit.active) return;

  const lower = e.key.toLowerCase();
  if (lower === "m") {
    e.preventDefault();
    modals.openMapModal();
  } else if (lower === "b") {
    e.preventDefault();
    modals.openInventoryModal();
  }
});

// === 主更新迴圈（遊戲時鐘與 Undertale 追捕戰） ===
let lastTime = performance.now();
function mainLoop(now) {
  const dtSec = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (screens.currentScreen === "screen-game" && engine.player) {
    engine.tickRealtime(dtSec);
    if (wantedPursuit.active) {
      wantedPursuit.update(dtSec);
    }
  }

  requestAnimationFrame(mainLoop);
}

requestAnimationFrame(mainLoop);
