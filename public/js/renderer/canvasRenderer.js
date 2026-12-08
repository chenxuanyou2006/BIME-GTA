/**
 * 2.5D 俯視開放世界與 Undertale 風格室內場景渲染器
 * 支援攝影機跟隨、建築立體屋頂與陰影、早晚色調與燈光、互動提示框與可拖曳縮放完整地圖渲染
 */

import { MAPS, LANDMARKS, CAMPUS_SIZE } from "../data/maps.js";
import { NTU_ROAD_POLYLINES, NTU_PLACES, NTU_BUILDINGS, FU_BELL_POS } from "../data/ntuCampusGeo.js";
import { ITEMS } from "../data/items.js";
import { getHourOfDay, dist } from "../engine/gameEngine.js";
import { drawPixelPalm, drawPixelCharacter, drawPixelBoss, drawPixelVehicle, drawPixelFuBell } from "./pixelSprites.js";

const FLOOR_THEMES = {
  campus: { bg: "#2e7d32", grid: "#276b2b" },
  tile_warm: { bg: "#fef3c7", grid: "#fde68a" },
  tile_cool: { bg: "#e2e8f0", grid: "#cbd5e1" },
  wood: { bg: "#92400e", grid: "#78350f" },
  workshop: { bg: "#475569", grid: "#334155" },
  modern: { bg: "#f1f5f9", grid: "#cbd5e1" },
  lab: { bg: "#ecfeff", grid: "#cffafe" },
  library: { bg: "#78350f", grid: "#451a03" },
  gym: { bg: "#1e293b", grid: "#334155" },
  clinic: { bg: "#fff1f2", grid: "#ffe4e6" },
  concrete: { bg: "#64748b", grid: "#475569" },
  arena: { bg: "#1e1b4b", grid: "#312e81" },
  prison: { bg: "#18181b", grid: "#27272a" },
};

export class CanvasRenderer {
  constructor(canvas, engine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.engine = engine;
    this.cameraX = 0;
    this.cameraY = 0;
    this.walkFrame = 0;
    this._campusStaticCanvas = null;
  }

