# Cài SanSan Video từ A đến Z

Link git (ai cũng tải được, không cần đăng nhập): https://github.com/DaoHai0411/sansan-video

SanSan Video là web chạy trên máy Windows của bạn, tạo video bằng tài khoản Muse (muse.ai): Review sản phẩm, Phong Thủy, Đạo Lý, Nấu Ăn, MV Ca Nhạc.

**Máy có Claude:** đưa file này cho Claude, nhắn *"Cài theo file này giúp anh"*.
**Máy không có Claude:** làm theo bước 1, 2, 3 bên dưới.

## Cần có

- Windows 10 hoặc 11, ổ C trống ít nhất 10 GB, RAM 8 GB trở lên, có mạng.
- Tài khoản Muse của bạn.
- Chỉ khi chuyển từ máy cũ qua: file `sansan-du-lieu.goi`, xem mục "Mang dữ liệu từ máy cũ".

Không cần cài trước thứ gì khác, bộ cài lo hết.

## 1. Dán một lần

Mở PowerShell, dán nguyên khối này rồi Enter:

```powershell
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}
if (Test-Path C:\muse-chat\.git) { git -C C:\muse-chat pull } else { git clone https://github.com/DaoHai0411/sansan-video.git C:\muse-chat }
if (Test-Path C:\muse-chat\cai-dat.cmd) { & C:\muse-chat\cai-dat.cmd } else { Write-Host "Chưa tải được mã, xem lại mạng" }
```

Khối này tự cài Git, Node.js, Google Chrome, ffmpeg, Python, bộ nghe tiếng (khoảng 500 MB) và tiện ích VeePN cho Chrome.

## 2. Trả lời khi được hỏi

| Hỏi | Làm |
|---|---|
| Windows hỏi quyền | Bấm **Yes** |
| File `sansan-du-lieu.goi` | Có thì kéo thả vào. Không có thì bấm **Enter** để dùng mới |
| Mật khẩu file gói | Gõ mật khẩu đã đặt ở máy cũ |
| Để máy này làm máy chủ (C/K) | **C** nếu muốn mở máy là SanSan tự chạy và máy không ngủ, **K** nếu chỉ dùng khi cần |

Lỗi giữa chừng thì dán lại khối ở bước 1, phần nào có rồi sẽ tự bỏ qua.

## 3. Đăng nhập Muse

Cửa sổ Quản lý Muse tự mở khi cài xong.

- **Dùng mới:** bấm **Thêm mail** (góc trên bên phải), dán cả danh sách, mỗi dòng một mail rồi bấm **Thêm và đăng nhập**:

  ```
  ten1@mail.com|https://link-hop-thu-1
  ten2@mail.com|https://link-hop-thu-2
  ```

  Không có link hộp thư thì chỉ ghi mail.
- **Có dữ liệu cũ:** bấm **Đăng nhập** để các acc tự đăng nhập lại.

Acc có link hộp thư thì tool tự lấy mã. Acc không có thì đăng nhập tay.

Xong. Mở **SanSan Video** ngoài màn hình để tạo video.

## Mang dữ liệu từ máy cũ

1. Ở máy cũ: Quản lý Muse → Người dùng → **Chuyển máy** → đặt mật khẩu → **Đóng gói dữ liệu**.
2. Chép `C:\muse-chat\goi\sansan-du-lieu.goi` ra Desktop máy mới (USB hoặc Drive), rồi mới dán khối ở bước 1.
3. Cài xong, bấm Người dùng → Chuyển máy → **Chạy web ở máy này** để videoai.giauco.vn chuyển sang máy mới. Nút này chỉ dùng được khi có dữ liệu từ máy cũ.

File gói chứa tài khoản nên không gửi cho người khác và không đưa lên GitHub. Gói xong thì đừng làm video ở máy cũ nữa.

## Lấy bản mới

Chờ video đang làm xong đã, rồi dán 2 dòng này (dòng đầu tắt SanSan vì nó chạy ẩn), sau đó mở lại **SanSan Video** ngoài màn hình:

