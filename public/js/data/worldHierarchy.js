/**
 * 階層式空間與生機系三館地圖資料（遵循 ntu_bime_gta_map_background_v1.txt）
 * - 三棟建築彼此獨立：農機館 → 知武館 → 生機館（鄭江樓），不可室內直通，須經室外道路移動
 * - 區分「建築入口門禁（學生證＋農機館 21:00 後禁止刷入）」、「樓層移動（知武僅樓梯／生機有電梯與緊急樓梯）」與「房間門禁／課表開放」
 * - 提供 ASCII Art 室外總覽圖與建築樓層圖
 */

import { getActiveCourseForRoom, getWeekdayAndHour, getWeekdayLabel } from "./courseSchedule.js";

export const BUILDINGS = {
  ag_machinery: {
    id: "ag_machinery",
    name: "農機館",
    floors: ["b1", "1f", "2f", "3f", "rf"],
    entranceRule: "bime_id_and_curfew_21",
    verticalTransport: ["stairs"],
    description: "生機系三棟主要建築最西側的一棟，共三層樓與頂樓，另有昏暗地下室。入口外有寫著「生物機電工程學系」的低矮圍牆，對面道路旁展示著一台農耕拖拉機。",
  },
  zhiwu: {
    id: "zhiwu",
    name: "知武館",
    floors: ["1f", "2f", "3f", "4f"],
    entranceRule: "bime_id",
    verticalTransport: ["stairs"], // 沒有電梯
    description: "位於農機館與生機館之間的中間建築，共四層樓，樓層間僅以樓梯移動（沒有電梯）。一樓走廊貫通前後門並設有自動販賣機。",
  },
  bime_building: {
    id: "bime_building",
    name: "生機館（鄭江樓）",
    floors: ["1f", "2f", "3f", "4f", "5f"],
    entranceRule: "bime_id",
    verticalTransport: ["elevator", "stairs"],
    description: "生機系最新主館，左前方立有「生機館」石碑，入口牆面有「奧丁丁」贊助商字樣。共五層樓，具備開放式單側邊廊可直接眺望戶外，設有電梯與緊急樓梯。",
  },
};