  _getCampusStaticLayer(mapDef) {
    if (this._campusStaticCanvas) return this._campusStaticCanvas;
    const off = document.createElement("canvas");
    off.width = mapDef.width;
    off.height = mapDef.height;
    const octx = off.getContext("2d");
    octx.imageSmoothingEnabled = false;

    // 1. 綠地底色與微像素方格
    octx.fillStyle = "#266b2d";
    octx.fillRect(0, 0, mapDef.width, mapDef.height);
    octx.fillStyle = "#226128";
    for (let x = 0; x < mapDef.width; x += 64) {
      for (let y = 0; y < mapDef.height; y += 64) {
        if (((x / 64) + (y / 64)) % 2 === 0) {
          octx.fillRect(x, y, 64, 64);
        }
      }
    }

    // 2. 草坪區
    for (const lawn of mapDef.lawns || []) {
      octx.fillStyle = "#16a34a";
      octx.fillRect(lawn.x, lawn.y, lawn.w, lawn.h);
      octx.fillStyle = "#22c55e";
      octx.fillRect(lawn.x + 6, lawn.y + 6, lawn.w - 12, lawn.h - 12);
    }

    // 3. 一比一真實台大路網（OSMnx 4534 條道路線段：先畫深色路緣，再畫柏油路面）
    octx.lineCap = "round";
    octx.lineJoin = "round";

    const strokeAllRoads = (color, width) => {
      octx.strokeStyle = color;
      octx.lineWidth = width;
      octx.beginPath();
      for (const poly of NTU_ROAD_POLYLINES) {
        if (poly.length < 4) continue;
        octx.moveTo(poly[0], poly[1]);
        for (let i = 2; i < poly.length; i += 2) {
          octx.lineTo(poly[i], poly[i + 1]);
        }
      }
      octx.stroke();
    };

    strokeAllRoads("#334155", 26);
    strokeAllRoads("#64748b", 18);

    // 椰林大道主軸強調
    octx.strokeStyle = "#78716c";
    octx.lineWidth = 34;
    octx.beginPath();
    octx.moveTo(NTU_PLACES["正門"].x, NTU_PLACES["正門"].y);
    octx.lineTo(NTU_PLACES["總圖書館"].x - 100, NTU_PLACES["總圖書館"].y);
    octx.stroke();

    // 校園次要地標標籤（博雅、普通、小小福、公館站、管院、新生、綜合、舊總圖等）
    const minorLabels = ["博雅教學館", "普通教學館", "綜合教學館", "新生教學館", "舊總圖書館", "小小福", "臺大體育館", "管理學院一號館", "公館站"];
    octx.font = "bold 13px 'Noto Sans TC', sans-serif";
    octx.textAlign = "center";
    for (const name of minorLabels) {
      const p = NTU_PLACES[name];
      if (!p) continue;
      const w = octx.measureText(name).width + 14;
      octx.fillStyle = "rgba(15, 23, 42, 0.72)";
      octx.fillRect(p.x - w / 2, p.y - 11, w, 20);
      octx.strokeStyle = "#475569";
      octx.lineWidth = 1;
      octx.strokeRect(p.x - w / 2, p.y - 11, w, 20);
      octx.fillStyle = "#e2e8f0";
      octx.fillText(name, p.x, p.y + 4);
    }

    octx.fillStyle = "rgba(255,255,255,0.5)";
    octx.font = "bold 16px 'Noto Sans TC', sans-serif";
    octx.fillText("椰 林 大 道  Royal Palm Boulevard", 1480, 1795);
    octx.fillStyle = "#fde68a";
    octx.fillText("國立臺灣大學 正門", NTU_PLACES["正門"].x, NTU_PLACES["正門"].y + 42);

    // 4. 繪製全部 704 棟真實台大不規則形狀建築多邊形（含陰影與屋頂層次）
    const bldgPalette = {
      "鄭江樓": "#0f766e",
      "知武館": "#1e40af",
      "農機館": "#9a3412",
      "綜合體育館": "#3730a3",
      "德田館": "#334155",
      "資訊工程館": "#334155",
      "電機一館": "#4338ca",
      "衛生保健中心": "#be123c",
      "共同教學館": "#78350f",
    };

    for (const b of NTU_BUILDINGS) {
      if (b.pts.length < 6) continue;
      // 陰影
      octx.fillStyle = "rgba(0,0,0,0.28)";
      octx.beginPath();
      octx.moveTo(b.pts[0] + 6, b.pts[1] + 7);
      for (let i = 2; i < b.pts.length; i += 2) {
        octx.lineTo(b.pts[i] + 6, b.pts[i + 1] + 7);
      }
      octx.closePath();
      octx.fill();

      // 建築本體多邊形
      let roofColor = "#475569";
      for (const [key, col] of Object.entries(bldgPalette)) {
        if (b.name && b.name.includes(key)) {
          roofColor = col;
          break;
        }
      }
      octx.fillStyle = b.name ? roofColor : "#64748b";
      octx.beginPath();
      octx.moveTo(b.pts[0], b.pts[1]);
      for (let i = 2; i < b.pts.length; i += 2) {
        octx.lineTo(b.pts[i], b.pts[i + 1]);
      }
      octx.closePath();
      octx.fill();
      octx.strokeStyle = "#0f172a";
      octx.lineWidth = 2;
      octx.stroke();

      if (b.name) {
        octx.font = "bold 11px 'Noto Sans TC', sans-serif";
        octx.textAlign = "center";
        const tw = octx.measureText(b.name).width + 8;
        octx.fillStyle = "rgba(0, 0, 0, 0.72)";
        octx.fillRect(b.cx - tw / 2, b.cy - 8, tw, 15);
        octx.fillStyle = "#f8fafc";
        octx.fillText(b.name, b.cx, b.cy + 4);
      }
    }

    this._campusStaticCanvas = off;
    return off;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(260, Math.floor(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render(timeSec, isMoving) {
    this.resize();
    if (!this.engine.player) return;

    if (isMoving) this.walkFrame += 0.25;
    else this.walkFrame = 0;

    const mapDef = this.engine.getCurrentMap();
    if (!mapDef) return;

    const ctx = this.ctx;
    const vw = this.canvas.width;
    const vh = this.canvas.height;
    ctx.imageSmoothingEnabled = false;

    const isBigCampus = Boolean(mapDef.isOutdoor && mapDef.useRealNtuRoads);
    // 縮小視野範圍並將角色比例縮小至符合真實道路
    const camZoom = isBigCampus ? 1.55 : 1.0;
    const spriteScale = isBigCampus ? 0.54 : 1.0;
    const viewWorldW = vw / camZoom;
    const viewWorldH = vh / camZoom;

    // 攝影機平滑置中於玩家
    const targetCamX = this.engine.player.positionX - viewWorldW / 2;
    const targetCamY = this.engine.player.positionY - viewWorldH / 2;
    if (mapDef.width > viewWorldW) {
      this.cameraX = Math.max(0, Math.min(mapDef.width - viewWorldW, targetCamX));
    } else {
      this.cameraX = -(viewWorldW - mapDef.width) / 2;
    }
    if (mapDef.height > viewWorldH) {
      this.cameraY = Math.max(0, Math.min(mapDef.height - viewWorldH, targetCamY));
    } else {
      this.cameraY = -(viewWorldH - mapDef.height) / 2;
    }

    ctx.fillStyle = mapDef.isOutdoor ? "#14532d" : "#090d16";
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.scale(camZoom, camZoom);
    ctx.translate(-Math.round(this.cameraX), -Math.round(this.cameraY));

    // 1. 地面與道路
    this._drawFloor(ctx, mapDef, timeSec);

    // 2. 建築與障礙物
    this._drawStructures(ctx, mapDef);

    // 3. 門與出入口標示
    this._drawDoors(ctx, mapDef);

    // 4. 互動物件
    this._drawInteractables(ctx, timeSec);

    // 5. 載具
    const hour = getHourOfDay(this.engine.player.currentGameDateTime);
    const isNight = hour >= 19 || hour < 5.5;
    for (const v of this.engine.world.vehicles) {
      if (v.mapId === mapDef.id && v.vehicleId !== this.engine.player.mountedVehicleId) {
        drawPixelVehicle(ctx, v, isNight, spriteScale);
      }
    }

    // 6. 依 Y 座標排序繪製 傅鐘、NPC、追捕者、樹木與玩家（營造 2.5D 遮擋層次）
    const drawList = [];

    if (mapDef.id === "ntu_campus") {
      drawList.push({
        y: FU_BELL_POS.y,
        draw: () => drawPixelFuBell(ctx, FU_BELL_POS.x, FU_BELL_POS.y, timeSec),
      });
    }

    for (const tree of mapDef.trees || []) {
      drawList.push({
        y: tree.y,
        draw: () => drawPixelPalm(ctx, tree.x, tree.y, isBigCampus ? 0.65 : 1.0, timeSec),
      });
    }

    for (const npc of this.engine.getNpcsInCurrentScene()) {
      drawList.push({
        y: npc.y,
        draw: () => {
          if (npc.type === "boss") {
            drawPixelBoss(ctx, npc.x, npc.y, npc, timeSec, spriteScale);
          } else {
            drawPixelCharacter(ctx, npc.x, npc.y, {
              shirtColor: npc.spriteColor,
              isYeeha: npc.npcId === "yeeha",
              isMib: npc.npcId === "mib_agent",
              label: npc.name,
              hpRatio: npc.health / npc.maxHealth,
              scale: spriteScale,
            });
          }
        },
      });
    }

    for (const p of this.engine.world.wantedPursuers || []) {
      if (!p.alive || p.mapId !== mapDef.id) continue;
      drawList.push({
        y: p.y,
        draw: () => {
          if (p.isCar) {
            ctx.save();
            ctx.translate(Math.round(p.x), Math.round(p.y));
            ctx.scale(spriteScale, spriteScale);
            ctx.fillStyle = "#0f172a";
            ctx.fillRect(-22, -12, 44, 24);
            ctx.fillStyle = "#f8fafc";
            ctx.fillRect(-10, -10, 20, 20);
            const flash = Math.floor(timeSec * 8) % 2 === 0;
            ctx.fillStyle = flash ? "#ef4444" : "#3b82f6";
            ctx.fillRect(-6, -4, 12, 5);
            ctx.font = "bold 10px sans-serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "#fca5a5";
            ctx.fillText("🚨校警巡邏車", 0, -17);
            ctx.restore();
          } else {
            drawPixelCharacter(ctx, p.x, p.y, {
              shirtColor: "#1e40af",
              isPolice: true,
              label: p.name,
              scale: spriteScale,
            });
          }
        },
      });
    }

    // 玩家本體
    drawList.push({
      y: this.engine.player.positionY,
      draw: () => {
        const mounted = this.engine.getMountedVehicle();
        if (mounted) {
          drawPixelVehicle(ctx, { ...mounted, x: this.engine.player.positionX, y: this.engine.player.positionY + 3 * spriteScale }, isNight, spriteScale);
        }
        const eq = this.engine.player.equippedWeapon ? ITEMS[this.engine.player.equippedWeapon]?.weaponStats?.weaponKind : null;
        drawPixelCharacter(ctx, this.engine.player.positionX, this.engine.player.positionY - (mounted ? 4 * spriteScale : 0), {
          shirtColor: "#0d9488",
          isPlayer: true,
          facing: this.engine.player.facing,
          walkFrame: this.walkFrame,
          equippedWeaponKind: eq,
          label: this.engine.player.name.length > 8 ? `${this.engine.player.name.slice(0, 8)}…` : this.engine.player.name,
          scale: spriteScale,
        });
      },
    });

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 7. 就近互動提示泡泡
    this._drawNearestPrompt(ctx);

    ctx.restore();

    // 8. 晝夜光照與色調遮罩（戶外與屋頂套用明顯但不影響辨識的早晚光影）
    if (mapDef.isOutdoor) {
      this._drawDayNightOverlay(ctx, vw, vh, hour);
    }
  }

  _drawFloor(ctx, mapDef, timeSec) {
    if (mapDef.useRealNtuRoads) {
      const layer = this._getCampusStaticLayer(mapDef);
      ctx.drawImage(layer, 0, 0);
      for (const lawn of mapDef.lawns || []) {
        if (lawn.label) {
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.font = "bold 12px 'Noto Sans TC', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(lawn.label, lawn.x + lawn.w / 2, lawn.y + 22);
        }
      }
      // 醉月湖水體與波紋
      for (const wb of mapDef.waterBodies || []) {
        ctx.fillStyle = "#0369a1";
        ctx.fillRect(wb.x, wb.y, wb.w, wb.h);
        ctx.fillStyle = "#0284c7";
        ctx.fillRect(wb.x + 8, wb.y + 8, wb.w - 16, wb.h - 16);
        ctx.fillStyle = "rgba(186, 230, 253, 0.45)";
        const shift = Math.sin(timeSec * 2) * 8;
        for (let ry = wb.y + 28; ry < wb.y + wb.h - 20; ry += 34) {
          ctx.fillRect(wb.x + 30 + shift, ry, 42, 4);
          ctx.fillRect(wb.x + wb.w - 95 - shift, ry + 12, 36, 4);
        }
        ctx.fillStyle = "#e0f2fe";
        ctx.font = "bold 14px 'Noto Sans TC', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(wb.label || "醉月湖", wb.x + wb.w / 2, wb.y + wb.h / 2);
      }
      return;
    }

    const theme = FLOOR_THEMES[mapDef.floorTheme] || FLOOR_THEMES.tile_cool;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, mapDef.width, mapDef.height);

    // 像素方格地板紋理
    ctx.fillStyle = theme.grid;
    const step = 32;
    for (let x = 0; x < mapDef.width; x += step) {
      for (let y = 0; y < mapDef.height; y += step) {
        if (((x / step) + (y / step)) % 2 === 0) {
          ctx.fillRect(x, y, step, step);
        }
      }
    }

    // 草坪區
    for (const lawn of mapDef.lawns || []) {
      ctx.fillStyle = "#16a34a";
      ctx.fillRect(lawn.x, lawn.y, lawn.w, lawn.h);
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(lawn.x + 6, lawn.y + 6, lawn.w - 12, lawn.h - 12);
      if (lawn.label) {
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.font = "bold 12px 'Noto Sans TC', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(lawn.label, lawn.x + lawn.w / 2, lawn.y + 22);
      }
    }

    // 道路與斑馬線
    for (const road of mapDef.roads || []) {
      ctx.fillStyle = "#475569";
      ctx.fillRect(road.x, road.y, road.w, road.h);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(road.x + 4, road.y + 4, road.w - 8, road.h - 8);
    }

    // 醉月湖水體與波紋
    for (const wb of mapDef.waterBodies || []) {
      ctx.fillStyle = "#0369a1";
      ctx.fillRect(wb.x, wb.y, wb.w, wb.h);
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(wb.x + 8, wb.y + 8, wb.w - 16, wb.h - 16);
      ctx.fillStyle = "rgba(186, 230, 253, 0.45)";
      const shift = Math.sin(timeSec * 2) * 8;
      for (let ry = wb.y + 28; ry < wb.y + wb.h - 20; ry += 34) {
        ctx.fillRect(wb.x + 30 + shift, ry, 42, 4);
        ctx.fillRect(wb.x + wb.w - 95 - shift, ry + 12, 36, 4);
      }
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 14px 'Noto Sans TC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(wb.label || "醉月湖", wb.x + wb.w / 2, wb.y + wb.h / 2);
    }

    // 椰林大道字樣與校門文字
    if (mapDef.id === "ntu_campus") {
      ctx.fillStyle = "rgba(255,255,255,0.42)";
      ctx.font = "bold 15px 'Noto Sans TC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("椰 林 大 道  Royal Palm Boulevard", 1120, 1262);
      ctx.fillStyle = "#fde68a";
      ctx.fillText("國立臺灣大學 校門口", 420, 1695);
    }
  }

  _drawStructures(ctx, mapDef) {
    // 校園建築物（帶 2.5D 立面、屋頂與陰影）
    for (const b of mapDef.buildings || []) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(b.x + 10, b.y + 12, b.w, b.h);

      // 外牆立面
      ctx.fillStyle = b.wallColor || "#e2e8f0";
      ctx.fillRect(b.x, b.y, b.w, b.h);

      // 屋頂層（向上偏移營造 2.5D 高度感）
      ctx.fillStyle = b.roofColor || "#1e40af";
      ctx.fillRect(b.x - 4, b.y - 12, b.w + 8, b.h - 32);

      // 窗格
      ctx.fillStyle = "#0f172a";
      for (let wx = b.x + 18; wx < b.x + b.w - 28; wx += 32) {
        ctx.fillRect(wx, b.y + b.h - 28, 18, 16);
        ctx.fillStyle = "#7dd3fc";
        ctx.fillRect(wx + 2, b.y + b.h - 26, 14, 12);
        ctx.fillStyle = "#0f172a";
      }

      // 建築招牌
      ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
      const labelW = Math.min(b.w - 16, ctx.measureText(b.name).width + 20);
      ctx.fillRect(b.x + b.w / 2 - labelW / 2, b.y + 18, labelW, 22);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 12px 'Noto Sans TC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.name, b.x + b.w / 2, b.y + 33);
    }

    // 室內牆面與家具障礙物
    for (const ob of mapDef.obstacles || []) {
      if (ob.kind === "gate_pillar") {
        ctx.fillStyle = "#b45309";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(ob.x + 4, ob.y + 4, ob.w - 8, 12);
      } else if (ob.kind === "fence") {
        ctx.fillStyle = "#475569";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
      } else if (mapDef.isOutdoor) {
        ctx.fillStyle = "#64748b";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
      } else {
        // 室內牆與家具
        const isWall = ob.w >= 400 || ob.h >= 400 || ob.w <= 48 || ob.h <= 52;
        ctx.fillStyle = isWall ? "#334155" : "#9a3412";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.fillStyle = isWall ? "#1e293b" : "#c2410c";
        ctx.fillRect(ob.x + 3, ob.y + 3, Math.max(0, ob.w - 6), Math.max(0, ob.h - 8));
      }
    }
  }

  _drawDoors(ctx, mapDef) {
    for (const d of mapDef.doors || []) {
      const rx = d.x - d.w / 2;
      const ry = d.y - d.h / 2;
      const access = this.engine.canEnterDoor(d);
      ctx.fillStyle = access.allowed ? "rgba(20, 184, 166, 0.78)" : "rgba(239, 68, 68, 0.75)";
      ctx.fillRect(rx, ry, d.w, d.h);
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, d.w, d.h);

      ctx.font = "bold 10px 'Noto Sans TC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(access.allowed ? "🚪" : "🔒", d.x, d.y + 4);
    }
  }

