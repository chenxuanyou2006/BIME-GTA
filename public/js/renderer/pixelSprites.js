/**
 * 像素美術精靈與標題背景繪製器
 * 使用離屏像素格子繪圖確保所有角色、載具、Boss 與建築物具備清晰彩色像素風格
 */

export function drawPixelTitleScene(ctx, w, h, timeSec) {
  ctx.imageSmoothingEnabled = false;
  // 漸層黃昏/晴空像素背景
  const skyBands = ["#1e1b4b", "#312e81", "#4338ca", "#0284c7", "#38bdf8", "#7dd3fc"];
  const bandH = Math.ceil((h * 0.65) / skyBands.length);
  skyBands.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * bandH, w, bandH + 2);
  });

  // 像素雲朵動畫
  const clouds = [
    { baseX: 120, y: 70, scale: 3, speed: 10 },
    { baseX: 480, y: 110, scale: 4, speed: 7 },
    { baseX: 820, y: 55, scale: 3, speed: 12 },
  ];
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (const c of clouds) {
    const cx = ((c.baseX + timeSec * c.speed) % (w + 180)) - 90;
    const s = c.scale;
    ctx.fillRect(cx, c.y, 26 * s, 8 * s);
    ctx.fillRect(cx + 5 * s, c.y - 5 * s, 16 * s, 6 * s);
    ctx.fillRect(cx + 9 * s, c.y - 8 * s, 8 * s, 4 * s);
  }

  // 遠景台北山脈剪影
  ctx.fillStyle = "#1e3a5f";
  for (let x = 0; x < w; x += 48) {
    const mh = 55 + Math.sin(x * 0.015) * 26 + Math.cos(x * 0.04) * 14;
    ctx.fillRect(x, h * 0.62 - mh, 50, mh + 10);
  }

  // 地面與椰林大道石板路
  ctx.fillStyle = "#166534";
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  ctx.fillStyle = "#475569";
  ctx.fillRect(0, h * 0.76, w, h * 0.24);
  ctx.fillStyle = "#64748b";
  for (let x = 0; x < w; x += 64) {
    ctx.fillRect(x + 8, h * 0.84, 34, 8);
  }

  // 左側：農機館（紅磚風格）
  const agX = w * 0.08;
  const agY = h * 0.42;
  ctx.fillStyle = "#7c2d12";
  ctx.fillRect(agX, agY, 170, 120);
  ctx.fillStyle = "#c2410c";
  ctx.fillRect(agX - 6, agY - 14, 182, 18);
  ctx.fillStyle = "#fed7aa";
  ctx.fillRect(agX + 8, agY + 12, 154, 96);
  ctx.fillStyle = "#9a3412";
  for (let wx = 0; wx < 4; wx++) {
    for (let wy = 0; wy < 2; wy++) {
      ctx.fillStyle = (wx + wy) % 2 === 0 ? "#fef08a" : "#38bdf8";
      ctx.fillRect(agX + 20 + wx * 36, agY + 24 + wy * 34, 20, 20);
    }
  }

  // 中央主體：生機館（鄭江樓）氣派現代像素建築
  const bmX = w * 0.33;
  const bmY = h * 0.25;
  const bmW = Math.min(380, w * 0.36);
  const bmH = h * 0.42;
  // 建築陰影（2.5D 立體層）
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(bmX + 14, bmY + 14, bmW, bmH);
  // 主牆面
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(bmX, bmY, bmW, bmH);
  // 屋頂與生機系青綠色鋼構
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(bmX - 10, bmY - 18, bmW + 20, 26);
  ctx.fillStyle = "#14b8a6";
  ctx.fillRect(bmX + 18, bmY - 34, bmW - 36, 18);
  // 玻璃帷幕窗格（帶夜光動畫）
  const cols = 6;
  const rows = 4;
  const cellW = Math.floor((bmW - 44) / cols);
  const cellH = Math.floor((bmH - 76) / rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = Math.sin(timeSec * 1.5 + r * 2 + c) > -0.2;
      ctx.fillStyle = lit ? "#bae6fd" : "#1e293b";
      ctx.fillRect(bmX + 22 + c * cellW, bmY + 24 + r * cellH, cellW - 8, cellH - 10);
      if (lit) {
        ctx.fillStyle = "#fef9c3";
        ctx.fillRect(bmX + 24 + c * cellW, bmY + 26 + r * cellH, 6, 4);
      }
    }
  }
  // 生機館大門與「NTU BIME」像素招牌
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(bmX + bmW * 0.36, bmY + bmH - 52, bmW * 0.28, 52);
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(bmX + bmW * 0.38, bmY + bmH - 46, bmW * 0.24, 46);
  ctx.fillStyle = "#064e3b";
  ctx.fillRect(bmX + bmW * 0.24, bmY - 8, bmW * 0.52, 22);
  ctx.fillStyle = "#5eead4";
  ctx.font = "bold 13px monospace";
  ctx.textAlign = "center";
  ctx.fillText("NTU BIME 鄭江樓", bmX + bmW * 0.5, bmY + 8);

  // 右側：知武館（藍色經典建築）
  const zwX = w * 0.74;
  const zwY = h * 0.38;
  ctx.fillStyle = "#1e3a8a";
  ctx.fillRect(zwX - 6, zwY - 12, 182, 16);
  ctx.fillStyle = "#dbeafe";
  ctx.fillRect(zwX, zwY, 170, 140);
  for (let wx = 0; wx < 4; wx++) {
    for (let wy = 0; wy < 3; wy++) {
      ctx.fillStyle = "#60a5fa";
      ctx.fillRect(zwX + 18 + wx * 36, zwY + 18 + wy * 34, 22, 22);
    }
  }

  // 像素大王椰子樹
  const palmPositions = [w * 0.04, w * 0.27, w * 0.70, w * 0.93];
  for (const px of palmPositions) {
    drawPixelPalm(ctx, px, h * 0.75, 1.35, timeSec);
  }
}

