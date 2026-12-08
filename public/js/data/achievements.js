/**
 * 成就定義表（至少包含 GDD 第 18 章指定的 8 項成就，皆由程式事件觸發）
 */

export const ACHIEVEMENTS = [
  {
    id: "ach_club_member",
    name: "系學會成員",
    description: "協助系學會長廖浩宇完成任務，正式取得知武館 200 教室系學會辦公室門禁。",
    hiddenHint: "在知武館二樓認識系學會長並幫忙處理系上事務。",
    icon: "🏛️",
  },
  {
    id: "ach_club_treasurer",
    name: "系學會神級總務",
    description: "協助總務黃彥程追回積欠的系學會費，讓總務帳目完美平衡。",
    hiddenHint: "在知武館二樓找總務黃彥程聊天，幫忙處理一筆棘手的欠款。",
    icon: "💴",
  },
  {
    id: "ach_arms_king",
    name: "軍火之王",
    description: "請李晉吃饗食天堂並完成原創工作室試煉，解鎖知武館 201 教室 3D 列印軍火製作。",
    hiddenHint: "與知武館二樓的原創工作室管理者談談進入條件。",
    icon: "🔧",
  },
  {
    id: "ach_talk_monster",
    name: "說說怪",
    description: "在綜合體育館健身房完成 Mike 的體能挑戰與持續訓練，解鎖蛋白粉補給。",
    hiddenHint: "前往綜合體育館健身房，用汗水回應 Mike 的期待。",
    icon: "🏋️",
  },
  {
    id: "ach_immortality_art",
    name: "長生之術",
    description: "與神秘人物「???」完成哲學與校園線索調查，理解長生不老背後的代價。",
    hiddenHint: "在總圖附近尋找那位總是談論意識與永生的神秘人物。",
    icon: "🕯️",
  },
  {
    id: "ach_price_of_immortality",
    name: "長生不老的代價",
    description: "在秘密組織牢房中成功反抗逃脫，從總圖旁水溝蓋重返校園並與「???」分享真相。",
    hiddenHint: "傳說只有創角時各項天賦全數超越常人極限者，才會引起秘密組織的關注……",
    icon: "🕳️",
  },
  {
    id: "ach_bug_master",
    name: "除蟲大師",
    description: "替遊戲開發者化身 Yeeha 清除醉月湖、圖書館前草皮與農機館頂樓的三隻巨大 Bug。",
    hiddenHint: "尋找身穿醒目服裝、愛講開發者術語的 Yeeha。",
    icon: "🐛",
  },
  {
    id: "ach_bigger_dream",
    name: "比工程更大的夢",
    description: "完成系主任關於工程、生命與未來的深度探索支線，贏得系主任的完全信賴。",
    hiddenHint: "在推動主線之餘，和農機館的系主任聊聊工程以外的理想。",
    icon: "🌱",
  },
  {
    id: "ach_bime_rising",
    name: "生機崛起",
    description: "集齊四大領域核心，與系主任攜手擊敗外星意識體 Boss，守護台大生機系！",
    hiddenHint: "閱讀神秘的信，依循主線完成四大領域試煉並迎戰最終威脅。",
    icon: "🚀",
  },
];

export const ACHIEVEMENT_MAP = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
