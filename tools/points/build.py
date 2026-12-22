"""Erzeugt frontend/models/*/*/points.bin neu (nach Änderungen an Modellen). Braucht playwright mit Chromium."""
import base64, functools, http.server, pathlib, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
FRONT = ROOT / "custom_components/avatar/frontend"


class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, p):
        p = p.split("?")[0].lstrip("/")
        return str(FRONT / p[9:]) if p.startswith("frontend/") else str(ROOT / "tools/points" / (p or "index.html"))

    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    g = b.new_page()
    g.on("pageerror", lambda e: print("Fehler", e))
    g.goto(f"http://127.0.0.1:{srv.server_port}/")
    g.wait_for_function("window.ok", timeout=60000)
    for d in sorted(FRONT.glob("models/*/*")):
        if not (d / "color.jpg").exists():
            continue
        data = base64.b64decode(g.evaluate("a=>gen(...a)", [d.parent.name, d.name]))
        (d / "points.bin").write_bytes(data)
        print(d.parent.name, d.name, int.from_bytes(data[:4], "little"), "Punkte", len(data) // 1024, "KB")
