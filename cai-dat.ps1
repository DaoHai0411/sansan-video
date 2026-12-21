# Cài SanSan trên máy mới. Chạy bằng cách bấm đúp cai-dat.cmd. Chạy lại bao nhiêu lần cũng được: cái gì có rồi thì bỏ qua.
param([string]$Goi = "", [switch]$ChiKiem)
$ErrorActionPreference = "Stop"; [Console]::OutputEncoding = [Text.Encoding]::UTF8; $Goc = $PSScriptRoot; Set-Location $Goc
function Buoc($t) { Write-Host "`n$t" -ForegroundColor Cyan }
function Tot($t) { Write-Host "  $t" -ForegroundColor Green }
function Dung($t) { Write-Host "`n  LỖI: $t" -ForegroundColor Red; exit 1 }
function Nap-Path { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }
function Chay-Duoc($lenh, $doi) { try { $ErrorActionPreference = "Continue"; & $lenh $doi *> $null; return $LASTEXITCODE -eq 0 } catch { return $false } }
function Co-Chrome { foreach ($d in $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) { if ($d -and (Test-Path "$d\Google\Chrome\Application\chrome.exe")) { return $true } }; return $false }
function Can($ten, $id, $kiem) {
  if (& $kiem) { Tot "$ten có sẵn"; return }
  if ($ChiKiem) { Write-Host "  $ten CHƯA CÓ" -ForegroundColor Yellow; return }
  Write-Host "  Đang cài $ten..."; & winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements; Nap-Path
  if (-not (& $kiem)) { Dung "Chưa cài được $ten. Khởi động lại máy rồi chạy lại file này." }
  Tot "$ten xong"
}
Nap-Path
Buoc "1. Phần mềm cần có"
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Dung "Máy này thiếu winget. Mở Microsoft Store, cập nhật App Installer rồi chạy lại." }
if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) { Dung "Máy này thiếu OpenSSH Client. Vào Cài đặt Windows, Tính năng tuỳ chọn, thêm OpenSSH Client." }
Can "Node.js" "OpenJS.NodeJS.LTS" { Chay-Duoc "node" "--version" }
Can "Google Chrome" "Google.Chrome" { Co-Chrome }
Can "ffmpeg" "Gyan.FFmpeg" { Chay-Duoc "ffmpeg" "-version" }
Can "Python" "Python.Python.3.14" { Chay-Duoc "python" "--version" }

Buoc "2. Thư viện"
if (-not $ChiKiem) {
  $ErrorActionPreference = "Continue"
  & npm.cmd install --no-audit --no-fund; if ($LASTEXITCODE) { Dung "npm install không chạy được, xem lại mạng" }
  & python -m pip install --disable-pip-version-check -r requirements.txt; if ($LASTEXITCODE) { Dung "Cài thư viện nghe tiếng không được, xem lại mạng" }
  Write-Host "  Tải bộ nghe tiếng (khoảng 500 MB)..."
  & python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"; if ($LASTEXITCODE) { Dung "Tải bộ nghe tiếng không được, xem lại mạng" }
  $ErrorActionPreference = "Stop"
}
if (Chay-Duoc "python" @("-c", "import faster_whisper, cv2")) { Tot "Bộ nghe tiếng và dò mặt chạy được" } elseif ($ChiKiem) { Write-Host "  Bộ nghe tiếng CHƯA CÓ" -ForegroundColor Yellow } else { Dung "Bộ nghe tiếng chưa chạy được" }

