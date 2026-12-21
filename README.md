# Muse Chat

Web chat tạo video bằng muse.ai, chạy trên máy Windows. Cài đặt: xem `CAI-MAY-MOI.md`. Gồm 2 phần tự viết:

- `cli/muse.mjs`: CLI `muse` điều khiển muse.ai bằng Google Chrome có sẵn trên máy, qua playwright-core. Dùng hồ sơ Chrome riêng ở `data/trinh-duyet`.
- `server.mjs` + `public/index.html`: web chat ở http://127.0.0.1:5200, chỉ máy này vào được.

## Chạy

```powershell
cd C:\muse-chat
npm install
npm start
```

Lần đầu bấm **Đăng nhập Muse** trên web. Một cửa sổ Chrome sẽ mở, anh tự đăng nhập muse.ai trong đó (chờ tối đa 5 phút).

## CLI

```powershell
node cli/muse.mjs dang-nhap
node cli/muse.mjs trang-thai --json
node cli/muse.mjs video "A barista pours latte art in a cozy cafe" --khung 9:16 --anh ly.png --json
```

| Cờ | Ý nghĩa |
|---|---|
| `--anh FILE` | Ảnh tham chiếu PNG/JPG/WebP, tối đa 4 (lặp cờ) |
| `--khung` | `9:16` (mặc định), `16:9`, `1:1` |
| `--giay` | Độ dài ghi vào lời nhắn, mặc định 10. Muse thường trả khoảng 10 giây |
| `--ra DIR` | Thư mục lưu mp4, mặc định `data/video` |
| `--hien` | Hiện cửa sổ Chrome khi chạy, để xem nó làm gì |
| `--json` | In một dòng JSON: `{"status":"ok","path",...}` hoặc `{"status":"fail","error":{type,detail,remediation,exit_code}}` |

Mã thoát:

| Mã | Ý nghĩa |
|---|---|
| 0 | Xong |
| 2 | Sai lệnh |
| 3 | Chưa đăng nhập |
| 11 | Đang có lệnh khác chạy |
| 12 | Hết giờ đăng nhập |
| 24 | Không mở được Chrome |
| 42 | Muse trả lời bằng chữ hoặc báo hết hạn mức |
| 43 | Không thấy ô nhập hoặc không gửi được (muse.ai có thể đã đổi giao diện) |
| 44 | Hết giờ chờ video. Tin nhắn **đã gửi**, vào muse.ai kiểm trước khi gửi lại |

## Dữ liệu (không đưa vào git)

`data/` gồm:

- `trinh-duyet/`: hồ sơ Chrome. Trong này có cookie muse.ai, giữ kín như mật khẩu.
- `video/`: các file mp4 đã tạo.
- `tai-len/`: ảnh anh gửi lên.
- `chat.json`: lịch sử chat.

## AI viết prompt

Khi bật chip "AI viết prompt", máy chủ gọi Claude Code CLI trên máy bằng lệnh `claude -p` (model `sonnet`). Claude viết lại câu tiếng Việt thành prompt tiếng Anh. Anh sửa được prompt rồi mới bấm **Tạo video**.

Biến môi trường:

| Biến | Dùng để |
|---|---|
| `MUSE_CLAUDE_BIN` | Đường dẫn Claude CLI |
| `MUSE_CLAUDE_MODEL` | Model Claude |
| `PORT` | Cổng web |
| `MUSE_CHROME_CHANNEL` | Kênh Chrome (`chrome`, `msedge`…) |
