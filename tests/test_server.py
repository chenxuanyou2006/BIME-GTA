import json
import os
import re
import socket
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

import server  # noqa: E402


class TestBimeGtaServerAndAssets(unittest.TestCase):
    def test_build_llm_payload_gpt5_nano_matches_nlp_lab(self):
        payload = server.build_llm_payload(
            {
                "model": "gpt-5-nano",
                "messages": [{"role": "user", "content": "hi"}],
                "maxTokens": 300,
                "jsonMode": True,
            }
        )
        self.assertEqual(payload["model"], "gpt-5-nano")
        self.assertEqual(payload["reasoning_effort"], "medium")
        self.assertGreaterEqual(payload["max_completion_tokens"], 1000)
        self.assertNotIn("max_tokens", payload)
        self.assertEqual(payload["response_format"], {"type": "json_object"})

    def test_build_llm_payload_gpt4o_mini(self):
        payload = server.build_llm_payload(
            {
                "model": "gpt-4o-mini",
                "messages": [{"role": "user", "content": "hi"}],
                "maxTokens": 450,
                "temperature": 0.7,
                "jsonMode": False,
            }
        )
        self.assertEqual(payload["max_tokens"], 450)
        self.assertEqual(payload["temperature"], 0.7)
        self.assertNotIn("reasoning_effort", payload)
        self.assertNotIn("response_format", payload)

    def test_missing_api_key_rejected_cleanly(self):
        status, resp = server.forward_llm_request(
            {
                "endpoint": "https://api.openai.com/v1",
                "apiKey": "",
                "model": "gpt-5-nano",
                "messages": [{"role": "user", "content": "ping"}],
            }
        )
        self.assertEqual(status, 400)
        self.assertFalse(resp["ok"])
        self.assertEqual(resp["errorType"], "missing_key")

    def test_invalid_endpoint_rejected_cleanly(self):
        status, resp = server.forward_llm_request(
            {
                "endpoint": "ftp://bad-host/v1",
                "apiKey": "sk-test",
                "model": "gpt-5-nano",
                "messages": [{"role": "user", "content": "ping"}],
            }
        )
        self.assertEqual(status, 400)
        self.assertFalse(resp["ok"])
        self.assertEqual(resp["errorType"], "invalid_endpoint")

    def test_all_public_files_exist_and_valid_js_imports(self):
        public_dir = os.path.join(BASE_DIR, "public")
        required = [
            "index.html",
            "assets/cover.jpg",
            "css/style.css",
            "js/main.js",
            "js/data/items.js",
            "js/data/maps.js",
            "js/data/ntuCampusGeo.js",
            "js/data/ntuGraph.js",
            "js/data/npcs.js",
            "js/data/quests.js",
            "js/data/achievements.js",
            "js/data/courseSchedule.js",
            "js/data/worldHierarchy.js",
            "js/services/storageService.js",
            "js/services/llmService.js",
            "js/services/audioService.js",
            "js/engine/gameEngine.js",
            "js/engine/combatEngine.js",
            "js/engine/questEngine.js",
            "js/engine/actionRouter.js",
            "assets/portraits/yeeha.png",
            "assets/portraits/liao_haoyu.png",
            "assets/portraits/li_jin.png",
            "assets/portraits/boss_bug_lake.png",
            "assets/portraits/boss_bug_library.png",
            "assets/portraits/boss_bug_rooftop.png",
            "assets/portraits/boss_alien_prime.png",
            "js/engine/travelService.js",
            "js/engine/wantedPursuit.js",
            "js/engine/worldObjects.js",
            "js/engine/memoryEngine.js",
            "js/engine/eventEngine.js",
            "js/engine/npcScheduler.js",
            "js/renderer/pixelSprites.js",
            "js/renderer/canvasRenderer.js",
            "js/ui/screens.js",
            "js/ui/hud.js",
            "js/ui/rightPanel.js",
            "js/ui/modals.js",
            "js/ui/tutorialGuide.js",
        ]
        import_re = re.compile(r'from\s+["\'](\.[^"\']+)["\']')
        for rel in required:
            full = os.path.join(public_dir, rel.replace("/", os.sep))
            self.assertTrue(os.path.isfile(full), f"Missing file: {rel}")
            if rel.endswith(".js"):
                with open(full, "r", encoding="utf-8") as f:
                    content = f.read()
                for m in import_re.finditer(content):
                    target = os.path.normpath(os.path.join(os.path.dirname(full), m.group(1)))
                    self.assertTrue(os.path.isfile(target), f"Broken JS import in {rel}: {m.group(1)}")

    def test_no_real_api_key_in_repo(self):
        for root, _, files in os.walk(BASE_DIR):
            for name in files:
                if name.endswith((".py", ".js", ".html", ".css", ".md", ".example", ".bat")):
                    path = os.path.join(root, name)
                    with open(path, "r", encoding="utf-8", errors="ignore") as f:
                        txt = f.read()
                    # Check no real OpenAI secret key pattern sk-proj-... or long sk-...
                    self.assertIsNone(re.search(r"sk-proj-[A-Za-z0-9_-]{20,}", txt), f"Found key in {path}")
                    self.assertIsNone(re.search(r"sk-[A-Za-z0-9]{32,}", txt), f"Found key in {path}")

    def test_live_http_server_health_and_static_serving(self):
        # Find free port and start server.py in subprocess
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]

        proc = subprocess.Popen(
            [sys.executable, os.path.join(BASE_DIR, "server.py"), f"--port={port}", "--no-browser"],
            cwd=BASE_DIR,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            url_base = f"http://127.0.0.1:{port}"
            for _ in range(25):
                try:
                    with opener.open(f"{url_base}/api/health", timeout=1) as resp:
                        data = json.loads(resp.read().decode("utf-8"))
                        self.assertTrue(data["ok"])
                        self.assertTrue(data["proxy"])
                        break
                except Exception:
                    time.sleep(0.15)
            else:
                self.fail("Server did not start in time")

            with opener.open(f"{url_base}/", timeout=2) as resp:
                html = resp.read().decode("utf-8")
                self.assertIn("BIME GTA", html)
                self.assertIn("/js/main.js", html)

            with opener.open(f"{url_base}/js/main.js", timeout=2) as resp:
                ctype = resp.headers.get("Content-Type", "")
                self.assertIn("javascript", ctype.lower())

            # Test /api/llm error response for missing key
            req = urllib.request.Request(
                f"{url_base}/api/llm",
                data=json.dumps({"endpoint": "https://api.openai.com/v1", "apiKey": "", "model": "gpt-5-nano", "messages": [{"role": "user", "content": "hi"}]}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                opener.open(req, timeout=2)
            self.assertEqual(ctx.exception.code, 400)
            err_json = json.loads(ctx.exception.read().decode("utf-8"))
            self.assertEqual(err_json["errorType"], "missing_key")
        finally:
            proc.terminate()
            proc.wait(timeout=5)

    def test_export_game_output_writes_state_and_summary(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmpdir:
            status, res = server.export_game_output(
                {
                    "slotId": 1,
                    "saveData": {
                        "apiKey": "sk-should-be-stripped",
                        "player": {
                            "name": "yeeh",
                            "grade": "大二",
                            "genderPresentation": "男性",
                            "personality": "好奇",
                            "background": "生機系學生",
                            "health": 80,
                            "maxHealth": 80,
                            "stamina": 75,
                            "maxStamina": 75,
                            "money": 500,
                            "wantedLevel": 0,
                            "currentLocation": "台大校門口",
                        },
                        "meta": {
                            "gameTimeText": "第 1 天 08:05",
                            "locationName": "台大校門口",
                            "mainQuestTitle": "序章：神秘的信",
                        },
                        "world": {"factLog": ["進入台大校園。"]},
                        "logs": [{"gameTime": "第 1 天 08:00", "text": "歡迎來到國立臺灣大學！"}],
                    },
                },
                output_dir=tmpdir,
            )
            self.assertEqual(status, 200)
            self.assertTrue(res["ok"])
            state_path = os.path.join(tmpdir, "state", "save_1.json")
            summary_path = os.path.join(tmpdir, "summary_1.txt")
            self.assertTrue(os.path.isfile(state_path))
            self.assertTrue(os.path.isfile(summary_path))
            with open(state_path, "r", encoding="utf-8") as f:
                saved = json.load(f)
            self.assertNotIn("apiKey", saved)
            self.assertEqual(saved["player"]["name"], "yeeh")
            with open(summary_path, "r", encoding="utf-8") as f:
                summary = f.read()
            self.assertIn("歡迎來到國立臺灣大學！", summary)
            self.assertIn("進入台大校園。", summary)


if __name__ == "__main__":
    unittest.main()
