// Can chi, mệnh nạp âm, tuổi hợp / xung, cung bát trạch: tính bằng công thức, không để AI đoán. Người sinh tháng 1–2 dương lịch
// trước Tết thì tính theo năm trước; ở đây chỉ biết năm nên lời nói phải nhắc điều này khi cần.
export const CAN = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
export const CHI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];
const NAP_AM = ["Hải Trung Kim", "Lư Trung Hỏa", "Đại Lâm Mộc", "Lộ Bàng Thổ", "Kiếm Phong Kim", "Sơn Đầu Hỏa", "Giản Hạ Thủy", "Thành Đầu Thổ", "Bạch Lạp Kim", "Dương Liễu Mộc",
  "Tuyền Trung Thủy", "Ốc Thượng Thổ", "Tích Lịch Hỏa", "Tùng Bách Mộc", "Trường Lưu Thủy", "Sa Trung Kim", "Sơn Hạ Hỏa", "Bình Địa Mộc", "Bích Thượng Thổ", "Kim Bạch Kim",
  "Phúc Đăng Hỏa", "Thiên Hà Thủy", "Đại Trạch Thổ", "Thoa Xuyến Kim", "Tang Đố Mộc", "Đại Khê Thủy", "Sa Trung Thổ", "Thiên Thượng Hỏa", "Thạch Lựu Mộc", "Đại Hải Thủy"];
