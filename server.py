import http.server
import json
import mimetypes
import os
import socket
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from functools import partial

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
OUTPUT_DIR = os.path.join(BASE_DIR, "output")

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")


def normalize_endpoint(endpoint: str) -> str:
    url = (endpoint or "https://api.openai.com/v1").strip().rstrip("/")
    if not (url.startswith("http://") or url.startswith("https://")):
        raise ValueError("API Endpoint 必須以 http:// 或 https:// 開頭")
    if url.endswith("/chat/completions"):
        return url
    return f"{url}/chat/completions"



def build_llm_payload(body: dict, use_json_format: bool = True) -> dict:
    model = str(body.get("model") or "gpt-5-nano").strip()
    messages = body.get("messages") or []

    # Default token limit
    requested_tokens = int(body.get("maxTokens") or 6000)

    json_mode = bool(body.get("jsonMode", False)) and use_json_format

    payload = {
        "model": model,
        "messages": messages,
        "n": 1,
    }

    lower_model = model.lower()

    # Reasoning models: GPT-5, O1, O3, O4
    is_reasoning_model = (
        lower_model.startswith("gpt-5")
        or lower_model.startswith("o1")
        or lower_model.startswith("o3")
        or lower_model.startswith("o4")
    )

    if is_reasoning_model:
        # Default reasoning effort: MEDIUM
        payload["reasoning_effort"] = str(
            body.get("reasoningEffort") or "medium"
        )

        # Completion token limit: 1,000 ~ 12,000
        payload["max_completion_tokens"] = max(
            1000,
            min(requested_tokens, 12000)
        )

    else:
        # Standard models
        payload["max_tokens"] = max(
            50,
            min(requested_tokens, 6000)
        )

        if "temperature" in body and body["temperature"] is not None:
            payload["temperature"] = float(body["temperature"])

    # JSON response mode
    if json_mode:
        payload["response_format"] = {
            "type": "json_object"
        }

    return payload


def classify_http_error(status: int, body_text: str) -> tuple[str, str]:
    lower = body_text.lower()
    if status in (401, 403):
        return "invalid_key", "API Key 無效或沒有權限，請檢查設定中的 API Key。"
    if status == 429:
        if "quota" in lower or "insufficient_quota" in lower or "billing" in lower:
            return "quota_exceeded", "API 額度不足或帳單尚未啟用，請檢查供應商帳戶額度。"
        return "rate_limited", "API 請求過於頻繁（429），請稍候再試。"
    if status == 404:
        return "model_or_endpoint_not_found", f"找不到指定的模型或 Endpoint（404）：{body_text[:180]}"
    if status == 400:
        return "bad_request", f"API 請求格式錯誤（400）：{body_text[:200]}"
    if status >= 500:
        return "server_error", f"LLM 供應商伺服器暫時發生錯誤（{status}），請稍後重試。"
    return "http_error", f"API 回應錯誤（{status}）：{body_text[:180]}"


def forward_llm_request(body: dict) -> tuple[int, dict]:
    api_key = str(body.get("apiKey") or "").strip()
    if not api_key:
        return 400, {
            "ok": False,
            "errorType": "missing_key",
            "message": "尚未設定 API Key，請先於設定中輸入有效的 API Key。",
        }

    try:
        target_url = normalize_endpoint(body.get("endpoint") or "")
    except ValueError as exc:
        return 400, {
            "ok": False,
            "errorType": "invalid_endpoint",
            "message": str(exc),
        }

    messages = body.get("messages")
    if not isinstance(messages, list) or not messages:
        return 400, {
            "ok": False,
            "errorType": "bad_request",
            "message": "缺少對話訊息內容。",
        }

    timeout_sec = float(body.get("timeoutSeconds") or 45)
    timeout_sec = max(5.0, min(timeout_sec, 90.0))

    # Try with json_object first if requested; if provider rejects response_format with 400, retry once without it.
    attempts = [True, False] if body.get("jsonMode") else [False]
    last_error = None

    for idx, use_json_format in enumerate(attempts):
        payload = build_llm_payload(body, use_json_format=use_json_format)
        req_data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            target_url,
            data=req_data,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                parsed = json.loads(raw)
                choices = parsed.get("choices") or []
                content = ""
                if choices:
                    msg = choices[0].get("message") or {}
                    content = (msg.get("content") or "").strip()
                if not content:
                    # If reasoning model exhausted tokens before outputting content, retry once with lower reasoning_effort
                    if payload.get("reasoning_effort") in ("high", "medium") and not body.get("_retriedLowEffort"):
                        retry_body = dict(body, reasoningEffort="low", _retriedLowEffort=True)
                        return forward_llm_request(retry_body)
                    return 502, {
                        "ok": False,
                        "errorType": "empty_response",
                        "message": "LLM 回傳空白內容，請重試。",
                    }
                return 200, {
                    "ok": True,
                    "content": content,
                    "model": parsed.get("model") or payload["model"],
                }
        except urllib.error.HTTPError as err:
            err_body = err.read().decode("utf-8", errors="replace")
            if err.code == 400 and use_json_format and idx + 1 < len(attempts) and "response_format" in err_body.lower():
                continue
            error_type, msg = classify_http_error(err.code, err_body)
            last_error = (err.code if err.code >= 400 else 502, {
                "ok": False,
                "errorType": error_type,
                "status": err.code,
                "message": msg,
            })
            break
        except urllib.error.URLError as err:
            reason = str(err.reason)
            if "timed out" in reason.lower():
                last_error = (504, {
                    "ok": False,
                    "errorType": "timeout",
                    "message": "LLM API 連線超時，請檢查網路或稍後重試。",
                })
            else:
                last_error = (502, {
                    "ok": False,
                    "errorType": "network_error",
                    "message": f"無法連線至 LLM API：{reason}",
                })
            break
        except TimeoutError:
            last_error = (504, {
                "ok": False,
                "errorType": "timeout",
                "message": "LLM API 請求超時，請稍後重試。",
            })
            break
        except Exception as exc:
            last_error = (500, {
                "ok": False,
                "errorType": "proxy_error",
                "message": f"本機代理伺服器發生未預期錯誤：{exc}",
            })
            break

    return last_error or (500, {"ok": False, "errorType": "unknown", "message": "未知錯誤"})


