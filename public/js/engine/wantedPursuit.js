/**
 * 1★–5★ 通緝 Undertale 風格追捕閃避小遊戲（出現於遊戲畫面上方）
 * - 只要被通緝（>= 1★）皆會觸發，星數越高移動速度、校警數、彈幕密度與傷害越高
 * - 被子彈或校警擊中會扣血，生命歸零死亡
 * - 撐過 30 秒即可解除通緝！
 */

import { audioService } from "../services/audioService.js";

export class WantedPursuitController {
  constructor(engine, combatEngine, actionRouter) {
    this.engine = engine;
    this.combatEngine = combatEngine;
    this.actionRouter = actionRouter;

    this.boxEl = document.getElementById("wanted-pursuit-box");
    this.titleEl = document.getElementById("pursuit-title");
    this.timerEl = document.getElementById("pursuit-timer");
    this.hintEl = document.getElementById("pursuit-subhint");
    this.canvas = document.getElementById("pursuit-canvas");
    this.ctx = this.canvas.getContext("2d");

    this.active = false;
    this.elapsedSec = 0;
    this.surviveGoalSec = 30;
    this.heart = { x: 260, y: 95, r: 7, invulnTimer: 0 };
    this.chasers = [];
    this.bullets = [];
    this.fireTimer = 0;
    this.keys = new Set();

    this._bindKeys();
  }

  _bindKeys() {
    window.addEventListener("keydown", (e) => {
      if (!this.active) return;
      const target = e.target;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
        this.keys.add(k);
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
  }

  start(wantedLevel) {
    if (this.active) return;
    if (wantedLevel < 1) return;

    this.active = true;
    this.elapsedSec = 0;
    this.fireTimer = 0.7;
    this.bullets = [];
    this.heart = { x: 260, y: 110, r: 7, invulnTimer: 0.8 };

    const w = this.canvas.width;
    const h = this.canvas.height;
    const count = wantedLevel >= 5 ? 4 : wantedLevel >= 4 ? 3 : wantedLevel >= 2 ? 2 : 1;
    const speed = 44 + wantedLevel * 12;
    this.chasers = [];
    for (let i = 0; i < count; i++) {
      const startX = count === 1 ? w / 2 : 45 + ((w - 90) * i) / (count - 1);
      this.chasers.push({
        x: startX,
        y: 26,
        r: 11,
        speed,
      });
    }

    const dmg = 6 + wantedLevel * 2;
    this.titleEl.textContent = `🚨 ${wantedLevel}★ 通緝追捕！WASD／方向鍵操控紅心閃避（命中 -${dmg} HP）`;
    this.hintEl.textContent = `撐過 30 秒即可解除通緝！目前 ${wantedLevel}★：校警 ${count} 名，彈幕命中扣 ${dmg} 血，歸零將死亡！`;

    this.boxEl.style.display = "flex";
    audioService.setBgmTheme("combat");
    this.engine.addLog(`🚨 【觸發 ${wantedLevel}★ 通緝追捕戰】請使用 WASD／方向鍵操控畫面正上方的紅心閃避！撐過 30 秒即可解除通緝！`, "warning");
  }

  stop() {
    this.active = false;
    this.keys.clear();
    this.boxEl.style.display = "none";
  }

  update(dtSec) {
    if (!this.active || !this.engine.player || this.engine.uiPaused) return;
    const level = this.engine.player.wantedLevel;
    if (level < 1) {
      this.stop();
      return;
    }

    this.elapsedSec += dtSec;
    const remain = Math.max(0, this.surviveGoalSec - this.elapsedSec);
    this.timerEl.textContent = `剩餘 ${remain.toFixed(1)} 秒`;

    // 1. 撐過 30 秒 -> 解除通緝！
    if (this.elapsedSec >= this.surviveGoalSec) {
      this.stop();
      this.engine.clearWanted("你在追捕模式下成功閃避撐過 30 秒，順利甩開所有校警解除通緝！");
      this.engine.autoSave();
      return;
    }

    // 2. 移動紅心（WASD）
    let dx = 0;
    let dy = 0;
    if (this.keys.has("w") || this.keys.has("arrowup")) dy -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) dy += 1;
    if (this.keys.has("a") || this.keys.has("arrowleft")) dx -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) dx += 1;
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      const heartSpeed = 165;
      this.heart.x += (dx / len) * heartSpeed * dtSec;
      this.heart.y += (dy / len) * heartSpeed * dtSec;
    }
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.heart.x = Math.max(14, Math.min(w - 14, this.heart.x));
    this.heart.y = Math.max(14, Math.min(h - 14, this.heart.y));
    if (this.heart.invulnTimer > 0) this.heart.invulnTimer -= dtSec;

    // 3. 校警追捕移動與碰撞
    for (const c of this.chasers) {
      const cdx = this.heart.x - c.x;
      const cdy = this.heart.y - c.y;
      const dist = Math.hypot(cdx, cdy) || 1;
      c.x += (cdx / dist) * c.speed * dtSec;
      c.y += (cdy / dist) * c.speed * dtSec;

      if (dist < c.r + this.heart.r && this.heart.invulnTimer <= 0) {
        this._applyHitDamage(8 + level * 2, "遭校警衝撞擊中！");
        c.x = Math.max(20, Math.min(w - 20, c.x - (cdx / dist) * 28));
        c.y = Math.max(20, Math.min(h - 20, c.y - (cdy / dist) * 28));
        if (!this.active) return;
      }
    }

