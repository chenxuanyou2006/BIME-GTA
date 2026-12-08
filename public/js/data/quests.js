/**
 * 主線劇情、6 位特殊 NPC 三階段支線、隨機任務模板與教授固定題庫（搭配 LLM 擴充題目）
 */

export const MAIN_QUEST_STAGES = {
  0: {
    title: "序章：神秘的信",
    objective: "打開背包閱讀「神秘的信」，並前往農機館 3F 尋找生機系系主任。",
  },
  1: {
    title: "第一章：系主任的委託",
    objective: "已與系主任確認校園異常，前往生機館 2F/4F/5F 與知武館 1F 調查並集齊四大領域核心（生命、動力、訊號、意識）。",
  },
  2: {
    title: "第六章：真相浮現",
    objective: "四大核心已全部集齊！請返回農機館 3F 向系主任回報並揭開外星危機的真相。",
  },
  3: {
    title: "最終章：生機崛起",
    objective: "前往生機館（鄭江樓）5F 搭乘電梯上頂樓決戰場，擊敗「艾克索斯 Prime（外星意識體）」！",
  },
  4: {
    title: "後記：和平重臨台大",
    objective: "主線危機已解除！你可以繼續探索台大校園、完成未完支線與收集全成就。",
  },
};

export const DOMAIN_CORES = [
  {
    coreId: "life_core",
    domain: "生物領域",
    name: "生命核心",
    locationHint: "生機館 2F（生物系統實驗室）與校園異變植栽",
    rewardMoney: 500,
  },
  {
    coreId: "power_core",
    domain: "機械領域",
    name: "動力核心",
    locationHint: "知武館 1F（農機具與機械機台操作區）",
    rewardMoney: 500,
  },
  {
    coreId: "signal_core",
    domain: "電子領域",
    name: "訊號核心",
    locationHint: "生機館 4F（電子與感測控制實驗室）",
    rewardMoney: 500,
  },
  {
    coreId: "mind_core",
    domain: "資訊領域",
    name: "意識核心",
    locationHint: "生機館 5F（資訊與意識運算實驗室）",
    rewardMoney: 500,
  },
];

export const SIDE_QUESTS = {
  side_liao: {
    questId: "side_liao",
    name: "成為系學會",
    giverNpcId: "liao_haoyu",
    achievementId: "ach_club_member",
    stages: {
      0: "尚未承接（前往知武館 2F 與廖浩宇對話）",
      1: "第一階段：認識系學會 — 與廖浩宇正式對話接下「幫忙系學會」任務",
      2: "第二階段：協助處理事務 — 前往共同教學館後方草叢尋回「系學會活動旗幟」並帶回給廖浩宇",
      3: "第三階段：已完成！獲得 500 元、解鎖知武館 200 系學會辦公室門禁與「系學會成員」成就",
    },
  },
  side_lijin: {
    questId: "side_lijin",
    name: "軍火之王",
    giverNpcId: "li_jin",
    achievementId: "ach_arms_king",
    stages: {
      0: "尚未承接（前往知武館 2F 與李晉對話）",
      1: "第一階段：取得信任 — 支付 1000 元請李晉吃饗食天堂，換取 201 教室門禁",
      2: "第二階段：了解製作技術 — 準備 1 份「碳纖列印線材」（可於知武館 3F 取得或 201 櫃台購買）並在 201 工作室與李晉確認列印流程",
      3: "第三階段：已完成！解鎖 3D 列印武器製作／代製服務與「軍火之王」成就",
    },
  },
  side_anson: {
    questId: "side_anson",
    name: "系學會催款行動",
    giverNpcId: "anson_huang",
    achievementId: "ach_club_treasurer",
    stages: {
      0: "尚未承接（前往知武館 2F 與黃彥程對話 1–2 次）",
      1: "第一階段：收回欠款 — 前往活大（學生活動中心）找「吳阿明」收回積欠系學會的 400 元活動費",
      2: "第二階段：繳回總務 — 已取回「系學會待繳款項 (400元)」，返回知武館 2F 交給黃彥程",
      3: "第三階段：已完成！獲得 300 元酬勞、鮮奶茶×2 與「系學會神級總務」成就",
    },
  },
  side_mike: {
    questId: "side_mike",
    name: "說說怪",
    giverNpcId: "mike",
    achievementId: "ach_talk_monster",
    stages: {
      0: "尚未承接（前往綜合體育館健身房與 Mike 對話）",
      1: "第一階段：接受挑戰 — 付費完成 1 次健身房重訓後向 Mike 回報",
      2: "第二階段：持續訓練 — 隔一段時間（至少經過 60 分鐘遊戲時間或不同時段）再次完成第 2 次健身房訓練並回報 Mike",
      3: "第三階段：已完成！獲得 300 元、解鎖蛋白粉購買與「說說怪」成就",
    },
  },
  side_mystery: {
    questId: "side_mystery",
    name: "長生之術",
    giverNpcId: "mystery_npc",
    achievementId: "ach_immortality_art",
    stages: {
      0: "尚未承接（在總圖旁尋找「???」並對話）",
      1: "第一階段：奇怪的談話 — 與「???」探討長生不老與意識延續",
      2: "第二階段：尋找線索 — 調查總圖特藏區或取得生機館 3F 的「長生計畫加密筆記」，累積線索後向「???」回報",
      3: "第三階段：已完成！理解意識替換的代價並解鎖「長生之術」成就",
    },
  },
  side_yeeha: {
    questId: "side_yeeha",
    name: "除蟲大師",
    giverNpcId: "yeeha",
    achievementId: "ach_bug_master",
    stages: {
      0: "尚未承接（在椰林大道／生機館前尋找 Yeeha）",
      1: "第一階段：醉月湖的蟲 — 前往醉月湖擊敗「醉月湖噴水巨蟲」",
      2: "第二階段：圖書館前草皮的蟲 — 前往總圖前草皮擊敗「圖書館博學巨蟲」",
      3: "第三階段：農機館頂樓的蟲 — 前往農機館頂樓擊敗「農機頂樓劇毒巨蟲」並向 Yeeha 回報",
      4: "已完成！獲得全能力保底 90（已超過 90 者再 +10）與「除蟲大師」成就",
    },
  },
  side_dean: {
    questId: "side_dean",
    name: "比工程更大的夢",
    giverNpcId: "dean",
    achievementId: "ach_bigger_dream",
    stages: {
      0: "尚未承接（向農機館 3F 系主任詢問工程與生命以外的理想）",
      1: "第一階段：初衷對話 — 與系主任分享你對生機系與未來的看法",
      2: "第二階段：跨領域實地觀察 — 調查生機後花園「異變螢光植栽」或任意取得至少 2 顆領域核心",
      3: "第三階段：已完成！獲得系主任深厚信任（最終決戰將提供強大支援）與「比工程更大的夢」成就",
    },
  },
};