export const ROOM_LOCATIONS = {
  // === 農機館 ===
  ag_machinery_b1: {
    id: "ag_machinery_b1",
    buildingId: "ag_machinery",
    floor: "B1",
    name: "農機館地下室",
    type: "basement",
    accessRule: "free_inside",
    factualStatus: "provisional",
    description: "從農機館 1F 樓梯向下進入的空間，非常昏暗且空氣潮濕，堆放著舊紙箱與待查明的設備（實際用途尚待探索）。",
  },
  ag_machinery_1f: {
    id: "ag_machinery_1f",
    buildingId: "ag_machinery",
    floor: "1F",
    name: "農機館 1F 走廊（含周呈霙老師實驗室）",
    type: "corridor",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "農機館一樓走廊，中央掛著一面大型鏡子，牆面展示生機系歷史老照片。走廊左右兩側均有樓梯，亦有通往地下室的入口；周呈霙老師實驗室可直接進入。",
  },
  ag_machinery_2f: {
    id: "ag_machinery_2f",
    buildingId: "ag_machinery",
    floor: "2F",
    name: "農機館 2F（珊珊姐辦公室／林雅雯收件處／教師休息室／謝博全辦公室）",
    type: "floor_hub",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "農機館二樓：有處理系務的珊珊姐辦公室、對面是系上包裹收件行政辦公室（林雅雯）、中段為自由進入的教師休息室（沙發／印表機／雜誌／教師信箱）、大型會議室與謝博全老師辦公室。",
  },
  ag_machinery_3f: {
    id: "ag_machinery_3f",
    buildingId: "ag_machinery",
    floor: "3F",
    name: "農機館 3F（系主任與陳倩瑜／陳世芳／江昭皚老師辦公室）",
    type: "floor_hub",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "農機館三樓，包含陳倩瑜、陳世芳、江昭皚老師辦公室以及生機系系主任辦公室。",
  },
  ag_machinery_rooftop: {
    id: "ag_machinery_rooftop",
    buildingId: "ag_machinery",
    floor: "頂樓",
    name: "農機館頂樓",
    type: "rooftop",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "開放式頂樓平台，大部分區域空曠，擺有少量植物、水塔及管線，視野極佳。",
  },

  // === 知武館 ===
  zhiwu_1f: {
    id: "zhiwu_1f",
    buildingId: "zhiwu",
    floor: "1F",
    name: "知武館 1F（前後穿堂走廊／販賣機／農機教室）",
    type: "corridor",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "連接前門與後門的貫穿走廊，旁有自動販賣機，左右兩側教室擺放農機具與機械設備，遠端左右各有樓梯上樓（本館無電梯）。",
  },
  zhiwu_2f: {
    id: "zhiwu_2f",
    buildingId: "zhiwu",
    floor: "2F",
    name: "知武館 2F（200系學會／201原創工作室／202學生空間／203・205教室／武爺辦公室／陽台）",
    type: "floor_hub",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "200 系學會與 201 原創工作室相鄰，對面為 202 學生空間；203 與 205 教室之間是「武爺」辦公室。戶外陽台有兩組遮陽傘桌椅與回收桶。",
  },
  zhiwu_200: {
    id: "zhiwu_200",
    buildingId: "zhiwu",
    floor: "2F",
    name: "知武館 200 室（系學會辦公室）",
    type: "office",
    accessRule: "club_member",
    factualStatus: "confirmed",
    description: "生機系系學會辦公室，需取得廖浩宇認可並成為系學會成員後才可進入。",
  },
  zhiwu_201: {
    id: "zhiwu_201",
    buildingId: "zhiwu",
    floor: "2F",
    name: "知武館 201 室（原創工作室）",
    type: "workshop",
    accessRule: "studio_unlocked",
    factualStatus: "confirmed",
    description: "原創工作室，內有 3D 列印機與原型製作工具（智力 >= 90 可自行創作原型物件，或付費請李晉協助）。",
  },
  zhiwu_203: {
    id: "zhiwu_203",
    buildingId: "zhiwu",
    floor: "2F",
    name: "知武館 203 教室",
    type: "classroom",
    accessRule: "course_schedule",
    factualStatus: "confirmed",
    description: "知武館二樓一般教室，依 115-1 課表時間決定是否開放。",
  },
  zhiwu_205: {
    id: "zhiwu_205",
    buildingId: "zhiwu",
    floor: "2F",
    name: "知武館 205 教室",
    type: "classroom",
    accessRule: "course_schedule",
    factualStatus: "confirmed",
    description: "知武館二樓一般教室，依 115-1 課表時間決定是否開放。",
  },
  zhiwu_3f: {
    id: "zhiwu_3f",
    buildingId: "zhiwu",
    floor: "3F",
    name: "知武館 3F（電電實驗室／丁建芳・江明理老師實驗室）",
    type: "floor_hub",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "走廊一端是「電電實驗室」（有課時開放，內含電源供應器、訊號產生器與電子元件），中段為丁建芳老師實驗室，另一端為江明理老師實驗室。",
  },
  zhiwu_4f: {
    id: "zhiwu_4f",
    buildingId: "zhiwu",
    floor: "4F",
    name: "知武館 4F（401階梯教室／高坂知武會議室／林達德實驗室）",
    type: "floor_hub",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "一端是禁止進入的林達德老師實驗室；另一端為設有大螢幕的 401 階梯教室與高坂知武會議室（平時關閉，開會時可進入但會打擾與會者）。",
  },

  // === 生機館（鄭江樓） ===
  bime_1f: {
    id: "bime_1f",
    buildingId: "bime_building",
    floor: "1F",
    name: "生機館（鄭江樓）1F（奧丁丁入口／201大教室／202學生空間／電梯與樓梯）",
    type: "corridor",
    accessRule: "free_inside",
    factualStatus: "confirmed",
    description: "入口牆面有「奧丁丁」贊助商字樣；右轉可至電梯與樓梯（旁有廁所與飲水機），左轉為落地窗走廊、201 大型教室及可休息的 202 學生空間。",
  },
  bime_2f: {
    id: "bime_2f",
    buildingId: "bime_building",
    floor: "2F",
    name: "生機館 2F（開放式邊廊／大鍋實驗室／顏炳郎老師實驗室）",
    type: "lab_floor",
    accessRule: "bime_labs",
    factualStatus: "confirmed",
    description: "走廊一側為沒有牆壁的開放式邊廊，可直接眺望校園戶外。此層設有大鍋實驗室與顏炳郎老師實驗室。",
  },
  bime_3f: {
    id: "bime_3f",
    buildingId: "bime_building",
    floor: "3F",
    name: "生機館 3F（開放式邊廊／吳筱梅・侯詠德老師實驗室）",
    type: "lab_floor",
    accessRule: "bime_labs",
    factualStatus: "confirmed",
    description: "開放式單側走廊視野良好，此層為吳筱梅老師實驗室與侯詠德老師實驗室。",
  },
  bime_4f: {
    id: "bime_4f",
    buildingId: "bime_building",
    floor: "4F",
    name: "生機館 4F（開放式邊廊／陳世芳・謝博全老師實驗室）",
    type: "lab_floor",
    accessRule: "bime_labs",
    factualStatus: "confirmed",
    description: "開放式單側走廊，設有陳世芳老師實驗室與謝博全老師實驗室。",
  },
  bime_5f: {
    id: "bime_5f",
    buildingId: "bime_building",
    floor: "5F",
    name: "生機館 5F（開放式邊廊／智農中心電腦教室）",
    type: "lab_floor",
    accessRule: "bime_labs",
    factualStatus: "confirmed",
    description: "生機館最高層，開放式邊廊可俯瞰整個生機系館區；五樓「智農中心」為電腦教室，有課程時才開放。",
  },
};

