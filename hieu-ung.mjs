// Hiệu ứng đè lên video của các app Phong Thủy, Đạo Lý, Nấu Ăn. timDiem: chỗ nào trong lời thì hiện gì. canhGio: chữ đó nói ở giây nào.
// veLenVideo: Chrome ẩn vẽ từng khung trong suốt, ffmpeg đè lên video. Chữ và số do tool vẽ vì Muse hay viết sai.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CAN, CHI, canChi, cachDocNam, chuHoaNam, menh, timNam } from "./tuoi.mjs";

const GOC = path.dirname(fileURLToPath(import.meta.url));
const tach = (loi) => String(loi || "").trim().split(/\s+/).filter(Boolean);
const gon = (x) => x.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const HANH = { kim: "Kim", mộc: "Mộc", thủy: "Thủy", thuỷ: "Thủy", hỏa: "Hỏa", hoả: "Hỏa", thổ: "Thổ" };
const HUONG = ["Đông Bắc", "Đông Nam", "Tây Bắc", "Tây Nam", "Đông", "Tây", "Nam", "Bắc"];
// Vị trí bắt đầu của cụm trong dãy chữ, -1 nếu không có
function timCum(tu, cum) { const c = tach(cum).map(gon).filter(Boolean); if (!c.length) return -1; for (let i = 0; i + c.length <= tu.length; i++) if (c.every((x, k) => tu[i + k] === x)) return i; return -1; }
const CHU_KY = [["hop", ["tam hợp", "lục hợp", "tương sinh", "hợp tuổi", "hợp nhau", "rất hợp", "hợp nhất"], "Tương hợp"], ["ky", ["tứ hành xung", "hơi xung", "xung nhau", "bị xung", "trực xung", "tương khắc", "xung khắc", "đại kỵ", "nên tránh", "kỵ"], "Xung khắc"],
  ["hy", ["kết hôn", "cưới hỏi", "cưới", "vợ chồng", "nên duyên", "lấy vợ", "lấy chồng", "hôn nhân"], "Duyên phận"], ["tien", ["tài lộc", "tiền bạc", "tiền tài", "phát tài", "của cải", "tiền vô", "tiền vào", "thần tài"], ""],
  ["la-ban", ["phong thủy", "phong thuỷ", "tử vi", "bát quái", "ngũ hành", "vận khí"], "Phong thủy"]];

