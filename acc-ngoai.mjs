// Acc lấy từ tool Quản lý Chrome + chọn acc còn lượt. Tool đó đánh dấu acc nào cho Muse Chat dùng (data/acc.json, muse: true).
// "Acc 05" bên đó = hồ sơ "acc-05" bên này. 20 acc chung một thư mục Chrome nên chỉ chạy ẩn được khi cửa sổ của tool đã đóng.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TEP_ACC = path.join(process.env.QUAN_LY_CHROME || "C:\\quan-ly-chrome", "data", "acc.json");
export const THU_MUC_CHROME = process.env.CHROME_ACC_DIR || path.join(os.homedir(), "Chrome-20-Acc");
export const CO_MUSE = path.join(THU_MUC_CHROME, "muse-dang-dung");
export const accTuId = (id) => { const m = /^acc-(\d{2,3})$/.exec(id || ""); return m ? `Acc ${m[1]}` : null; };

let giu = [], mocCu = -1;
export function dsAccNgoai(tep = TEP_ACC) {
  try {
    const moc = fs.statSync(tep).mtimeMs;
    if (moc !== mocCu) {
      giu = JSON.parse(fs.readFileSync(tep, "utf8")).filter((a) => a.muse && /^Acc \d{2,3}$/.test(a.id))
        .map((a) => ({ id: `acc-${a.id.slice(4)}`, ten: a.ten, ngoai: true }));
      mocCu = moc;
    }
  } catch (e) { if (e.code === "ENOENT") { giu = []; mocCu = -1; } /* đang ghi dở: giữ danh sách cũ */ }
  return giu;
}

// Chrome giữ khoá "lockfile" suốt lúc chạy; tắt rồi thì file mở được.
export function chromeDangChay(thuMuc = THU_MUC_CHROME) {
  try { fs.closeSync(fs.openSync(path.join(thuMuc, "lockfile"), "r+")); return false; } catch (e) { return e.code !== "ENOENT"; }
}

// VPN cài cho cả máy (Windscribe…): IP của máy ở Mỹ thì mọi Chrome đã đi qua VPN, không cần Urban VPN từng acc.
export function ipLaMy(nuoc) { return nuoc === "US"; }
export async function nuocCuaMay() {
  try { return (await (await fetch("https://api.country.is/", { signal: AbortSignal.timeout(5000) })).json()).country || null; } catch { return null; }
}

// "Dec 25" → mốc hết hạn (ms): qua hết ngày đó theo giờ VN. Không đọc được thì 7 ngày.
export function mocHoi(chu, bayGio = Date.now()) {
  const m = /^([A-Za-z]{3})[a-z]*\s+(\d{1,2})$/.exec(String(chu || "").trim());
  const thang = m ? ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].toLowerCase()) : -1;
  if (thang < 0) return bayGio + 7 * 86400_000;
  const nam = new Date(bayGio).getUTCFullYear();
  const t = (n) => Date.UTC(n, thang, Number(m[2]) + 1) - 7 * 3600_000;
  return t(nam) > bayGio ? t(nam) : t(nam + 1);
}

// Acc kế tiếp theo vòng, bỏ acc đã thử, hết lượt hoặc biết chắc chưa đăng nhập.
export function chonTiep({ ds, tu, daThu, hetHan, tt, bayGio = Date.now() }) {
  const i = Math.max(0, ds.findIndex((h) => h.id === tu));
  return [...ds.slice(i), ...ds.slice(0, i)].find((h) => !daThu.has(h.id) && !(hetHan[h.id] > bayGio) && tt[h.id]?.dang_nhap !== false) || null;
}

// Chạy một lệnh tạo video. Chỉ đổi acc khi Muse báo hết lượt (chưa có video nào được tạo), hoặc acc kế tiếp chưa đăng nhập
// (chưa gửi gì). Mọi lỗi khác trả về nguyên để không gửi trùng.
export async function chayDoiAcc({ tu, ds, hetHan, tt, chay, danhDauHet, danhDauTt, doiAcc, choChrome }) {
  const daThu = new Set();
  let id = tu, cuoi = null;
  if (hetHan[id] > Date.now() || tt[id]?.dang_nhap === false) id = chonTiep({ ds: ds(), tu, daThu: new Set([tu]), hetHan, tt })?.id || tu;
  for (;;) {
    if (hetHan[id] > Date.now()) break;
    daThu.add(id);
    if (id !== tu) doiAcc(id);
    let kq;
    for (;;) {
      if (accTuId(id) && !(await choChrome(id))) return { id, kq: { status: "fail", error: { type: "da-huy", detail: "Đã chờ 2 giờ mà Chrome của tool Quản lý Chrome vẫn mở", remediation: "Đóng các cửa sổ đó rồi chạy lại" } } };
      kq = await chay(id);
      if (kq.error?.type !== "chrome-ban") break;      // vừa có người mở Chrome chen vào: chưa gửi gì, chờ tiếp
    }
    cuoi = { id, kq };
    if (kq.error?.type === "het-han-muc") danhDauHet(id, kq);
    else if (kq.exit_code === 3 && id !== tu) danhDauTt(id);
    else return cuoi;
    const sau = chonTiep({ ds: ds(), tu: id, daThu, hetHan, tt });
    if (!sau) break;
    id = sau.id;
  }
  const moc = ds().map((h) => hetHan[h.id]).filter((t) => t > Date.now());
  const ngay = moc.length ? new Date(Math.min(...moc)).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric", timeZone: "Asia/Ho_Chi_Minh" }) : "";
  return { id, kq: { ...(cuoi?.kq || {}), status: "fail", exit_code: 42, error: { type: "het-han-muc", detail: "Không còn acc Muse nào có lượt tạo video",
    remediation: `${ngay ? `Acc sớm nhất có lại lượt ngày ${ngay}. ` : ""}Thêm acc ở tool Quản lý Chrome hoặc chờ` } } };
}
