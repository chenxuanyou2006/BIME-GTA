/**
 * 台大校園最短路徑規劃與文字移動服務（TravelService）
 * 使用真實台大路網圖資 (ntuGraph.js) 計算 Dijkstra 最短路徑、距離（公尺）、
 * 體力消耗（依距離計算，載具減少消耗）與遊戲時間，並提供像素風路徑動畫資料。
 */

import { NTU_GRAPH_NODES, NTU_GRAPH_EDGES } from "../data/ntuGraph.js";
import { MAPS } from "../data/maps.js";
import { FU_BELL_POS, NTU_PLACES } from "../data/ntuCampusGeo.js";

// 所有可移動目的地清單（戶外地標＋建築門口＋室內各樓層）
export const TRAVEL_DESTINATIONS = [
  // 戶外地標
  { id: "ntu_gate", name: "台大校門口（正門）", aliases: ["校門口", "正門", "大門"], scene: "ntu_campus", x: 485, y: 1830, outdoorPos: [485, 1830] },
  { id: "fu_bell", name: "傅鐘", aliases: ["傅鐘"], scene: "ntu_campus", x: FU_BELL_POS.x, y: FU_BELL_POS.y, outdoorPos: [FU_BELL_POS.x, FU_BELL_POS.y] },
  { id: "palm_boulevard", name: "椰林大道中段", aliases: ["椰林大道", "椰林"], scene: "ntu_campus", x: 1480, y: 1775, outdoorPos: [1480, 1775] },
  { id: "drunken_moon_lake", name: "醉月湖畔", aliases: ["醉月湖", "湖邊"], scene: "ntu_campus", x: 1627, y: 925, outdoorPos: [1627, 925] },
  { id: "library_lawn", name: "振興草坪（總圖前草皮）", aliases: ["總圖前草皮", "振興草坪", "草皮"], scene: "ntu_campus", x: 2240, y: 1725, outdoorPos: [2240, 1725] },
  { id: "yeeha_plaza", name: "生機系館前廣場（Yeeha 所在地）", aliases: ["yeeha", "生機廣場"], scene: "ntu_campus", x: 3195, y: 1545, outdoorPos: [3195, 1545] },
  { id: "bio_garden", name: "生機後花園（異變植栽）", aliases: ["後花園", "生機後花園"], scene: "ntu_campus", x: 3120, y: 1295, outdoorPos: [3120, 1295] },
  { id: "xiaoxiao_fu", name: "小小福", aliases: ["小小福"], scene: "ntu_campus", x: NTU_PLACES["小小福"].x, y: NTU_PLACES["小小福"].y, outdoorPos: [NTU_PLACES["小小福"].x, NTU_PLACES["小小福"].y] },
  { id: "boya", name: "博雅教學館外", aliases: ["博雅", "博雅教學館"], scene: "ntu_campus", x: NTU_PLACES["博雅教學館"].x, y: NTU_PLACES["博雅教學館"].y, outdoorPos: [NTU_PLACES["博雅教學館"].x, NTU_PLACES["博雅教學館"].y] },
  { id: "gongguan", name: "捷運公館站出口", aliases: ["公館", "公館站"], scene: "ntu_campus", x: NTU_PLACES["公館站"].x, y: NTU_PLACES["公館站"].y, outdoorPos: [NTU_PLACES["公館站"].x, NTU_PLACES["公館站"].y] },

  // 農機館（B1 + 3F + 頂樓）
  { id: "ag_machinery_b1", name: "農機館地下室", aliases: ["農機館地下室", "農機地下室", "b1"], scene: "ag_machinery_b1", x: 380, y: 260, outdoorPos: [3225, 1515], doorChain: ["door_ag_machinery", "down_ag_b1"] },
  { id: "ag_machinery_1f", name: "農機館 1F（大鏡子／老照片／周呈霙實驗室）", aliases: ["農機館", "農機館1f", "農機1f"], scene: "ag_machinery_1f", x: 380, y: 380, outdoorPos: [3225, 1515], doorChain: ["door_ag_machinery"] },
  { id: "ag_machinery_2f", name: "農機館 2F（電子／資訊教授）", aliases: ["農機館2f", "農機2f"], scene: "ag_machinery_2f", x: 380, y: 300, outdoorPos: [3225, 1515], doorChain: ["door_ag_machinery", "up_ag_2f"] },
  { id: "ag_machinery_3f", name: "農機館 3F（系主任辦公室）", aliases: ["農機館3f", "系主任辦公室", "系主任", "農機3f"], scene: "ag_machinery_3f", x: 380, y: 280, outdoorPos: [3225, 1515], doorChain: ["door_ag_machinery", "up_ag_2f", "up_ag_3f"] },
  { id: "ag_machinery_rooftop", name: "農機館頂樓", aliases: ["農機館頂樓", "農機頂樓"], scene: "ag_machinery_rooftop", x: 380, y: 300, outdoorPos: [3225, 1515], doorChain: ["door_ag_machinery", "up_ag_2f", "up_ag_3f", "up_ag_roof"] },

  // 知武館（4F）
  { id: "zhiwu_1f", name: "知武館 1F（農機實作區）", aliases: ["知武館", "知武館1f", "知武1f"], scene: "zhiwu_1f", x: 380, y: 360, outdoorPos: [3225, 1390], doorChain: ["door_zhiwu"] },
  { id: "zhiwu_2f", name: "知武館 2F（202學生空間／廖浩宇／李晉）", aliases: ["知武館2f", "知武2f", "202", "學生空間"], scene: "zhiwu_2f", x: 300, y: 300, outdoorPos: [3225, 1390], doorChain: ["door_zhiwu", "up_zhiwu_2f"] },
  { id: "zhiwu_200", name: "知武館 200 系學會辦公室", aliases: ["200", "200教室", "系學會辦公室", "系學會"], scene: "zhiwu_200", x: 380, y: 360, outdoorPos: [3225, 1390], doorChain: ["door_zhiwu", "up_zhiwu_2f", "door_zhiwu_200"] },
  { id: "zhiwu_201", name: "知武館 201 原創工作室（3D列印）", aliases: ["201", "201教室", "原創工作室", "工作室"], scene: "zhiwu_201", x: 380, y: 360, outdoorPos: [3225, 1390], doorChain: ["door_zhiwu", "up_zhiwu_2f", "door_zhiwu_201"] },
  { id: "zhiwu_3f", name: "知武館 3F", aliases: ["知武館3f", "知武3f"], scene: "zhiwu_3f", x: 380, y: 300, outdoorPos: [3225, 1390], doorChain: ["door_zhiwu", "up_zhiwu_2f", "up_zhiwu_3f"] },
  { id: "zhiwu_4f", name: "知武館 4F", aliases: ["知武館4f", "知武4f"], scene: "zhiwu_4f", x: 380, y: 300, outdoorPos: [3225, 1390], doorChain: ["door_zhiwu", "up_zhiwu_2f", "up_zhiwu_3f", "up_zhiwu_4f"] },

  // 生機館（鄭江樓 5F + 頂樓決戰場）
  { id: "bime_1f", name: "生機館（鄭江樓）1F", aliases: ["生機館", "鄭江樓", "生機館1f"], scene: "bime_1f", x: 380, y: 360, outdoorPos: [3225, 1210], doorChain: ["door_bime"] },
  { id: "bime_2f", name: "生機館 2F（生物系統實驗室）", aliases: ["生機館2f", "生物實驗室"], scene: "bime_2f", x: 380, y: 300, outdoorPos: [3225, 1210], doorChain: ["door_bime", "up_bime_2f"] },
  { id: "bime_3f", name: "生機館 3F（跨領域研究室）", aliases: ["生機館3f"], scene: "bime_3f", x: 380, y: 300, outdoorPos: [3225, 1210], doorChain: ["door_bime", "up_bime_2f", "up_bime_3f"] },
  { id: "bime_4f", name: "生機館 4F（電子感測實驗室）", aliases: ["生機館4f", "電子實驗室"], scene: "bime_4f", x: 380, y: 300, outdoorPos: [3225, 1210], doorChain: ["door_bime", "up_bime_2f", "up_bime_3f", "up_bime_4f"] },
  { id: "bime_5f", name: "生機館 5F（資訊與意識運算室）", aliases: ["生機館5f", "資訊實驗室"], scene: "bime_5f", x: 380, y: 300, outdoorPos: [3225, 1210], doorChain: ["door_bime", "up_bime_2f", "up_bime_3f", "up_bime_4f", "up_bime_5f"] },
  { id: "bime_arena", name: "生機館頂樓・星際共鳴決戰場", aliases: ["決戰場", "生機館頂樓", "外星boss"], scene: "bime_arena", x: 380, y: 360, outdoorPos: [3225, 1210], doorChain: ["door_bime", "up_bime_2f", "up_bime_3f", "up_bime_4f", "up_bime_5f", "up_bime_arena"] },

  // 其他重要校園建築
  { id: "main_library", name: "台大總圖書館", aliases: ["總圖", "總圖書館", "圖書館"], scene: "main_library", x: 380, y: 260, outdoorPos: [2433, 1725], doorChain: ["door_library"] },
  { id: "sports_center", name: "綜合體育館（健身房）", aliases: ["體育館", "新體", "健身房", "綜合體育館"], scene: "sports_center", x: 380, y: 360, outdoorPos: [862, 375], doorChain: ["door_sports"] },
  { id: "student_union", name: "活大（第一學生活動中心）", aliases: ["活大", "學生活動中心", "餐廳"], scene: "student_union", x: 380, y: 360, outdoorPos: [2462, 1502], doorChain: ["door_union"] },
  { id: "health_center", name: "台大保健中心", aliases: ["保健中心", "醫務室", "衛生保健中心"], scene: "health_center", x: 380, y: 360, outdoorPos: [2250, 1950], doorChain: ["door_health"] },
  { id: "teaching_building", name: "共同教學館", aliases: ["共同教學館", "共同"], scene: "teaching_building", x: 380, y: 360, outdoorPos: [1640, 2195], doorChain: ["door_teaching"] },
  { id: "other_dept_ee", name: "電機一館（電機系館）", aliases: ["電機系館", "電機一館", "電機館"], scene: "other_dept_ee", x: 380, y: 360, outdoorPos: [1990, 1170], doorChain: ["door_ee"] },
  { id: "other_dept_csie", name: "德田館（資工系館）", aliases: ["資工系館", "德田館", "資工館"], scene: "other_dept_csie", x: 380, y: 360, outdoorPos: [2870, 1025], doorChain: ["door_csie"] },
];