  _drawInteractables(ctx, timeSec) {
    const objs = this.engine.getVisibleInteractables();
    const bob = Math.sin(timeSec * 3.5) * 2;
    for (const o of objs) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
      ctx.beginPath();
      ctx.arc(o.x, o.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "18px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(o.icon || "📦", o.x, o.y + 6 + bob * 0.4);
    }
  }

  _drawNearestPrompt(ctx) {
    if (this.engine.mode !== "general" && this.engine.mode !== "secret_cell") return;
    const px = this.engine.player.positionX;
    const py = this.engine.player.positionY;

    let best = null;
    let bestD = Infinity;

    for (const door of this.engine.getNearbyDoors(56)) {
      const d = dist(px, py, door.x, door.y);
      if (d < bestD) { bestD = d; best = { x: door.x, y: door.y - 24, text: `[E] ${door.label}` }; }
    }
    for (const npc of this.engine.getNearbyNpcs(70)) {
      const d = dist(px, py, npc.x, npc.y);
      if (d < bestD) { bestD = d; best = { x: npc.x, y: npc.y - 52, text: `[E] ${npc.type === "boss" ? "挑戰" : "對話"} ${npc.name}` }; }
    }
    for (const obj of this.engine.getNearbyInteractables(66)) {
      const d = dist(px, py, obj.x, obj.y);
      if (d < bestD) { bestD = d; best = { x: obj.x, y: obj.y - 26, text: `[E] ${obj.name}` }; }
    }
    for (const v of this.engine.getNearbyVehicles(68)) {
      const d = dist(px, py, v.x, v.y);
      if (d < bestD) {
        bestD = d;
        best = { x: v.x, y: v.y - 28, text: v.owned ? `[R] 上車・${v.name}` : `[E] 互動・${v.name}` };
      }
    }

    if (best) {
      ctx.font = "bold 12px 'Noto Sans TC', sans-serif";
      const tw = ctx.measureText(best.text).width + 16;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.fillRect(best.x - tw / 2, best.y - 14, tw, 20);
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(best.x - tw / 2, best.y - 14, tw, 20);
      ctx.fillStyle = "#5eead4";
      ctx.textAlign = "center";
      ctx.fillText(best.text, best.x, best.y);
    }
  }