    // 4. 依星級發射彈幕（星數越多頻率與速度越高）
    this.fireTimer -= dtSec;
    if (this.fireTimer <= 0) {
      this.fireTimer = Math.max(0.32, 1.35 - level * 0.2);
      this._spawnBullets(level);
    }

    // 5. 更新子彈與命中扣血
    const bulletDmg = 6 + level * 2;
    const nextBullets = [];
    for (const b of this.bullets) {
      b.x += b.vx * dtSec;
      b.y += b.vy * dtSec;
      if (b.x < -10 || b.x > w + 10 || b.y < -10 || b.y > h + 10) continue;
      const d = Math.hypot(b.x - this.heart.x, b.y - this.heart.y);
      if (d < b.r + this.heart.r - 1 && this.heart.invulnTimer <= 0) {
        this._applyHitDamage(bulletDmg, "被校警彈幕擊中！");
        if (!this.active) return;
        continue;
      }
      nextBullets.push(b);
    }
    this.bullets = nextBullets;

    this._render();
  }

  _applyHitDamage(dmg, reason) {
    this.heart.invulnTimer = 0.6;
    this.engine.player.health = Math.max(0, this.engine.player.health - dmg);
    audioService.playSfx("hit");
    this.engine.addLog(`💥 ${reason} 生命 -${dmg}（剩餘 ${Math.round(this.engine.player.health)}/${this.engine.player.maxHealth}）`, "warning");
    this.engine.emit("update");
    if (this.engine.player.health <= 0) {
      this.stop();
      this.combatEngine._handlePlayerDeath();
    }
  }

  _spawnBullets(level) {
    const bulletSpeed = 95 + level * 24;
    for (const c of this.chasers) {
      const baseAng = Math.atan2(this.heart.y - c.y, this.heart.x - c.x);
      const offsets = level >= 5 ? [-0.3, 0, 0.3] : level >= 3 ? [-0.18, 0.18] : [0];
      for (const offset of offsets) {
        const ang = baseAng + offset;
        this.bullets.push({
          x: c.x,
          y: c.y,
          vx: Math.cos(ang) * bulletSpeed,
          vy: Math.sin(ang) * bulletSpeed,
          r: level >= 4 ? 4.5 : 4,
        });
      }
    }
  }

  _handleCaughtByPolice(level) {
    this.stop();
    // 生成／更新臨時校警 NPC 並進入 NPC 互動模式，讓玩家可理論或攻擊
    let policeNpc = this.engine.npcs.find((n) => n.npcId === "police_officer_active");
    const title = level >= 5 ? "特勤駐衛警" : level === 4 ? "武裝校警" : "台大校警";
    if (!policeNpc) {
      policeNpc = {
        npcId: "police_officer_active",
        name: title,
        title: `${level}★ 現場攔檢警員`,
        type: "general",
        location: this.engine.player.currentScene,
        x: this.engine.player.positionX,
        y: this.engine.player.positionY,
        health: level >= 5 ? 160 : 120,
        maxHealth: level >= 5 ? 160 : 120,
        stamina: 120,
        maxStamina: 120,
        strength: level >= 5 ? 80 : 65,
        intelligence: 75,
        appearance: 60,
        genderPresentation: "男性",
        friendliness: 15,
        fear: 5,
        alive: true,
        inventory: [],
        equippedWeapon: "wrench_3d",
        spriteColor: "#1d4ed8",
        personality: "嚴肅執行校園維安的台大駐衛警，對違法行為毫不寬貸。",
        dialogueProfile: "要求玩家配合盤查並解釋行為；若玩家態度惡劣或反抗將立刻動武。",
        statusEffects: [],
        memoryEvents: [],
        questState: {},
      };
      this.engine.npcs.push(policeNpc);
    } else {
      policeNpc.name = title;
      policeNpc.location = this.engine.player.currentScene;
      policeNpc.alive = true;
      policeNpc.health = policeNpc.maxHealth;
      policeNpc.friendliness = 15;
    }

    this.engine.addLog(`🚔 你被「${title}」追上攔住了！進入對峙互動模式：你可以嘗試用「說話」與警察理論，或選擇「攻擊」突破包圍！`, "warning");
    this.actionRouter.enterNpcMode("police_officer_active");
  }

  _render() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);

    // 淡綠色 Undertale 背景網格
    ctx.strokeStyle = "rgba(34, 197, 94, 0.16)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 26) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 26) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // 校警追捕者
    for (const c of this.chasers) {
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(Math.round(c.x - 10), Math.round(c.y - 10), 20, 20);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(Math.round(c.x - 4), Math.round(c.y - 10), 8, 4);
      ctx.fillStyle = "#ffffff";
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      ctx.fillText("警", c.x, c.y + 4);
    }

    // 子彈
    for (const b of this.bullets) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(b.x - b.r), Math.round(b.y - b.r), b.r * 2, b.r * 2);
      ctx.fillStyle = "#f87171";
      ctx.fillRect(Math.round(b.x - 1.5), Math.round(b.y - 1.5), 3, 3);
    }

    // 紅心玩家（無敵閃爍）
    if (this.heart.invulnTimer <= 0 || Math.floor(this.heart.invulnTimer * 16) % 2 === 0) {
      const hx = Math.round(this.heart.x);
      const hy = Math.round(this.heart.y);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(hx - 6, hy - 5, 5, 5);
      ctx.fillRect(hx + 1, hy - 5, 5, 5);
      ctx.fillRect(hx - 7, hy - 2, 14, 5);
      ctx.fillRect(hx - 5, hy + 3, 10, 3);
      ctx.fillRect(hx - 2, hy + 6, 4, 2);
    }
  }
}
