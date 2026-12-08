/**
 * 任務、四大領域核心、特殊 NPC 支線與隨機任務引擎（QuestEngine）
 * 所有任務階段轉換、關鍵道具給予與成就解鎖皆由此模組以程式條件驗證控制。
 */

import { ITEMS } from "../data/items.js";
import { MAIN_QUEST_STAGES, SIDE_QUESTS, RANDOM_QUEST_TEMPLATES } from "../data/quests.js";
import { audioService } from "../services/audioService.js";

export class QuestEngine {
  constructor(engine) {
    this.engine = engine;
  }

  // === 主線四大領域互動 ===
  handleMainDomainObject(objId) {
    const mq = this.engine.world.mainQuestProgress;

    // 生物後花園發光植栽（同時服務生物核心前置與系主任支線）
    if (objId === "bio_glow_plant") {
      mq.bioSampleCollected = true;
      this.engine.world.sideQuestProgress.side_dean.bioObserved = true;
      if (!this.engine.hasItem("bio_sample_vial", 1) && !mq.coresCollected.includes("life_core")) {
        this.engine.addItem("bio_sample_vial", 1);
      }
      this.engine.advanceGameTime(5);
      this.engine.addLog("🌿 你採集了發光植栽的「發光培養液樣本」，並記錄了生物共振異常特徵！", "reward");
      this.engine.autoSave();
      return { ok: true };
    }

    if (mq.stage < 1) {
      return {
        ok: false,
        message: "這些生機系核心設備目前處於鎖定與休眠狀態，請先前往農機館 3F 向系主任接取主線任務。",
      };
    }

    // 1. 生物領域：生機館 2F 生命核心
    if (objId === "bio_lab_station") {
      if (mq.coresCollected.includes("life_core")) {
        return { ok: true, message: "「生命核心」已經取得，無須重複操作。" };
      }
      if (this.engine.player.stamina < 15) {
        return { ok: false, message: "體力不足 15，無法完成生物細胞穩定共振實驗。" };
      }
      this.engine.player.stamina -= 15;
      if (this.engine.hasItem("bio_sample_vial", 1)) {
        this.engine.removeItem("bio_sample_vial", 1);
      }
      this.grantCore("life_core", "🧬 你透過細胞共振離心機成功穩定異變生物波形，取得【生命核心】！");
      return { ok: true };
    }

    // 2. 機械領域：知武館 1F 動力核心（需擊敗暴走機械臂）
    if (objId === "mech_rig_terminal") {
      if (mq.coresCollected.includes("power_core")) {
        return { ok: true, message: "「動力核心」已經取得，機械試驗台目前已穩定。" };
      }
      const rig = this.engine.npcs.find((n) => n.npcId === "boss_mech_rig");
      if (rig && rig.alive) {
        return { ok: false, triggerCombatNpcId: "boss_mech_rig", message: "試驗機械臂 MK-IV 突然過載暴走！必須先在戰鬥中擊敗它才能安全取出動力核心！" };
      }
      this.grantCore("power_core", "⚙️ 你關閉了失控液壓系統並安全拆下核心驅動器，取得【動力核心】！");
      return { ok: true };
    }

    // 3. 電子領域：生機館 4F 訊號核心
    if (objId === "signal_lab_station") {
      if (mq.coresCollected.includes("signal_core")) {
        return { ok: true, message: "「訊號核心」已經取得。" };
      }
      if (this.engine.getEffectiveIntelligence() < 55) {
        return { ok: false, message: "校準高頻示波器需要至少 55 點有效智商（可至總圖讀書提升）。" };
      }
      this.engine.advanceGameTime(15);
      this.grantCore("signal_core", "📡 你精準調諧 47.2GHz 濾波器並鎖定外星載波頻段，取得【訊號核心】！");
      return { ok: true };
    }

    // 4. 資訊領域：生機館 5F 意識核心
    if (objId === "mind_lab_station") {
      if (mq.coresCollected.includes("mind_core")) {
        return { ok: true, message: "「意識核心」已經取得。" };
      }
      if (this.engine.player.stamina < 10) {
        return { ok: false, message: "體力不足 10，無法操作主機解密。" };
      }
      this.engine.player.stamina -= 10;
      this.engine.advanceGameTime(15);
      this.grantCore("mind_core", "🧠 你成功重建生機系防火牆並從量子記憶體萃取出【意識核心】！");
      return { ok: true };
    }

    // 總圖校史特藏區（??? 支線線索）
    if (objId === "library_archive") {
      const clues = this.engine.world.sideQuestProgress.side_mystery.cluesFound;
      if (!clues.includes("library_blueprint")) {
        clues.push("library_blueprint");
        this.engine.advanceGameTime(10);
        this.engine.addLog(
          "📜 你在總圖特藏區發現一份 1980 年代未公開的地下藍圖——台大總圖正下方竟然標註著「生物意識保存設施」！",
          "reward"
        );
        this.engine.autoSave();
      } else {
        this.engine.addLog("📜 你再次確認了總圖地底設施藍圖，快回去找「???」討論這項線索吧。", "system");
      }
      return { ok: true };
    }

    return { ok: false, message: "這裡似乎暫時沒有更多反應。" };
  }