  _drawDayNightOverlay(ctx, vw, vh, hour) {
    let overlay = null;
    if (hour >= 5 && hour < 7.5) {
      overlay = "rgba(251, 146, 60, 0.14)"; // 清晨暖橘
    } else if (hour >= 17 && hour < 19.5) {
      overlay = "rgba(234, 88, 12, 0.22)"; // 黃昏餘暉
    } else if (hour >= 19.5 || hour < 5) {
      overlay = "rgba(15, 23, 42, 0.44)"; // 夜晚深藍（清晰可辨識）
    }
    if (overlay) {
      ctx.fillStyle = overlay;
      ctx.fillRect(0, 0, vw, vh);
    }
  }
}

/**
 * 完整可拖曳可縮放地圖視窗繪製器
 */
export function renderFullCampusMap(canvas, engine, viewState) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(viewState.offsetX, viewState.offsetY);
  ctx.scale(viewState.zoom, viewState.zoom);

  const campus = MAPS.ntu_campus;
  ctx.fillStyle = "#166534";
  ctx.fillRect(0, 0, CAMPUS_SIZE.width, CAMPUS_SIZE.height);

  // 真實台大路網
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const poly of NTU_ROAD_POLYLINES) {
    if (poly.length < 4) continue;
    ctx.moveTo(poly[0], poly[1]);
    for (let i = 2; i < poly.length; i += 2) {
      ctx.lineTo(poly[i], poly[i + 1]);
    }
  }
  ctx.stroke();

  for (const l of campus.lawns) {
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(l.x, l.y, l.w, l.h);
  }
  for (const wb of campus.waterBodies) {
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(wb.x, wb.y, wb.w, wb.h);
  }
  // 繪製全部 704 棟真實台大不規則建築
  for (const b of NTU_BUILDINGS) {
    if (b.pts.length < 6) continue;
    ctx.fillStyle = b.name ? "#475569" : "#334155";
    ctx.beginPath();
    ctx.moveTo(b.pts[0], b.pts[1]);
    for (let i = 2; i < b.pts.length; i += 2) {
      ctx.lineTo(b.pts[i], b.pts[i + 1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  for (const b of campus.buildings) {
    ctx.fillStyle = b.roofColor || "#1e40af";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 3;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px 'Noto Sans TC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(b.name, b.x + b.w / 2, b.y + b.h / 2 + 8);
  }

  // 地標圓點
  for (const lm of LANDMARKS) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(lm.x, lm.y, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // 任務黃色標記（依據當前主線／支線）
  const questMarkers = [];
  const mq = engine.world.mainQuestProgress;
  if (mq.stage === 0 || mq.stage === 2) questMarkers.push({ x: 3309, y: 1515, label: "主線：農機館系主任" });
  if (mq.stage === 1) {
    if (!mq.coresCollected.includes("power_core")) questMarkers.push({ x: 3335, y: 1390, label: "動力核心：知武館" });
    if (!mq.coresCollected.some((c) => ["life_core", "signal_core", "mind_core"].includes(c))) {
      questMarkers.push({ x: 3336, y: 1210, label: "生機館三大核心" });
    }
  }
  if (mq.stage === 3) questMarkers.push({ x: 3336, y: 1210, label: "最終決戰：生機館頂樓" });

  for (const qm of questMarkers) {
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(qm.x, qm.y - 36, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#713f12";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#fef08a";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`★ ${qm.label}`, qm.x, qm.y - 62);
  }

  // 擁有載具專屬標記
  for (const v of engine.world.vehicles) {
    if (v.owned && v.mapId === "ntu_campus") {
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(v.x - 16, v.y - 16, 32, 32);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 20px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(v.type === "car" ? "🚗" : "🚲", v.x, v.y + 7);
    }
  }

  // 玩家紅色標記
  let px = engine.player.positionX;
  let py = engine.player.positionY;
  if (engine.player.currentScene !== "ntu_campus") {
    // 若在室內，對應到戶外建築真實位置
    const scene = engine.player.currentScene;
    if (scene.startsWith("ag_machinery")) { px = 3309; py = 1515; }
    else if (scene.startsWith("zhiwu")) { px = 3335; py = 1390; }
    else if (scene.startsWith("bime")) { px = 3336; py = 1210; }
    else if (scene === "sports_center") { px = 862; py = 210; }
    else if (scene === "main_library" || scene === "secret_base") { px = 2568; py = 1722; }
    else if (scene === "student_union") { px = 2462; py = 1420; }
    else if (scene === "health_center") { px = 2290; py = 1896; }
    else if (scene === "teaching_building") { px = 1641; py = 2280; }
    else if (scene === "other_dept_csie") { px = 2953; py = 1025; }
    else if (scene === "other_dept_ee") { px = 1990; py = 1121; }
  }
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.arc(px, py, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.restore();
}

function drawPixelStar(ctx, x, y, r, fill, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

/**
 * 繪製像素風「台大地圖移動動畫」（類似第 5 張參考圖：綠色出發星、紅色到達星、紅色路徑推進）
 */
export function renderTravelPathMap(canvas, plan, progress) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = "#080b12";
  ctx.fillRect(0, 0, w, h);

  const pad = 18;
  const scale = Math.min((w - pad * 2) / CAMPUS_SIZE.width, (h - pad * 2) / CAMPUS_SIZE.height);
  const offX = (w - CAMPUS_SIZE.width * scale) / 2;
  const offY = (h - CAMPUS_SIZE.height * scale) / 2;

  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  // 像素草地底色
  ctx.fillStyle = "#163020";
  ctx.fillRect(0, 0, CAMPUS_SIZE.width, CAMPUS_SIZE.height);

  // 真實台大路網
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 14;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const poly of NTU_ROAD_POLYLINES) {
    if (poly.length < 4) continue;
    ctx.moveTo(poly[0], poly[1]);
    for (let i = 2; i < poly.length; i += 2) {
      ctx.lineTo(poly[i], poly[i + 1]);
    }
  }
  ctx.stroke();

  // 不規則建築多邊形
  for (const b of NTU_BUILDINGS) {
    if (b.pts.length < 6) continue;
    ctx.fillStyle = b.name ? "#475569" : "#273449";
    ctx.beginPath();
    ctx.moveTo(b.pts[0], b.pts[1]);
    for (let i = 2; i < b.pts.length; i += 2) {
      ctx.lineTo(b.pts[i], b.pts[i + 1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  // 繪製紅色移動路徑動畫
  const pts = plan.pathPoints || [];
  if (pts.length >= 2) {
    const maxIdx = Math.max(1, Math.floor((pts.length - 1) * Math.min(1, Math.max(0, progress))));
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= maxIdx; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();

    // 移動中角色亮點
    const curPt = pts[maxIdx];
    ctx.fillStyle = "#facc15";
    ctx.fillRect(curPt[0] - 18, curPt[1] - 18, 36, 36);
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 4;
    ctx.strokeRect(curPt[0] - 18, curPt[1] - 18, 36, 36);
  }

  // 起點綠星 & 終點紅星
  const [sx, sy] = plan.startOutdoor;
  const [ex, ey] = plan.endOutdoor;
  drawPixelStar(ctx, sx, sy, 52, "#22c55e", "#ffffff");
  drawPixelStar(ctx, ex, ey, 52, "#ef4444", "#ffffff");

  // 起終點文字標籤
  ctx.font = "bold 56px 'Noto Sans TC', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#4ade80";
  ctx.fillText("出發", sx, sy - 66);
  ctx.fillStyle = "#f87171";
  ctx.fillText("終點", ex, ey - 66);

  ctx.restore();
}
