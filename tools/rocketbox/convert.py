#!/usr/bin/env python3
"""Wandelt Figuren aus der Microsoft-Rocketbox-Bibliothek in Köpfe und Körper für die Avatar-Karte um.

Voraussetzungen: pip install playwright pillow && playwright install chromium, sowie `npm pack three@0.170.0`.
Beispiel:
  convert.py --rocketbox ./Microsoft-Rocketbox/Assets/Avatars/Professions/Business_Female_04 \
             --three ./node_modules/three --head lady --body lady --out custom_components/avatar/frontend/models
"""
import argparse, functools, http.server, json, pathlib, shutil, tempfile, threading
from PIL import Image
from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser()
p.add_argument("--rocketbox", required=True, type=pathlib.Path, help="Ordner einer Figur")
p.add_argument("--three", required=True, type=pathlib.Path, help="Ordner des npm-Pakets three")
p.add_argument("--head", help="Kennung für den Kopf"); p.add_argument("--body", help="Kennung für den Körper")
p.add_argument("--hair-mask", type=pathlib.Path, help="Graustufenbild: helle Stellen bekommen Haarvolumen")
p.add_argument("--head-size", type=int, default=1024); p.add_argument("--body-size", type=int, default=2048)
p.add_argument("--out", required=True, type=pathlib.Path)
a = p.parse_args()
here = pathlib.Path(__file__).parent
with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp); shutil.copy(here / "convert.html", tmp)
    shutil.copy(next(a.rocketbox.glob("Export/*_facial.fbx")), tmp / "in.fbx")
    (tmp / "three").symlink_to(a.three.resolve())
    if a.hair_mask: shutil.copy(a.hair_mask, tmp / "mask.png")
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(tmp)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    parts = {}
    if a.head: parts["head"] = ["head", "opacity"]
    if a.body: parts["body"] = ["body"]
    with sync_playwright() as pw:
        b = pw.chromium.launch(); pg = b.new_page(); pg.on("pageerror", lambda e: print("Fehler:", e))
        pg.goto(f"http://127.0.0.1:{srv.server_port}/convert.html"); pg.wait_for_function("window.ready")
        res = pg.evaluate("([p,m])=>convert('in.fbx',p,m)", [parts, "mask.png" if a.hair_mask else None]); b.close()
    srv.shutdown()
def tex(kind, name, out, size, alpha=False):
    f = next(a.rocketbox.glob(f"Textures/*_{kind}_{name}.tga"), None)
    if not f: return
    im = Image.open(f)
    if alpha: im.convert("RGBA").resize((512, 512), Image.LANCZOS).save(out.with_suffix(".png"))
    else: im.convert("RGB").resize((size, size), Image.LANCZOS).save(out.with_suffix(".jpg"), quality=86)
for kind, ident in (("head", a.head), ("body", a.body)):
    if not ident: continue
    d = a.out / {"head": "heads", "body": "bodies"}[kind] / ident; d.mkdir(parents=True, exist_ok=True)
    (d / "model.json").write_text(res[kind])
    size = a.head_size if kind == "head" else a.body_size
    tex(kind, "color", d / "color", size); tex(kind, "normal", d / "normal", min(size, 1024) if kind == "head" else size)
    if kind == "head": tex("opacity", "color", d / "hair", 512, True)
    j = json.loads(res[kind]); print(kind, ident, j["pivot"], j["skull"], list(j["parts"]), round(len(res[kind]) / 1024), "KB")
