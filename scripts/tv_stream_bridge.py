import json, os, subprocess, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TV = '192.168.31.15:5555'
PORT = 18557

class SingleModeLock:
    """Only one Android hardware screenrecord can run at a time; preempt cleanly on mode switch."""
    def __init__(self):
        self.lock = threading.Lock()
        self.stop_cb = None

    def acquire(self, stop_cb):
        with self.lock:
            if self.stop_cb and self.stop_cb is not stop_cb:
                try:
                    self.stop_cb()
                except Exception:
                    pass
            self.stop_cb = stop_cb

    def release(self, stop_cb):
        with self.lock:
            if self.stop_cb is stop_cb:
                self.stop_cb = None

hw_owner = SingleModeLock()

def kill_tv_sr():
    try:
        subprocess.run(['adb', '-s', TV, 'shell', 'killall', 'screenrecord'],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=3)
    except Exception:
        pass

class MjpegBroadcaster:
    def __init__(self):
        self.lock = threading.Lock()
        self.clients = []
        self.latest_frame = b''
        self.worker_running = False
        self.adb_proc = None
        self.ff_proc = None

    def add_client(self, slot):
        with self.lock:
            self.clients.append(slot)
            need = not self.worker_running
            if need:
                self.worker_running = True
        if need:
            hw_owner.acquire(self.force_stop)
            threading.Thread(target=self._run, daemon=True).start()

    def remove_client(self, slot):
        with self.lock:
            if slot in self.clients:
                self.clients.remove(slot)
            if not self.clients:
                self._stop_procs()

    def force_stop(self):
        with self.lock:
            self.clients.clear()
            self._stop_procs()

    def _stop_procs(self):
        for p in (self.ff_proc, self.adb_proc):
            if p and p.poll() is None:
                try:
                    p.terminate()
                except Exception:
                    pass
        self.ff_proc = None
        self.adb_proc = None

    def _run(self):
        try:
            subprocess.run(['adb', 'connect', TV], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=8)
            while True:
                with self.lock:
                    if not self.clients:
                        return
                kill_tv_sr()
                time.sleep(0.3)
                adb_p = subprocess.Popen(
                    ['adb', '-s', TV, 'exec-out', 'screenrecord',
                     '--output-format=h264', '--size', '960x540', '--bit-rate', '1500000', '-'],
                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0
                )
                ff_p = subprocess.Popen(
                    ['ffmpeg', '-hide_banner', '-v', 'error', '-threads', '1', '-f', 'h264', '-i', 'pipe:0',
                     '-vf', 'fps=6', '-strict', 'unofficial', '-q:v', '6', '-flush_packets', '1',
                     '-f', 'mjpeg', 'pipe:1'],
                    stdin=adb_p.stdout, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0
                )
                adb_p.stdout.close()
                with self.lock:
                    self.adb_proc = adb_p
                    self.ff_proc = ff_p
                buf = bytearray()
                fd = ff_p.stdout.fileno()
                while True:
                    with self.lock:
                        if not self.clients:
                            self._stop_procs()
                            return
                    try:
                        chunk = os.read(fd, 16384)
                    except OSError:
                        break
                    if not chunk:
                        break
                    buf.extend(chunk)
                    while True:
                        soi = buf.find(b'\xff\xd8')
                        if soi < 0:
                            buf.clear()
                            break
                        eoi = buf.find(b'\xff\xd9', soi + 2)
                        if eoi < 0:
                            if soi > 0:
                                del buf[:soi]
                            break
                        jpg = bytes(buf[soi:eoi + 2])
                        del buf[:eoi + 2]
                        self.latest_frame = jpg
                        with self.lock:
                            for q in list(self.clients):
                                q[0] = jpg
                                q[1].set()
                self._stop_procs()
                time.sleep(0.2)
        finally:
            self._stop_procs()
            with self.lock:
                self.worker_running = False
            hw_owner.release(self.force_stop)
            threading.Thread(target=kill_tv_sr, daemon=True).start()

mjpeg_bc = MjpegBroadcaster()

tv_stats_lock = threading.Lock()
tv_stats_cache = {'ts': 0, 'data': {'online': False}}

