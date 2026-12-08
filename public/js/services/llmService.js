/**
 * LLM Service 模組
 * - 參考 nlp_lab 的 OpenAI API 實作習慣（支援 gpt-5-nano reasoning_effort / max_completion_tokens 與結構化 JSON 擷取）
 * - 只負責語言理解、對話生成與敘事建議，絕不直接修改遊戲狀態
 * - 解析失敗時最多重試 1 次；失敗時回傳明確錯誤，不扣除任何資源或更改狀態
 */

import { storageService } from "./storageService.js";

export const PROVIDER_PRESETS = {
  openai: {
    id: "openai",
    label: "OpenAI 官方 API",
    endpoint: "https://api.openai.com/v1",
    defaultModel: "gpt-5-nano",
    suggestedModels: ["gpt-5-nano", "gpt-5-mini", "gpt-4o-mini", "gpt-4o"],
  },
  gemini_compat: {
    id: "gemini_compat",
    label: "Gemini (OpenAI 相容介面)",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.5-pro"],
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    suggestedModels: ["openai/gpt-4o-mini", "google/gemini-2.5-flash"],
  },
  groq: {
    id: "groq",
    label: "Groq",
    endpoint: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  },
  custom: {
    id: "custom",
    label: "自訂 OpenAI-Compatible Endpoint",
    endpoint: "http://127.0.0.1:11434/v1",
    defaultModel: "gpt-5-nano",
    suggestedModels: ["gpt-5-nano", "gpt-4o-mini"],
  },
};

export function extractJsonObject(text) {
  if (!text || typeof text !== "string") return null;
  const trimmed = text.trim();
  // Try direct parse first
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    // Strip markdown code blocks or locate outermost {...}
  }
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // continue
    }
  }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(trimmed.slice(start, end + 1));
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      return null;
    }
  }
  return null;
}

class LlmService {
  getConfig() {
    return storageService.getApiSettings();
  }

  hasApiKey() {
    const cfg = this.getConfig();
    return Boolean(cfg.apiKey && cfg.apiKey.trim().length > 0);
  }