  grantCore(coreId, message) {
    const mq = this.engine.world.mainQuestProgress;
    if (!mq.coresCollected.includes(coreId)) {
      mq.coresCollected.push(coreId);
      this.engine.addItem(coreId, 1);
      this.engine.player.money += 500;
      this.engine.advanceGameTime(15);
      this.engine.addLog(`${message}\n💰 獲得生機系緊急研究補助 500 元！`, "reward");
      this.engine.recordFact(`取得四大領域關鍵道具「${ITEMS[coreId]?.name}」`);

      if (mq.coresCollected.length >= 4 && mq.stage < 2) {
        mq.stage = 2;
        this.engine.addLog(
          "✨ 四大領域核心（生命、動力、訊號、意識）已全部集齊！請立刻返回農機館 3F 尋找系主任揭開真相！",
          "reward"
        );
      }
      this.engine.emit("update");
      this.engine.autoSave();
    }
  }

  // === Boss 擊敗回調 ===
  onBossDefeated(npc) {
    const tag = npc.bossTag;
    const yeehaProg = this.engine.world.sideQuestProgress.side_yeeha;

    if (tag === "mech_core_boss") {
      this.engine.world.mainQuestProgress.mechRigDefeated = true;
      this.grantCore("power_core", "⚙️ 暴走機械臂被徹底制伏，你順利從機芯取出【動力核心】！");
      return;
    }

    if (tag === "yeeha_bug_1" || tag === "yeeha_bug_2" || tag === "yeeha_bug_3") {
      if (!yeehaProg.bugsDefeated.includes(tag)) {
        yeehaProg.bugsDefeated.push(tag);
      }
      this.engine.addLog(
        `🐛 已清除「${npc.name}」（進度 ${yeehaProg.bugsDefeated.length}/3）！請先回去找 Yeeha 回報，才會出現下一隻異常大蟲！`,
        "reward"
      );
      this.engine.emit("update");
      return;
    }

    if (tag === "final_alien_boss") {
      const mq = this.engine.world.mainQuestProgress;
      mq.stage = 4;
      if (!this.engine.player.completedQuestIds.includes("main_quest")) {
        this.engine.player.completedQuestIds.push("main_quest");
      }
      this.engine.unlockAchievement("ach_bime_rising");
      this.engine.recordFact("擊敗最終外星 Boss「艾克索斯 Prime」，完成主線「生機崛起」。");
      this.engine.gameEndedState = "victory";
      this.engine.emit("main_victory");
    }
  }