let _adjList = null;
function getAdjList() {
  if (_adjList) return _adjList;
  const n = NTU_GRAPH_NODES.length;
  const adj = Array.from({ length: n }, () => []);
  for (const [u, v, w] of NTU_GRAPH_EDGES) {
    adj[u].push([v, w]);
    adj[v].push([u, w]);
  }
  _adjList = adj;
  return adj;
}

function findNearestGraphNode(x, y) {
  let bestIdx = 0;
  let bestDist2 = Infinity;
  for (let i = 0; i < NTU_GRAPH_NODES.length; i++) {
    const [nx, ny] = NTU_GRAPH_NODES[i];
    const d2 = (nx - x) * (nx - x) + (ny - y) * (ny - y);
    if (d2 < bestDist2) {
      bestDist2 = d2;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function computeRoadPath(startX, startY, endX, endY) {
  const startIdx = findNearestGraphNode(startX, startY);
  const endIdx = findNearestGraphNode(endX, endY);
  if (startIdx === endIdx) {
    const distMeters = Math.max(5, Math.round(Math.hypot(endX - startX, endY - startY) / 3.2));
    return { pathPoints: [[startX, startY], [endX, endY]], distanceMeters: distMeters };
  }

  const adj = getAdjList();
  const n = NTU_GRAPH_NODES.length;
  const distArr = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const visited = new Uint8Array(n);
  distArr[startIdx] = 0;

  // Binary min-heap
  const heap = [[0, startIdx]];
  while (heap.length > 0) {
    const [curD, u] = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      while (true) {
        let smallest = idx;
        const l = 2 * idx + 1;
        const r = 2 * idx + 2;
        if (l < heap.length && heap[l][0] < heap[smallest][0]) smallest = l;
        if (r < heap.length && heap[r][0] < heap[smallest][0]) smallest = r;
        if (smallest === idx) break;
        [heap[idx], heap[smallest]] = [heap[smallest], heap[idx]];
        idx = smallest;
      }
    }
    if (visited[u]) continue;
    visited[u] = 1;
    if (u === endIdx) break;

    for (const [v, w] of adj[u]) {
      if (visited[v]) continue;
      const nd = curD + w;
      if (nd < distArr[v]) {
        distArr[v] = nd;
        prev[v] = u;
        heap.push([nd, v]);
        let ci = heap.length - 1;
        while (ci > 0) {
          const pi = (ci - 1) >> 1;
          if (heap[pi][0] <= heap[ci][0]) break;
          [heap[pi], heap[ci]] = [heap[ci], heap[pi]];
          ci = pi;
        }
      }
    }
  }

  const pathNodes = [];
  let cur = endIdx;
  while (cur !== -1) {
    pathNodes.push(NTU_GRAPH_NODES[cur]);
    cur = prev[cur];
  }
  pathNodes.reverse();

  let totalMeters = distArr[endIdx];
  if (!Number.isFinite(totalMeters) || pathNodes.length < 2) {
    // Disconnected fallback straight line
    totalMeters = Math.hypot(endX - startX, endY - startY) / 3.2;
    return { pathPoints: [[startX, startY], [endX, endY]], distanceMeters: Math.max(10, Math.round(totalMeters)) };
  }

  const pathPoints = [[startX, startY], ...pathNodes, [endX, endY]];
  return { pathPoints, distanceMeters: Math.max(8, Math.round(totalMeters)) };
}

export function resolveDestinationQuery(query) {
  const q = (query || "").trim().toLowerCase();
  if (!q) return null;
  // Exact id or name
  let found = TRAVEL_DESTINATIONS.find((d) => d.id.toLowerCase() === q || d.name.toLowerCase() === q);
  if (found) return found;
  // Exact alias
  found = TRAVEL_DESTINATIONS.find((d) => d.aliases.some((a) => a.toLowerCase() === q));
  if (found) return found;
  // Substring match
  found = TRAVEL_DESTINATIONS.find(
    (d) => d.name.toLowerCase().includes(q) || d.aliases.some((a) => q.includes(a.toLowerCase()) || a.toLowerCase().includes(q))
  );
  return found || null;
}

export function getOutdoorAnchorForScene(sceneId, curX, curY) {
  if (sceneId === "ntu_campus") return [curX, curY];
  if (sceneId.startsWith("ag_machinery")) return [3225, 1515];
  if (sceneId.startsWith("zhiwu")) return [3225, 1390];
  if (sceneId.startsWith("bime")) return [3225, 1210];
  if (sceneId === "main_library" || sceneId === "secret_base") return [2433, 1725];
  if (sceneId === "sports_center") return [862, 375];
  if (sceneId === "student_union") return [2462, 1502];
  if (sceneId === "health_center") return [2250, 1950];
  if (sceneId === "teaching_building") return [1640, 2195];
  if (sceneId === "other_dept_ee") return [1990, 1170];
  if (sceneId === "other_dept_csie") return [2870, 1025];
  return [485, 1830];
}

export function findDoorById(doorId) {
  for (const m of Object.values(MAPS)) {
    const d = (m.doors || []).find((door) => door.id === doorId);
    if (d) return d;
  }
  return null;
}
