// App "MV Ca Nhạc": file nhạc + ảnh người → MV. Theo clip mẫu anh Hải gửi 21/12: một người một bộ đồ, nhiều bối cảnh theo lời hát, cắt 2–3 giây theo nhịp, màu phim chung.
// 1. nghe nhạc (nhịp, chữ hát ở giây nào)  2. chia bài thành đoạn ~10 giây, mỗi đoạn một clip Muse  3. Muse nghĩ bối cảnh  4. Muse quay, người tự hát đúng câu đó
// 5. nghe lại clip, co giãn từng khúc cho miệng rơi đúng chữ trong nhạc gốc, cắt góc theo nhịp, lồng nhạc gốc.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mocTuNghe, ngheLoi } from "./hieu-ung.mjs";
const GOC = path.dirname(fileURLToPath(import.meta.url)), FPS = 24;
export const CLIP = 10, DAI_NHAT = 11.2, MV_TOI_DA = 240, CHU_HAT = 45;
export const MAU = { am: "ấm, tối, ánh đèn vàng đỏ, có chiều sâu", lanh: "lạnh, xanh đêm, đèn neon dịu", sang: "trong, sáng, mềm, màu nhạt", "hoai-co": "hoài cổ như phim nhựa cũ, màu hơi phai" };
const LOC_MAU = {
  am: "eq=contrast=1.05:saturation=1.06:gamma=0.97,colorbalance=rs=0.04:bs=-0.05:rm=0.03:bm=-0.04:rh=0.02:bh=-0.03", lanh: "eq=contrast=1.06:saturation=0.94:gamma=0.97,colorbalance=rs=-0.04:bs=0.06:rm=-0.02:bm=0.03",
  sang: "eq=contrast=0.98:saturation=1.03:gamma=1.06", "hoai-co": "curves=master='0/0.05 0.5/0.5 1/0.95',eq=saturation=0.84:contrast=1.03,colorbalance=rs=0.04:gs=0.01:bs=-0.03:rh=0.03:bh=-0.05",
};
const lam = (x) => Math.round(x * 1000) / 1000, khung = (x) => Math.round(x * FPS) / FPS, tachTu = (x) => String(x).split(/\s+/).filter(Boolean);

function chayPy(doiSo, giay) {
  return new Promise((ok, loi) => {
    const p = spawn("python", [path.join(GOC, "nghe-nhac.py"), ...doiSo], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf8" } }); let ra = "", e = "";
    p.stdout.on("data", (d) => { ra += d; }); p.stderr.on("data", (d) => { e += d; }); const hen = setTimeout(() => p.kill(), giay * 1000);
    p.on("error", loi); p.on("close", (m) => { clearTimeout(hen); try { if (m !== 0) throw 0; ok(JSON.parse(ra)); } catch { loi(new Error(e.trim().split("\n").at(-1).slice(0, 200) || "Không nghe được file nhạc")); } });
  });
}

// Lời dán từ Suno có [Verse], [Chorus]… ⇒ bỏ. Mỗi dòng một câu hát.
export const dongLoi = (x) => String(x || "").split(/\r?\n/).map((d) => d.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);

const tron = (x) => String(x).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");
const giong = (a, b) => { if (!a || !b) return -.4; if (a === b) return 2; const c = [...a].filter((x) => b.includes(x)).length * 2 / (a.length + b.length); return c >= .7 ? .7 : -.4; };
// Khúc lời khớp nhất với khúc nghe được [tu, toi): điệp khúc hát lại thì lời dán một lần vẫn khớp được nhiều chỗ
function khucKhop(L, N, tu, toi) {
  const n = L.length, m = toi - tu, S = Array.from({ length: n + 1 }, () => new Float32Array(m + 1)), V = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); let tot = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const c = S[i - 1][j - 1] + giong(L[i - 1], N[tu + j - 1]), l = S[i - 1][j] - .8, t = S[i][j - 1] - .8, v = Math.max(0, c, l, t); S[i][j] = v; V[i][j] = v === 0 ? 0 : v === c ? 1 : v === l ? 2 : 3; if (v > tot) { tot = v; bi = i; bj = j; }
  }
  const cap = []; let i = bi, j = bj; while (V[i][j]) { const v = V[i][j]; if (v === 1) cap.push([i - 1, tu + j - 1]); if (v !== 3) i--; if (v !== 2) j--; }
  return { diem: tot, cap: cap.reverse() };
}
// Chữ hát ở giây nào, tính từ đầu bài: [[chữ, giây, là chữ đầu câu]…]. Có lời dán thì chữ theo lời dán, giây theo máy nghe
export function chuHat(nghe, loiBai) {
  const chu = nghe.chu || [], dau = new Set((nghe.dong || []).map((d) => d[0])), tho = (a, b) => chu.slice(a, b).map(([x, t]) => [x, t, dau.has(t)]);
  const W = dongLoi(loiBai).flatMap((d) => tachTu(d).map((x, i) => [x, i === 0])); if (!W.length) return tho(0, chu.length);
  const L = W.map((x) => tron(x[0])), N = chu.map((x) => tron(x[0]));
  const lam1 = (a, b) => {
    if (b - a < 2) return []; const { diem, cap } = khucKhop(L, N, a, b); const dung = cap.filter(([i, j]) => L[i] === N[j]).length, rong = cap.length ? Math.max(cap.at(-1)[0] - cap[0][0], cap.at(-1)[1] - cap[0][1]) + 1 : 1;
    if (diem < 3.5 || dung < rong * .5) return b - a >= 5 ? tho(a, b) : [];
    while (cap[0][1] > a && cap[0][0] > 0 && !W[cap[0][0]][1]) cap.unshift([cap[0][0] - 1, cap[0][1] - 1]);
    while (cap.at(-1)[1] < b - 1 && cap.at(-1)[0] < L.length - 1 && !W[cap.at(-1)[0] + 1][1]) cap.push([cap.at(-1)[0] + 1, cap.at(-1)[1] + 1]);
    const moc = new Map(cap), ra = []; let k0 = cap[0];
    for (let i = cap[0][0]; i <= cap.at(-1)[0]; i++) { if (moc.has(i)) { k0 = [i, moc.get(i)]; ra.push([W[i][0], chu[k0[1]][1], W[i][1] || i === cap[0][0]]); continue; } const k1 = cap.find((x) => x[0] > i), t0 = chu[k0[1]][1], t1 = chu[k1[1]][1]; ra.push([W[i][0], lam(t0 + (t1 - t0) * (i - k0[0]) / (k1[0] - k0[0])), W[i][1]]); }
    return [...lam1(a, cap[0][1]), ...ra, ...lam1(cap.at(-1)[1] + 1, b)];
  };
  return lam1(0, chu.length);
}

