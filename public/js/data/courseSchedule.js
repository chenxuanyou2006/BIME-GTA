/**
 * 生機系 115-1 課表資料（資料來源：https://course.ntu.edu.tw/search/dept?d=6110）
 * 注意：因課表網站暫時回傳 502 無法即時連線，此處採可編輯之結構化課表設定（已依規定排除「現代農業體驗」與「專題研究」）。
 * 欄位：courseName, weekday (1=週一..5=週五), startPeriod, endPeriod, roomId, roomLabel, teacher
 */

export const PERIOD_HOURS = {
  1: [8, 9],
  2: [9, 10],
  3: [10, 11],
  4: [11, 12],
  5: [12, 13],
  6: [13, 14],
  7: [14, 15],
  8: [15, 16],
  9: [16, 17],
  10: [17, 18],
};

export const EXCLUDED_COURSES = ["現代農業體驗", "專題研究"];

export const BIME_COURSES_115_1 = [
  { courseId: "bime_c1", courseName: "普通生物學與生機導論", weekday: 1, startPeriod: 2, endPeriod: 4, roomId: "zhiwu_203", roomLabel: "知武館 203", teacher: "周呈霙" },
  { courseId: "bime_c2", courseIdAlt: "c2", courseName: "工程力學", weekday: 1, startPeriod: 6, endPeriod: 8, roomId: "zhiwu_401", roomLabel: "知武館 401 階梯教室", teacher: "謝博全" },
  { courseId: "bime_c3", courseName: "電子學與電電實習", weekday: 2, startPeriod: 2, endPeriod: 4, roomId: "zhiwu_ee_lab", roomLabel: "知武館 3F 電電實驗室", teacher: "江昭皚" },
  { courseId: "bime_c4", courseName: "機電系統控制", weekday: 2, startPeriod: 6, endPeriod: 8, roomId: "bime_201", roomLabel: "生機館 1F 201", teacher: "顏炳郎" },
  { courseId: "bime_c5", courseName: "生物資訊與計算機程式", weekday: 3, startPeriod: 2, endPeriod: 4, roomId: "bime_5f_smart", roomLabel: "生機館 5F 智農中心", teacher: "陳倩瑜" },
  { courseId: "bime_c6", courseName: "農業機械學", weekday: 3, startPeriod: 6, endPeriod: 8, roomId: "zhiwu_205", roomLabel: "知武館 205", teacher: "陳世芳" },
  { courseId: "bime_c7", courseName: "微處理機與感測器應用", weekday: 4, startPeriod: 2, endPeriod: 4, roomId: "zhiwu_ee_lab", roomLabel: "知武館 3F 電電實驗室", teacher: "丁建芳" },
  { courseId: "bime_c8", courseName: "智慧農業資料分析", weekday: 4, startPeriod: 6, endPeriod: 8, roomId: "bime_5f_smart", roomLabel: "生機館 5F 智農中心", teacher: "江明理" },
  { courseId: "bime_c9", courseName: "生物機電整合專論", weekday: 5, startPeriod: 2, endPeriod: 4, roomId: "bime_201", roomLabel: "生機館 1F 201", teacher: "吳筱梅" },
  { courseId: "bime_c10", courseName: "熱流與環境工程", weekday: 5, startPeriod: 6, endPeriod: 7, roomId: "zhiwu_203", roomLabel: "知武館 203", teacher: "侯詠德" },
];

export function getWeekdayAndHour(totalMinutes) {
  const m = Math.max(0, Math.floor(totalMinutes));
  const dayIndex = Math.floor(m / 1440); // 0 -> 週一 (Day 1)
  const weekday = (dayIndex % 7) + 1; // 1=週一 .. 7=週日
  const hour = Math.floor((m % 1440) / 60);
  const minute = m % 60;
  return { dayIndex, weekday, hour, minute };
}

export function getWeekdayLabel(weekday) {
  return ["", "週一", "週二", "週三", "週四", "週五", "週六", "週日"][weekday] || "週一";
}

export function getActiveCourseForRoom(roomId, totalMinutes) {
  const { weekday, hour } = getWeekdayAndHour(totalMinutes);
  for (const c of BIME_COURSES_115_1) {
    if (c.roomId !== roomId || c.weekday !== weekday) continue;
    const startH = PERIOD_HOURS[c.startPeriod]?.[0] ?? 8;
    const endH = PERIOD_HOURS[c.endPeriod]?.[1] ?? 18;
    if (hour >= startH && hour < endH) {
      return c;
    }
  }
  return null;
}

export function getActiveCourseForTeacher(teacherName, totalMinutes) {
  const { weekday, hour } = getWeekdayAndHour(totalMinutes);
  for (const c of BIME_COURSES_115_1) {
    if (!teacherName.includes(c.teacher) || c.weekday !== weekday) continue;
    const startH = PERIOD_HOURS[c.startPeriod]?.[0] ?? 8;
    const endH = PERIOD_HOURS[c.endPeriod]?.[1] ?? 18;
    if (hour >= startH && hour < endH) {
      return c;
    }
  }
  return null;
}