function diemPhongThuy(cacLoi, chuDe) {
  const nam = [...new Set([...timNam(chuDe), ...Array.from({ length: 81 }, (_, i) => 1950 + i)])], daCo = new Set();
  return cacLoi.map((loi) => {
    const goc = tach(loi), tu = goc.map(gon), ra = [];
    const them = (i, dai, e) => ra.push({ i, dai, ...e });
    // con giáp: viết hoa đúng tên chi, có chữ "tuổi" / thiên can đứng trước hoặc nằm trong dãy con giáp
    let truoc = -9;
    goc.forEach((x, i) => {
      const chi = CHI.find((c) => c === x.normalize("NFC").replace(/[^\p{L}]/gu, "")); if (!chi) return;
      const can = CAN.find((c) => i && c === goc[i - 1].normalize("NFC").replace(/[^\p{L}]/gu, ""));
      if (!can && !["tuổi", "năm", "con", "giáp"].includes(tu[i - 1]) && i - truoc > 3) return;
      truoc = i; them(can ? i - 1 : i, can ? 2 : 1, { loai: "con-giap", chi, chu: `Tuổi ${can ? `${can} ` : ""}${chi}`, can });
    });
    tu.forEach((x, i) => { if (HANH[x] && ["mệnh", "hành", "mạng"].includes(tu[i - 1])) them(i - 1, 2, { loai: "menh", hanh: HANH[x], chu: `Mệnh ${HANH[x]}` }); });
    tu.forEach((x, i) => { if (x !== "hướng") return; const h = HUONG.find((y) => tach(y).every((z, k) => tu[i + 1 + k] === gon(z))); if (h) them(i, 1 + tach(h).length, { loai: "huong", huong: h, chu: `Hướng ${h}` }); });
    for (const n of nam) { let tot = [-1, 0]; for (const c of [String(n), ...cachDocNam(n)]) { const i = timCum(tu, c), d = tach(c).length; if (i >= 0 && d > tot[1] && (d >= 4 || ["năm", "sinh", "tuổi"].includes(tu[i - 1]))) tot = [i, d]; }
      // "hai ngàn" cũng nằm trong "hai ngàn lẻ ba": chỉ nhận khi không bị năm dài hơn trùm lên
      if (tot[0] >= 0) them(tot[0], tot[1], { loai: "nam", nam: n, chu: String(n) }); }
    const namThat = ra.filter((e) => e.loai !== "nam" || !ra.some((o) => o !== e && o.loai === "nam" && o.i <= e.i && o.i + o.dai >= e.i + e.dai && o.dai > e.dai));
    // năm đi liền con giáp: gộp thành một huy hiệu "Tuổi Quý Mùi · 2003"
    for (const e of namThat.filter((x) => x.loai === "nam")) { const g = namThat.find((o) => o.loai === "con-giap" && !o.phu && Math.abs(o.i - e.i) <= e.dai + 5 && canChi(e.nam).endsWith(o.chi) && (!o.can || canChi(e.nam).startsWith(o.can))); if (g) { g.phu = `Sinh năm ${e.nam}`; e.bo = true; if (!g.can) g.chu = `Tuổi ${canChi(e.nam)}`; g.i = Math.min(g.i, e.i); } }
    for (const [loai, cum, chu] of CHU_KY) for (const c of cum) { const i = timCum(tu, c); if (i < 0) continue; const khoa = ["hop", "ky"].includes(loai) ? "" : loai; if (khoa && daCo.has(khoa)) break; if (khoa) daCo.add(khoa); them(i, tach(c).length, { loai, chu: ["hop", "ky"].includes(loai) && /hợp$|xung$|khắc$|sinh$|kỵ$/.test(c) && tach(c).length > 1 && !/^rất/.test(c) ? c[0].toUpperCase() + c.slice(1) : chu }); namThat.push(ra.at(-1)); break; }
    // goc: đúng tuổi / mệnh đang được hỏi, luôn đứng bên trái; tuổi đem so đứng bên phải
    const cuaMinh = timNam(chuDe), laGoc = (e) => cuaMinh.some((n) => (e.loai === "nam" ? e.nam === n : e.loai === "con-giap" ? canChi(n).endsWith(e.chi) && (!e.can || canChi(n).startsWith(e.can)) : e.loai === "menh" && menh(n) === e.hanh));
    return namThat.filter((e) => !e.bo).sort((a, b) => a.i - b.i).map((e) => (laGoc(e) ? { ...e, goc: true } : e));
  });
}
// hien: [{ khi: cụm nguyên văn trong lời, chu, loai }] do người viết kịch bản đưa; cụm không còn trong lời (đã sửa) thì bỏ
const diemTheoCum = (cacLoi, hien) => cacLoi.map((loi, k) => { const tu = tach(loi).map(gon); return (hien?.[k] || []).map((h) => ({ i: timCum(tu, h.khi), dai: tach(h.khi).length, loai: h.loai, chu: String(h.chu || h.khi).trim() })).filter((e) => e.i >= 0 && e.chu).sort((a, b) => a.i - b.i); });
export function timDiem(app, cacLoi, { chuDe = "", hien } = {}) {
  if (app === "phong-thuy") return diemPhongThuy(cacLoi, chuDe);
  const d = diemTheoCum(cacLoi, hien);
  if (app === "dao-ly") return d.map((ds, k) => { if (ds.length) return ds.slice(0, 1); const v = cacLoi[k].split(/[.,;:!?…]+/).map((x) => x.trim()).filter((x) => { const n = tach(x).length; return n >= 5 && n <= 14; }).at(-1); return v ? [{ i: timCum(tach(cacLoi[k]).map(gon), v), dai: tach(v).length, chu: v[0].toUpperCase() + v.slice(1) }] : []; });
  let so = 0; return d.map((ds) => { let hang = 0; return ds.slice(0, 6).map((e) => (e.loai === "buoc" ? { ...e, so: ++so } : { ...e, loai: "nguyen-lieu", hang: hang++ % 4 })); });
}
// Nghe lại video để biết chữ nào nói ở giây nào thật (Muse có lúc nói lặp cả câu, đo 21/12 lệch hơn 1 giây). Kèm chỗ có mặt người để hiệu ứng tránh ra. Không nghe được thì chu = null, canh theo số tiếng.
export function ngheLoi(tep, giay = 90) {
  return new Promise((ok) => {
    const p = spawn("python", [path.join(GOC, "nghe-loi.py"), tep], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf8" } }); let ra = "";
    p.stdout.on("data", (d) => { ra += d; }); const hen = setTimeout(() => p.kill(), giay * 1000);
    p.on("error", () => { clearTimeout(hen); ok({ chu: null, mat: [] }); }); p.on("close", (m) => { clearTimeout(hen); try { ok(m === 0 ? JSON.parse(ra) : { chu: null, mat: [] }); } catch { ok({ chu: null, mat: [] }); } });
  });
}
const khongDau = (x) => gon(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
// Ghép dãy chữ trong lời với dãy chữ nghe được: moc[cảnh][chữ] = giây. Chữ nghe sai thì lấy giữa hai chữ đã khớp hai bên. Khớp dưới nửa thì bỏ.
export function mocTuNghe(cacLoi, nghe, nguong = .5) {
  if (!nghe?.length) return null;
  const loi = cacLoi.flatMap((l, n) => tach(l).map((x, i) => ({ n, i, x: khongDau(x) }))), b = [];
  nghe.forEach(([x, t], k) => { const c = tach(chuHoaNam(x.replace(/[.,!?]+$/, ""))), sau = nghe[k + 1]?.[1] ?? t + .3; c.forEach((y, j) => b.push({ x: khongDau(y), t: t + (sau - t) * j / c.length })); });
  const N = loi.length, M = b.length, S = Array.from({ length: N + 1 }, () => new Float32Array(M + 1)), giong = (a, c) => (a === c ? 2 : a && c && a[0] === c[0] && Math.abs(a.length - c.length) < 2 ? .4 : -1);
  for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) S[i][j] = Math.max(S[i + 1][j + 1] + giong(loi[i].x, b[j].x), S[i + 1][j] - .3, S[i][j + 1] - .05);
  let i = 0, j = 0, khop = 0; const moc = cacLoi.map((l) => Array(tach(l).length).fill(null));
  while (i < N && j < M) { const g = giong(loi[i].x, b[j].x); if (g > 0 && S[i][j] <= S[i + 1][j + 1] + g + 1e-4) { moc[loi[i].n][loi[i].i] = b[j].t; if (g === 2) khop++; i++; j++; } else if (S[i][j] <= S[i][j + 1] - .05 + 1e-4) j++; else i++; }
  if (khop < N * nguong) return null;
  for (const ds of moc) ds.forEach((v, k) => { if (v !== null) return; let a = k - 1, c = k + 1; while (c < ds.length && ds[c] === null) c++; if (a >= 0 && ds[a] !== null) ds[k] = c < ds.length ? ds[a] + (ds[c] - ds[a]) / (c - a) : ds[a] + .28; });
  return moc;
}
// Chữ thứ i nói ở giây nào: chia đều theo số tiếng trên phần có tiếng nói, bỏ qua các khoảng lặng. canh: [{ loi, lang: [[đầu, cuối]], cuoi, dau, batDau, dai }]
export function canhGio(app, diem, canh, dVideo, moc = null) {
  const ds = [];
  canh.forEach((k, n) => {
    const tieng = []; let a = 0; for (const [s, e] of [...k.lang, [k.cuoi, k.cuoi]]) { if (Math.min(s, k.cuoi) - a > .05) tieng.push([a, Math.min(s, k.cuoi)]); a = Math.max(a, e); if (a >= k.cuoi) break; }
    const V = tieng.reduce((x, [s, e]) => x + e - s, 0), N = tach(k.loi).length || 1;
    const giay = (i) => { let v = V * i / N; for (const [s, e] of tieng) { if (v <= e - s) return s + v; v -= e - s; } return k.cuoi; };
    const het = k.batDau + k.dai;
    for (const e of diem[n] || []) { const uoc = (i) => k.batDau + giay(i) - k.dau, that = (i) => moc?.[n]?.[i] ?? uoc(i), tu = that(e.i); ds.push({ ...e, tu: Math.max(.05, tu - .12), keo: Math.max(.2, that(e.i + e.dai) - tu), het }); }
  });
  ds.sort((a, b) => a.tu - b.tu);
  if (app === "phong-thuy") {
    if (!ds.length || ds[0].tu > 2.6) ds.unshift({ loai: "la-ban", chu: "", tu: .15, keo: 0 });
    // Hai chỗ đứng: trái và phải người nói. Bên nào trống thì vào bên đó, cả hai trống thì đổi bên so với lần trước.
    const ra = [], dang = { trai: null, phai: null }, kia = { trai: "phai", phai: "trai" }, coGoc = ds.some((e) => e.goc); let truoc = "trai";
    for (const e of ds) {
      if (e.loai === "tien") { e.den = e.tu + 2.6; ra.push(e); continue; }
      if (["trai", "phai"].some((b) => dang[b]?.chu && dang[b].chu === e.chu && e.tu - dang[b].tu < 4)) continue;
      const trong = (b) => !dang[b] || dang[b].den <= e.tu, vuaVao = (b) => dang[b] && e.tu < dang[b].tu + 1.05;
      let b = e.goc ? "trai" : coGoc && e.loai === "con-giap" ? "phai" : coGoc && ["hop", "ky", "hy"].includes(e.loai) ? "trai" : trong(kia[truoc]) ? kia[truoc] : trong(truoc) ? truoc : dang.trai.goc && !vuaVao("phai") ? "phai" : dang.trai.tu < dang.phai.tu ? "trai" : "phai";
      if (vuaVao(b) && !vuaVao(kia[b])) b = kia[b];
      if (vuaVao(b)) e.tu = dang[b].tu + 1.05;
      if (dang[b]) dang[b].den = Math.min(dang[b].den, e.tu);
      e.ben = b; e.den = e.tu + Math.max(3.2, e.keo + 1.6); dang[b] = e; truoc = b; ra.push(e);
    }
    return ra.filter((e) => e.tu < dVideo - .5).map((e) => ({ ...e, den: Math.min(e.den, dVideo - .05) }));
  }
  return ds.map((e, i) => { const sau = ds.slice(i + 1).find((x) => x.loai === "buoc"); const den = app === "dao-ly" ? Math.min(dVideo - .05, e.tu + Math.max(3, e.keo + 1.6)) : e.loai === "buoc" ? Math.min(e.het - .2, e.tu + 4.2, sau && e.het === sau.het ? sau.tu : 1e9) : Math.min(e.het - .2, dVideo); return { ...e, den }; }).filter((e) => e.den - e.tu > .6);
}
// Chỗ đặt từng hiệu ứng: khoảng trống giữa mép khung và mặt người, ngang tầm mặt. mat: [[giây, x, y, rộng, cao]] theo tỉ lệ khung
export function datCho(ds, mat, W, H) {
  const doc = H > W, giua = (v) => v.sort((a, b) => a - b)[v.length >> 1];
  return ds.map((e) => {
    if (!e.ben) return e;
    let m = (mat || []).filter(([t]) => t >= e.tu - .4 && t <= e.den + .2); if (!m.length) m = [[0, doc ? .29 : .4, doc ? .23 : .2, doc ? .36 : .2, doc ? .2 : .36]];
    const trai = Math.min(...m.map((q) => q[1])) * W, phai = Math.max(...m.map((q) => q[1] + q[3])) * W, y0 = giua(m.map((q) => q[2])) * H, cao = giua(m.map((q) => q[4])) * H;
    const rong = e.ben === "trai" ? trai : W - phai, lon = Math.min(W, H), R = Math.max(lon * .125, Math.min(lon * .145, rong * .46)), le = Math.max(R + lon * .02, Math.min(rong / 2, lon * .24));
    return { ...e, x: Math.round(e.ben === "trai" ? le : W - le), y: Math.round(Math.max(R * 1.3, Math.min(H * .62, y0 + cao * .42))), R: Math.round(R) };
  });
}
export async function veLenVideo({ app, diem, vao, ra, W, H, dai, fps = 24 }) {
  const { chromium } = await import("playwright-core");
  const b = await chromium.launch({ channel: process.env.MUSE_CHROME_CHANNEL || "chrome", headless: true });
  try {
    const p = await b.newPage(); await p.addScriptTag({ content: fs.readFileSync(path.join(GOC, "hieu-ung-ve.js"), "utf8") });
    await p.evaluate(([w, h]) => moCanvas(w, h), [W, H]);
    const trong = Buffer.from(await p.evaluate(() => veKhung("phong-thuy", [], 0)), "base64");
    const f = spawn("ffmpeg", ["-v", "error", "-y", "-i", vao, "-f", "image2pipe", "-c:v", "png", "-framerate", String(fps), "-i", "pipe:0", "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto:eof_action=pass,format=yuv420p[v]", "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-crf", "19", "-preset", "veryfast", "-c:a", "copy", "-movflags", "+faststart", ra], { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
    let e = ""; f.stderr.on("data", (d) => { e += d; }); f.stdin.on("error", () => {});
    const xong = new Promise((ok, loi) => { f.on("error", loi); f.on("close", (m) => (m === 0 ? ok() : loi(new Error(`Vẽ hiệu ứng lỗi: ${e.trim().slice(-300)}`)))); }); xong.catch(() => {});
    for (let i = 0; i < Math.ceil(dai * fps) && f.exitCode === null; i++) {
      const t = i / fps, co = diem.filter((x) => t >= x.tu && t < x.den);
      const anh = co.length ? Buffer.from(await p.evaluate(([a, d, t]) => veKhung(a, d, t), [app, co, t]), "base64") : trong;
      if (!f.stdin.write(anh)) await Promise.race([new Promise((r) => f.stdin.once("drain", r)), xong.catch(() => {})]);
    }
    f.stdin.end(); await xong;
  } finally { await b.close().catch(() => {}); }
}