// Chia T giây thành ít đoạn nhất, mỗi đoạn vừa một clip. Tránh cắt giữa chữ và giữa câu, ưu tiên cắt đúng nhịp.
export function chiaDoan(T, tu, nhip) {
  const n = Math.max(1, Math.ceil(T / 10.2 - .02)), y = T / n; if (n === 1) return [[0, T]];
  const dau = tu.filter((x) => x[2]).map((x) => x[1]), ung = [...new Set([...dau.map((t) => khung(t - .12)), ...nhip.map(khung), ...tu.map((x) => khung(x[1] - .06)), ...Array.from({ length: Math.floor(T) }, (_, i) => i)])].filter((t) => t > 2 && t < T - 2).sort((a, b) => a - b);
  const phat = ung.map((t) => { let k = -1; while (k + 1 < tu.length && tu[k + 1][1] < t - .08) k++; const sau = tu[k + 1]; if (k < 0 || !sau || sau[2]) return Math.min(...nhip.map((x) => Math.abs(x - t)), 1) * 2 + (k >= 0 && t - tu[k][1] < .3 ? 8 : 0); return t - tu[k][1] > 1.6 ? 3 : sau[1] - t < .2 ? 12 : 40; });
  const diem = [0, ...ung, T], P = [0, ...phat, 0], M = diem.length; let hang = new Map([[0, { c: 0, d: [0] }]]);
  for (let k = 0; k < n; k++) {
    const moi = new Map();
    for (const [i, h] of hang) for (let j = i + 1; j < M; j++) { const L = diem[j] - diem[i]; if (L > DAI_NHAT) break; if (L < 4 || (k === n - 1) !== (j === M - 1)) continue; const c = h.c + (L - y) ** 2 * 1.2 + P[j]; if (!(moi.get(j)?.c <= c)) moi.set(j, { c, d: [...h.d, diem[j]] }); }
    hang = moi;
  }
  const d = hang.get(M - 1)?.d || Array.from({ length: n + 1 }, (_, i) => khung(y * i));
  return d.slice(1).map((b, i) => [lam(d[i]), lam(b)]);
}

export async function ngheNhac({ tep, tu0, dai, loiBai }) {
  const x = await chayPy(["nhac", tep, String(dai ? tu0 + dai + 6 : tu0 + MV_TOI_DA), String(Math.max(0, tu0 - 6))], 420);
  if (x.dai < 8) throw new Error("File nhạc ngắn quá, cần ít nhất 8 giây");
  tu0 = Math.max(0, Math.min(tu0, x.dai - 8)); const T = khung(Math.min(dai || MV_TOI_DA, x.dai - tu0));
  const tu = chuHat(x, loiBai).map(([c, t, d]) => [c, lam(t - tu0), d]).filter((c) => c[1] >= 0 && c[1] < T - .1), nhip = x.nhip.map((t) => lam(t - tu0)).filter((t) => t > 0 && t < T);
  const doan = chiaDoan(T, tu, nhip), s = [...x.to].sort((a, b) => a - b)[Math.floor(x.to.length * .4)] || 0;
  const loi = doan.map(([a, b]) => tu.filter((c) => c[1] >= a - .08 && c[1] < b - .08).map((c, i) => (i && c[2] ? "\n" : i ? " " : "") + c[0]).join(""));
  return { tu0: lam(tu0), T, bpm: x.bpm, nhip, tu, doan, loi: loi.map((l) => (tachTu(l).length < 2 ? "" : l)), manh: doan.map(([a, b]) => { const d = x.to.slice(Math.floor((tu0 + a) * 2), Math.ceil((tu0 + b) * 2)); return (giua(d) ?? 0) >= s; }) };
}

