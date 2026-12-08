/**
 * 統一持久物件模型（Universal Object Model）
 * 支援場景物件的可見性、可觸及性、物理屬性、開關、容器內容物、書寫、移動、破壞、修理與持久化。
 */

export const INITIAL_WORLD_OBJECTS = [
  {
    id: "obj_zhiwu_chair_1",
    name: "教室木頭椅子",
    aliases: ["椅子", "木椅", "座位"],
    type: "furniture",
    locationId: "zhiwu_2f",
    visible: true,
    reachable: true,
    state: "normal",
    weight: 4,
    durability: 100,
    maxDurability: 100,
    movable: true,
    takeable: false,
    openable: false,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: false,
    writtenText: "",
    ownerId: "ntu_bime",
    affordances: ["inspect", "sit", "move", "push", "pull", "break"],
    description: "知武館走廊旁的木質靠背椅，可以坐下休息或搬動。",
  },
  {
    id: "obj_zhiwu_whiteboard",
    name: "走廊白板",
    aliases: ["白板", "公告白板"],
    type: "board",
    locationId: "zhiwu_2f",
    visible: true,
    reachable: true,
    state: "normal",
    weight: 25,
    durability: 100,
    maxDurability: 100,
    movable: false,
    takeable: false,
    openable: false,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: true,
    writtenText: "系學會週五晚間 19:00 討論生機之夜場佈。",
    ownerId: "ntu_bime",
    affordances: ["inspect", "write", "erase"],
    description: "知武館二樓的磁性白板，上面可用白板筆寫字或擦拭。",
  },
  {
    id: "obj_ag2f_drawer",
    name: "教師休息室鐵櫃抽屜",
    aliases: ["抽屜", "鐵櫃", "休息室抽屜"],
    type: "container",
    locationId: "ag_machinery_2f",
    visible: true,
    reachable: true,
    state: "closed",
    weight: 18,
    durability: 100,
    maxDurability: 100,
    movable: false,
    takeable: false,
    openable: true,
    isOpen: false,
    locked: false,
    containerItems: [{ itemId: "paperclip", qty: 1 }, { itemId: "energy_drink", qty: 1 }],
    writable: false,
    writtenText: "",
    ownerId: "ntu_bime",
    affordances: ["inspect", "open", "close"],
    description: "農機館二樓教師休息室旁的辦公抽屜，看起來沒有上鎖。",
  },
  {
    id: "obj_ag2f_printer",
    name: "系上多功能事務印表機",
    aliases: ["印表機", "事務機"],
    type: "device",
    locationId: "ag_machinery_2f",
    visible: true,
    reachable: true,
    state: "powered_on",
    weight: 35,
    durability: 100,
    maxDurability: 100,
    movable: false,
    takeable: false,
    openable: false,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: false,
    writtenText: "",
    ownerId: "ntu_bime",
    affordances: ["inspect", "use"],
    description: "農機館教師休息室內的公用印表機，電源燈亮著。",
  },
  {
    id: "obj_bime1f_dispenser",
    name: "生機館 1F 飲水機",
    aliases: ["飲水機", "開飲機"],
    type: "facility",
    locationId: "bime_1f",
    visible: true,
    reachable: true,
    state: "powered_on",
    weight: 40,
    durability: 100,
    maxDurability: 100,
    movable: false,
    takeable: false,
    openable: false,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: false,
    writtenText: "",
    ownerId: "ntu_bime",
    affordances: ["inspect", "use"],
    description: "鄭江樓一樓樓梯與廁所旁的冰溫熱飲水機，隨時可以喝水補充一點體力。",
  },
  {
    id: "obj_zhiwu3f_psu",
    name: "電電實驗室直流電源供應器",
    aliases: ["電源供應器", "示波器", "電子儀器"],
    type: "equipment",
    locationId: "zhiwu_3f",
    visible: true,
    reachable: true,
    state: "standby",
    weight: 6,
    durability: 100,
    maxDurability: 100,
    movable: true,
    takeable: false,
    openable: false,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: false,
    writtenText: "",
    ownerId: "ntu_bime",
    affordances: ["inspect", "use", "repair"],
    description: "知武館三樓電電實驗室的精密電源供應器與訊號產生器。",
  },
  {
    id: "obj_bime5f_pc",
    name: "智農中心工作站電腦",
    aliases: ["電腦", "工作站", "主機"],
    type: "computer",
    locationId: "bime_5f",
    visible: true,
    reachable: true,
    state: "powered_on",
    weight: 10,
    durability: 100,
    maxDurability: 100,
    movable: false,
    takeable: false,
    openable: false,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: false,
    writtenText: "",
    ownerId: "ntu_bime",
    affordances: ["inspect", "use"],
    description: "生機館五樓智農中心（電腦教室）的教學電腦。",
  },
  {
    id: "obj_gate_glass",
    name: "警衛室玻璃窗",
    aliases: ["玻璃", "窗戶", "建築物玻璃", "玻璃窗"],
    type: "structure",
    locationId: "ntu_campus",
    visible: true,
    reachable: true,
    state: "intact",
    weight: 999,
    durability: 40,
    maxDurability: 40,
    movable: false,
    takeable: false,
    openable: true,
    isOpen: false,
    locked: false,
    containerItems: [],
    writable: false,
    writtenText: "",
    ownerId: "ntu",
    affordances: ["inspect", "open", "close", "break"],
    description: "校園建築的透明玻璃窗戶。",
  },
];

export function createInitialWorldObjects() {
  return structuredClone(INITIAL_WORLD_OBJECTS).map((o) => ({ ...o, history: [] }));
}

export function getObjectsInLocation(world, locationId) {
  if (!world?.objects) return [];
  return world.objects.filter((o) => o.locationId === locationId && o.visible);
}

export function findObjectInLocation(world, locationId, query) {
  const q = (query || "").trim().toLowerCase();
  if (!q) return { match: null, ambiguous: [] };
  const inLoc = getObjectsInLocation(world, locationId);

  // Exact ID or exact name
  let exact = inLoc.find((o) => o.id.toLowerCase() === q || o.name.toLowerCase() === q);
  if (exact) return { match: exact, ambiguous: [] };

  // Alias exact match
  exact = inLoc.find((o) => (o.aliases || []).some((a) => a.toLowerCase() === q));
  if (exact) return { match: exact, ambiguous: [] };

  // Substring match
  const partial = inLoc.filter(
    (o) =>
      o.name.toLowerCase().includes(q) ||
      (o.aliases || []).some((a) => q.includes(a.toLowerCase()) || a.toLowerCase().includes(q))
  );
  if (partial.length === 1) return { match: partial[0], ambiguous: [] };
  if (partial.length > 1) return { match: null, ambiguous: partial };
  return { match: null, ambiguous: [] };
}