  // === 特殊 NPC 對話時的劇情推進檢查（程式控制，不讓 LLM 憑空發獎勵） ===
  processSpecialNpcCheckIn(npcId) {
    const p = this.engine.player;
    const w = this.engine.world;
    const updates = [];

    // 1. 系主任：主線與支線「比工程更大的夢」
    if (npcId === "dean") {
      const mq = w.mainQuestProgress;
      if (mq.stage === 0) {
        mq.stage = 1;
        if (!w.unlockedDoors.includes("bime_labs")) w.unlockedDoors.push("bime_labs");
        this.engine.recordFact("向系主任報到並接下四大領域核心調查委託（開啟生機館實驗室門禁）。");
        updates.push(
          "📜 【主線推進：第一章・系主任的委託】\n系主任推開生機館 2F–5F 實驗室門禁權限，委託你依序或自由順序調查「生物、機械、電子、資訊」四大領域並帶回四顆核心！"
        );
      } else if (mq.stage === 2 && mq.coresCollected.length >= 4) {
        mq.stage = 3;
        if (!w.unlockedDoors.includes("final_boss")) w.unlockedDoors.push("final_boss");
        this.engine.recordFact("帶著四大核心向系主任回報，揭開外星人與長生組織關聯，開啟最終決戰場。");
        updates.push(
          "🌌 【主線推進：第六章・真相與最終決戰】\n系主任沉重地揭露：外星意識體「艾克索斯 Prime」正在尋找人類完美載體，而神秘組織的長生計畫正是利用了這種技術殘片！\n四大核心已啟動防禦共鳴——請立刻前往生機館 5F 搭乘電梯直上頂樓「星際共鳴決戰場」阻止外星 Boss！"
        );
      }

      // 系主任支線
      const sd = w.sideQuestProgress.side_dean;
      if (sd.stage === 0 && mq.stage >= 1) {
        sd.stage = 1;
        if (!p.currentQuestIds.includes("side_dean")) p.currentQuestIds.push("side_dean");
        updates.push("🌱 【開啟支線：比工程更大的夢】系主任詢問你對工程、生命與未來的理想，並請你實地觀察校園生物異變或收集至少兩顆領域核心。");
      } else if (sd.stage === 1 && (sd.bioObserved || mq.coresCollected.length >= 2)) {
        sd.stage = 2;
        updates.push("🌱 【比工程更大的夢】你已獲得足夠實地觀察成果，再與系主任深談一次即可完成本支線！");
      } else if (sd.stage === 2) {
        sd.stage = 3;
        p.completedQuestIds.push("side_dean");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_dean");
        this.engine.unlockAchievement("ach_bigger_dream");
        updates.push("🌱 【完成支線：比工程更大的夢】系主任對你深感信任，將在最終 Boss 戰全力提供支援！");
      }
    }

    // 2. 廖浩宇：「成為系學會」
    if (npcId === "liao_haoyu") {
      const sl = w.sideQuestProgress.side_liao;
      if (sl.stage === 0) {
        sl.stage = 2; // 直接進入協助處理事務階段，需實際找回活動旗幟
        if (!p.currentQuestIds.includes("side_liao")) p.currentQuestIds.push("side_liao");
        updates.push(
          "🏛️ 【接取支線：成為系學會】\n廖浩宇：「剛好需要人手！我把『系學會活動旗幟』忘在『共同教學館』後方草叢了，幫我找回來我就給你 500 元並開通 200 辦公室門禁！」"
        );
      } else if (sl.stage === 2 && this.engine.hasItem("club_banner", 1)) {
        this.engine.removeItem("club_banner", 1);
        sl.stage = 3;
        p.money += 500;
        if (!w.unlockedDoors.includes("zhiwu_200")) w.unlockedDoors.push("zhiwu_200");
        p.completedQuestIds.push("side_liao");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_liao");
        this.engine.unlockAchievement("ach_club_member");
        updates.push("🎉 【完成支線：成為系學會】廖浩宇收下活動旗幟，爽快支付 500 元並為你開通知武館 200 教室門禁！");
      }
    }

    // 3. 李晉：「軍火之王」
    if (npcId === "li_jin") {
      const sj = w.sideQuestProgress.side_lijin;
      if (sj.stage === 0) {
        sj.stage = 1;
        if (!p.currentQuestIds.includes("side_lijin")) p.currentQuestIds.push("side_lijin");
        updates.push(
          "🔧 【接取支線：軍火之王】\n李晉：「想進 201 原創工作室用 3D 列印機？沒問題，先請我吃一頓 1000 元的饗食天堂證明誠意吧！（請點擊下方快捷按鈕『請李晉吃饗食天堂 (1000元)』）」"
        );
      } else if (sj.stage === 2 && this.engine.hasItem("workshop_filament", 1)) {
        this.engine.removeItem("workshop_filament", 1);
        sj.stage = 3;
        p.completedQuestIds.push("side_lijin");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_lijin");
        this.engine.unlockAchievement("ach_arms_king");
        updates.push(
          "🔧 【完成支線：軍火之王】李晉點收了碳纖列印線材並帶你熟悉 3D 列印參數！現在 201 工作台正式開放：智商 >= 90 可自製武器，或付費請李晉代製！"
        );
      }
    }

    // 3b. 黃彥程：「系學會催款行動」
    if (npcId === "anson_huang") {
      if (!w.sideQuestProgress.side_anson) {
        w.sideQuestProgress.side_anson = { stage: 0, collectedDebt: false };
      }
      const sa = w.sideQuestProgress.side_anson;
      if (sa.stage === 0) {
        sa.stage = 1;
        if (!p.currentQuestIds.includes("side_anson")) p.currentQuestIds.push("side_anson");
        updates.push(
          "💴 【接取支線：系學會催款行動】\n黃彥程吸了一口鮮奶茶，語氣冷靜地說：「系學會的帳本還差一筆。活大那邊的『吳阿明』欠了我們 400 元活動費一直沒繳。麻煩你幫我去把錢收回來，報酬不會少你的，ありがとう。」"
        );
      } else if (sa.stage === 2 && this.engine.hasItem("club_debt_money", 1)) {
        this.engine.removeItem("club_debt_money", 1);
        sa.stage = 3;
        p.money += 300;
        this.engine.addItem("bubble_tea", 2);
        p.completedQuestIds.push("side_anson");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_anson");
        this.engine.unlockAchievement("ach_club_treasurer");
        updates.push(
          "💴 【完成支線：系學會催款行動】黃彥程點收 400 元並收好帳本：「さすが，帳終於平了！這 300 元跟兩杯鮮奶茶給你，比李晉跟廖浩宇可靠多了。」"
        );
      }
    }

    // 4. Mike：「說說怪」
    if (npcId === "mike") {
      const sm = w.sideQuestProgress.side_mike;
      if (sm.stage === 0) {
        sm.stage = 1;
        if (!p.currentQuestIds.includes("side_mike")) p.currentQuestIds.push("side_mike");
        updates.push("🏋️ 【接取支線：說說怪】Mike：「別光說不練！去旁邊重訓區付費完成第 1 次訓練再來找我！」");
      } else if (sm.stage === 1 && sm.trainingCount >= 1) {
        sm.stage = 2;
        updates.push("🏋️ 【說說怪・第二階段】Mike：「不錯嘛有流汗！但健身看的是持續，過一陣子（至少隔 30 分鐘）再來完成第 2 次訓練！」");
      } else if (sm.stage === 2 && sm.trainingCount >= 2) {
        sm.stage = 3;
        p.money += 300;
        p.completedQuestIds.push("side_mike");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_mike");
        this.engine.unlockAchievement("ach_talk_monster");
        updates.push("💪 【完成支線：說說怪】Mike 拍了拍你的肩膀：『你不是只會說說的傢伙！』獲得 300 元，健身房蛋白粉櫃台已向你開放！");
      }
    }

    // 5. ???：「長生之術」& 隱藏成就「長生不老的代價」
    if (npcId === "mystery_npc") {
      const smy = w.sideQuestProgress.side_mystery;
      if (w.secretRoute?.escaped && !smy.sharedEscape) {
        smy.sharedEscape = true;
        this.engine.unlockAchievement("ach_price_of_immortality");
        updates.push(
          "🕳️ 【隱藏劇情共鳴】你向「???」訴說在總圖地底牢房被綁架與逃脫的經過。「???」眼神一震：『你竟然親眼見過他們的意識替換裝置……看來我必須把真相告訴你了。』"
        );
      }
      if (smy.stage === 0) {
        smy.stage = 2;
        if (!p.currentQuestIds.includes("side_mystery")) p.currentQuestIds.push("side_mystery");
        updates.push("🕯️ 【接取支線：長生之術】「???」低聲問你是否渴望永生，並暗示前往「總圖校史特藏區」或「生機館 3F」尋找長生計畫線索。");
      } else if (smy.stage === 2 && (smy.cluesFound.length >= 1 || w.secretRoute?.escaped)) {
        smy.stage = 3;
        p.completedQuestIds.push("side_mystery");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_mystery");
        this.engine.unlockAchievement("ach_immortality_art");
        updates.push("🕯️ 【完成支線：長生之術】「???」揭開殘酷本質：所謂長生並非延續自我，而是以別人之軀行意識覆寫之實。");
      }
    }

    // 6. Yeeha：「除蟲大師」（依次生成：每打完一隻必須回去找 Yeeha 回報才會生成下一隻）
    if (npcId === "yeeha") {
      const sy = w.sideQuestProgress.side_yeeha;
      if (sy.stage === 0) {
        sy.stage = 1;
        if (!p.currentQuestIds.includes("side_yeeha")) p.currentQuestIds.push("side_yeeha");
        updates.push(
          "🐛 【接取支線：除蟲大師（第一階段）】Yeeha：「世界出現了三隻實體化的 Bug！第一隻會噴水的大蟲剛剛在『醉月湖』生成了！先去擊敗它再回來找我回報！」"
        );
      } else if (sy.stage === 1 && sy.bugsDefeated.includes("yeeha_bug_1")) {
        sy.stage = 2;
        updates.push(
          "🐛 【除蟲大師・第二階段】Yeeha：「幹得好，第一隻湖畔 Bug 清掉了！第二隻愛看書的高智商 Bug 剛在『總圖前草皮（振興草坪）』生成！打完記得再回來回報！」"
        );
      } else if (sy.stage === 2 && sy.bugsDefeated.includes("yeeha_bug_2")) {
        sy.stage = 3;
        updates.push(
          "🐛 【除蟲大師・第三階段】Yeeha：「連書蟲也搞定了！最後一隻劇毒大蟲在『農機館頂樓』生成了（務必先到保健中心準備解毒血清！）。」"
        );
      } else if (sy.stage === 3 && sy.bugsDefeated.includes("yeeha_bug_3")) {
        sy.stage = 4;
        // 獎勵：未超過 90 者升至 90；已超過 90 者 +10；生命與體力恢復至新上限
        const statKeys = ["maxHealth", "maxStamina", "strength", "intelligence", "appearance"];
        for (const k of statKeys) {
          if (p[k] <= 90) {
            p[k] = 90;
          } else {
            p[k] += 10;
          }
        }
        p.health = p.maxHealth;
        p.stamina = p.maxStamina;
        p.completedQuestIds.push("side_yeeha");
        p.currentQuestIds = p.currentQuestIds.filter((q) => q !== "side_yeeha");
        this.engine.unlockAchievement("ach_bug_master");
        updates.push(
          "🐛 【完成支線：除蟲大師】Yeeha：「太神啦！世界執行緒終於乾淨了！作為除錯者特典，你的五項能力全數保底 90（已破 90 者再 +10），生命體力全滿！」"
        );
      }
    }

    for (const msg of updates) {
      this.engine.addLog(msg, "reward");
    }
    if (updates.length > 0) this.engine.autoSave();
    return updates;
  }

