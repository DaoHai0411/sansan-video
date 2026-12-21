# Chuyển SanSan sang máy khác

**Máy cũ:** Quản lý Muse → Người dùng → **Chuyển máy** → đặt mật khẩu → **Đóng gói dữ liệu**. Ra file `goi\sansan-du-lieu.goi`, chép qua máy mới (USB hoặc Drive). File này không đưa lên GitHub. Gói xong thì đừng làm video ở máy cũ nữa, vì video mới sẽ không có trong gói.

**Máy mới:**

```powershell
winget install --id Git.Git -e
```

Đóng cửa sổ, mở lại PowerShell:

```powershell
git clone https://github.com/DaoHai0411/sansan-video.git C:\muse-chat
```

1. Để `sansan-du-lieu.goi` ở Desktop hoặc Downloads.
2. Mở `C:\muse-chat`, bấm đúp `cai-dat.cmd`, gõ mật khẩu file gói, bấm Yes khi Windows hỏi quyền.
3. Trong Quản lý Muse bấm **Đăng nhập** để các acc tự đăng nhập lại. Acc không có link hộp thư thì đăng nhập tay.
4. Người dùng → Chuyển máy → **Chạy web ở máy này**. Máy cũ tự ngừng chạy web.

Không mang theo được: phiên đăng nhập Chrome của từng acc (Chrome khoá theo máy).

**Máy đã cài rồi, chỉ lấy bản mới:** tắt SanSan, chạy `git -C C:\muse-chat pull`, rồi mở lại SanSan.
