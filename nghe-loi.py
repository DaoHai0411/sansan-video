# Nghe tiếng trong video, in JSON [[chữ, giây bắt đầu], …]. Chạy trên máy, không gửi đi đâu. Thiếu thư viện hoặc mô hình thì thoát mã khác 0.
import json, sys
from faster_whisper import WhisperModel
m = WhisperModel("small", device="cpu", compute_type="int8", local_files_only=True, cpu_threads=4)
doan, _ = m.transcribe(sys.argv[1], language="vi", word_timestamps=True, beam_size=1, condition_on_previous_text=False)
print(json.dumps([[w.word.strip(), round(w.start, 2)] for d in doan for w in d.words]))