// ─── Lệnh cho Muse ───────────────────────────────────────────────────────────
const phut = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const soPhu = (kieu, n) => (kieu === "khong" ? 0 : kieu === "nhieu" ? n : Math.ceil(n / 2));
const cuaPhu = (r, j) => { const n = r.mv.doan.length, m = r.mv.phu; return r.mv.loi.filter((l, i) => l && Math.min(m - 1, Math.floor(i * m / n)) === j).join(" / ").replace(/\n/g, " / "); };
export function loiDanMv(r) {
  const n = r.mv.doan.length, m = r.mv.phu || 0, k = Math.max(1, Math.min(8, n <= 2 ? n : Math.round(n * .7) + 1)), anh = [...(r.anhDo || []).map(() => "quần áo muốn mặc"), ...(r.anhCanh || []).map(() => "khung cảnh mong muốn")];
  return `Chỉ trả lời bằng chữ: KHÔNG tạo video, KHÔNG tạo ảnh, KHÔNG tạo tệp, không hỏi lại. Viết ngay trong tin trả lời này.
Bạn là đạo diễn hình ảnh. Bài hát tên "${r.ten}", nhịp khoảng ${Math.round(r.mv.bpm) || 90}. Hãy nghĩ hình ảnh kể đúng câu chuyện và cảm xúc của lời hát, một nhân vật chính là người trong ảnh.
${anh.length ? `Có ${anh.length + 1} ảnh đính kèm: ${anh.map((x, i) => `ảnh ${i + 1} là ${x}`).join(", ")}, ảnh ${anh.length + 1} (cuối cùng) là nhân vật.` : "Ảnh đính kèm là nhân vật."} Nhìn kỹ rồi tả đúng cái thấy, không đoán, bỏ qua đồ vật đang cầm.
Bài hát chia thành ${n} đoạn:
${r.mv.doan.map(([a, b], i) => `Đoạn ${i + 1} (${phut(a)}–${phut(b)}, ${r.mv.manh[i] ? "nhạc mạnh" : "nhạc nhẹ"}): ${r.mv.loi[i] ? `"${r.mv.loi[i].replace(/\n/g, " / ")}"` : "chỉ có nhạc, không hát"}`).join("\n")}
Lời có thể bị máy nghe sai vài chữ, hãy hiểu theo ý cả bài.
Nghĩ ${k} BỐI CẢNH khác hẳn nhau nhưng cùng một thế giới: cùng mùa, cùng thời điểm trong ngày hoặc hợp lý, cùng tông màu. Bối cảnh lấy từ lời hát: lời nhắc mùa, nơi chốn, đồ vật, kỷ niệm nào thì hình có cái đó. Điệp khúc nên là bối cảnh hoành tráng nhất (sân khấu có micro đứng, mái nhà ban đêm, cánh đồng, con phố đầy đèn…). ${r.khungCanh ? `Ý của người làm, BẮT BUỘC theo: ${r.khungCanh}.` : ""}${r.mau && MAU[r.mau] ? ` Màu phim: ${MAU[r.mau]}.` : ""}
Trả về DUY NHẤT một JSON đúng cú pháp, đặt trong khối mã, dạng:
{"nguoi": "nam hay nữ, kiểu tóc, màu tóc, trang điểm, 10–20 chữ", "doMac": "${r.anhDo?.length ? "từng món trong ảnh quần áo muốn mặc" : "từng món nhân vật đang mặc"}: loại, màu, chi tiết, phụ kiện, 15–35 chữ", "mau": "một trong: am, lanh, sang, hoai-co", "yTuong": "câu chuyện cả bài, 15–30 chữ", "noi": ["bối cảnh 1: ở đâu, phía sau có gì, đồ vật, ánh sáng từ đâu, 25–40 chữ", …đủ ${k}], "nhip": "một trong: hien-dai (bài về công nghệ, tương lai, thành phố), manh (bài sôi động), nhe (bài buồn, tình cảm)", "canh": [{"noi": số thứ tự bối cảnh, "ta": "nhân vật làm gì, cảm xúc gì, ai ở quanh, máy quay đi thế nào, 20–40 chữ"}, …đủ ${n} đoạn theo thứ tự]${m ? `, "phu": [["góc 1", "góc 2", "góc 3", "góc 4", "góc 5"], …đủ ${m} nhóm, mỗi nhóm đúng 5 góc]` : ""}}
Đoạn có hát: nhân vật hát, thấy rõ mặt và miệng, không che miệng, không uống nước, không quay lưng. Đoạn chỉ có nhạc: nhân vật diễn, KHÔNG hát, không nói.
Hai đoạn liền nhau nên khác bối cảnh hoặc khác hẳn góc máy. Bối cảnh được quay lại sau. Đoạn 1 mở đầu phải đẹp và thấy rõ mặt nhân vật. "ta" KHÔNG nhắc quần áo, kiểu tóc, không nhắc chữ trên màn hình, có thể có người khác đứng quanh, nhảy hoặc hưởng ứng phía sau nhân vật. Ít nhất nửa số đoạn phải có thêm người.${m ? `
"phu" là cảnh phụ chen giữa các đoạn hát để MV có chuyện, có nhiều người, không phải chỉ một người đứng hát. Mỗi góc 12–22 chữ, dài 2 giây, tả một hình khác hẳn nhau: ai, ở đâu, đang làm gì, máy quay thế nào. Nhiều nhân vật đủ tuổi, nghề, nam nữ người Việt; nhiều nơi. Hình phải hợp lời: ${Array.from({ length: m }, (_, j) => `nhóm ${j + 1} đi với lời "${cuaPhu(r, j) || "đoạn chỉ có nhạc"}"`).join("; ")}. Bài về công nghệ hay AI thì hình hiện đại, hoành tráng: robot, tay người chạm tay robot, màn hình ánh sáng nổi trong không khí, phòng điều khiển, máy chủ, xe tự lái, drone, nhà máy thông minh, nông dân dùng máy bay không người lái, thầy cô và học trò với kính thực tế ảo, thành phố tương lai nhìn từ trên cao. Bài tình cảm thì là kỷ niệm, hai người, gia đình, đồ vật, thiên nhiên. Máy quay luôn động: bay xuyên qua, lao tới, lia nhanh, vòng quanh, flycam. KHÔNG ai hát hay nói trong cảnh phụ.` : ""} Chỉ in ra JSON.`.replace(/\n{2,}/g, "\n");
}
const gon = (x, d) => String(x || "").replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, d);
export function docMv(r, j) {
  const n = r.mv.doan.length, noi = (j.noi || []).map((x) => gon(typeof x === "object" ? Object.values(x).join(", ") : x, 320).replace(/^bối cảnh \d+\s*:\s*/i, "")).filter(Boolean), canh = (j.canh || []).slice(0, n);
  const so = canh.map((c) => Number(c?.noi) - 1); if (!noi.length || canh.length !== n || canh.some((c, i) => !c?.ta || !noi[so[i]])) throw new Error("Muse trả sai khuôn");
  r.mv.noi = so; r.mv.yTuong = gon(j.yTuong, 200); r.mv.mau = r.mau || (MAU[j.mau] ? j.mau : "am");
  const phu = (j.phu || []).slice(0, r.mv.phu || 0).map((g) => (Array.isArray(g) ? g : g?.canh || g?.goc || []).map((x) => gon(typeof x === "object" ? Object.values(x).join(", ") : x, 170).replace(/^(góc|\d+)[ .:\d]*/i, "")).filter(Boolean).slice(0, 6));
  if (phu.length !== (r.mv.phu || 0) || phu.some((g) => g.length < 3)) throw new Error("Muse trả thiếu cảnh phụ");
  r.mv.nhipHinh = ["hien-dai", "manh", "nhe"].includes(j.nhip) ? j.nhip : "manh";
  return [{ ten: "MV", loi: [...r.mv.loi, ...phu.map(() => "")], canh: [...canh.map((c, i) => `${noi[so[i]]}. ${gon(c.ta, 400)}.`), ...phu.map((g) => g.map((x, k) => `${k + 1}. ${x}`).join("\n"))] }];
}
export function mvMacDinh(r) {
  r.mv.noi = r.mv.doan.map((_, i) => i % 3); r.mv.mau = r.mau || "am";
  const noi = r.khungCanh ? [r.khungCanh, r.khungCanh, r.khungCanh] : ["Căn phòng ấm có cửa sổ lớn, đèn vàng treo thấp, rèm mỏng bay nhẹ", "Sân khấu nhỏ rèm nhung đỏ, micro đứng kiểu cổ, một luồng đèn rọi từ trên xuống", "Con phố ban đêm sau mưa, mặt đường phản chiếu đèn cửa hiệu"];
  r.mv.nhipHinh = "manh"; const phu = Array.from({ length: r.mv.phu || 0 }, (_, j) => (j % 2 ? ["Nhóm bạn trẻ chạy cười trên phố đêm, máy quay chạy theo", "Đám đông giơ tay theo nhạc, đèn quét qua", "Bàn tay nhiều người chồng lên nhau, cận cảnh", "Flycam bay qua thành phố rực đèn", "Đội nhảy xoay người đồng loạt, máy quay vòng quanh"] : ["Flycam lao xuống thành phố lúc bình minh", "Người mẹ và con nhỏ cười bên cửa sổ, máy quay tiến nhanh", "Nhóm bạn bốn người đi về phía ống kính, chậm và dứt khoát", "Đôi mắt mở ra, cận cảnh, ánh đèn quét ngang", "Đoàn người đi trên cầu, máy quay bay vòng"]).map((x, k) => `${k + 1}. ${x}`).join("\n"));
  return [{ ten: "MV", loi: [...r.mv.loi, ...phu.map(() => "")], canh: r.mv.doan.map((_, i) => `${noi[i % 3]}. ${r.mv.loi[i] ? "Nhân vật hát nhìn vào ống kính, tay đưa nhẹ theo nhạc, máy quay tiến chậm" : "Nhân vật nhìn xa rồi quay lại ống kính, máy quay lướt ngang chậm"}.`).concat(phu) }];
}
const moTaPhu = (r, canh, theo) => [
  `Ảnh đính kèm thứ nhất là nhân vật chính.${theo ? " Ảnh thứ 2 là KHUNG HÌNH CẮT TỪ PHIM NÀY: lấy đúng khuôn mặt, tóc, quần áo của nhân vật chính và chất màu; KHÔNG lấy nơi quay." : ""}`,
  "Dựng nhanh kiểu trailer phim: MỘT clip 10 giây duy nhất gồm các góc quay khác hẳn nhau nối bằng cắt thẳng, mỗi góc khoảng 2 giây, theo đúng thứ tự:",
  String(canh).replace(/"/g, ""),
  `- Nhân vật chính chỉ xuất hiện ở góc nào hợp lý, tối đa 2 góc${r.doMac ? `, mặc đúng: ${r.doMac}` : ""}. Các góc khác là những người khác, người Việt, mỗi người một gương mặt, tuổi, nghề khác nhau.`,
  `- Hình: điện ảnh, chi tiết, thật như phim chiếu rạp, màu phim ${MAU[r.mv.mau] || MAU.am}; góc nào cũng có chuyển động rõ của người và của máy quay, có tiền cảnh lướt qua ống kính.`,
  "- Không ai hát, không ai nói, miệng không cử động như đang nói. Không cần âm thanh.",
  "Hình phủ kín khung. KHÔNG có chữ, phụ đề, biểu tượng hay logo trên hình; màn hình trong cảnh chỉ có hình khối và ánh sáng, không có chữ đọc được.",
].join("\n");
// theo: null | "khac" (có khung hình cảnh trước, khác nơi) | "cung" (cùng nơi)
export function moTaMv(r, i, canh, loi, theo = null) {
  if (i >= r.mv.doan.length) return moTaPhu(r, canh, theo);
  const v = theo ? ["khung"] : [...(r.anhDo || []).map(() => "do"), ...(r.anhCanh || []).map(() => "canh")], hat = tachTu(loi).length > 1, [a, b] = r.mv.doan[i], D = b - a;
  const ds = r.mv.tu.filter((c) => c[1] >= a - .08 && c[1] < b - .08), vao = ds.length ? Math.max(0, ds[0][1] - a) : 0, het = ds.length ? Math.min(D, ds.at(-1)[1] - a + .5) : D;
  const ANH = { do: "là QUẦN ÁO cần mặc: mặc đúng bộ này, chỉ lấy bộ đồ, không lấy người hay phông nền", canh: "là khung cảnh gợi ý về không khí và màu", khung: theo === "cung" ? "là KHUNG HÌNH CẮT TỪ CẢNH TRƯỚC, cùng một nơi: giữ GIỐNG HỆT khuôn mặt, tóc, quần áo, phụ kiện, nơi quay, đồ vật, ánh sáng, màu hình; chỉ đổi góc máy và động tác" : "là KHUNG HÌNH CẮT TỪ CẢNH TRƯỚC: chỉ lấy đúng khuôn mặt, tóc, quần áo, phụ kiện và chất màu hình; KHÔNG lấy nơi quay, nơi quay của clip này là nơi khác tả bên dưới" };
  return [
    `Ảnh đính kèm thứ nhất là nhân vật: giữ đúng khuôn mặt, kiểu tóc.${v.map((x, k) => ` Ảnh thứ ${k + 2} ${ANH[x]}.`).join("")}`,
    `Cảnh quay điện ảnh, một clip 10 giây duy nhất, không ghép thêm clip khác: ${canh}`,
    `- Nhân vật chính, người duy nhất hát: đúng người trong ảnh thứ nhất${r.nguoi ? `: ${r.nguoi}` : ""}. Chữ tả khác ảnh thì theo ảnh.`,
    `- Quần áo: ${theo ? "mặc ĐÚNG bộ đồ trong khung hình cắt từ cảnh trước" : v.includes("do") ? "mặc ĐÚNG bộ đồ trong ảnh quần áo" : "mặc ĐÚNG bộ đồ trong ảnh thứ nhất"}${r.doMac ? `: ${r.doMac}` : ""}. Không đổi kiểu, không đổi màu.`,
    `- Hình: màu phim ${MAU[r.mv.mau] || MAU.am}; phông sau mờ đẹp, da thật, ánh sáng có hướng, chuyển động mượt như quay phim thật. Trong clip đổi góc máy 2 lần bằng cắt thẳng, khoảng giây thứ 3 và giây thứ 6, từ trung cảnh sang cận mặt rồi góc nghiêng, vẫn đúng một nơi, một người, một động tác liền mạch.`,
    hat ? `Nhân vật ĐANG HÁT thành tiếng, miệng mở rõ và cử động khớp từng chữ, mặt luôn thấy rõ, không vật gì che miệng, cảm xúc theo lời, mắt có lúc nhìn ống kính có lúc nhìn xa.
Hát đúng nguyên văn, đúng MỘT lần, không thêm bớt:\n"${loi.replace(/[,.;]?\s*\n\s*/g, ", ")}"
Bắt đầu hát ở khoảng giây ${vao.toFixed(1)}, hát kéo chữ theo nhạc và hết lời ở khoảng giây ${Math.max(vao + 1, Math.min(9.6, het)).toFixed(1)}. Trước và sau lời thì ngậm miệng, diễn theo nhạc.
Âm thanh chỉ có giọng hát mộc này, rõ chữ, KHÔNG nhạc nền, không nhạc cụ, không giọng người khác.`
      : "Đoạn này chỉ có nhạc: nhân vật diễn bằng ánh mắt, dáng người và động tác, KHÔNG hát, KHÔNG nói, miệng khép tự nhiên. Không cần âm thanh.",
    "Hình phủ kín khung. KHÔNG có chữ, phụ đề, biểu tượng hay logo trên hình.",
  ].join("\n");
}

// ─── Dựng ────────────────────────────────────────────────────────────────────
// Mốc co giãn [[giây trong clip, giây trong đoạn]…] để chữ hát trong clip rơi đúng chữ trong nhạc. Không khớp được thì chạy đều.
export function mocCoGian(mocClip, mocNhac, dClip, D) {
  const tho = (mocClip || []).map((c, k) => [c, mocNhac?.[k]]).filter(([c, o]) => c != null && o != null && o >= 0 && o <= D), L = (x) => x[1] - x[0], cung = (x, y) => y && Math.abs(L(x) - L(y)) < .35;
  const dung = tho.length < 3 ? tho : tho.filter((x, k) => cung(x, tho[k - 1]) || cung(x, tho[k + 1])), giu = [];      // chữ lệch khác cả hai chữ kề bên là nghe nhầm; cả câu cùng lệch thì là thật (bài nghỉ lâu giữa hai câu)
  for (const [c, o] of dung) { const t = giu.at(-1); if (t) { if (o - t[1] < .55 || c - t[0] < .2) continue; const v = (c - t[0]) / (o - t[1]); if (v < .38 || v > 2.2) continue; } giu.push([c, o]); }
  if (giu.length < 2) return [[0, 0], [Math.min(dClip, D), D]];
  const [c1, o1] = giu[0], [c2, o2] = giu.at(-1), ra = [];
  if (o1 > .04) ra.push([Math.max(0, c1 - o1), 0]); ra.push(...giu);
  if (D - o2 > .04) ra.push([Math.min(dClip, c2 + (D - o2)), D]);
  return ra.filter((x, i) => !i || x[0] - ra[i - 1][0] > .02).map((x) => x.map(lam));
}
// Chỗ cắt trong một đoạn: đúng nhịp, nhạc mạnh cắt dày hơn. Trả [[từ, tới]…] tính từ đầu đoạn
export function chiaGoc(a, b, nhip, manh) {
  const L = manh ? 2.4 : 3.2, ra = []; let t = a;
  while (b - t > L * 1.5) { const v = nhip.filter((x) => x > t + 1.3 && x < b - 1.2).sort((p, q) => Math.abs(p - t - L) - Math.abs(q - t - L))[0] ?? t + L; ra.push([lam(khung(t - a)), lam(khung(v - a))]); t = v; }
  ra.push([lam(khung(t - a)), lam(b - a)]); return ra;
}
const nguoc = (moc, o) => { let i = 1; while (i < moc.length - 1 && moc[i][1] < o) i++; const [c0, o0] = moc[i - 1], [c1, o1] = moc[i]; return c0 + (o - o0) * (c1 - c0) / (o1 - o0 || 1); };
const bieuThuc = (moc) => { let x = `${moc.at(-1)[1]}`; for (let i = moc.length - 1; i > 0; i--) { const [c0, o0] = moc[i - 1], [c1, o1] = moc[i]; x = `if(lt(T,${c1}),${o0}+(T-${c0})*${((o1 - o0) / (c1 - c0 || 1)).toFixed(5)},${x})`; } return x; };
const giua = (ds) => [...ds].sort((a, b) => a - b)[Math.floor(ds.length / 2)];

// Chọn góc hát nào nhường chỗ cho cảnh phụ, và kiểu chuyển cảnh ở từng chỗ cắt. Đơn vị: khung hình.
const CHUYEN = { "hien-dai": ["nhieu", "lia", "phong", "chop", "lia-doc", "nhieu", "xoay", "phong"], manh: ["lia", "phong", "chop", "lia-doc", "xoay", "phong"], nhe: ["chop", "cat", "chop", "cat"] };
export function chenPhu(gocs, kho, nhip, nhipHinh, tong) {
  const chen = [], n = gocs.length, m = kho.length, hang = kho.map((k) => [...k]), lay = (i) => { const j = Math.min(m - 1, Math.floor(i * m / n)); return (hang[j]?.length ? hang[j] : hang.reduce((x, y) => (y.length > x.length ? y : x), [])).shift(); };
  let truocPhu = false;
  if (m) gocs.forEach((ds, i) => ds.forEach((g, k) => {
    if (truocPhu || (i === 0 && k === 0) || g.q >= tong || (k % 2 === 0 && ds.length > 1)) { truocPhu = false; return; }
    const L = (g.q - g.p) / FPS, giu = nhip.map((t) => Math.round(t * FPS)).filter((f) => f > g.p + .8 * FPS && f < g.q - .8 * FPS).sort((x, y) => Math.abs(x - (g.p + g.q) / 2) - Math.abs(y - (g.p + g.q) / 2))[0], manh = L > 2 && giu ? [[g.p, giu], [giu, g.q]] : [[g.p, g.q]];
    for (const [p, q] of manh) { const x = lay(i); if (!x) break; const d = (q - p) / FPS; chen.push([p, q, x.tep, lam(x.tu + Math.max(0, x.dai - d) / 2), lam(Math.min(1, Math.max(.5, x.dai / d)))]); truocPhu = true; }
  }));
  // Cảnh kết: góc cuối của nhóm cảnh phụ cuối (thường là cảnh đông người nhất) nếu còn dư và góc hát cuối đủ dài
  const cuoi = gocs.at(-1)?.at(-1), dc = m ? hang[m - 1].at(-1) : null;
  if (dc && cuoi && tong - cuoi.p > 2.8 * FPS && !(chen.length && chen.at(-1)[1] > cuoi.p)) { const can = tong - Math.round(Math.min(2.4, dc.dai + .3) * FPS), p = nhip.map((t) => Math.round(t * FPS)).filter((f) => Math.abs(f - can) < 10).sort((x, y) => Math.abs(x - can) - Math.abs(y - can))[0] ?? can, d = (tong - p) / FPS; chen.push([p, tong, dc.tep, lam(dc.tu), lam(Math.min(1, dc.dai / d))]); }
  const moc = new Map(), kieu = CHUYEN[nhipHinh] || CHUYEN.manh; let c = 0; const dat = (f, nang) => { if (f > 6 && f < tong - 6 && !moc.has(f)) moc.set(f, nang); };
  gocs.slice(1).forEach((ds) => dat(ds[0].p, true)); chen.forEach(([p, q], k) => { dat(p, !(k && chen[k - 1][1] === p) || k % 2 === 0); dat(q, chen[k + 1]?.[0] !== q); });
  const cat = [...moc].sort((x, y) => x[0] - y[0]).filter((x, k, a) => !k || x[0] - a[k - 1][0] > 9).map(([f, nang]) => [f, nang ? kieu[c++ % kieu.length] : "cat", c % 2 ? 1 : -1]);
  return { chen, cat };
}

export async function dungMv({ r, noi, thuMuc, clip, phu = [], nhac, ra, chay, doDai, tienDo = () => {} }) {
  const [W, H] = r.khung === "16:9" ? [1920, 1080] : [1080, 1920], { doan, nhip, tu, T, tu0, manh } = r.mv, n = doan.length, tam = path.join(thuMuc, "dung"), Z = [1, 1.3, 1.12, 1.45, 1, 1.22]; let dem = 0;
  fs.rmSync(tam, { recursive: true, force: true }); fs.mkdirSync(tam, { recursive: true }); const khop = [], mocs = [], gocs = [], ngheClip = (i) => Promise.all([ngheLoi(clip[i], 180).then((x) => (x.chu ? x : ngheLoi(clip[i], 180))), chayPy(["cat", clip[i]], 120).catch(() => ({ cat: [] }))]), nghe = [ngheClip(0)];
  for (let i = 0; i < n; i++) {
    tienDo(i); const [a, b] = doan[i], D = b - a, dClip = await doDai(clip[i]), hat = tachTu(noi[i]).length > 1;
    const [xem, c] = await nghe[i]; if (i + 1 < n) nghe[i + 1] = ngheClip(i + 1);      // vừa dựng clip này vừa nghe clip sau
    let moc = null;
    if (hat) {
      const trong = tu.filter((x) => x[1] >= a - .08 && x[1] < b - .08).map((x) => [x[0], x[1] - a]), so = tachTu(noi[i]).length, dau = trong[0]?.[1] ?? .3, cuoi = trong.at(-1)?.[1] ?? D - .6;
      const mNhac = (trong.length && mocTuNghe([noi[i]], trong)?.[0]) || Array.from({ length: so }, (_, k) => dau + (cuoi - dau) * k / Math.max(1, so - 1)), mClip = mocTuNghe([noi[i]], xem.chu, .4)?.[0];
      khop.push(!!mClip); moc = mocCoGian(mClip, mNhac, dClip, D);
    } else { khop.push(null); moc = [[0, 0], [Math.min(dClip, D), D]]; }
    const nhay = c.cat.filter((t) => t < .4).at(-1); if (nhay && moc[0][0] < nhay && moc[1][0] > nhay + .2) moc[0][0] = lam(nhay);      // Muse có lúc nháy ảnh tham chiếu ở khung đầu
    mocs.push(moc);
    // Góc máy: cắt theo nhịp; chỗ Muse đã tự đổi góc thì khỏi phóng thêm, dời điểm cắt về đúng đó
    const catO = c.cat.map((t) => { let k = 1; while (k < moc.length - 1 && moc[k][0] < t) k++; const [c0, o0] = moc[k - 1], [c1, o1] = moc[k]; return khung(o0 + (t - c0) * (o1 - o0) / (c1 - c0 || 1)); }).filter((t) => t > .5 && t < D - .5);
    const diem = [0, ...catO, D].flatMap((t, k, m) => (k ? chiaGoc(a + m[k - 1], a + t, nhip, manh[i]).map((g) => [g[0] + m[k - 1], g[1] + m[k - 1]]) : []));
    const goc = diem.map(([p, q]) => {
      const t0 = nguoc(moc, p), t1 = nguoc(moc, q), m = xem.mat.filter((x) => x[0] >= t0 - .4 && x[0] <= t1 + .4), cao = m.length ? giua(m.map((x) => x[4])) : 0, moi = catO.some((t) => Math.abs(t - p) < .06) || p === 0;
      const z = Math.max(1, Math.min(moi && catO.length ? 1 : Z[dem % Z.length], m.length ? .58 / (cao || .3) : 1.15)); dem++;
      const w = 1 / z, x = m.length ? giua(m.map((k) => k[1] + k[3] / 2)) : .5, y = m.length ? giua(m.map((k) => k[2] + k[4] / 2)) + .08 / z : .46;
      return { p, q, w, x: Math.max(0, Math.min(1 - w, x - w / 2)), y: Math.max(0, Math.min(1 - w, y - w * .45)) };
    });
    gocs.push(goc.map((g) => ({ p: Math.round(a * FPS) + Math.round(g.p * FPS), q: g === goc.at(-1) ? Math.round(b * FPS) : Math.round(a * FPS) + Math.round(g.q * FPS) })));
    const so = Math.round(b * FPS) - Math.round(a * FPS);
    // Phóng và cắt theo từng khung hình, chạy thẳng một mạch: tách nhánh rồi ghép thì ffmpeg giữ cả đoạn trong RAM và chết
    const theoGoc = (f) => goc.reduceRight((sau, g, k) => (k === goc.length - 1 ? `${f(g)}` : `if(lt(n,${Math.round(g.q * FPS)}),${f(g)},${sau})`), "");
    const loc = `[0:v]trim=start=${moc[0][0]}:end=${moc.at(-1)[0]},setpts='(${bieuThuc(moc.map(([c, o]) => [lam(c), lam(o)]))})/TB',fps=${FPS},tpad=stop_mode=clone:stop_duration=2,trim=end_frame=${so},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=increase:flags=bicubic,crop=${W}:${H},setsar=1,scale=w='${theoGoc((g) => 2 * Math.round(W / g.w / 2))}':h='${theoGoc((g) => 2 * Math.round(H / g.w / 2))}':eval=frame:flags=bicubic,crop=${W}:${H}:x='${theoGoc((g) => Math.round(W / g.w * g.x))}':y='${theoGoc((g) => Math.round(H / g.w * g.y))}',setsar=1,format=yuv420p[v]`;
    await chay(["-v", "error", "-y", "-threads", "2", "-i", clip[i], "-filter_complex", loc, "-map", "[v]", "-an", "-r", String(FPS), "-frames:v", String(so), "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", path.join(tam, `d${i}.mp4`)], { hetGioMs: 600_000 });
  }
  // Cảnh phụ: lấy từng góc Muse đã cắt sẵn, chen vào giữa các góc hát
  tienDo(n); const kho = [];
  for (const [j, tep] of phu.entries()) {
    const [d, c] = await Promise.all([doDai(tep), chayPy(["cat", tep], 120).catch(() => ({ cat: [] }))]), m = [c.cat.filter((t) => t < .4).at(-1) || 0, ...c.cat.filter((t) => t >= .4), d];
    kho.push(m.slice(1).flatMap((t, k) => { const x = m[k], L = t - x, so = Math.max(1, Math.round(L / 2.6)); return Array.from({ length: so }, (_, z) => ({ tep, tu: x + L * z / so + .06, dai: L / so - .1 })); }).filter((x) => x.dai > .6));
  }
  const { chen, cat } = chenPhu(gocs, kho, nhip, r.mv.nhipHinh, Math.round(T * FPS)), spec = path.join(tam, "hinh.json"), soT = Math.round(T * FPS), mau = LOC_MAU[r.mv.mau] || LOC_MAU.am;
  fs.writeFileSync(spec, JSON.stringify({ W, H, fps: FPS, so: soT, nen: doan.map(([a, b], i) => [path.join(tam, `d${i}.mp4`), Math.round(b * FPS) - Math.round(a * FPS)]), phu: chen, cat, nhip: r.mv.nhipHinh === "nhe" ? [] : nhip.filter((t, k) => k % 2 === 0 && manh[doan.findIndex(([a, b]) => t >= a && t < b)]).map((t) => Math.round(t * FPS)),
    ff: ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "pipe:0", "-ss", String(tu0), "-t", String(T), "-i", nhac, "-map", "0:v", "-map", "1:a:0", "-vf", `${mau},vignette=${r.mv.mau === "sang" ? "PI/10" : "PI/6"},noise=alls=3:allf=t,fade=t=in:d=0.4,fade=t=out:st=${Math.max(0, T - 1).toFixed(2)}:d=1,format=yuv420p`, "-c:v", "libx264", "-crf", "21", "-preset", "veryfast",
      "-af", `aresample=48000${tu0 > .5 ? ",afade=t=in:d=0.4" : ""},afade=t=out:st=${Math.max(0, T - 1.6).toFixed(2)}:d=1.6`, "-c:a", "aac", "-b:a", "256k", "-t", String(T), "-movflags", "+faststart", ra] }));
  await new Promise((ok, loi) => { const p = spawn("python", [path.join(GOC, "dung-hinh.py"), spec], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] }); let e = ""; p.stderr.on("data", (d) => { e = (e + d).slice(-2000); }); const hen = setTimeout(() => p.kill(), 1800_000); p.on("error", loi); p.on("close", (m) => { clearTimeout(hen); m === 0 ? ok() : loi(new Error(`Dựng MV lỗi: ${e.trim().split("\n").at(-1).slice(0, 200)}`)); }); });
  fs.rmSync(tam, { recursive: true, force: true });
  return { giay: T, khop, goc: dem, mocs, chen: chen.length };
}
