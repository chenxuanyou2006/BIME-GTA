/**
 * 世界事件與因果連鎖引擎（EventEngine）
 * 記錄所有玩家與 NPC 行動產生的結構化 WorldEvent，並自動分派目擊者記憶、人際關係與承諾失約後果。
 */

import { addNpcMemory, updateNpcRelationship } from "./memoryEngine.js";

export class EventEngine {
  constructor(engine) {
    this.engine = engine;
  }

  emitWorldEvent({
    eventType,
    title,
    description,
    locationId,
    actors = ["player"],
    targets = [],
    visibility = "local", // private | local | public
    importance = 2,
    stateChanges = [],
    sourceActionId = null,
    crimeLevel = 0,
    relationshipEffect = null, // { trustDelta, affinityDelta, resentmentDelta, tag }
  }) {
    const world = this.engine.world;
    if (!world) return null;
    if (!Array.isArray(world.events)) world.events = [];

    const gameTime = this.engine.player.currentGameDateTime;
    const eventId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    // 找出現場目擊者（僅同一場景且存活的 NPC，嚴禁讓遠方 NPC 瞬間目擊）
    const witnesses =
      visibility === "private"
        ? []
        : this.engine.npcs
            .filter((n) => n.alive && n.location === locationId && !actors.includes(n.npcId))
            .map((n) => n.npcId);

    const evt = {
      event_id: eventId,
      event_type: eventType,
      title,
      factual_description: description,
      game_timestamp: gameTime,
      location: locationId,
      actors,
      targets,
      witnesses,
      visibility,
      importance,
      state_changes: stateChanges,
      source_action_id: sourceActionId,
      status: "committed",
    };

    world.events.push(evt);
    if (world.events.length > 120) {
      world.events = world.events.slice(-120);
    }

    // 1. 寫入目擊者與目標 NPC 私有記憶（親眼目睹）
    const recipients = new Set([...witnesses, ...targets]);
    for (const npcId of recipients) {
      const npc = this.engine.npcs.find((n) => n.npcId === npcId && n.alive);
      if (!npc) continue;
      addNpcMemory(npc, {
        summary: description,
        memoryType: importance >= 2 ? "long_term" : "short_term",
        source: "witnessed_directly",
        confidence: 1.0,
        importance,
        eventId,
        participants: actors,
        locationId,
        gameTime,
      });

      if (relationshipEffect && actors.includes("player")) {
        updateNpcRelationship(npc, "player", {
          ...relationshipEffect,
          eventId,
        });
      }
      if (crimeLevel > 0) {
        updateNpcRelationship(npc, "player", {
          trustDelta: -8 * crimeLevel,
          affinityDelta: -6 * crimeLevel,
          resentmentDelta: 10 * crimeLevel,
          tag: "目擊違法行為",
          eventId,
        });
      }
    }

    // 2. 若有人目擊違法事件，觸發校方/通緝反應
    if (crimeLevel > 0 && witnesses.length > 0) {
      this.engine.setWantedLevel(
        Math.max(this.engine.player.wantedLevel, crimeLevel),
        `現場目擊者通報：${description}`
      );
    }

    return evt;
  }

  addCommitment({ npcId, summary, locationId, dueTime }) {
    const world = this.engine.world;
    if (!world) return null;
    if (!Array.isArray(world.commitments)) world.commitments = [];
    const c = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      npcId,
      summary,
      locationId,
      dueTime,
      status: "pending", // pending | fulfilled | missed
      createdAt: this.engine.player.currentGameDateTime,
    };
    world.commitments.push(c);
    return c;
  }

  checkCommitmentsOnTimeAdvance(currentMinutes) {
    const world = this.engine.world;
    if (!world || !Array.isArray(world.commitments)) return;

    for (const c of world.commitments) {
      if (c.status !== "pending") continue;
      if (currentMinutes > c.dueTime) {
        c.status = "missed";
        const npc = this.engine.npcs.find((n) => n.npcId === c.npcId && n.alive);
        if (npc) {
          addNpcMemory(npc, {
            summary: `玩家沒有履行約定（${c.summary}），失約了。`,
            memoryType: "long_term",
            source: "witnessed_directly",
            confidence: 1.0,
            importance: 3,
            eventId: `missed_${c.id}`,
            participants: ["player", npc.npcId],
            locationId: c.locationId || npc.location,
            gameTime: currentMinutes,
          });
          updateNpcRelationship(npc, "player", {
            trustDelta: -14,
            affinityDelta: -10,
            resentmentDelta: 15,
            tag: "曾失約",
            eventId: `missed_${c.id}`,
          });
          npc.emotionalState = "對玩家失約感到失望";
          this.engine.addLog(`⏳ 【世界事件】你錯過了與 ${npc.name} 的約定（${c.summary}），對方已自行離開並記下這次失約。`, "warning");
        }
      }
    }
  }
}
