#!/usr/bin/env python3
"""
Lightweight Living Room Noise Monitor (Audio-only from go2rtc C400).
- Runs ONLY on weekdays (Mon-Fri) between 18:00 and 22:00 local time (0% CPU outside).
- Serves live dB JSON on http://127.0.0.1:18558/noise.json for Home Assistant.
"""
import collections
import datetime
import json
import math
import struct
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

RTSP_URL = "rtsp://127.0.0.1:8554/c400_hd?audio"
PORT = 18558
DB_OFFSET = 95.0  # Calibration offset: est_db = dBFS + DB_OFFSET

state_lock = threading.Lock()
state = {
    "active": False,
    "db": None,
    "db_1s": None,
    "dbfs": None,
    "status": "初始化中",
    "updated_at": None,
}


def in_schedule():
    now = datetime.datetime.now()
    # Monday=0 .. Friday=4, 18:00 <= time < 22:00
    return now.weekday() < 5 and (18 <= now.hour < 22)


def monitor_loop():
    window = collections.deque(maxlen=3)
    proc = None
    while True:
        if not in_schedule():
            if proc is not None and proc.poll() is None:
                try:
                    proc.terminate()
                    proc.wait(timeout=2)
                except Exception:
                    proc.kill()
                proc = None
            window.clear()
            with state_lock:
                state.update({
                    "active": False,
                    "db": None,
                    "db_1s": None,
                    "dbfs": None,
                    "status": "非偵測時段 (僅平日 18:00-22:00)",
                    "updated_at": int(time.time()),
                })
            time.sleep(10)
            continue

        if proc is None or proc.poll() is not None:
            proc = subprocess.Popen(
                [
                    "ffmpeg", "-hide_banner", "-v", "error",
                    "-rtsp_transport", "tcp",
                    "-i", RTSP_URL,
                    "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1",
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
            )

        raw = proc.stdout.read(32000)  # 1 second of 16kHz 16-bit mono PCM
        if not raw or len(raw) < 2000:
            try:
                proc.terminate()
            except Exception:
                pass
            proc = None
            with state_lock:
                state["status"] = "重新連線 C400 音軌中"
            time.sleep(3)
            continue

        count = len(raw) // 2
        samples = struct.unpack(f"<{count}h", raw[: count * 2])
        rms = math.sqrt(sum(s * s for s in samples) / count)
        dbfs = 20.0 * math.log10(max(rms, 1.0) / 32768.0)
        db_1s = round(max(25.0, min(110.0, dbfs + DB_OFFSET)), 1)
        window.append(db_1s)
        db_avg = round(sum(window) / len(window), 1)

        with state_lock:
            state.update({
                "active": True,
                "db": db_avg,
                "db_1s": db_1s,
                "dbfs": round(dbfs, 1),
                "status": "偵測中 (平日 18:00-22:00)",
                "updated_at": int(time.time()),
            })


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        if self.path.startswith("/noise.json"):
            with state_lock:
                body = json.dumps(state, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_error(404)


if __name__ == "__main__":
    threading.Thread(target=monitor_loop, daemon=True).start()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    srv.serve_forever()