export function drawPixelPalm(ctx, x, y, scale = 1, timeSec = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // 地面陰影
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(-14, -4, 28, 9);
  // 樹幹（節狀）
  ctx.fillStyle = "#78350f";
  ctx.fillRect(-4, -52, 8, 52);
  ctx.fillStyle = "#92400e";
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(-5, -10 - i * 8, 10, 4);
  }
  // 搖曳棕櫚葉
  const sway = Math.sin(timeSec * 2 + x * 0.05) * 2.5;
  ctx.fillStyle = "#15803d";
  ctx.fillRect(-26 + sway, -60, 24, 7);
  ctx.fillRect(2 + sway, -60, 24, 7);
  ctx.fillRect(-20 + sway, -70, 40, 8);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(-14 + sway, -76, 28, 7);
  ctx.fillRect(-30 + sway, -53, 12, 6);
  ctx.fillRect(18 + sway, -53, 12, 6);
  ctx.restore();
}

export function drawPixelFuBell(ctx, x, y, timeSec = 0) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  // 底座石階與陰影
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(-14, 6, 28, 8);
  ctx.fillStyle = "#94a3b8";
  ctx.fillRect(-12, 2, 24, 6);
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(-9, -1, 18, 4);
  // 四根經典紅柱與橫樑
  ctx.fillStyle = "#b91c1c";
  ctx.fillRect(-9, -20, 3, 20);
  ctx.fillRect(6, -20, 3, 20);
  ctx.fillStyle = "#7f1d1d";
  ctx.fillRect(-11, -22, 22, 3);
  // 古典涼亭屋頂
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(-13, -26, 26, 5);
  ctx.fillStyle = "#b45309";
  ctx.fillRect(-9, -30, 18, 4);
  ctx.fillStyle = "#f59e0b";
  ctx.fillRect(-3, -33, 6, 3);
  // 中央銅鐘（微幅擺動）
  const swing = Math.sin(timeSec * 2.2) * 0.8;
  ctx.fillStyle = "#d97706";
  ctx.fillRect(-3 + swing, -16, 6, 8);
  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(-4 + swing, -9, 8, 2);
  // 傅鐘標牌
  ctx.font = "bold 9px 'Noto Sans TC', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(0,0,0,0.8)";
  ctx.fillRect(-16, -45, 32, 11);
  ctx.fillStyle = "#fde047";
  ctx.fillText("🔔 傅鐘", 0, -37);
  ctx.restore();
}

