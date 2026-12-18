import json
import mimetypes
import os
import re
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import studio as st

HOST = "127.0.0.1:4181"
ORIGIN = "http://" + HOST


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def allowed(self):
        return (
            self.headers.get("Host") == HOST
            and self.headers.get("Origin", ORIGIN) == ORIGIN
            and (
                self.headers.get("Sec-Fetch-Site", "none") in ("same-origin", "none")
                or (
                    self.command == "GET"
                    and self.path == "/"
                    and self.headers.get("Sec-Fetch-Mode") == "navigate"
                    and self.headers.get("Sec-Fetch-Site") == "same-site"
                )
            )
        )

    def headers_for(self, kind, status, length=None):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        if length is not None:
            self.send_header("Content-Length", str(length))

    def result(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.headers_for("application/json", status, len(body))
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path):
        with path.open("rb") as f:
            size = os.fstat(f.fileno()).st_size
            r = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
            a, b = (
                (int(r[1]), min(size - 1, int(r[2] or size - 1)))
                if r
                else (0, size - 1)
            )
            if a > b:
                return self.send_error(416)
            self.headers_for(
                mimetypes.guess_type(path.name)[0] or "application/octet-stream",
                206 if r else 200,
                b - a + 1,
            )
            self.send_header("Accept-Ranges", "bytes")
            if r:
                self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
            self.end_headers()
            f.seek(a)
            while a <= b:
                buf = f.read(min(65536, b - a + 1))
                if not buf:
                    break
                try:
                    self.wfile.write(buf)
                except ConnectionError:
                    return
                a += len(buf)

    def do_GET(self):
        if not self.allowed():
            return self.send_error(403)
        path = urlsplit(self.path).path
        if path == "/events":
            self.headers_for("text/event-stream", 200)
            self.end_headers()
            try:
                while True:
                    versions = [(st.load(n) or {}).get("version") for n in (0, 1)]
                    self.wfile.write(
                        f"data: {json.dumps([st.STATUS, *versions])}\n\n".encode()
                    )
                    self.wfile.flush()
                    time.sleep(0.6)
            except OSError:
                return
        if path in ["/", "/app.js", "/style.css"]:
            return self.send_file(st.HERE / (path[1:] or "index.html"))
        match = re.fullmatch("/([01])/([^/]+)", path)
        if match:
            n, name = int(match[1]), match[2]
            if name == "state":
                with st.LOCK:
                    return self.result(st.view(n))
            if name in st.FILES + ["preview.mp4"]:
                file = st.folder(n) / name
                if file.is_file():
                    return self.send_file(file)
        self.send_error(404)

    def do_POST(self):
        if (
            not self.allowed()
            or self.headers.get("Origin") != ORIGIN
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.send_error(403)
        if self.path not in ["/0", "/1"]:
            return self.send_error(404)
        size = int(self.headers.get("Content-Length", 0))
        if not 0 < size <= 1000000:
            return self.send_error(413)
        body = self.rfile.read(size)
        with st.LOCK:
            try:
                st.act(int(self.path[1]), json.loads(body))
                self.result({})
            except ValueError as e:
                self.result({"error": str(e)}, 400)
            except (OSError, LookupError, TypeError, StopIteration, OverflowError) as e:
                self.result(
                    {
                        "error": type(e).__name__
                        + " — check local paths, pins and input format"
                    },
                    400,
                )
            finally:
                st.progress("Ready")


def maintenance():
    while True:
        time.sleep(60)
        with st.LOCK:
            try:
                st.sweep()
            except OSError:
                st.progress("Retention overdue — delete derived data")


if __name__ == "__main__":
    os.umask(0o077)
    st.external(st.ROOT).mkdir(mode=0o700, parents=True, exist_ok=True)
    if st.ROOT.stat().st_mode & 0o077:
        raise SystemExit("Use a dedicated private root (0700)")
    server = ThreadingHTTPServer(("127.0.0.1", 4181), Handler)
    st.HW = st.media.check(st.ROOT)
    st.sweep()
    threading.Thread(target=maintenance, daemon=True).start()
    print(ORIGIN, "VideoToolbox" if st.HW else "CPU preview", flush=True)
    server.serve_forever()