export const RANDOM_QUEST_TEMPLATES = [
  {
    templateId: "rq_deliver_tea",
    type: "deliver",
    title: "跑腿送珍奶",
    description: "幫忙買一杯「黑糖珍珠奶茶」帶回來給我，最近趕作業快渴死了！",
    requiredItemId: "bubble_tea",
    requiredQty: 1,
    rewardMoney: 160,
  },
  {
    templateId: "rq_find_paperclip",
    type: "collect",
    title: "急需迴紋針整理報告",
    description: "可以幫我找 1 枚「迴紋針」嗎？我的實驗報告散落一地了。",
    requiredItemId: "paperclip",
    requiredQty: 1,
    rewardMoney: 120,
  },
  {
    templateId: "rq_deliver_energy",
    type: "deliver",
    title: "爆肝救星能量飲",
    description: "我快睡著了，能幫我帶 1 罐「維他命能量飲」過來嗎？",
    requiredItemId: "energy_drink",
    requiredQty: 1,
    rewardMoney: 180,
  },
  {
    templateId: "rq_explore_lake",
    type: "visit",
    title: "醉月湖水質紀錄協助",
    description: "請幫我走到「醉月湖」畔確認湖面狀況再回來告訴我。",
    targetZone: { mapId: "ntu_campus", x: 1627, y: 915, radius: 150, label: "醉月湖畔" },
    rewardMoney: 150,
  },
  {
    templateId: "rq_deliver_bento",
    type: "deliver",
    title: "代買活大排骨便當",
    description: "太忙走不開，可以幫我去活大帶一份「活大排骨便當」嗎？",
    requiredItemId: "bento_box",
    requiredQty: 1,
    rewardMoney: 220,
  },
];