  payLiJinFeast() {
    const sj = this.engine.world.sideQuestProgress.side_lijin;
    if (sj.stage >= 2) {
      return { ok: false, message: "你已經請李晉吃過饗食天堂，201 門禁已開放。" };
    }
    if (this.engine.player.money < 1000) {
      return { ok: false, message: "饗食天堂需要 1000 元，你的現金不足！（可至農機館找教授問答賺錢）" };
    }
    this.engine.player.money -= 1000;
    sj.stage = 2;
    if (!this.engine.world.unlockedDoors.includes("zhiwu_201")) {
      this.engine.world.unlockedDoors.push("zhiwu_201");
    }
    this.engine.advanceGameTime(90);
    audioService.playSfx("heal");
    this.engine.addLog(
      "🍽️ 你豪氣支付 1000 元請李晉大吃了一頓饗食天堂！李晉心滿意足地替你刷開了「知武館 201 原創工作室」門禁！\n下一步（第二階段）：準備 1 份「碳纖列印線材」（知武館 3F 可拾取或 201 櫃台購買）再找李晉完成列印教學！",
      "reward"
    );
    this.engine.recordFact("花費 1000 元請李晉吃饗食天堂，解鎖 201 原創工作室門禁。");
    this.engine.autoSave();
    return { ok: true };
  }

