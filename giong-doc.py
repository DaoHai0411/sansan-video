"""Đọc lời review bằng VieNeu (chạy trên máy, không cần mạng): python giong-doc.py cau.json "Thục Đoan" ra.wav
Đọc từng câu rồi nối, cắt khoảng lặng thừa hai đầu câu, nghỉ 0,2 giây giữa câu."""
import json
import sys

import numpy as np
import soundfile as sf
from vieneu import Vieneu

tep, ten, ra = sys.argv[1:4]
cau = [c.strip() for c in json.load(open(tep, encoding="utf8")) if c.strip()]
t = Vieneu()
sr = getattr(t, "sample_rate", 48000)
doan = []
for c in cau:
    a = np.asarray(t.infer(c, voice=ten), dtype=np.float32).reshape(-1)
    i = np.where(np.abs(a) > 0.012)[0]
    if not len(i):
        raise SystemExit(f"Không đọc được câu: {c[:60]}")
    if doan:
        doan.append(np.zeros(int(0.2 * sr), np.float32))
    doan.append(a[max(0, i[0] - int(0.03 * sr)): i[-1] + int(0.08 * sr)])
b = np.concatenate(doan)
sf.write(ra, b / np.abs(b).max() * 0.9, sr)
print(round(len(b) / sr, 2))