  async _sendChatCompletion({ messages, maxTokens = 550, temperature = 0.7, jsonMode = false, timeoutMs = 45000 }, overrideCfg = null) {
    const cfg = overrideCfg || this.getConfig();
    const apiKey = (cfg.apiKey || "").trim();
    if (!apiKey) {
      return {
        ok: false,
        errorType: "missing_key",
        message: "尚未設定 LLM API Key，請先點擊左上角「設定」輸入 API Key 後再試。",
      };
    }

    const endpoint = (cfg.endpoint || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
    const model = (cfg.model || "gpt-5-nano").trim();
    const connectionMode = cfg.connectionMode || "proxy";

    if (connectionMode === "proxy") {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const resp = await fetch("/api/llm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            endpoint,
            apiKey,
            model,
            messages,
            maxTokens,
            temperature,
            jsonMode,
            timeoutSeconds: Math.round(timeoutMs / 1000),
          }),
        });
        clearTimeout(timer);
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          return {
            ok: false,
            errorType: data.errorType || "api_error",
            message: data.message || `API 請求失敗（${resp.status}）`,
          };
        }
        return { ok: true, content: data.content, model: data.model || model };
      } catch (err) {
        if (err.name === "AbortError") {
          return { ok: false, errorType: "timeout", message: "API 請求逾時，請檢查網路或稍後重試。" };
        }
        return { ok: false, errorType: "network_error", message: `無法連線至本機伺服器或 API：${err.message}` };
      }
    }

    // Direct browser fetch mode
    const url = endpoint.endsWith("/chat/completions") ? endpoint : `${endpoint}/chat/completions`;
    const body = { model, messages, n: 1 };
    const lower = model.toLowerCase();
    if (lower.startsWith("gpt-5")) {
      body.reasoning_effort = "medium";
      body.max_completion_tokens = Math.max(maxTokens, 6000);
    } else if (/^(o1|o3|o4)/.test(lower)) {
      body.max_completion_tokens = Math.max(maxTokens, 6000);
    } else {
      body.max_tokens = maxTokens;
      body.temperature = temperature;
    }
    if (jsonMode) {
      body.response_format = { type: "json_object" };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      clearTimeout(timer);
      const text = await resp.text();
      if (!resp.ok) {
        let msg = `API 回應錯誤（${resp.status}）`;
        if (resp.status === 401 || resp.status === 403) msg = "API Key 無效或沒有權限（401/403）。";
        else if (resp.status === 429) msg = "API 額度不足或請求過於頻繁（429）。";
        return { ok: false, errorType: "http_error", message: `${msg} ${text.slice(0, 140)}` };
      }
      const parsed = JSON.parse(text);
      const content = parsed?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        return { ok: false, errorType: "empty_response", message: "LLM 回傳空白內容。" };
      }
      return { ok: true, content, model: parsed.model || model };
    } catch (err) {
      if (err.name === "AbortError") {
        return { ok: false, errorType: "timeout", message: "API 直接連線逾時，請稍後重試。" };
      }
      return { ok: false, errorType: "network_error", message: `瀏覽器直連 API 失敗（可能是網路或 CORS 限制，建議使用本機代理模式）：${err.message}` };
    }
  }

  async testConnection(overrideCfg) {
    const res = await this._sendChatCompletion(
      {
        messages: [
          { role: "system", content: "Respond only with valid JSON: {\"status\":\"ok\"}" },
          { role: "user", content: "ping" },
        ],
        maxTokens: 40,
        temperature: 0,
        jsonMode: true,
        timeoutMs: 18000,
      },
      overrideCfg
    );
    if (!res.ok) return res;
    return { ok: true, message: `連線成功！模型 ${res.model} 回應正常。` };
  }

  /**
   * 結構化 JSON 請求（解析或欄位驗證失敗時最多自動重試一次）
   */
  async requestStructuredJson({ systemPrompt, userPrompt, maxTokens = 550, temperature = 0.7, validator }) {
    let lastErr = "LLM 回傳格式異常";
    for (let attempt = 0; attempt < 2; attempt++) {
      const promptMessages = [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content:
            attempt === 0
              ? userPrompt
              : `${userPrompt}\n\n[重要提醒：請務必僅輸出合法的單一 JSON 物件，不可包含額外說明文字或缺少必要欄位。]`,
        },
      ];

      const res = await this._sendChatCompletion({
        messages: promptMessages,
        maxTokens,
        temperature,
        jsonMode: true,
      });

      if (!res.ok) {
        return { ok: false, errorType: res.errorType, message: res.message };
      }

      const obj = extractJsonObject(res.content);
      if (!obj) {
        lastErr = "LLM 未回傳可解析的 JSON 格式。";
        continue;
      }

      if (validator) {
        const check = validator(obj);
        if (!check.valid) {
          lastErr = `LLM 回傳欄位驗證失敗：${check.error}`;
          continue;
        }
      }

      return { ok: true, data: obj };
    }

    return {
      ok: false,
      errorType: "invalid_json",
      message: `${lastErr}（已自動重試一次，未套用任何遊戲狀態變更。）`,
    };
  }

  // === 1. 創角能力值生成（50-90 之間） ===
  async generateCharacterStats(name, genderPresentation) {
    const systemPrompt = `你是「BIME GTA」的角色屬性生成器。請根據玩家角色名稱與性別稱呼，生成一組有趣、符合台大生機系大學生設定的 5 項能力值。
每項數值必須是 50 到 90 之間的整數。
請只輸出 JSON，格式：
{"health": 70, "stamina": 72, "strength": 65, "intelligence": 78, "appearance": 68, "comment": "簡短一句繁體中文評語"}`;

    const res = await this.requestStructuredJson({
      systemPrompt,
      userPrompt: `角色名稱：${name}\n性別稱呼：${genderPresentation}`,
      maxTokens: 200,
      temperature: 0.85,
      validator: (o) => {
        const keys = ["health", "stamina", "strength", "intelligence", "appearance"];
        for (const k of keys) {
          if (typeof o[k] !== "number" || !Number.isFinite(o[k])) {
            return { valid: false, error: `缺少數字欄位 ${k}` };
          }
        }
        return { valid: true };
      },
    });

    if (!res.ok) return res;
    const clamp50to90 = (v) => Math.max(50, Math.min(90, Math.round(v)));
    return {
      ok: true,
      stats: {
        health: clamp50to90(res.data.health),
        stamina: clamp50to90(res.data.stamina),
        strength: clamp50to90(res.data.strength),
        intelligence: clamp50to90(res.data.intelligence),
        appearance: clamp50to90(res.data.appearance),
        comment: String(res.data.comment || "一位充滿潛力的台大生機系新生！"),
      },
    };
  }

  // === 2. 通用自然語言行動規劃器（Universal Action Interpreter） ===
  async interpretGeneralAction(context, playerInput) {
    const systemPrompt = `你是「BIME WORLD RPG」的通用自然語言行動規劃器（Universal Action Interpreter）。
玩家輸入的是任何自然語言行動，不要將玩家限制在固定選單中；請將玩家意圖拆解為結構化 Action Plan（步驟清單），並由遊戲引擎驗證與提交。

可用引擎基本操作 verb：
- "inspect_surroundings"（檢查四周）
- "inspect"（觀察特定物件或環境細節，target_id 為物件 ID 或 null）
- "open" / "close"（開啟或關閉門/抽屜/容器，target_id 須為現場物件）
- "take"（拿取現場可拿取物件或已開啟容器內的物品，target_id 為物件或物品 ID）
- "drop"（將背包中持有的物品放到目前地點，detail 填物品名稱）
- "write" / "erase"（在可書寫物件如白板上寫字或擦拭，detail 填寫入內容）
- "sit" / "move_obj"（坐下或搬動可移動家具，target_id 為物件 ID）
- "break" / "repair"（破壞或修理物件，須考慮是否持有工具或能力）
- "use_facility"（使用現場設施如飲水機、印表機、電腦）
- "talk"（與現場 NPC 對話；若玩家直接問了問題，detail 填對話內容）
- "attack" / "rob"（攻擊或搶劫現場 NPC）
- "roleplay"（任何正常人類在當前地點做得到的事，如跳進醉月湖游泳、大喊、做運動等）
- "rejected"（企圖不按移動鈕瞬間移動到遠方地點、憑空生出未持有的物品如沒手機卻拍照、超自然能力或違反規則）

重要規範：
1. 不得自行增加金錢、物品或宣稱已移動到其他地點（跨地點移動必須點擊上方「移動」按鈕）。
2. 若目標有歧義或缺少關鍵資訊，將 requires_clarification 設為 true 並填入 clarification_question。
3. 只能參考現場真實存在的 NPC 與物件，不可憑空捏造不存在的道具。

只輸出 JSON 格式：
{
  "action_summary": "一句話總結玩家行動",
  "requires_clarification": false,
  "clarification_question": null,
  "feasible": true,
  "reason": "判斷理由",
  "steps": [
    { "verb": "roleplay", "target_id": null, "detail": "" }
  ],
  "narrative": "生動、符合台大生機系風格與真實狀態的繁體中文敘事（2-4句）",
  "time_cost_minutes": 3,
  "stamina_cost": 2,
  "crime_level": 0,
  "memory_summary": null
}`;

    const userPrompt = `【當前世界真實上下文】
地點：${context.locationName} (${context.mapId})
遊戲時間：${context.gameTimeText}
玩家：${context.playerName}（${context.grade || "大一"}，個性：${context.personality || "一般"}，體力 ${context.stamina}/${context.maxStamina}、生命 ${context.health}/${context.maxHealth}、力量 ${context.strength}、智商 ${context.intelligence}、通緝 ${context.wantedLevel} 星）
背包持有物品：${JSON.stringify(context.inventorySummary)}
身上裝備武器：${context.equippedWeaponName || "無（徒手）"}
現場 NPC（含目前活動）：${JSON.stringify(context.nearbyNpcs)}
現場可互動物件（含耐久與開關狀態）：${JSON.stringify(context.nearbyObjects)}
現場載具：${JSON.stringify(context.nearbyVehicles)}
是否在秘密牢房內：${context.inSecretCell ? "是（僅有空桌子、鐵床、電子腳銬、監視器）" : "否"}

【玩家輸入行動】
${playerInput}`;

    return this.requestStructuredJson({
      systemPrompt,
      userPrompt,
      maxTokens: 600,
      temperature: 0.65,
      validator: (o) => {
        if (typeof o.feasible !== "boolean" || typeof o.narrative !== "string") {
          return { valid: false, error: "缺少 feasible / narrative 欄位" };
        }
        if (!Array.isArray(o.steps)) o.steps = [];
        return { valid: true };
      },
    });
  }

  // === 3. NPC 對話生成（帶相關記憶、性格、好感與恐懼） ===
  async generateNpcDialogue(context, playerInput) {
    const systemPrompt = `你是「BIME GTA」的 NPC 對話生成器。請嚴格扮演指定 NPC，使用繁體中文回應。
規則：
1. 絕對不可讓 NPC 憑空給予金錢、憑空發放核心道具、復活死亡角色，或讓玩家用一句話強迫交錢／直接跳過任務。
2. 不可知道玩家從未透露或不可能得知的秘密。
3. 回應長度 2-5 句，符合該 NPC 個性、說話風格、對玩家的友好度與恐懼度。
4. 若玩家帶有「快樂」增益且 NPC 友好度不錯，NPC 可順帶好奇詢問玩家為何看起來很開心。
5. 若玩家手持武器，NPC 應表現出緊張、警戒或害怕。

只輸出 JSON：
{
  "dialogue": "NPC 說的台詞內容",
  "memory_candidates": [
    {"event": "簡短事件摘要", "importance": 1}
  ],
  "suggested_quest": null,
  "attitude_hint": "neutral"
}
（attitude_hint 僅可為 "friendly" | "neutral" | "annoyed" | "afraid"；importance 為 1~3 整數。）`;

    const userPrompt = `【NPC 資料】
姓名：${context.npc.name}（${context.npc.title}）
個性：${context.npc.personality}
說話風格：${context.npc.dialogueProfile}
當下正在做：${context.npc.currentActivity || "日常活動中"}
情緒狀態：${context.npc.emotionalState || "平靜"}
友好度：${context.npc.friendliness}/100，恐懼度：${context.npc.fear}/100
對玩家關係紀錄：${JSON.stringify(context.relationship || {})}
NPC 相關私有記憶（注意 source 欄位：witnessed_directly 為親眼目睹，heard_from_npc 為聽聞傳言，不可把聽聞說成親眼看見）：${JSON.stringify(context.relevantMemories)}
任務目前狀況：${context.questSummary || "無特殊進行中任務"}

【玩家狀態】
稱呼與身分：${context.player.name}（性別稱呼：${context.player.genderPresentation}，台大生機系學生）
容貌：${context.player.appearance}，智商：${context.player.intelligence}，通緝星級：${context.player.wantedLevel}
手持武器：${context.player.equippedWeaponName || "無"}
狀態標籤：${context.player.buffNames.join("、") || "無"}
地點：${context.locationName}

【玩家對 NPC 說】
${playerInput}`;

    return this.requestStructuredJson({
      systemPrompt,
      userPrompt,
      maxTokens: 450,
      temperature: 0.78,
      validator: (o) => {
        if (typeof o.dialogue !== "string" || !o.dialogue.trim()) {
          return { valid: false, error: "dialogue 欄位不可為空" };
        }
        if (!Array.isArray(o.memory_candidates)) o.memory_candidates = [];
        return { valid: true };
      },
    });
  }

  // === 4. 對 NPC 執行「行動」的語意判斷 ===
  async evaluateNpcAction(context, playerInput) {
    const systemPrompt = `你是「BIME GTA」的 NPC 行動意圖分類器。玩家正在與特定 NPC 互動並選擇「行動」。
請判斷玩家的文字描述屬於哪種行為：
- "attack"：攻擊、毆打、開槍、暴力傷害
- "rob"：搶劫、脅迫交出財物或學生證
- "persuade"：說服、交涉、套話、策略應對（例如在牢房對黑衣人嘗試拖延或欺騙）
- "friendly_gesture"：友善幫忙、贈與關心、互動（非攻擊性）
- "provoke"：挑釁、侮辱、威脅
- "invalid"：違反物理/世界常識或要求直接修改遊戲數值

只輸出 JSON：
{
  "action_type": "persuade",
  "feasible": true,
  "narrative": "描述現場互動情況的簡短敘事",
  "reason": "判斷依據",
  "memory_event": "供 NPC 記錄的事件摘要或 null"
}`;

    const userPrompt = `NPC：${context.npc.name}（友好 ${context.npc.friendliness}，恐懼 ${context.npc.fear}，特殊標籤：${context.npc.type}）
場景：${context.locationName}
玩家能力：力量 ${context.player.strength}、智商 ${context.player.intelligence}、容貌 ${context.player.appearance}、武器 ${context.player.equippedWeaponName || "無"}
玩家輸入行動：${playerInput}`;

    return this.requestStructuredJson({
      systemPrompt,
      userPrompt,
      maxTokens: 350,
      temperature: 0.4,
      validator: (o) => {
        const allowed = ["attack", "rob", "persuade", "friendly_gesture", "provoke", "invalid"];
        if (!allowed.includes(o.action_type) || typeof o.narrative !== "string") {
          return { valid: false, error: "action_type 或 narrative 無效" };
        }
        return { valid: true };
      },
    });
  }

  // === 5. 回合制戰鬥招式分類（傷害完全由遊戲程式計算） ===
  async classifyCombatMove(context, moveText) {
    const systemPrompt = `你是「BIME GTA」戰鬥招式裁判。玩家已選擇武器並輸入自訂招式描述。
請判斷該招式在當前條件下是否合理，並分類為固定類別。不可自行指定傷害數字！
允許的 move_category：
- "attack"：正面攻擊（使用所選武器或身體）
- "heavy_attack"：蓄力重擊／精準打擊（合理前提下，消耗較多體力）
- "defend"：格擋、掩護、架開攻擊
- "dodge"：閃避、側翻、拉開距離
- "special"：結合環境或戰術的特殊有效動作（如利用桌椅掩護反擊、瞄準弱點干擾）
- "invalid"：超自然能力（如龜派氣功、瞬間移動、直接秒殺）或缺少武器硬要開槍

只輸出 JSON：
{
  "valid": true,
  "move_category": "attack",
  "narrative": "描寫玩家招式動作的熱血或幽默句子（不含精確傷害數字）",
  "reason": "合理性說明"
}`;

    const userPrompt = `所選武器：${context.weaponName}（類型：${context.weaponKind}）
對手：${context.enemyName}
玩家狀態：生命 ${context.playerHealth}，體力 ${context.playerStamina}，智商 ${context.playerIQ}，力量 ${context.playerStrength}
玩家輸入招式：${moveText}`;

    return this.requestStructuredJson({
      systemPrompt,
      userPrompt,
      maxTokens: 280,
      temperature: 0.45,
      validator: (o) => {
        const cats = ["attack", "heavy_attack", "defend", "dodge", "special", "invalid"];
        if (typeof o.valid !== "boolean" || !cats.includes(o.move_category) || typeof o.narrative !== "string") {
          return { valid: false, error: "戰鬥分類欄位不合法" };
        }
        return { valid: true };
      },
    });
  }

  // === 6. 農機館教授領域問答出題 ===
  async generateProfessorQuiz(domainLabel, playerIQ) {
    const difficultyHint = playerIQ >= 85 ? "大學高年級應用理解題" : "大學一年級基礎概念題";
    const systemPrompt = `你是台大生機系「${domainLabel}」教授，請出一道單選題（4個選項，只有1個明確標準答案）。
難度：${difficultyHint}，不可超出合理大學理工常識範圍。
只輸出 JSON：
{
  "question": "題目內容",
  "options": ["選項A", "選項B", "選項C", "選項D"],
  "answerIndex": 0,
  "explanation": "簡短正解解析"
}`;

    return this.requestStructuredJson({
      systemPrompt,
      userPrompt: `請針對「${domainLabel}」出一道新的選擇題（繁體中文）。`,
      maxTokens: 360,
      temperature: 0.7,
      validator: (o) => {
        if (typeof o.question !== "string" || !Array.isArray(o.options) || o.options.length !== 4) {
          return { valid: false, error: "題目或選項數量錯誤" };
        }
        if (typeof o.answerIndex !== "number" || o.answerIndex < 0 || o.answerIndex > 3) {
          return { valid: false, error: "answerIndex 須為 0~3" };
        }
        return { valid: true };
      },
    });
  }

  // === 7. 主線／結局冒險回顧摘要（參考 nlp_lab 的多步驟與摘要回顧） ===
  async generateJourneyReview(factsText) {
    const systemPrompt = `你是「BIME GTA」的冒險紀錄撰寫者。請根據玩家真實發生的事件紀錄，寫一篇精彩、幽默又帶有台大生機系熱血感的冒險回顧短文（約 250~450 字繁體中文）。
規則：必須忠於提供的真實事實，不可捏造未發生的任務或道具。`;

    const res = await this._sendChatCompletion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `以下為本次冒險的真實事件紀錄：\n${factsText}` },
      ],
      maxTokens: 900,
      temperature: 0.7,
      jsonMode: false,
    });
    return res;
  }
}

export const llmService = new LlmService();
