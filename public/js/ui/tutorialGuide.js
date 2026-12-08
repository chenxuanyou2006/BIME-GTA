/**
 * 互動式新手教學關卡控制器（TutorialGuideController）
 * 逐一亮顯並聚焦遊戲畫面上各個按鈕與區域，向新手玩家介紹功能與操作方式。
 */

import { storageService } from "../services/storageService.js";
import { audioService } from "../services/audioService.js";

const TUTORIAL_STEPS = [
  {
    selector: "#btn-icon-bag",
    title: "🎒 1 / 7｜背包與「神秘的信」",
    desc: "點擊左上角「🎒 背包」（或按 B 鍵）可查看所有道具、武器與消耗品。建議先打開背包閱讀「神秘的信」，了解主線任務線索！",
    placement: "bottom",
  },
  {
    selector: "#btn-open-travel",
    title: "🚶 2 / 7｜校園移動導航",
    desc: "本作沒有直接走動按鍵，換區必須點擊「🚶 移動」，選擇台大校園或生機系館樓層目的地，系統會依距離計算體力並播放像素移動動畫。",
    placement: "bottom",
  },
  {
    selector: "#btn-icon-map",
    title: "🗺️ 3 / 7｜台大校園地圖與 ASCII 平面圖",
    desc: "點擊「🗺️ 地圖」（或按 M 鍵）可檢視台大 1:1 縮放地圖與地標資訊，還能切換「ASCII 文字平面圖」查看農機館、知武館、生機館樓層配置與目前上課教室。",
    placement: "bottom",
  },
  {
    selector: ".status-panel",
    title: "📊 4 / 7｜角色狀態列與任務抽屜",
    desc: "這裡顯示你的❤️生命 (HP)、⚡體力 (SP)、金錢、通緝星級 (★)、力量／智商／容貌，以及右側可展開的「📜 任務進度」抽屜。若被通緝，畫面最上方還會觸發 Undertale 閃避戰！",
    placement: "bottom",
  },
  {
    selector: "#location-nearby-bar",
    title: "📍 5 / 7｜現場人物與互動快捷列",
    desc: "顯示當前地點附近的 NPC、物件、載具與建築出入口。點擊 NPC 可進入頭像對話框（先聊 1–2 句才會觸發任務喔！）；點擊建築門禁可刷「生機學生證」進出各館。",
    placement: "bottom",
  },
  {
    selector: "#narrative-log",
    title: "📜 6 / 7｜冒險敘事日誌",
    desc: "所有探索發現、NPC 對話、戰鬥攻防與系統判定都會記錄在這裡，同時自動同步匯出到專案的 output 資料夾供你保存回顧。",
    placement: "top",
  },
  {
    selector: ".input-panel",
    title: "⌨️ 7 / 7｜高自由度文字行動輸入區",
    desc: "在這裡輸入任何人類做得到的自由行動或對話（例如「環顧四周」、「打開抽屜」、「問候陳宣佑」），按 Enter 送出！上方也有快捷建議詞可直接點擊填入。",
    placement: "top",
  },
];

export class TutorialGuideController {
  constructor() {
    this.ringEl = document.getElementById("tutorial-highlight-ring");
    this.cardEl = document.getElementById("tutorial-guide-card");
    this.titleEl = document.getElementById("tutorial-card-title");
    this.descEl = document.getElementById("tutorial-card-desc");
    this.stepEl = document.getElementById("tutorial-card-step");
    this.prevBtn = document.getElementById("btn-tut-prev");
    this.nextBtn = document.getElementById("btn-tut-next");
    this.skipBtn = document.getElementById("btn-tut-skip");

    this.active = false;
    this.stepIndex = 0;
    this.currentTarget = null;

    this._bindEvents();
  }

  _bindEvents() {
    if (!this.cardEl) return;
    this.prevBtn.addEventListener("click", () => {
      if (this.stepIndex > 0) {
        audioService.playSfx("click");
        this.stepIndex -= 1;
        this._renderStep();
      }
    });
    this.nextBtn.addEventListener("click", () => {
      audioService.playSfx("click");
      if (this.stepIndex < TUTORIAL_STEPS.length - 1) {
        this.stepIndex += 1;
        this._renderStep();
      } else {
        this.finish();
      }
    });
    this.skipBtn.addEventListener("click", () => {
      audioService.playSfx("click");
      this.finish();
    });
    window.addEventListener("resize", () => {
      if (this.active) this._positionOverlay();
    });
  }

  startIfFirstTime() {
    const ui = storageService.getUiSettings();
    if (ui.tutorialCompleted) return;
    this.start();
  }

  start() {
    if (!this.cardEl || !this.ringEl) return;
    this.active = true;
    this.stepIndex = 0;
    this.ringEl.style.display = "block";
    this.cardEl.style.display = "block";
    this._renderStep();
  }

  finish() {
    this.active = false;
    if (this.currentTarget) {
      this.currentTarget.classList.remove("tutorial-focus-target");
      this.currentTarget = null;
    }
    if (this.ringEl) this.ringEl.style.display = "none";
    if (this.cardEl) this.cardEl.style.display = "none";
    storageService.saveUiSettings({ tutorialCompleted: true });
  }

  _renderStep() {
    const step = TUTORIAL_STEPS[this.stepIndex];
    if (!step) {
      this.finish();
      return;
    }
    if (this.currentTarget) {
      this.currentTarget.classList.remove("tutorial-focus-target");
    }
    const target = document.querySelector(step.selector);
    this.currentTarget = target || null;
    if (this.currentTarget) {
      this.currentTarget.classList.add("tutorial-focus-target");
    }

    this.titleEl.textContent = step.title;
    this.descEl.textContent = step.desc;
    this.stepEl.textContent = `新手教學 ${this.stepIndex + 1} / ${TUTORIAL_STEPS.length}`;
    this.prevBtn.disabled = this.stepIndex === 0;
    this.nextBtn.textContent = this.stepIndex === TUTORIAL_STEPS.length - 1 ? "完成教學 🎉" : "下一步 →";

    this._positionOverlay();
  }

  _positionOverlay() {
    if (!this.active || !this.ringEl || !this.cardEl) return;
    const step = TUTORIAL_STEPS[this.stepIndex];
    const target = this.currentTarget;
    if (!target) return;

    const rect = target.getBoundingClientRect();
    const pad = 6;
    this.ringEl.style.left = `${Math.max(4, rect.left - pad)}px`;
    this.ringEl.style.top = `${Math.max(4, rect.top - pad)}px`;
    this.ringEl.style.width = `${Math.max(24, rect.width + pad * 2)}px`;
    this.ringEl.style.height = `${Math.max(24, rect.height + pad * 2)}px`;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(390, vw - 24);
    this.cardEl.style.width = `${cardW}px`;
    const cardH = this.cardEl.offsetHeight || 175;

    let left = Math.max(12, Math.min(vw - cardW - 12, rect.left));
    let top;
    if (step.placement === "top") {
      top = Math.max(12, rect.top - cardH - 14);
    } else {
      top = Math.min(vh - cardH - 12, rect.bottom + 14);
      if (top + cardH > vh - 12) {
        top = Math.max(12, rect.top - cardH - 14);
      }
    }
    this.cardEl.style.left = `${left}px`;
    this.cardEl.style.top = `${top}px`;
  }
}
