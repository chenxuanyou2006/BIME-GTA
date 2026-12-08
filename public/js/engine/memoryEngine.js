/**
 * NPC 分層私有記憶與人際關係管理（MemoryEngine）
 * 嚴格遵守知識來源邊界：A 親眼見到的事不會自動變成 B 的記憶；只能透過親歷、玩家告知或 NPC 間傳播獲得。
 */

export function ensureNpcCognitiveFields(npc) {
  if (!Array.isArray(npc.memoryEvents)) npc.memoryEvents = [];
  if (!npc.relationships || typeof npc.relationships !== "object") {
    npc.relationships = {
      player: {
        tags: [],
        trust: Math.round((npc.friendliness ?? 50) * 0.8),
        affinity: npc.friendliness ?? 50,
        resentment: 0,
        familiarity: 10,
        evidenceEventIds: [],
      },
    };
  }
  if (!npc.currentActivity) npc.currentActivity = "待命／日常活動中";
  if (!npc.shortTermGoal) npc.shortTermGoal = "完成今日行程";
  if (!npc.longTermGoal) npc.longTermGoal = "在台大生機系過好生活";
  if (!npc.emotionalState) npc.emotionalState = "平靜";
}

export function addNpcMemory(npc, {
  summary,
  memoryType = "long_term", // short_term | long_term | world | rumor
  source = "witnessed_directly", // witnessed_directly | told_by_player | heard_from_npc:<id>
  confidence = 1.0,
  importance = 2,
  eventId = null,
  participants = [],
  locationId = "",
  gameTime = 0,
}) {
  ensureNpcCognitiveFields(npc);
  const cleanSummary = String(summary || "").trim().slice(0, 140);
  if (!cleanSummary) return null;

  // 避免重複寫入完全相同事件
  if (eventId && npc.memoryEvents.some((m) => m.eventId === eventId)) {
    return null;
  }

  const mem = {
    memory_id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    owner_npc_id: npc.npcId,
    memory_type: memoryType,
    event: cleanSummary,
    summary: cleanSummary,
    eventId,
    participants,
    locationId,
    source,
    confidence: Math.max(0.1, Math.min(1.0, confidence)),
    importance: Math.max(1, Math.min(3, importance)),
    gameTime,
    lastUsedAt: gameTime,
  };

  npc.memoryEvents.push(mem);

  // 僅修剪低重要度的 short_term 記憶，極重要長期記憶永久保留
  if (npc.memoryEvents.length > 40) {
    const important = npc.memoryEvents.filter((m) => m.importance >= 2 || m.memory_type === "long_term" || m.memory_type === "rumor");
    const trivial = npc.memoryEvents.filter((m) => m.importance === 1 && m.memory_type === "short_term").slice(-10);
    npc.memoryEvents = [...important.slice(-30), ...trivial];
  }
  return mem;
}

export function retrieveRelevantMemories(npc, { queryText = "", locationId = "", limit = 6 } = {}) {
  ensureNpcCognitiveFields(npc);
  const q = queryText.toLowerCase();
  const scored = npc.memoryEvents.map((m) => {
    let score = m.importance * 3;
    if (m.memory_type === "long_term") score += 2;
    if (locationId && m.locationId === locationId) score += 2;
    if (q) {
      const text = (m.summary || m.event || "").toLowerCase();
      for (const token of q.split(/[\s,，。！？?!]+/).filter((t) => t.length >= 2)) {
        if (text.includes(token)) score += 4;
      }
    }
    return { mem: m, score };
  });
  scored.sort((a, b) => b.score - a.score || b.mem.gameTime - a.mem.gameTime);
  return scored.slice(0, limit).map((s) => s.mem);
}

export function updateNpcRelationship(npc, targetId, {
  trustDelta = 0,
  affinityDelta = 0,
  resentmentDelta = 0,
  familiarityDelta = 2,
  tag = null,
  eventId = null,
}) {
  ensureNpcCognitiveFields(npc);
  if (!npc.relationships[targetId]) {
    npc.relationships[targetId] = {
      tags: [],
      trust: 40,
      affinity: 50,
      resentment: 0,
      familiarity: 0,
      evidenceEventIds: [],
    };
  }
  const rel = npc.relationships[targetId];
  rel.trust = Math.max(0, Math.min(100, rel.trust + trustDelta));
  rel.affinity = Math.max(0, Math.min(100, rel.affinity + affinityDelta));
  rel.resentment = Math.max(0, Math.min(100, rel.resentment + resentmentDelta));
  rel.familiarity = Math.max(0, Math.min(100, rel.familiarity + familiarityDelta));
  if (tag && !rel.tags.includes(tag)) rel.tags.push(tag);
  if (eventId && !rel.evidenceEventIds.includes(eventId)) rel.evidenceEventIds.push(eventId);

  if (targetId === "player") {
    npc.friendliness = rel.affinity;
  }
  return rel;
}

/**
 * 資訊／傳聞傳播：將 NPC A 的記憶傳給 NPC B，明確標記為 rumor 與來源，不可偽裝成 B 親眼目睹
 */
export function propagateRumor(sourceNpc, targetNpc, memoryId, gameTime) {
  ensureNpcCognitiveFields(sourceNpc);
  ensureNpcCognitiveFields(targetNpc);
  const srcMem = sourceNpc.memoryEvents.find((m) => m.memory_id === memoryId);
  if (!srcMem) return null;

  return addNpcMemory(targetNpc, {
    summary: `聽 ${sourceNpc.name} 說：${srcMem.summary}`,
    memoryType: "rumor",
    source: `heard_from_npc:${sourceNpc.npcId}`,
    confidence: Math.max(0.4, (srcMem.confidence || 1.0) * 0.8),
    importance: srcMem.importance,
    eventId: srcMem.eventId ? `rumor_${srcMem.eventId}_${targetNpc.npcId}` : null,
    participants: srcMem.participants,
    locationId: srcMem.locationId,
    gameTime,
  });
}