def friendly_app(pkg):
    mapping = {
        'com.google.android.youtube.tv': 'YouTube',
        'com.netflix.ninja': 'Netflix',
        'com.disney.disneyplus': 'Disney+',
        'com.amazon.amazonvideo.livingroom': 'Prime Video',
        'com.google.android.apps.tv.launcherx': 'Google TV 主畫面',
        'com.google.android.tvlauncher': 'Android TV 主畫面',
        'com.sony.dtv.tvx': 'Sony 電視 / HDMI',
        'com.sony.dtv.osat.setting': '系統設定',
        'com.android.tv.settings': '系統設定',
        'com.apple.atve.androidtv.appletv': 'Apple TV',
        'com.spotify.tv.android': 'Spotify',
        'tw.com.gamer.ani.tv': '巴哈姆特動畫瘋',
        'com.hbo.hbonow': 'Max',
        'com.wbd.stream': 'Max',
    }
    if not pkg:
        return '待機 / 未知'
    return mapping.get(pkg, pkg)

def get_tv_stats():
    now = time.time()
    with tv_stats_lock:
        if now - tv_stats_cache['ts'] < 8:
            return tv_stats_cache['data']
    cmd = (
        "head -n 1 /proc/stat; sleep 0.4; head -n 1 /proc/stat; "
        "echo ===MEM===; grep -E '^(MemTotal|MemAvailable):' /proc/meminfo; "
        "echo ===DISK===; df -h /data | tail -n 1; "
        "echo ===UP===; cat /proc/uptime; "
        "echo ===APP===; dumpsys activity activities | grep -m 1 ResumedActivity || true"
    )
    data = {'online': False}
    try:
        try:
            out = subprocess.check_output(
                ['adb', '-s', TV, 'shell', cmd],
                stderr=subprocess.DEVNULL, timeout=8
            ).decode('utf-8', errors='ignore')
        except Exception:
            subprocess.run(['adb', 'connect', TV], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=4)
            out = subprocess.check_output(
                ['adb', '-s', TV, 'shell', cmd],
                stderr=subprocess.DEVNULL, timeout=8
            ).decode('utf-8', errors='ignore')
        def sec(tag, next_tag=None):
            if tag not in out:
                return ''
            s = out.split(tag, 1)[1]
            if next_tag and next_tag in s:
                s = s.split(next_tag, 1)[0]
            return s.strip()

        stat_lines = [l.strip() for l in out.split('===MEM===', 1)[0].strip().splitlines() if l.startswith('cpu ')]
        cpu_pct = None
        if len(stat_lines) >= 2:
            v1 = [int(x) for x in stat_lines[0].split()[1:]]
            v2 = [int(x) for x in stat_lines[1].split()[1:]]
            t1, t2 = sum(v1), sum(v2)
            i1 = v1[3] + (v1[4] if len(v1) > 4 else 0)
            i2 = v2[3] + (v2[4] if len(v2) > 4 else 0)
            dt = t2 - t1
            if dt > 0:
                cpu_pct = round((dt - (i2 - i1)) * 100.0 / dt, 1)

        mem = {}
        for l in sec('===MEM===', '===DISK===').splitlines():
            kv = l.split()
            if len(kv) >= 2:
                mem[kv[0].rstrip(':')] = int(kv[1])
        total_kb = mem.get('MemTotal', 0)
        avail_kb = mem.get('MemAvailable', 0)

        disk_parts = sec('===DISK===', '===UP===').split()
        storage_total = disk_parts[1] if len(disk_parts) >= 5 else '--'
        storage_used = disk_parts[2] if len(disk_parts) >= 5 else '--'
        storage_avail = disk_parts[3] if len(disk_parts) >= 5 else '--'
        storage_pct = None
        if len(disk_parts) >= 5 and disk_parts[4].endswith('%'):
            try:
                storage_pct = int(disk_parts[4].rstrip('%'))
            except Exception:
                pass

        up_parts = sec('===UP===', '===APP===').split()
        uptime_hours = None
        uptime_text = '--'
        if up_parts:
            try:
                secs = int(float(up_parts[0]))
                uptime_hours = round(secs / 3600.0, 1)
                d, rem = divmod(secs, 86400)
                h, rem = divmod(rem, 3600)
                m = rem // 60
                uptime_text = (f'{d}天 {h}時 {m}分' if d > 0 else f'{h}時 {m}分')
            except Exception:
                pass

        app_line = sec('===APP===')
        pkg = ''
        if '/' in app_line:
            tokens = app_line.replace('}', '').split()
            for tok in tokens:
                if '/' in tok and '.' in tok:
                    pkg = tok.split('/', 1)[0]
                    break

        if total_kb > 0:
            used_kb = max(0, total_kb - avail_kb)
            data = {
                'online': True,
                'cpu_pct': cpu_pct,
                'mem_pct': round(used_kb * 100.0 / total_kb, 1),
                'mem_used_mb': round(used_kb / 1024.0),
                'mem_avail_mb': round(avail_kb / 1024.0),
                'mem_total_mb': round(total_kb / 1024.0),
                'storage_pct': storage_pct,
                'storage_used': storage_used,
                'storage_avail': storage_avail,
                'storage_total': storage_total,
                'uptime_hours': uptime_hours,
                'uptime_text': uptime_text,
                'app': friendly_app(pkg),
                'app_package': pkg,
            }
    except Exception:
        data = {'online': False}
    with tv_stats_lock:
        tv_stats_cache['ts'] = time.time()
        tv_stats_cache['data'] = data
    return data

