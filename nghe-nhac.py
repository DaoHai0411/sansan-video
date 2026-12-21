# Nghe bài hát ngay trên máy, không gửi đi đâu.
#   nghe-nhac.py nhac <file> [nghe lời tới giây] [từ giây]  → { dai, bpm, nhip: [giây…], to: [độ to mỗi nửa giây], chu: [[chữ, đầu, cuối]…], dong: [[đầu, cuối]…] }
#   nghe-nhac.py cat <clip>                   → { cat: [giây chuyển cảnh có sẵn trong clip…] }
import json, re, sys
import numpy as np
RAC = re.compile(r"subscribe|đăng ký kênh|ghiền mì|cảm ơn các bạn đã|like và|amara\.org|hẹn gặp lại", re.I)      # whisper hay bịa mấy câu này ở đoạn chỉ có nhạc
def timNhip(x, sr=16000, hop=160):
    n = 1024; cua = np.hanning(n); so = max(1, (len(x) - n) // hop); truoc = None; f = np.zeros(so)
    for i in range(0, so, 2000):
        k = np.stack([x[j * hop:j * hop + n] for j in range(i, min(so, i + 2000))]) * cua; s = np.log1p(50 * np.abs(np.fft.rfft(k, axis=1)))
        d = np.diff(s, axis=0, prepend=(s[:1] if truoc is None else truoc)); f[i:i + len(s)] = np.maximum(d, 0).mean(1); truoc = s[-1:]
    f -= np.convolve(f, np.ones(100) / 100, "same"); f = np.maximum(f, 0); f /= f.std() + 1e-9
    a = np.correlate(f, f, "full")[so - 1:]; tre = np.arange(33, min(101, so))      # 60 tới 180 nhịp mỗi phút
    if len(tre) < 5: return 0, []
    p = int(tre[np.argmax(a[tre] * np.exp(-.5 * (np.log2(6000 / tre / 105) / .7) ** 2))])
    diem = f.copy(); lui = np.full(so, -1); q = np.arange(int(p * .6), int(p * 1.6)); phat = -100 * np.log(q / p) ** 2
    for i in range(int(p * 1.6), so): c = diem[i - q] + phat; k = int(np.argmax(c)); diem[i] = f[i] + c[k]; lui[i] = i - q[k]
    i = int(so - p + np.argmax(diem[-p:])); ra = []
    while i >= 0: ra.append(round((i * hop + n / 2) / sr, 3)); i = int(lui[i])
    return round(6000 / p, 1), ra[::-1]
def nhac(tep, toi, tu=0):
    from faster_whisper import WhisperModel, decode_audio
    x = decode_audio(tep, sampling_rate=16000); dai = len(x) / 16000; bpm, nhip = timNhip(x)
    to = [round(float(np.sqrt((x[i:i + 8000] ** 2).mean())), 4) for i in range(0, len(x), 8000)]; chu, dong = [], []
    try:
        m = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True, cpu_threads=6)
        for d in m.transcribe(x[int(tu * 16000):int(min(dai, toi) * 16000)], word_timestamps=True, condition_on_previous_text=False)[0]:
            if RAC.search(d.text) or (d.no_speech_prob > .7 and d.avg_logprob < -1) or not d.words: continue
            chu += [[w.word.strip(), round(w.start + tu, 2), round(w.end + tu, 2)] for w in d.words]; dong.append([round(d.words[0].start + tu, 2), round(d.words[-1].end + tu, 2)])
    except Exception as e: print("nghe", e, file=sys.stderr)
    return dict(dai=round(dai, 2), bpm=bpm, nhip=nhip, to=to, chu=chu, dong=dong)
def cat(tep):      # khung hình đổi gấp nhiều lần các khung kề bên = chuyển cảnh (đo 21/12: chỗ cắt gấp 7–33 lần, chỗ khác dưới 3,5; cảnh lao nhanh chỉ gấp 4 nhưng đổi hẳn hình)
    import cv2
    v = cv2.VideoCapture(tep); fps = v.get(5) or 24; cu = None; d = []; ra = []
    while True:
        ok, a = v.read()
        if not ok: break
        g = cv2.GaussianBlur(cv2.resize(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), (64, 36)), (5, 5), 0).astype(float); d.append(0 if cu is None else float(np.abs(g - cu).mean())); cu = g
    for i, x in enumerate(d):
        q = d[max(0, i - 8):i] + d[i + 1:i + 9]
        t = x / (float(np.median(q)) + .6)
        if (x > 12 and t > 5) or (x > 45 and t > 3): ra.append(round(i / fps, 3))
    return dict(cat=ra)
print(json.dumps(nhac(sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1e9, float(sys.argv[4]) if len(sys.argv) > 4 else 0) if sys.argv[1] == "nhac" else cat(sys.argv[2])))