export function drawPixelCharacter(ctx, x, y, opts = {}) {
  const {
    shirtColor = "#2563eb",
    hairColor = "#1e293b",
    skinColor = "#fcd5b5",
    facing = "down",
    walkFrame = 0,
    isPlayer = false,
    isYeeha = false,
    isPolice = false,
    isMib = false,
    equippedWeaponKind = null,
    label = "",
    hpRatio = null,
    scale = 1,
  } = opts;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (scale !== 1) ctx.scale(scale, scale);

  // 2.5D 腳底陰影
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.fillRect(-10, 10, 20, 6);

  const bob = walkFrame ? (Math.sin(walkFrame * 0.4) > 0 ? -1 : 1) : 0;

  // 腿部
  const legOffset = walkFrame ? Math.sin(walkFrame * 0.45) * 3 : 0;
  ctx.fillStyle = isMib ? "#020617" : isPolice ? "#1e3a8a" : "#334155";
  ctx.fillRect(-6, 4 + legOffset, 5, 9);
  ctx.fillRect(1, 4 - legOffset, 5, 9);

  // 身體
  ctx.fillStyle = isMib ? "#0f172a" : isPolice ? "#1d4ed8" : shirtColor;
  ctx.fillRect(-8, -8 + bob, 16, 13);

  // 特殊衣飾
  if (isPlayer) {
    // 生機系青綠色領口徽章
    ctx.fillStyle = "#14b8a6";
    ctx.fillRect(-3, -6 + bob, 6, 4);
  }
  if (isYeeha) {
    // 醒目電玩開發者條紋
    ctx.fillStyle = "#fde047";
    ctx.fillRect(-8, -4 + bob, 16, 3);
  }
  if (isPolice) {
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-2, -6 + bob, 4, 4);
  }

  // 頭部
  ctx.fillStyle = skinColor;
  ctx.fillRect(-7, -21 + bob, 14, 13);

  // 頭髮 / 帽子
  ctx.fillStyle = isPolice ? "#0f172a" : isYeeha ? "#f43f5e" : hairColor;
  ctx.fillRect(-8, -24 + bob, 16, 6);
  if (facing !== "up") {
    // 臉部眼睛
    ctx.fillStyle = isYeeha || isMib ? "#0f172a" : "#0f172a";
    if (isYeeha || isMib) {
      // 墨鏡
      ctx.fillRect(-6, -16 + bob, 5, 3);
      ctx.fillRect(1, -16 + bob, 5, 3);
      ctx.fillRect(-1, -15 + bob, 2, 1);
    } else {
      const ex = facing === "left" ? -1 : facing === "right" ? 1 : 0;
      ctx.fillRect(-4 + ex, -16 + bob, 2, 3);
      ctx.fillRect(2 + ex, -16 + bob, 2, 3);
    }
  }

  // 手持武器視覺
  if (equippedWeaponKind) {
    ctx.fillStyle = equippedWeaponKind === "firearm" ? "#38bdf8" : equippedWeaponKind === "blade" ? "#e2e8f0" : "#f59e0b";
    ctx.fillRect(8, -6 + bob, 9, 4);
  }

  // 名稱與血條
  if (label) {
    ctx.font = "bold 11px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "center";
    const textW = ctx.measureText(label).width + 8;
    ctx.fillStyle = isPlayer ? "rgba(15, 118, 110, 0.85)" : "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(-textW / 2, -39, textW, 14);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(label, 0, -28);
  }

  if (hpRatio !== null && hpRatio < 1) {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-14, -44, 28, 4);
    ctx.fillStyle = hpRatio > 0.4 ? "#22c55e" : "#ef4444";
    ctx.fillRect(-13, -43, Math.round(26 * Math.max(0, hpRatio)), 2);
  }

  ctx.restore();
}