def export_game_output(body: dict, output_dir: str = OUTPUT_DIR) -> tuple[int, dict]:
    try:
        slot_id = int(body.get("slotId") or 0)
    except (TypeError, ValueError):
        slot_id = 0
    if slot_id not in (1, 2, 3, 4):
        return 400, {"ok": False, "message": "無效的存檔槽編號（必須為 1-4）。"}

    save_data = body.get("saveData")
    if not isinstance(save_data, dict) or not isinstance(save_data.get("player"), dict):
        return 400, {"ok": False, "message": "缺少有效的遊戲存檔資料。"}

    clean = dict(save_data)
    clean.pop("apiKey", None)
    clean.pop("apiSettings", None)

    state_dir = os.path.join(output_dir, "state")
    os.makedirs(state_dir, exist_ok=True)

    state_path = os.path.join(state_dir, f"save_{slot_id}.json")
    summary_path = os.path.join(output_dir, f"summary_{slot_id}.txt")

    with open(state_path, "w", encoding="utf-8") as f:
        json.dump(clean, f, ensure_ascii=False, indent=2)

    player = clean.get("player") or {}
    meta = clean.get("meta") or {}
    world = clean.get("world") or {}
    logs = clean.get("logs") or []
    facts = world.get("factLog") or []

    lines = [
        f"=== BIME GTA 冒險紀錄（存檔槽 {slot_id}）===",
        f"角色：{player.get('name', '未命名')}（{player.get('grade', '')}｜{player.get('genderPresentation', '')}）",
        f"個性：{player.get('personality', '')}｜背景：{player.get('background', '')}",
        f"時間：{meta.get('gameTimeText', '')}｜位置：{meta.get('locationName', player.get('currentLocation', ''))}",
        f"狀態：HP {round(player.get('health', 0))}/{player.get('maxHealth', 0)}｜SP {round(player.get('stamina', 0))}/{player.get('maxStamina', 0)}｜金錢 ${player.get('money', 0)}｜通緝 {player.get('wantedLevel', 0)}★",
        f"主線進度：{meta.get('mainQuestTitle', '')}",
        "",
        "--- 冒險日誌 ---",
    ]
    for entry in logs:
        if isinstance(entry, dict) and entry.get("text"):
            t = entry.get("timeText") or entry.get("gameTime") or ""
            prefix = f"[{t}] " if t else ""
            lines.append(f"{prefix}{entry['text']}")

    action_records = world.get("actionRecords") or []
    if action_records:
        lines.extend(["", "--- 玩家行動紀錄 ---"])
        for act in action_records:
            if isinstance(act, dict):
                raw_in = act.get("raw_input", "")
                intent = act.get("interpreted_intent", "")
                if raw_in:
                    lines.append(f"- 玩家：{raw_in}" + (f"（{intent}）" if intent else ""))

    if facts:
        lines.extend(["", "--- 關鍵事件摘要 ---"])
        for fact in facts:
            lines.append(f"- {fact}")

    with open(summary_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    return 200, {"ok": True, "statePath": state_path, "summaryPath": summary_path}


class BimeGtaHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
    }

    def log_message(self, format, *args):
        # Keep console clean and NEVER log request bodies or API keys
        sys.stdout.write(f"[BIME GTA] {self.address_string()} - {format % args}\n")

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, status_code: int, data: dict):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/health":
            self.send_json(200, {"ok": True, "app": "BIME GTA", "proxy": True})
            return
        if parsed.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path not in ("/api/llm", "/api/export-output"):
            self.send_json(404, {"ok": False, "message": "Not Found"})
            return

        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            self.send_json(400, {"ok": False, "errorType": "bad_request", "message": "Invalid Content-Length"})
            return

        if length <= 0 or length > 5_000_000:
            self.send_json(400, {"ok": False, "errorType": "bad_request", "message": "Invalid request size"})
            return

        raw = self.rfile.read(length)
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            self.send_json(400, {"ok": False, "errorType": "bad_request", "message": "Invalid JSON body"})
            return

        if parsed.path == "/api/export-output":
            status_code, response_data = export_game_output(body)
            self.send_json(status_code, response_data)
            return

        status_code, response_data = forward_llm_request(body)
        self.send_json(status_code, response_data)


def find_free_port(start_port: int = 8000, max_tries: int = 20) -> int:
    for port in range(start_port, start_port + max_tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError("找不到可用的本機通訊埠 (8000-8019)")


def main():
    if not os.path.isdir(PUBLIC_DIR):
        print(f"錯誤：找不到前端目錄 {PUBLIC_DIR}")
        sys.exit(1)

    no_browser = "--no-browser" in sys.argv
    preferred_port = 8000
    for arg in sys.argv[1:]:
        if arg.startswith("--port="):
            preferred_port = int(arg.split("=", 1)[1])

    port = find_free_port(preferred_port)
    handler = partial(BimeGtaHandler, directory=PUBLIC_DIR)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    url = f"http://127.0.0.1:{port}/"

    print("========================================")
    print("  BIME GTA 本機遊戲伺服器已啟動")
    print(f"  遊戲網址：{url}")
    print("  按下 Ctrl+C 或關閉此視窗即可停止伺服器")
    print("========================================")

    if not no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n正在關閉 BIME GTA 伺服器...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