Buoc "3. VeePN cho Chrome"
$Veepn = "majdfhpaihoncoakbjgbdhglocklcgno"; $Cs = "HKLM:\Software\Policies\Google\Chrome"
function Co-Vpn { $k = Get-Item "$Cs\ExtensionInstallForcelist" -ErrorAction SilentlyContinue; if (-not $k) { return $false }; $co = $k.GetValueNames() | Where-Object { "$($k.GetValue($_))" -like "$Veepn*" }; return [bool]$co -and (Get-ItemProperty $Cs -ErrorAction SilentlyContinue).DeveloperToolsAvailability -eq 1 }
if (Co-Vpn) { Tot "Có sẵn" } elseif ($ChiKiem) { Write-Host "  CHƯA CÓ" -ForegroundColor Yellow } else {
  Write-Host "  Windows sẽ hỏi quyền, bấm Yes. Việc này làm Chrome tự có VeePN ở mọi hồ sơ trên máy."
  $lenh = @"
`$c='$Cs'; `$f="`$c\ExtensionInstallForcelist"; New-Item -Path `$c -Force:(-not (Test-Path `$c)) -ErrorAction SilentlyContinue | Out-Null; if (-not (Test-Path `$f)) { New-Item -Path `$f | Out-Null }
`$k=Get-Item `$f; if (-not (`$k.GetValueNames() | Where-Object { "`$(`$k.GetValue(`$_))" -like '$Veepn*' })) { `$n=1; while (`$k.GetValueNames() -contains "`$n") { `$n++ }; New-ItemProperty -Path `$f -Name "`$n" -Value '$Veepn;https://clients2.google.com/service/update2/crx' -PropertyType String | Out-Null }
New-ItemProperty -Path `$c -Name DeveloperToolsAvailability -Value 1 -PropertyType DWord -Force | Out-Null
"@
  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile", "-EncodedCommand", ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($lenh))) } catch { Dung "Chưa được cấp quyền. Chạy lại rồi bấm Yes." }
  if (Co-Vpn) { Tot "Xong" } else { Dung "Chưa đặt được VeePN" }
}

Buoc "4. Dữ liệu"
if (-not $Goi) {
  $Goi = @((Join-Path $Goc "goi\sansan-du-lieu.goi"), (Join-Path $Goc "sansan-du-lieu.goi"), (Join-Path ([Environment]::GetFolderPath("Desktop")) "sansan-du-lieu.goi"), (Join-Path $env:USERPROFILE "Downloads\sansan-du-lieu.goi")) | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Goi -and (Test-Path "$Goc\data\ho-so.json")) { Tot "Máy này có dữ liệu rồi" } elseif ($ChiKiem) { Write-Host "  File gói: $Goi" } else {
  if (-not $Goi) { $Goi = (Read-Host "  Có file sansan-du-lieu.goi thì kéo thả vào đây rồi Enter. Không có thì bấm Enter để dùng mới").Trim().Trim('"') }
  if (-not $Goi) { Tot "Dùng mới, bấm Thêm mail trong Quản lý Muse" } elseif (-not (Test-Path $Goi)) { Dung "Không thấy file gói" }
  if (-not $Goi) { } elseif ((Test-Path "$Goc\data\ho-so.json") -and (Read-Host "  Máy này có dữ liệu rồi. Nhập lại từ file gói? Dữ liệu đang có sẽ được cất sang bên (C/K)") -notmatch '^[cCyY]') { Tot "Giữ dữ liệu đang có" } else {
    for ($i = 1; $i -le 3; $i++) {
      $mk = Read-Host "  Mật khẩu file gói" -AsSecureString; $env:SANSAN_MK = (New-Object Net.NetworkCredential("", $mk)).Password
      & node chuyen-may.mjs nhap $Goi; $ma = $LASTEXITCODE; $env:SANSAN_MK = $null; if ($ma -eq 0) { break }; if ($i -eq 3) { Dung "Chưa nhập được dữ liệu" }
    }
  }
}

if ($ChiKiem) { exit 0 }
Buoc "5. Lối tắt"
$w = New-Object -ComObject WScript.Shell; $node = (Get-Command node).Source
function Loi-Tat($p, $doi) { $tam = Join-Path $env:TEMP "sansan-lt.lnk"; $s = $w.CreateShortcut($tam); $s.TargetPath = $node; $s.Arguments = $doi; $s.WorkingDirectory = $Goc; $s.WindowStyle = 7; $s.IconLocation = "$(@($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | ForEach-Object { "$_\Google\Chrome\Application\chrome.exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1),0"; $s.Save(); Move-Item -LiteralPath $tam -Destination $p -Force }
$ban = [Environment]::GetFolderPath("Desktop"); Loi-Tat "$ban\SanSan Video.lnk" "`"$Goc\mo.mjs`""; Loi-Tat "$ban\Quản lý Muse.lnk" "`"$Goc\mo.mjs`" quan-ly"; Tot "Đã đặt ngoài màn hình"
if ((Read-Host "  Để máy này làm máy chủ: tự bật SanSan khi mở máy, cắm điện thì không ngủ (C/K)") -match '^[cCyY]') {
  Loi-Tat "$([Environment]::GetFolderPath('Startup'))\SanSan.lnk" "`"$Goc\mo.mjs`" an"; & powercfg /change standby-timeout-ac 0; & powercfg /change hibernate-timeout-ac 0; Tot "Xong"
}

Buoc "Xong hết. Đang mở Quản lý Muse..."
& node "$Goc\mo.mjs" quan-ly
Write-Host "  Còn 2 nút bấm trong cửa sổ vừa mở:"
Write-Host "  - Đăng nhập: để các acc Muse tự đăng nhập lại"
Write-Host "  - Người dùng, Chuyển máy, Chạy web ở máy này: để videoai.giauco.vn chạy ở đây"
