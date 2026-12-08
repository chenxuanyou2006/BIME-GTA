import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
import websocket

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class TestBimeGtaE2EBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.path.isfile(CHROME_PATH):
            raise unittest.SkipTest("Chrome not installed")
        cls.http_port = free_port()
        cls.cdp_port = free_port()
        cls.user_data_dir = tempfile.mkdtemp(prefix="bime_gta_chrome_")
        cls.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

        cls.server_proc = subprocess.Popen(
            [sys.executable, os.path.join(BASE_DIR, "server.py"), f"--port={cls.http_port}", "--no-browser"],
            cwd=BASE_DIR,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        for _ in range(30):
            try:
                with cls.opener.open(f"http://127.0.0.1:{cls.http_port}/api/health", timeout=1) as r:
                    if r.status == 200:
                        break
            except Exception:
                time.sleep(0.15)

        cls.chrome_proc = subprocess.Popen(
            [
                CHROME_PATH,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                f"--remote-debugging-port={cls.cdp_port}",
                f"--user-data-dir={cls.user_data_dir}",
                f"http://127.0.0.1:{cls.http_port}/",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        ws_url = None
        for _ in range(40):
            try:
                with cls.opener.open(f"http://127.0.0.1:{cls.cdp_port}/json", timeout=1) as r:
                    tabs = json.loads(r.read().decode("utf-8"))
                    page_tabs = [t for t in tabs if t.get("type") == "page" and "webSocketDebuggerUrl" in t]
                    if page_tabs:
                        ws_url = page_tabs[0]["webSocketDebuggerUrl"]
                        break
            except Exception:
                time.sleep(0.2)
        if not ws_url:
            raise RuntimeError("Failed to connect to headless Chrome CDP")

        cls.ws = websocket.create_connection(ws_url, timeout=15)
        cls.msg_id = 0
        cls.exceptions = []
        cls.console_errors = []

        cls.cdp("Runtime.enable")
        cls.cdp("Page.enable")
        # Wait briefly for ES modules to finish initial render
        time.sleep(1.0)

    @classmethod
    def tearDownClass(cls):
        try:
            if hasattr(cls, "ws"):
                cls.ws.close()
        except Exception:
            pass
        for p in (getattr(cls, "chrome_proc", None), getattr(cls, "server_proc", None)):
            if p:
                try:
                    p.terminate()
                    p.wait(timeout=4)
                except Exception:
                    pass
        if hasattr(cls, "user_data_dir") and os.path.isdir(cls.user_data_dir):
            shutil.rmtree(cls.user_data_dir, ignore_errors=True)

    @classmethod
    def cdp(cls, method, params=None):
        cls.msg_id += 1
        cid = cls.msg_id
        cls.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            raw = cls.ws.recv()
            msg = json.loads(raw)
            if msg.get("method") == "Runtime.exceptionThrown":
                cls.exceptions.append(msg["params"])
            elif msg.get("method") == "Runtime.consoleAPICalled":
                if msg["params"].get("type") == "error":
                    cls.console_errors.append(msg["params"])
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP error: {msg['error']}")
                return msg.get("result", {})

    @classmethod
    def eval_js(cls, expr):
        res = cls.cdp(
            "Runtime.evaluate",
            {
                "expression": expr,
                "awaitPromise": True,
                "returnByValue": True,
            },
        )
        if "exceptionDetails" in res:
            raise AssertionError(f"JS Exception: {json.dumps(res['exceptionDetails'], ensure_ascii=False)}")
        return res.get("result", {}).get("value")

    def test_01_ui_flow_title_api_saves_create_and_modals(self):
        # 1. Pure cover image title screen active, press ANY key -> API screen
        active = self.eval_js("document.querySelector('.screen.active')?.id")
        self.assertEqual(active, "screen-title")
        has_cover = self.eval_js("Boolean(document.getElementById('cover-image')) && document.querySelectorAll('#screen-title button').length === 0")
        self.assertTrue(has_cover)

        # 2. Any key -> API screen
        self.eval_js("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))")
        self.assertEqual(self.eval_js("document.querySelector('.screen.active')?.id"), "screen-api")

        # 3. Skip API -> Save Slots screen (4 slots)
        self.eval_js("document.getElementById('btn-api-skip').click()")
        time.sleep(0.3)
        self.assertEqual(self.eval_js("document.querySelector('.screen.active')?.id"), "screen-saves")
        slot_count = self.eval_js("document.querySelectorAll('#save-slots-grid .save-slot-card').length")
        self.assertEqual(slot_count, 4)

        # 4. Click Slot 1 New Game -> Character Create
        self.eval_js("document.querySelector('.btn-new-slot').click()")
        self.assertEqual(self.eval_js("document.querySelector('.screen.active')?.id"), "screen-create")

        # 5. Validate empty name rejection, then create character
        self.eval_js("document.getElementById('btn-confirm-create').click()")
        err = self.eval_js("document.getElementById('create-error').textContent")
        self.assertIn("不可為空", err)

        self.eval_js("document.getElementById('create-name').value = '林生機'")
        self.eval_js("document.getElementById('btn-confirm-create').click()")
        time.sleep(0.4)
        self.assertEqual(self.eval_js("document.querySelector('.screen.active')?.id"), "screen-game")
        self.assertEqual(self.eval_js("document.getElementById('hud-player-name').textContent"), "林生機")
        self.assertEqual(self.eval_js("document.getElementById('hud-money').textContent"), "$500")

        # 5b. Verify interactive spotlight tutorial opens on first entry, highlights target, steps, and skips cleanly
        self.assertEqual(self.eval_js("document.getElementById('tutorial-guide-card').style.display"), "block")
        self.assertEqual(self.eval_js("document.getElementById('tutorial-highlight-ring').style.display"), "block")
        self.assertTrue(self.eval_js("document.getElementById('btn-icon-bag').classList.contains('tutorial-focus-target')"))
        self.eval_js("document.getElementById('btn-tut-next').click()")
        self.assertTrue(self.eval_js("document.getElementById('btn-open-travel').classList.contains('tutorial-focus-target')"))
        self.eval_js("document.getElementById('btn-tut-skip').click()")
        self.assertEqual(self.eval_js("document.getElementById('tutorial-guide-card').style.display"), "none")

        # 6. Open Bag -> read mysterious letter -> close modal
        self.eval_js("document.getElementById('btn-icon-bag').click()")
        self.assertEqual(self.eval_js("document.getElementById('modal-backdrop').style.display"), "flex")
        self.eval_js("document.querySelector('.btn-use-inv[data-id=\"mysterious_letter\"]').click()")
        self.eval_js("document.getElementById('btn-modal-close').click()")
        log_text = self.eval_js("document.getElementById('narrative-log').textContent")
        self.assertIn("農機館 3F 系主任辦公室", log_text)

        # 7. Open Map, Achievements, Settings modals cleanly
        for btn_id in ("btn-icon-map", "btn-icon-ach", "btn-icon-settings"):
            self.eval_js(f"document.getElementById('{btn_id}').click()")
            self.assertEqual(self.eval_js("document.getElementById('modal-backdrop').style.display"), "flex")
            self.eval_js("document.getElementById('btn-modal-close').click()")
            self.assertEqual(self.eval_js("document.getElementById('modal-backdrop').style.display"), "none")

        # 8. Quick chip fills input without sending
        self.eval_js("document.querySelector('.chip-btn')?.click()")
        self.assertTrue(len(self.eval_js("document.getElementById('player-input').value")) > 0)

        # 9. Test Travel Modal -> click 傅鐘 -> animated pixel map -> arrives at 傅鐘
        self.eval_js("document.getElementById('btn-open-travel').click()")
        self.assertEqual(self.eval_js("document.getElementById('modal-backdrop').style.display"), "flex")
        self.eval_js("document.querySelector('.travel-dest-btn[data-did=\"fu_bell\"]').click()")
        time.sleep(2.1)
        self.assertEqual(self.eval_js("document.getElementById('modal-backdrop').style.display"), "none")
        self.assertIn("傅鐘", self.eval_js("document.getElementById('hud-location-name').textContent"))

        # 10. Test NPC portrait box when clicking nearby NPC button
        self.eval_js("document.querySelector('.travel-dest-btn')?.click()")
        self.eval_js("document.getElementById('btn-open-travel').click()")
        self.eval_js("document.querySelector('.travel-dest-btn[data-did=\"ntu_gate\"]').click()")
        time.sleep(2.1)
        self.eval_js("Array.from(document.querySelectorAll('#location-nearby-bar button')).find(b => b.textContent.includes('周宇軒'))?.click()")
        self.assertEqual(self.eval_js("document.getElementById('npc-dialogue-box').style.display"), "flex")

        self.assertEqual(len(self.exceptions), 0, f"Uncaught exceptions: {self.exceptions}")
        self.assertEqual(len(self.console_errors), 0, f"Console errors: {self.console_errors}")

    def test_02_engine_full_gameplay_quests_combat_death_save_and_secret_route(self):
        result = self.eval_js("""
        (async () => {
          const { GameEngine } = await import('/js/engine/gameEngine.js');
          const { QuestEngine } = await import('/js/engine/questEngine.js');
          const { CombatEngine } = await import('/js/engine/combatEngine.js');
          const { ActionRouter } = await import('/js/engine/actionRouter.js');
          const { MAPS } = await import('/js/data/maps.js');
          const { storageService } = await import('/js/services/storageService.js');

          const engine = new GameEngine();
          const quest = new QuestEngine(engine);
          const combat = new CombatEngine(engine, quest);
          const router = new ActionRouter(engine, quest, combat);

          engine.createNewGame({
            slotId: 2,
            name: '測試玩家',
            genderPresentation: '男性',
            stats: { health: 85, stamina: 85, strength: 80, intelligence: 92, appearance: 85 },
            isManualStats: false,
          });

          // 1. 讀取神秘的信 -> 進入農機館找系主任
          const readRes = engine.useItem('mysterious_letter');
          if (!readRes.ok || !engine.world.mainQuestProgress.letterRead) throw new Error('Letter read failed');

          // 2. 門禁驗證：未報到前生機館實驗室應鎖定
          const gateBefore = engine.canEnterDoor(MAPS.bime_1f.doors.find(d => d.id === 'up_bime_2f'));
          if (gateBefore.allowed) throw new Error('BIME labs should be locked before dean check-in');

          // 3. 向系主任報到 -> 主線 stage 1 + 開啟實驗室門禁
          quest.processSpecialNpcCheckIn('dean');
          if (engine.world.mainQuestProgress.stage !== 1) throw new Error('Main quest stage should be 1');
          const gateAfter = engine.canEnterDoor(MAPS.bime_1f.doors.find(d => d.id === 'up_bime_2f'));
          if (!gateAfter.allowed) throw new Error('BIME labs should unlock after dean check-in');

          // 4. 教授問答賺錢（同日最多 3 題）
          const prof = engine.npcs.find(n => n.npcId === 'prof_bio');
          for (let i = 0; i < 3; i++) {
            const qres = await router.startProfessorQuiz(prof);
            if (!qres.ok) throw new Error('Quiz start failed');
            const ares = router.submitProfessorQuizAnswer(qres.quiz.answerIndex);
            if (!ares.correct) throw new Error('Expected correct quiz answer');
          }
          const q4 = await router.startProfessorQuiz(prof);
          if (q4.ok) throw new Error('Should block 4th quiz on same day');
          if (engine.player.money !== 1100) throw new Error('Money should be 500 + 600 = 1100, got ' + engine.player.money);

          // 5. 李晉支線：請吃饗食天堂 1000 元解鎖 201
          quest.processSpecialNpcCheckIn('li_jin');
          const feastRes = quest.payLiJinFeast();
          if (!feastRes.ok || !engine.world.unlockedDoors.includes('zhiwu_201')) throw new Error('Li Jin feast failed');

          // 6. 集齊四大核心
          quest.handleMainDomainObject('bio_lab_station');
          const mechBoss = engine.npcs.find(n => n.npcId === 'boss_mech_rig');
          mechBoss.alive = false;
          quest.onBossDefeated(mechBoss);
          quest.handleMainDomainObject('signal_lab_station');
          quest.handleMainDomainObject('mind_lab_station');
          if (engine.world.mainQuestProgress.coresCollected.length !== 4) throw new Error('Should have 4 cores');
          if (engine.world.mainQuestProgress.stage !== 2) throw new Error('Should advance to stage 2');

          // 7. 回報系主任開啟最終 Boss -> 擊敗外星 Boss
          quest.processSpecialNpcCheckIn('dean');
          if (engine.world.mainQuestProgress.stage !== 3) throw new Error('Should advance to stage 3');
          const alien = engine.npcs.find(n => n.npcId === 'boss_alien_prime');
          alien.alive = false;
          quest.onBossDefeated(alien);
          if (engine.gameEndedState !== 'victory') throw new Error('Should trigger victory');
          if (!engine.player.achievements.some(a => a.id === 'ach_bime_rising')) throw new Error('Missing main achievement');

          // 8. 測試移動體力消耗已降低（連續移動 5 秒應只消耗約 1 點體力）
          const stamBefore = engine.player.stamina;
          for (let i = 0; i < 50; i++) {
            engine.movePlayer(1, 0, 0.1);
          }
          const stamUsed = stamBefore - engine.player.stamina;
          if (stamUsed > 2) throw new Error('Stamina drain too high: ' + stamUsed);

          // 9. 測試死亡重生規則（保留物品任務，金錢歸零，回校門口）
          engine.player.money = 345;
          engine.addNegativeEffect('poisoned');
          combat._handlePlayerDeath();
          if (engine.player.money !== 0) throw new Error('Money must reset to 0 on death');
          if (engine.player.currentScene !== 'ntu_campus' || engine.player.positionX !== MAPS.ntu_campus.defaultSpawn.x) throw new Error('Must respawn at gate');
          if (!engine.hasItem('bime_student_id', 1)) throw new Error('Must retain items on death');
          if (engine.hasNegativeEffect('poisoned')) throw new Error('Debuffs must clear on death');

          // 9. 測試存檔與讀檔一致性（且不含 API key）
          await engine.autoSave();
          const loaded = await storageService.loadSaveSlot(2);
          if (!loaded.ok || loaded.data.player.name !== '測試玩家') throw new Error('Save/load mismatch');
          const exported = storageService.exportSaveToJson(loaded.data);
          if (exported.includes('apiKey')) throw new Error('Export must never include apiKey');

          // 10. 測試全能力 > 90 秘密組織綁架與逃脫路線
          const secEngine = new GameEngine();
          const secQuest = new QuestEngine(secEngine);
          secEngine.createNewGame({
            slotId: 3,
            name: '天選之人',
            genderPresentation: '自訂',
            stats: { health: 95, stamina: 95, strength: 95, intelligence: 95, appearance: 95 },
            isManualStats: true,
          });
          if (!secEngine.world.secretRoute.eligible) throw new Error('Secret route should be eligible');
          secEngine.triggerSecretAbduction();
          if (secEngine.player.currentScene !== 'secret_base' || secEngine.player.money !== 0) throw new Error('Abduction state invalid');
          secEngine.advanceSecretEscape(3, 'escaped');
          const exitDoor = MAPS.secret_base.doors[0];
          const escRes = secEngine.enterDoor(exitDoor);
          if (!escRes.ok || secEngine.player.currentScene !== 'ntu_campus') throw new Error('Escape door failed');
          secQuest.processSpecialNpcCheckIn('mystery_npc');
          if (!secEngine.player.achievements.some(a => a.id === 'ach_price_of_immortality')) {
            throw new Error('Should unlock ach_price_of_immortality');
          }

          // 11. 驗證所有地圖門禁與樓梯傳送目標點絕不卡牆（特別是農機館 1F->2F->3F->頂樓）
          for (const [mId, mapDef] of Object.entries(MAPS)) {
            for (const door of mapDef.doors || []) {
              const tMap = MAPS[door.targetMap];
              if (!tMap) throw new Error('Missing targetMap ' + door.targetMap);
              const r = tMap.isOutdoor ? 5 : 11;
              if (engine._collidesWithMap(tMap, door.targetX, door.targetY, r, false)) {
                throw new Error(`Door ${mId}.${door.id} spawns inside obstacle at (${door.targetX},${door.targetY}) in ${door.targetMap}`);
              }
            }
          }

          // 12. 驗證載具只能在道路上行駛，步行可走上草坪
          const lawnX = 1250, lawnY = 1600; // 椰林草坪非道路區
          if (engine._collidesWithMap(MAPS.ntu_campus, lawnX, lawnY, 5, false)) {
            throw new Error('Walking on foot should be allowed on lawn');
          }
          if (!engine._collidesWithMap(MAPS.ntu_campus, lawnX, lawnY, 7, true)) {
            throw new Error('Vehicles must NOT drive off-road onto lawn');
          }

          // 13. 驗證石頭與迴紋針不靠近載具（距離 > 250px）
          const pickups = MAPS.ntu_campus.interactables.filter(o => o.itemId === 'stone' || o.itemId === 'paperclip');
          for (const p of pickups) {
            for (const v of engine.world.vehicles) {
              const d = Math.hypot(p.x - v.x, p.y - v.y);
              if (d < 250) throw new Error(`Pickup ${p.id} too close (${d}) to vehicle ${v.vehicleId}`);
            }
          }

          // 14. 驗證戰鬥中鎖定直接從背包使用道具
          const yeehaTestEngine = new GameEngine();
          const yeehaQuest = new QuestEngine(yeehaTestEngine);
          const yeehaCombat = new CombatEngine(yeehaTestEngine, yeehaQuest);
          yeehaTestEngine.createNewGame({
            slotId: 4,
            name: '除蟲測試',
            genderPresentation: '男性',
            stats: { health: 80, stamina: 80, strength: 80, intelligence: 80, appearance: 80 },
            isManualStats: false,
          });
          yeehaTestEngine.addItem('red_mysterious_drink', 1);
          // Yeeha 未對話前，三隻蟲都不應出現
          const visibleBeforeYeeha = yeehaTestEngine.npcs.filter(n => n.bossTag?.startsWith('yeeha_bug_') && yeehaTestEngine._isNpcVisible(n));
          if (visibleBeforeYeeha.length !== 0) throw new Error('Bugs must not spawn before talking to Yeeha');

          // 找 Yeeha 對話 -> 只生成第 1 隻蟲
          yeehaQuest.processSpecialNpcCheckIn('yeeha');
          const after1 = yeehaTestEngine.npcs.filter(n => n.bossTag?.startsWith('yeeha_bug_') && yeehaTestEngine._isNpcVisible(n));
          if (after1.length !== 1 || after1[0].bossTag !== 'yeeha_bug_1') throw new Error('Only bug 1 should spawn after stage 1');

          // 進入戰鬥並確認直接 useItem 被鎖住
          yeehaCombat.startCombatWithNpc(after1[0], 'test combat');
          const bagUseInCombat = yeehaTestEngine.useItem('red_mysterious_drink');
          if (bagUseInCombat.ok) throw new Error('Bag useItem must be blocked in combat');

          // 擊敗第 1 隻蟲 -> 未回去回報前，第 2 隻蟲不應生成
          after1[0].alive = false;
          yeehaCombat._exitCombat();
          yeehaQuest.onBossDefeated(after1[0]);
          const beforeReport2 = yeehaTestEngine.npcs.filter(n => n.bossTag?.startsWith('yeeha_bug_') && yeehaTestEngine._isNpcVisible(n));
          if (beforeReport2.length !== 0) throw new Error('Bug 2 must wait until reporting to Yeeha');

          // 回報 Yeeha -> 生成第 2 隻蟲
          yeehaQuest.processSpecialNpcCheckIn('yeeha');
          const after2 = yeehaTestEngine.npcs.filter(n => n.bossTag?.startsWith('yeeha_bug_') && yeehaTestEngine._isNpcVisible(n));
          if (after2.length !== 1 || after2[0].bossTag !== 'yeeha_bug_2') throw new Error('Only bug 2 should spawn after reporting bug 1');

          // 15. 驗證全文字移動路徑規劃（距離計費、載具減免、門禁阻擋）
          const { TRAVEL_DESTINATIONS } = await import('/js/engine/travelService.js');
          const { checkBuildingEntranceRule, getAsciiCampusOverview, getAsciiBuildingFloorMap } = await import('/js/data/worldHierarchy.js');
          const { getActiveCourseForRoom, getActiveCourseForTeacher } = await import('/js/data/courseSchedule.js');
          const { addNpcMemory, retrieveRelevantMemories, propagateRumor } = await import('/js/engine/memoryEngine.js');
          const { migrateSaveData } = await import('/js/services/storageService.js');

          const travelEng = new GameEngine();
          travelEng.createNewGame({
            slotId: 1,
            name: '旅者',
            genderPresentation: '男性',
            grade: '大三',
            personality: '好奇冷靜',
            background: '熱愛感測器與機械',
            stats: { health: 80, stamina: 80, strength: 70, intelligence: 70, appearance: 70 },
            isManualStats: false,
          });
          if (travelEng.player.grade !== '大三' || travelEng.player.personality !== '好奇冷靜') {
            throw new Error('New character creation fields not stored');
          }

          const destLib = TRAVEL_DESTINATIONS.find(d => d.id === 'main_library');
          const planFoot = travelEng.planTravel(destLib);
          if (!planFoot.ok || planFoot.distanceMeters < 300 || planFoot.staminaCost <= 0) {
            throw new Error('Travel plan to library invalid: ' + JSON.stringify(planFoot));
          }
          const dest200 = TRAVEL_DESTINATIONS.find(d => d.id === 'zhiwu_200');
          const planLocked = travelEng.planTravel(dest200);
          if (planLocked.ok) throw new Error('Should block travel into locked zhiwu_200');

          // 16. 驗證三館門禁與農機館 21:00 宵禁
          const prevDateTime = travelEng.player.currentGameDateTime;
          travelEng.player.currentGameDateTime = 21 * 60 + 15;
          const curfewBlock = checkBuildingEntranceRule('ag_machinery', travelEng);
          if (curfewBlock.allowed) throw new Error('Ag. Machinery must enforce 21:00 curfew');
          const zhiwuAllowed = checkBuildingEntranceRule('zhiwu', travelEng);
          if (!zhiwuAllowed.allowed) throw new Error('Zhiwu should allow BIME student ID at 21:15');
          travelEng.player.currentGameDateTime = prevDateTime;

          // 17. 驗證 115-1 課表與 NPC 自主行程（武爺、珊珊姐）
          const activeCourse = getActiveCourseForRoom('zhiwu_ee_lab', 24 * 60 + 10 * 60 + 20); // Tuesday 10:20
          if (!activeCourse || activeCourse.teacher !== '江昭皚') throw new Error('Expected active Tuesday course in zhiwu_ee_lab');
          travelEng.advanceGameTime(720); // advance to night
          const nightWu = travelEng.npcs.find(n => n.npcId === 'wu_ye');
          if (!nightWu) throw new Error('wu_ye NPC missing');

          // 18. 驗證 WorldObject 持久狀態（open, take, drop, write, break）與不存在物件拒絕
          const pq = new QuestEngine(travelEng);
          const pc = new CombatEngine(travelEng, pq);
          const pr = new ActionRouter(travelEng, pq, pc);
          travelEng.player.currentScene = 'ag_machinery_2f';
          travelEng.player.currentLocation = '農機館 2F';
          const openRes = await pr.executeActionPlan({
            feasible: true,
            requires_clarification: false,
            steps: [{ verb: 'open', target_id: '教師休息室鐵櫃抽屜', detail: '' }],
            time_cost_minutes: 2,
            stamina_cost: 0,
            crime_level: 'none',
            narrative: '你打開了鐵櫃抽屜。',
          }, '打開抽屜');
          if (!openRes.ok) throw new Error('Opening ag2f drawer should succeed');
          const drawer = travelEng.world.objects.find(o => o.id === 'obj_ag2f_drawer');
          if (!drawer || !drawer.isOpen) throw new Error('Drawer state should persist as open');

          const missingRes = await pr.executeActionPlan({
            feasible: true,
            requires_clarification: false,
            steps: [{ verb: 'take', target_id: '不存在的雷射槍', detail: '' }],
            time_cost_minutes: 1,
            stamina_cost: 0,
            crime_level: 'none',
            narrative: '拿取',
          }, '拿雷射槍');
          const lastLog = travelEng.logs[travelEng.logs.length - 1]?.text || '';
          if (!lastLog.includes('找不到')) throw new Error('Missing object must be rejected');

          // 19. 驗證 MemoryEngine 私有記憶隔離與謠言傳播 + EventEngine 承諾違約
          const n1 = travelEng.npcs.find(n => n.npcId === 'lin_yawen');
          const n2 = travelEng.npcs.find(n => n.npcId === 'shan_shan');
          const m1 = addNpcMemory(n1, { summary: '玩家在農機館 2F 翻找抽屜', memoryType: 'short_term', source: 'witnessed', gameTime: travelEng.player.currentGameDateTime });
          if (retrieveRelevantMemories(n2, { queryText: '抽屜', limit: 5 }).some(m => (m.summary || '').includes('翻找抽屜'))) {
            throw new Error('NPC memories must remain private before rumor propagation');
          }
          propagateRumor(n1, n2, m1.memory_id, travelEng.player.currentGameDateTime + 5);
          if (!retrieveRelevantMemories(n2, { queryText: '抽屜', limit: 5 }).some(m => m.memory_type === 'rumor' && m.source === 'heard_from_npc:lin_yawen')) {
            throw new Error('Rumor propagation should add rumor-tagged memory');
          }
          travelEng.eventEngine.addCommitment({
            npcId: 'lin_yawen',
            summary: '10:00 到系辦找雅雯',
            locationId: 'ag_machinery_2f',
            dueTime: travelEng.player.currentGameDateTime + 10,
          });
          travelEng.advanceGameTime(20);
          if (travelEng.world.commitments[0].status !== 'missed') {
            throw new Error('Overdue commitment should be marked missed');
          }

          // 20. 驗證 Save v2 遷移、ASCII 地圖、開場無 WASD 提示、1★+ Undertale 30 秒通緝小遊戲、NPC 不會一互動就開任務
          const migrated = migrateSaveData({ version: 1, player: { name: '舊檔' }, world: {}, npcs: [] });
          if (migrated.version !== 2 || !migrated.player.grade) {
            throw new Error('Save migration to v2 failed');
          }
          if (!getAsciiCampusOverview('bime_1f').includes('生機館') || !getAsciiBuildingFloorMap('bime_1f', 10 * 60)) {
            throw new Error('ASCII map generators failed');
          }
          const introLog = travelEng.logs[0]?.text || '';
          if (introLog.includes('WASD')) {
            throw new Error('Intro log must not mention WASD or press E');
          }
          if (!document.getElementById('wanted-pursuit-box')) {
            throw new Error('wanted-pursuit-box must be present');
          }
          // 驗證進入 NPC 互動模式不會瞬間開啟任務
          pr.enterNpcMode('yeeha');
          if (travelEng.world.sideQuestProgress.side_yeeha.stage !== 0) {
            throw new Error('Entering NPC mode must NOT immediately start quest before talking');
          }
          pr.leaveInteractionMode();
          // 驗證對戰介面包含防禦與逃跑按鈕（不含快速攻擊）
          const { RightPanelController } = await import('/js/ui/rightPanel.js');
          const dummyRp = new RightPanelController(travelEng, pq, pc, pr);
          pc.startCombatWithNpc(travelEng.npcs.find(n => n.npcId === 'boss_bug_lake'), 'test bug');
          dummyRp.render();
          if (!document.getElementById('cbt-quick-def') || !document.getElementById('cbt-escape')) {
            throw new Error('Combat UI must include defend and escape options');
          }
          if (document.getElementById('cbt-quick-atk')) {
            throw new Error('Quick attack button must remain removed');
          }
          pc._exitCombat();
          // 驗證 1★ 以上皆會觸發 Undertale 追捕戰，且撐過 30 秒解除通緝
          const { WantedPursuitController } = await import('/js/engine/wantedPursuit.js');
          const pursuit = new WantedPursuitController(travelEng, pc, pr);
          travelEng.setWantedLevel(1, 'test 1-star pursuit');
          pursuit.start(1);
          if (!pursuit.active) throw new Error('Pursuit should activate even at 1 star');
          pursuit.elapsedSec = 30.1;
          pursuit.update(0.1);
          if (pursuit.active || travelEng.player.wantedLevel !== 0) {
            throw new Error('Surviving 30s must clear wanted level');
          }

          // 21. 驗證黃彥程 NPC、畫筆武器與系學會催款支線
          const anson = travelEng.npcs.find(n => n.npcId === 'anson_huang');
          if (!anson || anson.type !== 'special' || anson.equippedWeapon !== 'paintbrush') {
            throw new Error('anson_huang must be special NPC equipped with paintbrush');
          }
          const moneyBeforeAnson = travelEng.player.money;
          pq.processSpecialNpcCheckIn('anson_huang');
          if (travelEng.world.sideQuestProgress.side_anson.stage !== 1) {
            throw new Error('side_anson stage should advance to 1');
          }
          const debtRes = pq.collectClubDebtFrom('stu_union_1');
          if (!debtRes.ok || !travelEng.hasItem('club_debt_money', 1)) {
            throw new Error('Collecting club debt from stu_union_1 should grant club_debt_money');
          }
          pq.processSpecialNpcCheckIn('anson_huang');
          if (travelEng.world.sideQuestProgress.side_anson.stage !== 3 || travelEng.player.money !== moneyBeforeAnson + 300) {
            throw new Error('Completing side_anson should reach stage 3 and grant 300 money');
          }
          if (!travelEng.player.achievements.some(a => a.id === 'ach_club_treasurer')) {
            throw new Error('ach_club_treasurer should unlock on completion');
          }
          // 驗證讀取不含黃彥程的舊存檔時會自動補齊黃彥程與 side_anson
          const oldExport = travelEng.exportSaveObject();
          oldExport.npcs = oldExport.npcs.filter(n => n.npcId !== 'anson_huang');
          delete oldExport.world.sideQuestProgress.side_anson;
          travelEng.loadFromSaveData(1, oldExport);
          if (!travelEng.npcs.some(n => n.npcId === 'anson_huang' && n.location === 'zhiwu_2f')) {
            throw new Error('loadFromSaveData must backfill missing anson_huang NPC');
          }
          // 驗證對話與行動紀錄不會被截斷（>130 筆全部保留於 exportSaveObject）
          for (let i = 0; i < 130; i++) travelEng.addLog(`歷史紀錄_${i}`, 'dialogue');
          const fullExport = travelEng.exportSaveObject();
          if (fullExport.logs.length <= 130) {
            throw new Error(`Expected all >130 logs exported without truncation, got ${fullExport.logs.length}`);
          }

          return 'ALL_PASSED';
        })()
        """)
        self.assertEqual(result, "ALL_PASSED")


if __name__ == "__main__":
    unittest.main()