const SINH = { Mộc: "Hỏa", Hỏa: "Thổ", Thổ: "Kim", Kim: "Thủy", Thủy: "Mộc" };            // hành này sinh hành kia
const KHAC = { Mộc: "Thổ", Thổ: "Thủy", Thủy: "Hỏa", Hỏa: "Kim", Kim: "Mộc" };            // hành này khắc hành kia
const MAU = { Kim: "trắng, xám, ánh kim", Mộc: "xanh lá", Thủy: "đen, xanh dương", Hỏa: "đỏ, hồng, tím", Thổ: "vàng, nâu đất" };
const LUC_HOP = [1, 0, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const CUNG = { 1: "Khảm", 2: "Khôn", 3: "Chấn", 4: "Tốn", 6: "Càn", 7: "Đoài", 8: "Cấn", 9: "Ly" };
const HUONG = {      // Sinh Khí, Thiên Y, Diên Niên, Phục Vị
  Khảm: ["Đông Nam", "Đông", "Nam", "Bắc"], Khôn: ["Đông Bắc", "Tây", "Tây Bắc", "Tây Nam"], Chấn: ["Nam", "Bắc", "Đông Nam", "Đông"], Tốn: ["Bắc", "Nam", "Đông", "Đông Nam"],
  Càn: ["Tây", "Đông Bắc", "Tây Nam", "Tây Bắc"], Đoài: ["Tây Bắc", "Tây Nam", "Đông Bắc", "Tây"], Cấn: ["Tây Nam", "Tây Bắc", "Tây", "Đông Bắc"], Ly: ["Đông", "Đông Nam", "Bắc", "Nam"],
};
const du = (a, b) => ((a % b) + b) % b;
export const chiSo = (nam) => du(nam - 4, 12);
export const canChi = (nam) => `${CAN[du(nam - 4, 10)]} ${CHI[chiSo(nam)]}`;
export const napAm = (nam) => NAP_AM[Math.floor(du(nam - 4, 60) / 2)];
export const menh = (nam) => napAm(nam).split(" ").at(-1);
export function cung(nam, gioi) {
  let a = du(nam, 100); while (a > 9) a = Math.floor(a / 10) + (a % 10);
  let s = gioi === "nam" ? (nam < 2000 ? 10 : 9) - a : (nam < 2000 ? 5 : 6) + a;
  while (s > 9) s = Math.floor(s / 10) + (s % 10);
  if (s === 0) s = 9;
  return CUNG[s === 5 ? (gioi === "nam" ? 2 : 8) : s];
}
export const huongTot = (c) => { const [sk, ty, dn, pv] = HUONG[c]; return { "Sinh Khí": sk, "Thiên Y": ty, "Diên Niên": dn, "Phục Vị": pv }; };
// Hợp / kỵ giữa hai năm: tam hợp, lục hợp, trực xung, tứ hành xung
export function quanHe(a, b) {
  const x = chiSo(a), y = chiSo(b);
  if (LUC_HOP[x] === y) return "lục hợp";
  if (x !== y && du(x - y, 4) === 0) return "tam hợp";
  if (du(x - y, 12) === 6) return "trực xung";
  if (x !== y && du(x - y, 3) === 0) return "tứ hành xung";
  return "";
}
export function quanHeMenh(a, b) {
  const x = menh(a), y = menh(b);
  return x === y ? "cùng mệnh" : SINH[x] === y || SINH[y] === x ? "tương sinh" : "tương khắc";
}
export const CHI_HOP = (nam) => CHI.filter((_, i) => ["lục hợp", "tam hợp"].includes(quanHe(nam, 1984 + i)));
export const CHI_KY = (nam) => CHI.filter((_, i) => quanHe(nam, 1984 + i) === "trực xung");
// Các năm nhắc trong chủ đề hoặc lời ("2003", "sinh năm 95")
export function timNam(chu) {
  const ra = [...String(chu).matchAll(/(?<!\d)(19[3-9]\d|20[0-4]\d)(?!\d)/g)].map((m) => Number(m[1]));
  for (const m of String(chu).matchAll(/(?:sinh năm|tuổi|năm sinh)\s+(\d\d)(?!\d)/gi)) { const n = Number(m[1]); ra.push(n > 40 ? 1900 + n : 2000 + n); }
  return [...new Set(ra)].slice(0, 3);
}
// Đọc năm thành chữ (cách nói miền Nam / Bắc đều hiểu)
const SO = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const hangChuc = (n) => { const c = Math.floor(n / 10), d = n % 10; if (n < 10) return SO[n]; return `${c === 1 ? "mười" : `${SO[c]} mươi`}${d ? ` ${d === 1 && c > 1 ? "mốt" : d === 5 ? "lăm" : d === 4 && c > 1 ? "tư" : SO[d]}` : ""}`; };
export function docNam(nam, nghin = "ngàn") {
  const tr = Math.floor(nam / 100) % 10, d = nam % 100, dau = `${SO[Math.floor(nam / 1000)]} ${nghin}`;
  if (!d) return tr ? `${dau} ${SO[tr]} trăm` : dau;
  if (!tr) return `${dau} không trăm ${d < 10 ? `lẻ ${SO[d]}` : hangChuc(d)}`;
  return `${dau} ${SO[tr]} trăm ${d < 10 ? `lẻ ${SO[d]}` : hangChuc(d)}`;
}
export const cachDocNam = (nam) => {
  const d = nam % 100, ra = new Set();
  for (const ng of ["ngàn", "nghìn"]) { const a = docNam(nam, ng); for (const x of [a, a.replace("không trăm ", ""), a.replace("lẻ", "linh"), a.replace("không trăm lẻ", "lẻ"), a.replace("không trăm lẻ", "linh"), a.replace("bốn", "tư")]) ra.add(x); }
  if (nam < 2000) ra.add(`năm ${hangChuc(d).replace(" mươi", "")}`);
  return [...ra];
};
// Lời tự viết hay gõ số: đổi năm thành chữ trước khi gửi Muse, để số thì Muse đọc sai
export const chuHoaNam = (chu, nghin = "ngàn") => String(chu).replace(/(?<!\d)(19[3-9]\d|20[0-4]\d)(?!\d)/g, (m) => docNam(Number(m), nghin));

// Bảng dữ kiện đưa cho người viết kịch bản. Chủ đề không nhắc năm sinh thì chỉ có năm nay.
export function duKien(chuDe, namNay) {
  const ds = timNam(chuDe), dong = [`Năm nay ${namNay} là ${canChi(namNay)}, mệnh ${menh(namNay)} (${napAm(namNay)}).`];
  for (const n of ds) {
    if (n === namNay) continue;
    const quanh = Array.from({ length: 21 }, (_, i) => n - 10 + i).filter((y) => y !== n && y <= namNay - 18);
    const ta = (y) => `${y} ${canChi(y)}, mệnh ${menh(y)}: ${quanHe(n, y)}, mệnh ${quanHeMenh(n, y)}`;
    const hop = quanh.filter((y) => ["lục hợp", "tam hợp"].includes(quanHe(n, y))).sort((a, b) => (quanHeMenh(n, a) === "tương khắc") - (quanHeMenh(n, b) === "tương khắc") || Math.abs(a - n) - Math.abs(b - n));
    dong.push(`Người sinh ${n}: tuổi ${canChi(n)}, mệnh ${menh(n)} (${napAm(n)}). Màu hợp mệnh: ${MAU[menh(n)]}; màu của hành sinh ra mệnh này: ${MAU[Object.keys(SINH).find((k) => SINH[k] === menh(n))]}; màu nên hạn chế: ${MAU[Object.keys(KHAC).find((k) => KHAC[k] === menh(n))]}.`,
      `Con giáp hợp ${n}: ${CHI_HOP(n).join(", ")}. Con giáp trực xung: ${CHI_KY(n).join(", ")}.`,
      hop.length ? `Năm sinh hợp với ${n}, tốt nhất trước: ${hop.slice(0, 5).map(ta).join("; ")}.` : "",
      `Năm sinh trực xung với ${n}: ${quanh.filter((y) => quanHe(n, y) === "trực xung").map((y) => `${y} ${canChi(y)}`).join(", ") || "không có trong khoảng 10 tuổi"}.`,
      ...["nam", "nữ"].map((g) => { const c = cung(n, g === "nam" ? "nam" : "nu"), h = huongTot(c); return `${g === "nam" ? "Nam" : "Nữ"} sinh ${n}: cung ${c}, hướng tốt ${Object.entries(h).map(([k, v]) => `${v} (${k})`).join(", ")}.`; }));
  }
  return { nam: ds, chu: dong.filter(Boolean).join("\n") };
}