export function drawPixelBoss(ctx, x, y, npc, timeSec, scale = 1) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (scale !== 1) ctx.scale(scale, scale);
  const pulse = Math.sin(timeSec * 4) * 2;

  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.fillRect(-20, 14, 40, 9);

  if (npc.bossTag === "final_alien_boss") {
    // 外星意識體 Boss
    ctx.fillStyle = "#581c87";
    ctx.fillRect(-18, -22 + pulse, 36, 36);
    ctx.fillStyle = "#a855f7";
    ctx.fillRect(-14, -26 + pulse, 28, 30);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-8, -16 + pulse, 6, 6);
    ctx.fillRect(2, -16 + pulse, 6, 6);
    ctx.fillStyle = "#f0abfc";
    ctx.fillRect(-22, -6 - pulse, 6, 18);
    ctx.fillRect(16, -6 - pulse, 6, 18);
  } else if (npc.bossTag === "mech_core_boss") {
    // 暴走機械臂 Boss
    ctx.fillStyle = "#475569";
    ctx.fillRect(-18, -16, 36, 30);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(-14, -22, 28, 10);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(-5, -10, 10, 8);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(-24, -10 + pulse, 8, 22);
    ctx.fillRect(16, -10 - pulse, 8, 22);
  } else {
    // Yeeha 三隻大蟲 Boss（水/書本/毒）
    ctx.fillStyle = npc.spriteColor || "#22c55e";
    ctx.fillRect(-18, -10 + pulse, 36, 22);
    ctx.fillRect(-14, -18 + pulse, 28, 12);
    // 觸角
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(-10, -25 + pulse, 3, 7);
    ctx.fillRect(7, -25 + pulse, 3, 7);
    // 眼睛
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(-9, -14 + pulse, 5, 5);
    ctx.fillRect(4, -14 + pulse, 5, 5);
  }

  ctx.font = "bold 11px 'Noto Sans TC', sans-serif";
  ctx.textAlign = "center";
  const label = `⚠ ${npc.name}`;
  const tw = ctx.measureText(label).width + 10;
  ctx.fillStyle = "rgba(127, 29, 29, 0.88)";
  ctx.fillRect(-tw / 2, -46, tw, 15);
  ctx.fillStyle = "#fef2f2";
  ctx.fillText(label, 0, -34);

  ctx.restore();
}

export function drawPixelVehicle(ctx, v, isNight = false, scale = 1) {
  ctx.save();
  ctx.translate(Math.round(v.x), Math.round(v.y));
  if (scale !== 1) ctx.scale(scale, scale);

  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(-16, 8, 32, 7);

  if (v.type === "bicycle") {
    // 兩個輪子
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-13, 0, 8, 8);
    ctx.fillRect(5, 0, 8, 8);
    // 車架
    ctx.fillStyle = v.color || "#38bdf8";
    ctx.fillRect(-9, -5, 18, 4);
    ctx.fillRect(-2, -10, 4, 8);
    ctx.fillRect(6, -11, 5, 4);
  } else {
    // 汽車（2.5D俯視像素車體）
    ctx.fillStyle = v.color || "#e2e8f0";
    ctx.fillRect(-20, -10, 40, 20);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(-10, -7, 20, 14);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-17, 9, 8, 4);
    ctx.fillRect(9, 9, 8, 4);
    if (isNight) {
      ctx.fillStyle = "rgba(254, 240, 138, 0.35)";
      ctx.fillRect(20, -8, 22, 16);
    }
  }

  ctx.font = "10px 'Noto Sans TC', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = v.owned ? "#4ade80" : v.locked ? "#fbbf24" : "#bae6fd";
  ctx.fillText(v.owned ? "★我的載具" : v.locked ? "🔒" : "🚲", 0, -15);
  ctx.restore();
}

const PORTRAIT_ASSET_MAP = {
  yeeha: "/assets/portraits/yeeha.png",
  liao_haoyu: "/assets/portraits/liao_haoyu.png",
  li_jin: "/assets/portraits/li_jin.png",
  boss_bug_lake: "/assets/portraits/boss_bug_lake.png",
  boss_bug_library: "/assets/portraits/boss_bug_library.png",
  boss_bug_rooftop: "/assets/portraits/boss_bug_rooftop.png",
  boss_alien_prime: "/assets/portraits/boss_alien_prime.png",
};

const _portraitImgCache = {};

