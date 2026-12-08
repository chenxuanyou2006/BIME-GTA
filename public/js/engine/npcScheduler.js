/**
 * NPC 自主生活與 115-1 課表排程模擬引擎（NpcScheduler）
 * 依遊戲星期與時間推進 NPC 位置、當下活動與社交狀態，確保同一 NPC 不會同時出現在兩個地點。
 */

import { getActiveCourseForTeacher, getWeekdayAndHour } from "../data/courseSchedule.js";
import { ensureNpcCognitiveFields } from "./memoryEngine.js";

export function tickNpcSchedules(engine, newTotalMinutes) {
  if (!engine?.npcs) return;
  const { weekday, hour } = getWeekdayAndHour(newTotalMinutes);
  const isWeekend = weekday >= 6;

  for (const npc of engine.npcs) {
    if (!npc.alive || npc.type === "boss" || npc.npcId === "mib_agent" || npc.npcId === "police_officer_active") {
      continue;
    }
    // 正在與玩家對話中的 NPC 不會在眼前突然瞬移消失
    if (engine.activeNpcId === npc.npcId && (engine.mode === "npc_talk" || engine.mode === "npc_action")) {
      continue;
    }

    ensureNpcCognitiveFields(npc);

    // 1. 教授與授課教師：依 115-1 課表在有課時前往授課教室，下課回到辦公室
    if (npc.type === "professor" || npc.npcId === "dean") {
      const course = !isWeekend ? getActiveCourseForTeacher(npc.name, newTotalMinutes) : null;
      if (course) {
        npc.location = course.roomId.startsWith("zhiwu_20") ? "zhiwu_2f" : course.roomId === "zhiwu_ee_lab" ? "zhiwu_3f" : course.roomId === "zhiwu_401" ? "zhiwu_4f" : course.roomId === "bime_201" ? "bime_1f" : course.roomId === "bime_5f_smart" ? "bime_5f" : npc.homeLocation || npc.location;
        npc.currentActivity = `正在「${course.roomLabel}」講授《${course.courseName}》`;
      } else if (hour === 12) {
        npc.location = "student_union";
        npc.currentActivity = "在活大吃午餐";
      } else {
        if (!npc.homeLocation) npc.homeLocation = npc.location;
        npc.location = npc.homeLocation;
        npc.currentActivity = hour >= 20 ? "準備下班整理研究資料" : "在辦公室研究與批閱資料";
      }
      continue;
    }

    // 2. 行政人員（珊珊姐、林雅雯、武爺、館員、護理師）
    if (npc.npcId === "shan_shan" || npc.npcId === "lin_yawen") {
      if (!npc.homeLocation) npc.homeLocation = npc.location;
      if (hour === 12) {
        npc.location = "student_union";
        npc.currentActivity = "中午在活大用餐休息";
      } else if (hour >= 8 && hour < 18 && !isWeekend) {
        npc.location = npc.homeLocation;
        npc.currentActivity = npc.npcId === "shan_shan" ? "在農機館 2F 處理系辦行政事務" : "在農機館 2F 核對與發放系上包裹";
      } else {
        npc.location = "ntu_campus";
        npc.currentActivity = "下班準備離開校園";
      }
      continue;
    }

    if (npc.npcId === "wu_ye") {
      if (!npc.homeLocation) npc.homeLocation = npc.location;
      npc.location = hour === 12 ? "student_union" : npc.homeLocation;
      npc.currentActivity = hour === 12 ? "在活大用餐" : "在知武館二樓辦公室泡茶";
      continue;
    }

    // 3. 學生與特殊人物（廖浩宇、李晉、Mike、一般學生）依時段與課表活動
    if (npc.npcId === "liao_haoyu") {
      if (hour === 12) {
        npc.location = "student_union";
        npc.currentActivity = "在活大一邊吃飯一邊聯絡系學會幹部";
      } else if (hour >= 18 && hour < 21) {
        npc.location = "zhiwu_2f";
        npc.currentActivity = "在知武館 2F 籌備系學會活動";
      } else {
        npc.location = "zhiwu_2f";
        npc.currentActivity = "在知武館 2F 活動空間處理系學會事務";
      }
      continue;
    }

    if (npc.npcId === "li_jin") {
      if (hour === 12) {
        npc.location = "student_union";
        npc.currentActivity = "在活大吃飯並滑手機看 3D 列印新耗材";
      } else {
        npc.location = "zhiwu_2f";
        npc.currentActivity = "在知武館 201 原創工作室附近調校機器";
      }
      continue;
    }

    if (npc.npcId === "mike") {
      npc.location = hour === 12 ? "student_union" : "sports_center";
      npc.currentActivity = hour === 12 ? "在活大補充高蛋白便當" : "在綜合體育館健身房進行重訓";
      continue;
    }

    // 一般學生 NPC 依時段在校園移動
    if (!npc.homeLocation) npc.homeLocation = npc.location;
    if (hour === 12) {
      npc.location = "student_union";
      npc.currentActivity = "在活大餐廳吃午餐";
    } else if (hour >= 14 && hour < 16 && !isWeekend) {
      // 下午部分學生至總圖或知武館 202 學生空間自習
      if (npc.npcId === "stu_gate_1" || npc.npcId === "stu_teach_1") {
        npc.location = "zhiwu_2f";
        npc.currentActivity = "在知武館 202 學生空間複習功課";
      } else {
        npc.location = npc.homeLocation;
        npc.currentActivity = "在系館周邊準備下節課程";
      }
    } else if (hour >= 17 && hour < 19) {
      npc.location = "ntu_campus";
      npc.currentActivity = "傍晚在校園椰林大道散步放鬆";
    } else {
      npc.location = npc.homeLocation;
      npc.currentActivity = "在校園日常活動中";
    }
  }
}