export function checkBuildingEntranceRule(buildingId, engine) {
  const b = BUILDINGS[buildingId];
  if (!b) return { allowed: true };
  if (!engine.hasItem("bime_student_id", 1)) {
    return { allowed: false, reason: `進入【${b.name}】需要使用「生機學生證」刷卡。` };
  }
  if (b.entranceRule === "bime_id_and_curfew_21") {
    const { hour } = getWeekdayAndHour(engine.player.currentGameDateTime);
    if (hour >= 21 || hour < 6) {
      return {
        allowed: false,
        reason: "農機館門禁規定：晚上 21:00 至清晨 06:00 無法刷卡進入（已於館內者可自由離開）。",
      };
    }
  }
  return { allowed: true };
}

export function getAsciiCampusOverview(currentScene) {
  const mark = (id) => (currentScene.startsWith(id) ? "[P]" : "   ");
  return [
    "=== 台大生機系三館 室外總覽示意圖 (非實景比例) ===",
    "",
    "  [農業機械展示物(拖拉機)]          [生機館石碑 *]",
    "  ======== 室外道路（須走室外連接三棟獨立建築）========",
    `     |                    |                     |`,
    `  +--------+           +--------+           +----------+`,
    `  | 農機館 |  <--1~2m->| 知武館 |  <--1~2m->|  生機館  |`,
    `  | ${mark("ag_machinery")}  |           | ${mark("zhiwu")}  |           | (鄭江樓) |`,
    `  | B1~RF  |           | 1F~4F  |           |   ${mark("bime")}   |`,
    `  +--------+           +--------+           +----------+`,
    "  [低矮圍牆: 生物機電工程學系]                 [1F~5F]",
    "",
    "圖例: [P] 玩家目前所在建築 ｜ * 室外地標 ｜ 各建築皆須生機學生證刷卡",
  ].join("\n");
}