// 農機館教授固定備援題庫（同時支援 LLM 依領域與玩家智商出題＋固定標準驗證）
export const PROFESSOR_QUIZ_BANK = {
  bio: [
    {
      question: "在生物機電與生物技術實驗中，聚合酶連鎖反應（PCR）主要用來做什麼？",
      options: ["大量放大特定 DNA 片段", "直接合成完整蛋白質", "測量細胞膜電位", "純化葉綠素"],
      answerIndex: 0,
      keywords: ["放大", "dna", "複製", "增幅"],
      explanation: "PCR 透過變性、黏合與延伸循環，快速放大目標 DNA 序列。",
    },
    {
      question: "植物在進行光合作用時，主要吸收哪兩種色光波段最為有效？",
      options: ["綠光與紅外光", "紅光與藍紫光", "黃光與紫外光", "僅綠光"],
      answerIndex: 1,
      keywords: ["紅", "藍"],
      explanation: "葉綠素 a 與 b 主要吸收藍紫光與紅光，反射綠光。",
    },
    {
      question: "細胞膜的主要結構基礎是什麼雙層分子？",
      options: ["雙層纖維素", "雙層磷脂質", "單層澱粉", "三層核酸"],
      answerIndex: 1,
      keywords: ["磷脂", "lipid"],
      explanation: "生物膜以親水端朝外、疏水端朝內的磷脂質雙分子層為骨幹。",
    },
  ],
  mech: [
    {
      question: "在機械傳動中，一對外接正齒輪（不考慮惰輪）嚙合運轉時，兩齒輪的旋轉方向為何？",
      options: ["同方向旋轉", "相反方向旋轉", "永遠靜止", "隨機切換"],
      answerIndex: 1,
      keywords: ["相反", "反向"],
      explanation: "外接齒輪嚙合處齒面運動方向相同，因此兩軸轉向相反。",
    },
    {
      question: "牛頓第二運動定律 F = m·a 中，若質量加倍且施力不變，加速度會如何變化？",
      options: ["變為兩倍", "變為一半", "維持不變", "變為四倍"],
      answerIndex: 1,
      keywords: ["一半", "減半", "0.5", "二分之一"],
      explanation: "a = F / m，當 F 固定、m 加倍時，加速度減半。",
    },
    {
      question: "農業無人機或自動機台常使用 PID 控制器，其中 I 代表什麼控制項？",
      options: ["比例（Proportional）", "積分（Integral）", "微分（Derivative）", "慣性（Inertia）"],
      answerIndex: 1,
      keywords: ["積分", "integral"],
      explanation: "PID 分別為 Proportional（比例）、Integral（積分）與 Derivative（微分）。",
    },
  ],
  elec: [
    {
      question: "根據歐姆定律 V = I·R，若電阻為 10 歐姆、流經電流為 2 安培，兩端電壓為多少伏特？",
      options: ["5 伏特", "12 伏特", "20 伏特", "0.2 伏特"],
      answerIndex: 2,
      keywords: ["20"],
      explanation: "V = I × R = 2A × 10Ω = 20V。",
    },
    {
      question: "在類比訊號轉換為數位訊號（ADC）時，為了避免頻率混疊（Aliasing），取樣頻率至少必須大於訊號最高頻率的幾倍（奈奎斯特準則）？",
      options: ["0.5 倍", "1 倍", "2 倍", "10 倍"],
      answerIndex: 2,
      keywords: ["2", "兩倍", "二倍"],
      explanation: "奈奎斯特取樣定理指出取樣頻率須大於最高訊號頻率的 2 倍。",
    },
    {
      question: "發光二極體（LED）在電路中通常需要串聯什麼元件來限制電流避免燒毀？",
      options: ["限流電阻", "變壓器", "天線", "保險絲盒"],
      answerIndex: 0,
      keywords: ["電阻"],
      explanation: "LED 導通後內阻極低，通常需串聯限流電阻保護元件。",
    },
  ],
  cs: [
    {
      question: "在資料結構中，先進先出（FIFO, First-In-First-Out）對應下列哪一種結構？",
      options: ["堆疊（Stack）", "佇列（Queue）", "雜湊表（Hash Table）", "二元樹（Binary Tree）"],
      answerIndex: 1,
      keywords: ["佇列", "queue"],
      explanation: "佇列（Queue）遵循先進先出原則；堆疊（Stack）則是後進先出（LIFO）。",
    },
    {
      question: "二分搜尋法（Binary Search）在已排序的 n 筆資料中搜尋目標，其時間複雜度為何？",
      options: ["O(1)", "O(log n)", "O(n)", "O(n^2)"],
      answerIndex: 1,
      keywords: ["log", "對數"],
      explanation: "每次比較可排除一半區間，因此時間複雜度為 O(log n)。",
    },
    {
      question: "在 HTTP 協定與 API 開發中，狀態碼 401 通常代表什麼意義？",
      options: ["請求成功", "伺服器內部錯誤", "未經授權（例如 API Key 無效或缺失）", "找不到網頁"],
      answerIndex: 2,
      keywords: ["授權", "認證", "unauth", "key"],
      explanation: "401 Unauthorized 表示缺少有效的身份驗證憑證。",
    },
  ],
};