  collectClubDebtFrom(npcId) {
    const w = this.engine.world;
    if (!w.sideQuestProgress.side_anson) {
      w.sideQuestProgress.side_anson = { stage: 0, collectedDebt: false };
    }
    const sa = w.sideQuestProgress.side_anson;
    if (sa.stage !== 1 || npcId !== "stu_union_1") {
      return { ok: false, message: "目前沒有可向對方催收的系學會欠款。" };
    }
    sa.stage = 2;
    sa.collectedDebt = true;
    if (!this.engine.hasItem("club_debt_money", 1)) {
      this.engine.addItem("club_debt_money", 1);
    }
    this.engine.advanceGameTime(5);
    audioService.playSfx("pickup");
    this.engine.addLog(
      "💴 你向吳阿明出示系學會總務黃彥程的催款名單，吳阿明尷尬地掏出 400 元交給你：「抱歉抱歉，這就繳清！」（取得「系學會待繳款項 (400元)」，請回知武館 2F 交給黃彥程！）",
      "reward"
    );
    this.engine.recordFact("在活大向吳阿明收回系學會欠款 400 元，準備繳回給黃彥程。");
    this.engine.autoSave();
    return { ok: true };
  }

  // === 一般 NPC 隨機任務（可驗證目標、避免重複、絕不生成無法完成任務） ===
  offerOrCompleteRandomQuest(npc) {
    if (npc.type !== "general") return { ok: false, message: "此角色不提供隨機任務。" };
    const existingActive = this.engine.world.randomQuests.find((q) => q.giverNpcId === npc.npcId && q.status === "active");

    if (existingActive) {
      // 驗證是否達成完成條件
      if (existingActive.type === "deliver" || existingActive.type === "collect") {
        if (!this.engine.hasItem(existingActive.requiredItemId, existingActive.requiredQty)) {
          return {
            ok: true,
            completed: false,
            message: `📋 進行中委託【${existingActive.title}】：需要「${ITEMS[existingActive.requiredItemId]?.name}」x${existingActive.requiredQty}，你背包目前還不夠喔。`,
          };
        }
        this.engine.removeItem(existingActive.requiredItemId, existingActive.requiredQty);
      } else if (existingActive.type === "visit") {
        if (!existingActive.visited) {
          return {
            ok: true,
            completed: false,
            message: `📋 進行中委託【${existingActive.title}】：請先實際走到「${existingActive.targetZone.label}」附近再回來回報。`,
          };
        }
      }

      existingActive.status = "completed";
      this.engine.player.money += existingActive.rewardMoney;
      npc.friendliness = Math.min(100, npc.friendliness + 12);
      audioService.playSfx("achievement");
      this.engine.addLog(
        `✅ 完成 ${npc.name} 的隨機委託【${existingActive.title}】！獲得酬勞 ${existingActive.rewardMoney} 元，友好度提升！`,
        "reward"
      );
      this.engine.autoSave();
      return { ok: true, completed: true };
    }

    // 避免同一 NPC 短時間重複給任務（同一天最多一個）
    const currentDay = Math.floor(this.engine.player.currentGameDateTime / 1440) + 1;
    if (npc.lastRandomQuestDay === currentDay) {
      return { ok: false, message: `${npc.name} 今天已經拜託過你一件事了，改天再問問吧！` };
    }

    const template = RANDOM_QUEST_TEMPLATES[Math.floor(Math.random() * RANDOM_QUEST_TEMPLATES.length)];
    const quest = {
      id: `rq_${Date.now()}`,
      giverNpcId: npc.npcId,
      giverName: npc.name,
      status: "active",
      visited: false,
      ...structuredClone(template),
    };
    this.engine.world.randomQuests.push(quest);
    npc.lastRandomQuestDay = currentDay;
    this.engine.addLog(`📋 接取 ${npc.name} 的委託【${quest.title}】：${quest.description}（獎勵 ${quest.rewardMoney} 元）`, "reward");
    this.engine.autoSave();
    return { ok: true, quest };
  }