```powershell
Get-NetTCPConnection -LocalPort 5200 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess }
git -C C:\muse-chat pull
```

## Hay gặp

| Gặp | Làm |
|---|---|
| Báo thiếu winget | Mở Microsoft Store, cập nhật **App Installer**, dán lại bước 1 |
| Cài xong phần mềm vẫn báo chưa có | Khởi động lại máy, dán lại bước 1 |
| Chrome báo "do tổ chức của bạn quản lý" | Bình thường, do bộ cài tự thêm VeePN |
| Không mở được http://127.0.0.1:5200 | Bấm lại lối tắt **SanSan Video** ngoài màn hình |

## Dành cho Claude

Người dùng nhờ bạn cài SanSan Video lên máy Windows này. Trả lời bằng tiếng Việt, làm lần lượt:

1. Hỏi một câu: dùng mới hay chuyển dữ liệu từ máy cũ. Nếu chuyển, kiểm `sansan-du-lieu.goi` đã có ở Desktop hoặc Downloads chưa.
2. Thiếu Git thì cài bằng `winget install --id Git.Git -e`, rồi clone link git ở trên vào đúng `C:\muse-chat`.
3. Bộ cài có hỏi mật khẩu và hỏi C/K nên chạy ở cửa sổ riêng cho người dùng gõ: `Start-Process C:\muse-chat\cai-dat.cmd`. Không xin mật khẩu trong khung chat.
4. Người dùng báo xong thì kiểm: `powershell -ExecutionPolicy Bypass -File C:\muse-chat\cai-dat.ps1 -ChiKiem` không còn dòng "CHƯA CÓ", và http://127.0.0.1:5200 trả 200. Còn lỗi thì tự xem và sửa.
5. Hướng dẫn người dùng làm bước 3. Nút "Chạy web ở máy này" làm máy cũ ngừng chạy web nên để người dùng tự bấm.

### Web videoai.giauco.vn và "VPS 103" là gì

Người dùng nhắc "VPS", "VPS 103" hay "đưa web lên tên miền" là nói phần này:

- SanSan chạy hoàn toàn trên máy Windows này. VPS chỉ là cửa vào: người ngoài mở https://videoai.giauco.vn → VPS → đường nối ssh ngược → cổng 5201 trên máy này. Không cài gì, không chép mã lên VPS.
- `cua-ngoai.mjs` tự mở và tự giữ đường nối đó. Địa chỉ VPS, tên đăng nhập và chìa khoá nằm trong `data/cua-ngoai.json`, `data/khoa-web`, `data/known-web`. Ba file này đi theo `sansan-du-lieu.goi`.
- Vậy **không cần hỏi IP, mật khẩu root hay tự ssh vào VPS**. Chìa khoá này chỉ mở được đường nối, không vào được máy VPS. VPS còn chạy web khác của công ty, đừng đụng tới.

Kiểm và làm:

1. Chưa có `data/cua-ngoai.json` tức là chưa nhập gói dữ liệu. Nhắc người dùng chép `sansan-du-lieu.goi` từ máy cũ ra Desktop máy này, kiểm không có video đang làm, tắt SanSan bằng dòng đầu ở mục "Lấy bản mới", rồi chạy lại `Start-Process C:\muse-chat\cai-dat.cmd`. Khi hỏi "Nhập lại từ file gói?" thì người dùng gõ **C**.
2. Có rồi thì để người dùng bấm: Quản lý Muse → Người dùng → Chuyển máy → **Chạy web ở máy này**.
3. Kiểm: trang Quản lý Muse, mục Người dùng, hiện web đang chạy, và https://videoai.giauco.vn/dang-nhap trả 200. Báo "đang chạy ở máy khác" là chưa bấm nút ở bước 2.

Không đưa thư mục `data`, file `.goi`, mail hay link hộp thư lên GitHub. Không mở cổng 5200 ra ngoài. Không đọc hay chép cookie, mật khẩu của Chrome. Không tự tạo video thử vì tốn token Muse.