export function getAsciiBuildingFloorMap(sceneId, totalMinutes) {
  const { weekday, hour } = getWeekdayAndHour(totalMinutes);
  const wLabel = getWeekdayLabel(weekday);
  const courseZ203 = getActiveCourseForRoom("zhiwu_203", totalMinutes);
  const courseEe = getActiveCourseForRoom("zhiwu_ee_lab", totalMinutes);
  const courseSmart = getActiveCourseForRoom("bime_5f_smart", totalMinutes);

  if (sceneId.startsWith("ag_machinery")) {
    const p = (s) => (sceneId === s ? "*P*" : "   ");
    return [
      `=== 農機館 樓層示意圖（${wLabel} ${String(hour).padStart(2, "0")}:00，21:00後禁入）===`,
      `  [頂樓] ${p("ag_machinery_rooftop")} 開放平台・水塔・管線・植物`,
      `  [ 3F ] ${p("ag_machinery_3f")} 系主任 | 陳倩瑜 | 陳世芳 | 江昭皚辦公室`,
      `  [ 2F ] ${p("ag_machinery_2f")} 珊珊姐 | 林雅雯收件處 | 教師休息室 | 會議室 | 謝博全`,
      `  [ 1F ] ${p("ag_machinery_1f")} 走廊中央[大鏡子]・老照片牆・周呈霙實驗室・左右樓梯`,
      `  [ B1 ] ${p("ag_machinery_b1")} 昏暗地下室（待探明用途）`,
    ].join("\n");
  }
  if (sceneId.startsWith("zhiwu")) {
    const p = (s) => (sceneId === s ? "*P*" : "   ");
    return [
      `=== 知武館 樓層示意圖（僅樓梯、無電梯｜${wLabel} ${String(hour).padStart(2, "0")}:00）===`,
      `  [ 4F ] ${p("zhiwu_4f")} [林達德實驗室(禁入)] -- H -- [401階梯教室] [高坂知武會議室]`,
      `  [ 3F ] ${p("zhiwu_3f")} [電電實驗室(${courseEe ? "上課開放" : "無課關閉"})] -- [丁建芳實驗室] -- [江明理實驗室]`,
      `  [ 2F ] ${p("zhiwu_2f")} [200系學會:${p("zhiwu_200")}] [201工作室:${p("zhiwu_201")}] | 對面[202空間] | [203(${courseZ203 ? "上課中" : "關閉"})][武爺][205] | [陽台]`,
      `  [ 1F ] ${p("zhiwu_1f")} [前門]===貫穿走廊(販賣機 / 農機教室)===[後門] (左右樓梯)`,
    ].join("\n");
  }
  if (sceneId.startsWith("bime")) {
    const p = (s) => (sceneId === s ? "*P*" : "   ");
    return [
      `=== 生機館（鄭江樓）樓層示意圖（電梯+緊急樓梯｜${wLabel} ${String(hour).padStart(2, "0")}:00）===`,
      `  [ 5F ] ${p("bime_5f")} 開放式邊廊(無牆) | [智農中心電腦教室(${courseSmart ? "上課開放" : "無課關閉"})]`,
      `  [ 4F ] ${p("bime_4f")} 開放式邊廊(無牆) | [陳世芳實驗室] [謝博全實驗室]`,
      `  [ 3F ] ${p("bime_3f")} 開放式邊廊(無牆) | [吳筱梅實驗室] [侯詠德實驗室]`,
      `  [ 2F ] ${p("bime_2f")} 開放式邊廊(無牆) | [大鍋實驗室] [顏炳郎實驗室]`,
      `  [ 1F ] ${p("bime_1f")} [奧丁丁牆]--左轉落地窗走廊([201大教室][202學生空間]) / 右轉[電梯・樓梯・廁所・飲水機]`,
    ].join("\n");
  }
  return getAsciiCampusOverview(sceneId);
}