  checkVisitRandomQuests() {
    if (this.engine.player.currentScene !== "ntu_campus") return;
    for (const q of this.engine.world.randomQuests) {
      if (q.status === "active" && q.type === "visit" && !q.visited && q.targetZone) {
        const d = Math.hypot(this.engine.player.positionX - q.targetZone.x, this.engine.player.positionY - q.targetZone.y);
        if (d <= q.targetZone.radius) {
          q.visited = true;
          this.engine.addLog(`📍 你已抵達「${q.targetZone.label}」，可以回去找 ${q.giverName} 回報委託了！`, "reward");
          this.engine.autoSave();
        }
      }
    }
  }

  // === 取得任務進度摘要 ===
  getQuestSummaryLines() {
    const mq = this.engine.world.mainQuestProgress;
    const lines = [];
    const mainStage = MAIN_QUEST_STAGES[mq.stage] || MAIN_QUEST_STAGES[0];
    lines.push(`【主線】${mainStage.title}：${mainStage.objective}（核心 ${mq.coresCollected.length}/4）`);

    for (const [qid, def] of Object.entries(SIDE_QUESTS)) {
      const prog = this.engine.world.sideQuestProgress[qid];
      if (!prog || prog.stage === 0) continue;
      const done = this.engine.player.completedQuestIds.includes(qid);
      const stageText = def.stages[prog.stage] || "";
      lines.push(`【支線・${def.name}${done ? " ✓" : ""}】${stageText}`);
    }

    for (const rq of this.engine.world.randomQuests.filter((r) => r.status === "active")) {
      lines.push(`【委託・${rq.giverName}】${rq.title}：${rq.description}`);
    }
    return lines;
  }
}