function getPortraitImage(npcId, onLoadRedraw) {
  const src = PORTRAIT_ASSET_MAP[npcId];
  if (!src || typeof Image === "undefined") return null;
  if (!_portraitImgCache[npcId]) {
    const img = new Image();
    img.src = src;
    _portraitImgCache[npcId] = img;
  }
  const img = _portraitImgCache[npcId];
  if (img.complete && img.naturalWidth > 0) return img;
  if (onLoadRedraw) {
    img.addEventListener("load", onLoadRedraw, { once: true });
  }
  return null;
}

/**
 * 繪製 NPC 互動頭像（含專屬像素頭像圖片＋同風格細緻像素卡框角色繪製）
 */
export function drawNpcPortrait(canvas, npc) {
  if (!canvas || !npc) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.imageSmoothingEnabled = false;

  // 外層鋼鐵質感邊框（對齊上傳參考圖的像素角色卡框風格）
  ctx.fillStyle = "#0b0f19";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#64748b";
  ctx.fillRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(3, 3, w - 6, 1);
  ctx.fillRect(3, 3, 1, h - 6);
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(4, 4, w - 8, h - 8);

  // 若有專屬頭像圖檔則直接繪製於框內
  const customImg = getPortraitImage(npc.npcId, () => drawNpcPortrait(canvas, npc));
  if (customImg) {
    ctx.drawImage(customImg, 5, 5, w - 10, h - 10);
    return;
  }

  // 深色漸層背景
  const grad = ctx.createLinearGradient(0, 5, 0, h - 5);
  grad.addColorStop(0, "#1e3a5f");
  grad.addColorStop(1, "#0f172a");
  ctx.fillStyle = grad;
  ctx.fillRect(5, 5, w - 10, h - 10);

  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2) + 4;
  const s = Math.max(2, Math.floor(w / 26));

  const isPolice = npc.npcId?.includes("police") || npc.npcId?.includes("pursuer");
  const isMib = npc.npcId === "mib_agent";
  const isMystery = npc.npcId === "mystery_npc";
  const isDean = npc.npcId === "dean";
  const isProf = npc.type === "professor" || isDean;
  const isFemale = npc.genderPresentation === "女性" || npc.npcId === "shan_shan" || npc.npcId === "lin_yawen" || npc.npcId === "stu_palm_1" || npc.npcId === "nurse_npc";

  // 身體、衣領與陰影
  const coatColor = isMib ? "#0f172a" : isPolice ? "#1e40af" : isMystery ? "#334155" : npc.spriteColor || "#475569";
  ctx.fillStyle = "#090d16";
  ctx.fillRect(cx - 10 * s - 1, cy + 4 * s - 1, 20 * s + 2, 11 * s);
  ctx.fillStyle = coatColor;
  ctx.fillRect(cx - 10 * s, cy + 4 * s, 20 * s, 10 * s);
  // 衣服斜紋/陰影
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(cx + 3 * s, cy + 4 * s, 7 * s, 10 * s);
  // 白襯衫領口
  ctx.fillStyle = "#f1f5f9";
  ctx.fillRect(cx - 4 * s, cy + 4 * s, 8 * s, 3 * s);
  ctx.fillRect(cx - 2 * s, cy + 7 * s, 4 * s, 2 * s);
  if (isDean || isProf) {
    ctx.fillStyle = isDean ? "#dc2626" : "#0284c7";
    ctx.fillRect(cx - s, cy + 5 * s, 2 * s, 7 * s);
  }
  if (isPolice) {
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cx - 6 * s, cy + 6 * s, 3 * s, 2 * s);
  }

  // 脖子與下巴陰影
  ctx.fillStyle = isMystery ? "#64748b" : "#d99b72";
  ctx.fillRect(cx - 3 * s, cy + 1 * s, 6 * s, 4 * s);

  // 臉部輪廓（帶黑線描邊與兩側立體陰影）
  ctx.fillStyle = "#111827";
  ctx.fillRect(cx - 7 * s, cy - 9 * s, 14 * s, 12 * s);
  ctx.fillStyle = isMystery ? "#94a3b8" : "#f5be98";
  ctx.fillRect(cx - 6 * s, cy - 8 * s, 12 * s, 10 * s);
  // 臉頰立體高光與陰影
  ctx.fillStyle = isMystery ? "#cbd5e1" : "#fbd3b6";
  ctx.fillRect(cx - 4 * s, cy - 6 * s, 7 * s, 6 * s);
  ctx.fillStyle = isMystery ? "#64748b" : "#e0a078";
  ctx.fillRect(cx + 3 * s, cy - 7 * s, 3 * s, 8 * s);
  // 耳朵
  ctx.fillStyle = isMystery ? "#64748b" : "#e5a982";
  ctx.fillRect(cx - 7 * s, cy - 4 * s, 1 * s, 3 * s);
  ctx.fillRect(cx + 6 * s, cy - 4 * s, 1 * s, 3 * s);

  // 頭髮（帶分層與高光）
  const hairCol = isPolice ? "#0f172a" : isDean ? "#94a3b8" : isMystery ? "#1e293b" : isFemale ? "#3b2314" : "#111827";
  ctx.fillStyle = hairCol;
  ctx.fillRect(cx - 7 * s, cy - 11 * s, 14 * s, 4 * s);
  ctx.fillRect(cx - 7 * s, cy - 8 * s, 2 * s, isFemale ? 10 * s : 4 * s);
  ctx.fillRect(cx + 5 * s, cy - 8 * s, 2 * s, isFemale ? 10 * s : 4 * s);
  // 瀏海細節
  ctx.fillRect(cx - 5 * s, cy - 8 * s, 3 * s, 2 * s);
  ctx.fillRect(cx + 1 * s, cy - 8 * s, 4 * s, 2 * s);
  // 頭髮反光
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(cx - 4 * s, cy - 10 * s, 5 * s, 1 * s);

  if (isPolice) {
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(cx - 7 * s, cy - 12 * s, 14 * s, 4 * s);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cx - s, cy - 11 * s, 2 * s, 2 * s);
    ctx.fillStyle = "#020617";
    ctx.fillRect(cx - 8 * s, cy - 8 * s, 16 * s, 1.5 * s);
  }

  // 眉毛
  ctx.fillStyle = "#111827";
  ctx.fillRect(cx - 5 * s, cy - 5 * s, 3 * s, 1 * s);
  ctx.fillRect(cx + 2 * s, cy - 5 * s, 3 * s, 1 * s);

  // 眼睛 / 墨鏡 / 眼鏡
  if (isMib) {
    ctx.fillStyle = "#020617";
    ctx.fillRect(cx - 5 * s, cy - 4 * s, 4 * s, 3 * s);
    ctx.fillRect(cx + 1 * s, cy - 4 * s, 4 * s, 3 * s);
    ctx.fillRect(cx - 1 * s, cy - 3 * s, 2 * s, 1 * s);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(cx - 4 * s, cy - 3 * s, 1 * s, 1 * s);
    ctx.fillRect(cx + 2 * s, cy - 3 * s, 1 * s, 1 * s);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx - 5 * s, cy - 3 * s, 3 * s, 2 * s);
    ctx.fillRect(cx + 2 * s, cy - 3 * s, 3 * s, 2 * s);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(cx - 4 * s, cy - 3 * s, 2 * s, 2 * s);
    ctx.fillRect(cx + 2 * s, cy - 3 * s, 2 * s, 2 * s);
    if (isProf) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 5.5 * s, cy - 4 * s, 4 * s, 3.5 * s);
      ctx.strokeRect(cx + 1.5 * s, cy - 4 * s, 4 * s, 3.5 * s);
    }
  }

  // 鼻子陰影與嘴巴（依友好度變化）
  ctx.fillStyle = "#c9835b";
  ctx.fillRect(cx, cy - 1 * s, 1 * s, 1.5 * s);
  ctx.fillStyle = "#7f1d1d";
  if ((npc.friendliness ?? 50) >= 65) {
    ctx.fillRect(cx - 2 * s, cy + 0.5 * s, 4 * s, 1.5 * s);
  } else if ((npc.friendliness ?? 50) <= 25) {
    ctx.fillRect(cx - 2 * s, cy + 1 * s, 4 * s, 1 * s);
  } else {
    ctx.fillRect(cx - 1.5 * s, cy + 0.5 * s, 3 * s, 1 * s);
  }
}
