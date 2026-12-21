# Ghép hình MV: nhận bản mô tả JSON, đọc từng khung, chèn cảnh phụ, vẽ chuyển cảnh, đẩy thẳng sang ffmpeg.
# { W, H, fps, so, nen: [[tệp, số khung]…], phu: [[từ khung, tới khung, tệp, giây bắt đầu, tốc độ]…], cat: [[khung, kiểu, chiều]…], nhip: [khung…], ff: [đối số ffmpeg] }
import json, subprocess, sys
import cv2, numpy as np
s = json.load(open(sys.argv[1], encoding="utf8")); W, H, FPS = s["W"], s["H"], s["fps"]; cv2.setNumThreads(4)
TRUOC, SAU = 5, 7
def vua(a):
    h, w = a.shape[:2]
    if (w, h) == (W, H): return a
    k = max(W / w, H / h); a = cv2.resize(a, (round(w * k), round(h * k)), interpolation=cv2.INTER_CUBIC); y, x = (a.shape[0] - H) // 2, (a.shape[1] - W) // 2; return a[y:y + H, x:x + W]
def bien(a, z=1., goc=0., dx=0., dy=0.):
    m = cv2.getRotationMatrix2D((W / 2, H / 2), goc, z); m[0, 2] += dx; m[1, 2] += dy
    return cv2.warpAffine(a, m, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
def nhoe(ds): return np.mean(np.stack(ds).astype(np.float32), 0).astype(np.uint8)
def hieuUng(a, kieu, chieu, e, vao, k):      # e: 1 ở đúng chỗ cắt, 0 khi hết; vao: khung nằm sau chỗ cắt
    if e <= .004 or kieu == "cat": return a
    if kieu in ("lia", "lia-doc"):
        q = (W if kieu == "lia" else H) * .85 * e * (chieu if vao else -chieu); b = int(260 * e) | 1
        a = bien(a, 1, 0, *((q, 0) if kieu == "lia" else (0, q))); return cv2.blur(a, (b, 1) if kieu == "lia" else (1, b))
    if kieu == "phong":
        z = 1 + (.55 if vao else 1.1) * e; return nhoe([bien(a, z * (1 + .05 * e * j)) for j in range(5)])
    if kieu == "xoay":
        g = 38 * e * (chieu if vao else -chieu); return nhoe([bien(a, 1 + .45 * e, g * (1 + .06 * j)) for j in range(5)])
    if kieu == "chop": return cv2.convertScaleAbs(a, alpha=1 + 1.3 * e, beta=110 * e)
    if kieu == "nhieu":
        r = np.random.default_rng(k * 7 + 1); d = int(46 * e); o = a.copy(); o[:, :, 2] = np.roll(a[:, :, 2], d, 1); o[:, :, 0] = np.roll(a[:, :, 0], -d, 1)
        for _ in range(int(3 + 11 * e)): y = int(r.integers(0, H - 20)); h = int(r.integers(8, max(9, H // 9))); o[y:y + h] = np.roll(o[y:y + h], int(r.integers(-160, 160) * e), 1)
        o[::4] = (o[::4] * (1 - .35 * e)).astype(np.uint8); return o
    return a
class Nguon:
    def __init__(o): o.v = None; o.ten = None
    def lay(o, tep, giay):
        if o.ten != tep:
            if o.v: o.v.release()
            o.v = cv2.VideoCapture(tep); o.ten = tep; o.i = -1; o.f = o.v.get(5) or 24; o.a = None
        i = int(giay * o.f + .5)
        if i < o.i or i > o.i + 30: o.v.set(1, i); o.i = i - 1
        while o.i < i:
            ok, a = o.v.read(); o.i += 1
            if not ok: break
            o.a = a
        return o.a
ff = subprocess.Popen(["ffmpeg", *s["ff"]], stdin=subprocess.PIPE); phu = {f: x for x in s["phu"] for f in range(x[0], x[1])}; np_ = Nguon(); nhip = sorted(s["nhip"]); g = 0; nen = None
cat = sorted(s["cat"]); ds = iter(s["nen"]); con = 0; cap = None; nv = 0
for g in range(s["so"]):
    while con == 0:
        try: tep, con = next(ds)
        except StopIteration: con = -1; break
        cap = cv2.VideoCapture(tep)
    if con > 0:
        con -= 1; ok, a = cap.read()
        if ok: nen = a
    x = phu.get(g); a = nen
    if x: b = np_.lay(x[2], x[3] + (g - x[0]) / FPS * x[4]); a = a if b is None else b
    a = vua(a)
    if nhip:
        while nv + 1 < len(nhip) and nhip[nv + 1] <= g: nv += 1
        d = g - nhip[nv]
        if 0 <= d < 9: a = bien(a, 1 + .03 * float(np.exp(-d * .42)))
    for f, kieu, chieu in cat:
        if f - TRUOC <= g < f: a = hieuUng(a, kieu, chieu, ((g - f + TRUOC + 1) / (TRUOC + 1)) ** 2.4, False, g)
        elif f <= g < f + SAU: a = hieuUng(a, kieu, chieu, (1 - (g - f) / SAU) ** 2.8, True, g)
        elif f > g + TRUOC: break
    try: ff.stdin.write(np.ascontiguousarray(a).tobytes())
    except (BrokenPipeError, OSError): break
ff.stdin.close(); sys.exit(ff.wait())
