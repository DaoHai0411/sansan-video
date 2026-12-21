# Cài SanSan Video trên máy mới

Link git: https://github.com/DaoHai0411/sansan-video (riêng tư, đăng nhập bằng tài khoản `DaoHai0411`)

**Cách nhanh nhất:** làm bước 1 ở máy cũ, rồi đưa file này cho Claude ở máy mới và nhắn *"Cài theo file này giúp anh"*.

## Dành cho Claude ở máy mới

Người dùng nhờ bạn cài SanSan Video lên máy Windows này. Trả lời bằng tiếng Việt.

1. Kiểm `sansan-du-lieu.goi` đã có ở Desktop hoặc Downloads chưa. Chưa có thì nhắc người dùng chép từ máy cũ qua (bước 1 bên dưới).
2. Thiếu Git thì cài bằng `winget install --id Git.Git -e`, rồi clone link git ở trên vào đúng `C:\muse-chat`. Cửa sổ đăng nhập GitHub hiện ra thì để người dùng tự đăng nhập.
3. Bộ cài có hỏi mật khẩu và hỏi C/K nên phải chạy ở cửa sổ riêng cho người dùng gõ: `Start-Process C:\muse-chat\cai-dat.cmd`. Không xin mật khẩu file gói trong khung chat.
4. Người dùng báo xong thì kiểm lại: `powershell -ExecutionPolicy Bypass -File C:\muse-chat\cai-dat.ps1 -ChiKiem` phải không còn dòng "CHƯA CÓ", và http://127.0.0.1:5200 trả 200.
5. Nhắc người dùng bấm 2 nút ở bước 3 bên dưới. Nút "Chạy web ở máy này" làm máy cũ ngừng chạy web, nên để người dùng tự bấm.

Không đưa thư mục `data`, file `.goi`, mail hay link OTP lên GitHub. Không mở cổng 5200 ra ngoài. Không đọc hay chép cookie, mật khẩu của Chrome. Không tự tạo video thử vì tốn token Muse.

## 1. Ở máy cũ: lấy dữ liệu

Quản lý Muse → Người dùng → **Chuyển máy** → đặt mật khẩu → **Đóng gói dữ liệu**.

Chép file `C:\muse-chat\goi\sansan-du-lieu.goi` ra **Desktop của máy mới** (USB hoặc Drive). File này chứa acc và video nên không nằm trên GitHub. Gói xong thì đừng làm video ở máy cũ nữa.

## 2. Ở máy mới: dán một lần (nếu không nhờ Claude)

Mở PowerShell, dán nguyên khối này rồi Enter:

```powershell
$ErrorActionPreference = "Continue"
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
if (Test-Path C:\muse-chat\.git) { git -C C:\muse-chat pull } else { git clone https://DaoHai0411@github.com/DaoHai0411/sansan-video.git C:\muse-chat }
if (Test-Path C:\muse-chat\cai-dat.cmd) { & C:\muse-chat\cai-dat.cmd } else { Write-Host "Chưa tải được mã, xem lại đăng nhập GitHub" }
```

Khối này tự cài Git, tải mã, rồi cài Node.js, Chrome, ffmpeg, Python, bộ nghe tiếng, VeePN và nhập dữ liệu. Lúc chạy nó sẽ hỏi:

| Hỏi | Làm |
|---|---|
| Đăng nhập GitHub | Đăng nhập tài khoản `DaoHai0411` |
| Windows hỏi quyền | Bấm **Yes** |
| Mật khẩu file gói | Gõ mật khẩu đã đặt ở bước 1 |
| Để máy này làm máy chủ (C/K) | Gõ **C** |

Lỗi giữa chừng thì dán lại khối trên, phần nào có rồi sẽ tự bỏ qua.

## 3. Bấm 2 nút là xong

Trong cửa sổ Quản lý Muse vừa mở:

1. **Đăng nhập**: các acc Muse tự đăng nhập lại. Acc không có link hộp thư thì đăng nhập tay.
2. Người dùng → Chuyển máy → **Chạy web ở máy này**: videoai.giauco.vn chuyển sang máy mới, máy cũ tự ngừng chạy web.

## Lần sau lấy bản mới

Tắt SanSan, chạy lệnh này, rồi mở lại:

```powershell
git -C C:\muse-chat pull
```