class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        if self.path.startswith('/stream.ts'):
            self._serve_ts()
        elif self.path.startswith('/stream.mjpeg'):
            self._serve_mjpeg()
        elif self.path.startswith('/frame.jpg'):
            self._serve_frame()
        elif self.path.startswith('/tv-stats.json'):
            self._serve_stats()
        else:
            self.send_error(404)

    def _serve_ts(self):
        stop_flag = [False]
        procs = [None, None]
        def force_stop():
            stop_flag[0] = True
            for p in procs:
                if p and p.poll() is None:
                    try:
                        p.terminate()
                    except Exception:
                        pass
        hw_owner.acquire(force_stop)
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Content-Type', 'video/mp2t')
        self.end_headers()
        try:
            subprocess.run(['adb', 'connect', TV], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=8)
            while not stop_flag[0]:
                kill_tv_sr()
                time.sleep(0.3)
                adb_p = subprocess.Popen(
                    ['adb', '-s', TV, 'exec-out', 'screenrecord',
                     '--output-format=h264', '--size', '1280x720', '--bit-rate', '2000000', '-'],
                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0
                )
                ff_p = subprocess.Popen(
                    ['ffmpeg', '-hide_banner', '-v', 'error', '-fflags', '+genpts',
                     '-f', 'h264', '-i', 'pipe:0', '-c:v', 'copy',
                     '-mpegts_flags', '+resend_headers', '-f', 'mpegts', 'pipe:1'],
                    stdin=adb_p.stdout, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0
                )
                adb_p.stdout.close()
                procs[0], procs[1] = adb_p, ff_p
                fd = ff_p.stdout.fileno()
                try:
                    while not stop_flag[0]:
                        chunk = os.read(fd, 8192)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    return
                finally:
                    force_stop()
                time.sleep(0.2)
        finally:
            force_stop()
            hw_owner.release(force_stop)
            threading.Thread(target=kill_tv_sr, daemon=True).start()

    def _serve_mjpeg(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
        self.end_headers()
        slot = [None, threading.Event()]
        mjpeg_bc.add_client(slot)
        try:
            if mjpeg_bc.latest_frame:
                self._send_frame(mjpeg_bc.latest_frame)
            while True:
                if slot[1].wait(timeout=10):
                    slot[1].clear()
                    jpg = slot[0]
                    if jpg:
                        self._send_frame(jpg)
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            mjpeg_bc.remove_client(slot)

    def _serve_frame(self):
        slot = [None, threading.Event()]
        mjpeg_bc.add_client(slot)
        try:
            if not mjpeg_bc.latest_frame:
                slot[1].wait(timeout=5)
            jpg = slot[0] or mjpeg_bc.latest_frame
        finally:
            mjpeg_bc.remove_client(slot)
        if jpg:
            self.send_response(200)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Content-Type', 'image/jpeg')
            self.send_header('Content-Length', str(len(jpg)))
            self.end_headers()
            self.wfile.write(jpg)
        else:
            self.send_error(503, 'No frame')


    def _serve_stats(self):
        body = json.dumps(get_tv_stats()).encode('utf-8')
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_frame(self, jpg):
        hdr = (
            '--frame\r\n'
            'Content-Type: image/jpeg\r\n'
            'Content-Length: ' + str(len(jpg)) + '\r\n\r\n'
        ).encode('ascii')
        self.wfile.write(hdr + jpg + b'\r\n')
        self.wfile.flush()

if __name__ == '__main__':
    srv = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    srv.serve_forever()
