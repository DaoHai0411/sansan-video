# Xem và nghe một video ngay trên máy, không gửi đi đâu. In JSON { "chu": [[chữ, giây], …] | null, "mat": [[giây, x, y, rộng, cao], …] } (toạ độ mặt theo tỉ lệ khung).
import json, sys
def nghe(tep):
    from faster_whisper import WhisperModel
    m = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True, cpu_threads=4)
    doan, _ = m.transcribe(tep, language="vi", word_timestamps=True, beam_size=1, condition_on_previous_text=False)
    return [[w.word.strip(), round(w.start, 2)] for d in doan for w in d.words]
def mat(tep):
    import cv2
    c = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml"); v = cv2.VideoCapture(tep); ra = []
    fps = v.get(cv2.CAP_PROP_FPS) or 24; n = int(v.get(cv2.CAP_PROP_FRAME_COUNT)); buoc = max(1, int(fps * .7))
    for i in range(n):
        if not v.grab(): break
        if i % buoc: continue
        ok, a = v.retrieve(); H, W = a.shape[:2]; k = 360 / min(H, W); g = cv2.cvtColor(cv2.resize(a, None, fx=k, fy=k), cv2.COLOR_BGR2GRAY)
        d = sorted(c.detectMultiScale(g, 1.1, 7, minSize=(50, 50)), key=lambda q: -q[2])
        if len(d): x, y, w, h = [int(q) for q in d[0]]; ra.append([round(i / fps, 2)] + [round(q, 4) for q in (x / g.shape[1], y / g.shape[0], w / g.shape[1], h / g.shape[0])])
    return ra
ra = {"chu": None, "mat": []}
for ten, viec in (("mat", mat), ("chu", nghe)):
    try: ra[ten] = viec(sys.argv[1])
    except Exception as e: print(ten, e, file=sys.stderr)
print(json.dumps(ra))
