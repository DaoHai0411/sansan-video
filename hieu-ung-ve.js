// Vẽ hiệu ứng lên canvas trong suốt, chạy trong Chrome ẩn (hieu-ung.mjs gọi veKhung từng khung). Mọi thứ tính theo thời gian nên vẽ lại lúc nào cũng ra y hệt.
const VANG = "#f6d27a", VANG2 = "#b8872b", CHI_HAN = "子丑寅卯辰巳午未申酉戌亥";
const THU = { "Tý": "🐀", "Sửu": "🐃", "Dần": "🐅", "Mão": "🐈", "Thìn": "🐉", "Tỵ": "🐍", "Ngọ": "🐎", "Mùi": "🐐", "Thân": "🐒", "Dậu": "🐓", "Tuất": "🐕", "Hợi": "🐖" };
const HANH = { Kim: ["#fff6d8", "#c9ccd6", "金"], "Mộc": ["#b9f28a", "#2f9e44", "木"], "Thủy": ["#a8dcff", "#1c6fd8", "水"], "Hỏa": ["#ffd08a", "#e5391f", "火"], "Thổ": ["#f3d79a", "#a8692a", "土"] };
const GOC = { "Bắc": 0, "Đông Bắc": 45, "Đông": 90, "Đông Nam": 135, "Nam": 180, "Tây Nam": 225, "Tây": 270, "Tây Bắc": 315 };
const FONT = `"Cambria", "Times New Roman", serif`, SANS = `"Segoe UI", sans-serif`;
let cv, c, W, H;
function moCanvas(w, h) { cv = document.createElement("canvas"); cv.width = W = w; cv.height = H = h; c = cv.getContext("2d"); }
const ng = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };      // số "ngẫu nhiên" cố định
const kep = (x) => Math.max(0, Math.min(1, x)), ra3 = (x) => 1 - (1 - kep(x)) ** 3;
const nay = (x) => { x = kep(x); const a = 1.5; return 1 + (a + 1) * (x - 1) ** 3 + a * (x - 1) ** 2; };
function vang(y1, y2) { const g = c.createLinearGradient(0, y1, 0, y2); g.addColorStop(0, "#fff1c2"); g.addColorStop(.45, VANG); g.addColorStop(1, VANG2); return g; }
function chu(t, x, y, co, { font = FONT, dam = 700, mau, can = "center", toi = .85 } = {}) {
  c.font = `${dam} ${co}px ${font}`; c.textAlign = can; c.textBaseline = "middle"; c.lineJoin = "round";
  c.shadowColor = `rgba(0,0,0,${toi})`; c.shadowBlur = co * .45; c.strokeStyle = "rgba(20,10,0,.7)"; c.lineWidth = Math.max(3, co * .09); c.strokeText(t, x, y);
  c.shadowBlur = 0; c.fillStyle = mau || vang(y - co / 2, y + co / 2); c.fillText(t, x, y);
}
function vuaChu(t, co, rong, font = FONT, dam = 700) { do { c.font = `${dam} ${co}px ${font}`; if (c.measureText(t).width <= rong) break; co -= 2; } while (co > 22); return co; }
function nenToi(x, y, r, a = .62) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(12,6,0,${a})`); g.addColorStop(.55, `rgba(12,6,0,${a * .7})`); g.addColorStop(1, "rgba(12,6,0,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
function tron(r, day, mau = VANG) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.lineWidth = day; c.strokeStyle = mau; c.stroke(); }
// La bàn bát quái: vạch, 12 chi, 8 quẻ, thái cực ở giữa
function laBan(x, y, R, goc, { giua = true, mo = 1 } = {}) {
  c.save(); c.translate(x, y); c.globalAlpha *= mo; c.shadowColor = "rgba(246,200,90,.75)"; c.shadowBlur = R * .09;
  tron(R, R * .022); tron(R * .8, R * .01); tron(R * .53, R * .014);
  c.shadowBlur = 0; c.save(); c.rotate(goc);
  for (let i = 0; i < 72; i++) { c.save(); c.rotate(i * Math.PI / 36); c.fillStyle = VANG; c.fillRect(-R * .004, -R * .98, R * .008, R * (i % 6 ? .035 : .075)); c.restore(); }
  c.fillStyle = VANG; c.font = `700 ${R * .115}px "SimSun", serif`; c.textAlign = "center"; c.textBaseline = "middle";
  for (let i = 0; i < 12; i++) { c.save(); c.rotate(i * Math.PI / 6); c.fillText(CHI_HAN[i], 0, -R * .865); c.restore(); }
  c.restore(); c.save(); c.rotate(-goc * .7);
  [7, 3, 5, 1, 0, 4, 2, 6].forEach((q, i) => { c.save(); c.rotate(i * Math.PI / 4); c.fillStyle = VANG; for (let k = 0; k < 3; k++) { const yy = -R * (.745 - k * .062), d = R * .2; if (q >> k & 1) c.fillRect(-d / 2, yy, d, R * .034); else { c.fillRect(-d / 2, yy, d * .42, R * .034); c.fillRect(d * .08, yy, d * .42, R * .034); } } c.restore(); });
  c.restore();
  if (giua) { c.save(); c.rotate(goc * 1.6); const r = R * .4; c.fillStyle = "rgba(20,12,2,.92)"; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.fillStyle = VANG; c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); c.arc(0, r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true); c.arc(0, -r / 2, r / 2, Math.PI / 2, -Math.PI / 2); c.fill(); c.beginPath(); c.arc(0, -r / 2, r * .13, 0, 7); c.fillStyle = "rgba(20,12,2,.95)"; c.fill(); c.beginPath(); c.arc(0, r / 2, r * .13, 0, 7); c.fillStyle = VANG; c.fill(); tron(r, R * .014); c.restore(); }
  c.restore();
}
function boi(x, y, R, t, mau, kieu, so = 26) {      // hạt bay quanh: lên (lửa, lấp lánh), xuống (lá), ngang (nước)
  for (let i = 0; i < so; i++) {
    const p = (ng(i) + t * (.28 + ng(i + 50) * .3)) % 1, g = ng(i + 9) * 6.28, d = R * (.75 + ng(i + 20) * .75), a = Math.sin(p * Math.PI);
    const px = x + Math.cos(g) * d + Math.sin(t * 2 + i) * R * .05, py = y + Math.sin(g) * d * .8 + (kieu === "la" ? 1 : -1) * (p - .5) * R * .9, s = R * (.016 + ng(i + 33) * .026);
    c.save(); c.globalAlpha *= a * .95; c.translate(px, py); c.fillStyle = mau[i % mau.length]; c.shadowColor = c.fillStyle; c.shadowBlur = s * 3;
    if (kieu === "la") { c.rotate(t * 2 + i); c.beginPath(); c.ellipse(0, 0, s * 2.1, s * .85, 0, 0, 7); c.fill(); }
    else if (kieu === "sao") { c.beginPath(); for (let k = 0; k < 8; k++) { const r = k % 2 ? s * .4 : s * 1.9; c.lineTo(Math.cos(k * Math.PI / 4) * r, Math.sin(k * Math.PI / 4) * r); } c.fill(); }
    else { c.beginPath(); c.arc(0, 0, s, 0, 7); c.fill(); }
    c.restore();
  }
}
// ── Phong thủy: huy hiệu đứng bên trái hoặc phải người nói (e.x, e.y, e.R do datCho tính), chữ ngay bên dưới ──
function phongThuy(e, t, d) {
  const R = e.R || Math.min(W, H) * .15, x = e.x || (e.ben === "trai" ? R * 1.3 : W - R * 1.3), y = e.y || H * .32, vao = nay(t / .45), mo = kep(t / .25) * kep((d - t) / .3), lech = (e.ben === "trai" ? -1 : 1) * (1 - ra3(t / .5)) * R * 1.2;
  c.save(); c.globalAlpha = mo;
  if (e.loai !== "tien") { c.translate(lech, 0); nenToi(x, y + R * .5, R * 2.3, .58); }
  c.translate(x, y); c.scale(.6 + .4 * vao, .6 + .4 * vao); c.translate(-x, -y);
  if (e.loai === "la-ban") laBan(x, y, R * 1.12, t * .55);
  else if (e.loai === "con-giap") {
    laBan(x, y, R * 1.05, t * .4, { giua: false }); boi(x, y, R, t, [VANG, "#fff3c9"], "sao", 16);
    c.save(); const co = R * .78; c.font = `${co}px "Segoe UI Emoji"`; c.textAlign = "center"; c.textBaseline = "middle"; c.filter = "grayscale(1) sepia(1) saturate(3.2) brightness(1.12)"; c.fillText(THU[e.chi], x, y + co * .06 + Math.sin(t * 3) * R * .02); c.restore();
  } else if (e.loai === "menh") {
    const [a, b, h] = HANH[e.hanh], g = c.createRadialGradient(x - R * .25, y - R * .3, R * .05, x, y, R * .85); g.addColorStop(0, a); g.addColorStop(.6, b); g.addColorStop(1, "rgba(0,0,0,.55)");
    boi(x, y, R, t, [a, b], e.hanh === "Mộc" ? "la" : e.hanh === "Kim" ? "sao" : "", 34);
    c.save(); c.shadowColor = b; c.shadowBlur = R * (.35 + .1 * Math.sin(t * 5)); c.fillStyle = g; c.beginPath(); c.arc(x, y, R * .8, 0, 7); c.fill(); c.restore();
    c.save(); c.translate(x, y); c.rotate(t * .5); c.setLineDash([R * .16, R * .09]); tron(R * .97, R * .03); c.restore();
    chu(h, x, y + R * .03, R * .95, { font: `"SimSun", serif`, mau: "#fffdf2", toi: .5 });
  } else if (e.loai === "nam") { laBan(x, y, R * 1.05, t * .4, { giua: false, mo: .8 }); chu(e.chu, x, y, R * .62); }
  else if (e.loai === "huong") {
    c.save(); c.translate(x, y); c.shadowColor = "rgba(246,200,90,.7)"; c.shadowBlur = 14; tron(R, R * .03); tron(R * .72, R * .012); c.shadowBlur = 0;
    for (let i = 0; i < 48; i++) { c.save(); c.rotate(i * Math.PI / 24); c.fillStyle = VANG; c.fillRect(-1.5, -R * .97, 3, R * (i % 6 ? .05 : .12)); c.restore(); }
    for (const [n, g] of [["B", 0], ["Đ", 90], ["N", 180], ["T", 270]]) { const q = g * Math.PI / 180; chu(n, Math.sin(q) * R * .58, -Math.cos(q) * R * .58, R * .2, { font: SANS }); }
    const k = GOC[e.huong] * Math.PI / 180, lac = (1 - ra3(t / 1.1)) * 3.4 * Math.cos(t * 6) * (t < 1.1); c.rotate(k + lac);
    c.fillStyle = "#e5391f"; c.beginPath(); c.moveTo(0, -R * .66); c.lineTo(R * .1, 0); c.lineTo(-R * .1, 0); c.fill(); c.fillStyle = "#f4ead0"; c.beginPath(); c.moveTo(0, R * .5); c.lineTo(R * .1, 0); c.lineTo(-R * .1, 0); c.fill(); c.beginPath(); c.arc(0, 0, R * .06, 0, 7); c.fillStyle = VANG; c.fill(); c.restore();
  } else if (e.loai === "hy") { boi(x, y, R * 1.1, t, ["#ff6b6b", VANG, "#ffd1d1"], "la", 30); c.save(); c.shadowColor = "#ff2d2d"; c.shadowBlur = R * .3; c.fillStyle = "rgba(170,14,20,.94)"; c.beginPath(); c.roundRect(x - R * .8, y - R * .8, R * 1.6, R * 1.6, R * .3); c.fill(); c.restore(); c.save(); c.translate(x, y); c.strokeStyle = VANG; c.lineWidth = R * .035; c.beginPath(); c.roundRect(-R * .7, -R * .7, R * 1.4, R * 1.4, R * .22); c.stroke(); c.restore(); chu("囍", x, y + R * .03, R * 1.05, { font: `"SimSun", "Microsoft YaHei", serif` }); }
  else if (e.loai === "hop" || e.loai === "ky") {
    const tot = e.loai === "hop", m = tot ? ["#b9f28a", "#2f9e44"] : ["#ffb199", "#d42020"]; if (tot) boi(x, y, R, t, [VANG, m[0]], "sao", 26);
    c.save(); c.shadowColor = m[1]; c.shadowBlur = R * .3; c.translate(x + (tot ? 0 : Math.sin(t * 46) * R * .03 * (t < .7)), y);
    for (const dau of [-1, 1]) { c.beginPath(); c.arc(dau * R * (.34 + (tot ? .5 * (1 - ra3(t / .6)) : .16 * ra3(t / .5))), 0, R * .5, 0, 7); c.lineWidth = R * .1; c.strokeStyle = dau < 0 ? VANG : m[0]; c.stroke(); }
    if (!tot) { c.strokeStyle = "#ff3b30"; c.lineWidth = R * .07; c.lineCap = "round"; c.beginPath(); c.moveTo(R * .1, -R * .72); c.lineTo(-R * .07, -R * .16); c.lineTo(R * .09, R * .1); c.lineTo(-R * .08, R * .72); c.stroke(); } c.restore();
  } else if (e.loai === "tien") {
    c.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 34; i++) { const s = W * (.03 + ng(i) * .032), py = -s * 2 + (t - ng(i + 4) * .9) * H * (.55 + ng(i + 8) * .35), px = ng(i + 2) * W, q = Math.cos(t * 7 + i); if (py < -s * 2 || py > H + s) continue; c.save(); c.translate(px, py); c.scale(Math.max(.12, Math.abs(q)), 1); const g = c.createLinearGradient(0, -s, 0, s); g.addColorStop(0, "#fff0b0"); g.addColorStop(1, "#c98a17"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, s, 0, 7); c.fill(); c.strokeStyle = "#8a5a0a"; c.lineWidth = s * .12; c.stroke(); c.fillStyle = "rgba(90,50,0,.85)"; c.fillRect(-s * .28, -s * .28, s * .56, s * .56); c.restore(); }
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (e.chu && e.loai !== "nam" && e.loai !== "tien") {
    // "Tuổi Nhâm Ngọ" xếp hai dòng cho vừa bề ngang một bên; chữ dài khác thì ngắt đôi
    const rong = 2 * Math.min(x, W - x) - 14, m = /^(Tuổi|Mệnh|Hướng) (.+)$/.exec(e.chu), tu = e.chu.split(" "), dong = m ? [[m[1], .62], [m[2], 1]] : tu.length > 2 ? [[tu.slice(0, Math.ceil(tu.length / 2)).join(" "), 1], [tu.slice(Math.ceil(tu.length / 2)).join(" "), 1]] : [[e.chu, 1]];
    if (e.phu) dong.push([e.phu, .5, 1]);
    c.translate(lech, 0); let yy = y + R + 12; const co = Math.min(...dong.map(([s, k, phu]) => vuaChu(s, Math.round(R * .58 * k), rong, phu ? SANS : FONT, phu ? 600 : 700) / k));
    dong.forEach(([s, k, phu], i) => { const z = co * k, v = ra3((t - .18 - i * .08) / .4); yy += z * .62; c.globalAlpha = mo * kep((t - .18 - i * .08) / .25); chu(s, x, yy + (1 - v) * 18, z, phu ? { font: SANS, dam: 600, mau: "#fff8e6" } : {}); yy += z * .58; });
  }
  c.restore();
}
// ── Đạo lý: câu đắt nhất hiện từng chữ ──
function daoLy(e, t, d) {
  const doc = H > W, rong = W * (doc ? .84 : .7), co = doc ? 60 : 50, mo = kep((d - t) / .4);
  c.font = `700 ${co}px ${FONT}`;
  const dong = [[]]; let r = 0; for (const x of e.chu.split(/\s+/)) { const w = c.measureText(`${x} `).width; if (r + w > rong && dong.at(-1).length) { dong.push([]); r = 0; } dong.at(-1).push([x, w]); r += w; }
  const cao = co * 1.28, giua = H * (doc ? .75 : .8), dau = giua - (dong.length - 1) * cao / 2; c.save(); c.globalAlpha = mo * kep(t / .3);
  const g = c.createLinearGradient(0, dau - co * 3, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(.4, "rgba(0,0,0,.6)"); g.addColorStop(1, "rgba(0,0,0,.72)"); c.fillStyle = g; c.fillRect(0, dau - co * 3, W, H);
  c.fillStyle = VANG; c.fillRect(W / 2 - 46 * ra3(t / .5), dau - co * 1.15, 92 * ra3(t / .5), 3); let n = 0; const buoc = Math.min(.24, e.keo / e.chu.split(/\s+/).length || .24);
  dong.forEach((ds, i) => { let x = W / 2 - ds.reduce((a, b) => a + b[1], 0) / 2; for (const [tu, w] of ds) { const k = ra3((t - .1 - n++ * buoc) / .35); c.globalAlpha = mo * k; chu(tu, x, dau + i * cao + (1 - k) * 18, co, { can: "left", mau: "#fffaf0" }); x += w; } }); c.restore();
}
// ── Nấu ăn: bảng nguyên liệu xếp dần, nhãn bước ──
function nauAn(e, t, d) {
  const doc = H > W, x = doc ? 34 : 48, mo = kep(t / .2) * kep((d - t) / .25), k = nay(t / .4); c.save(); c.globalAlpha = mo; c.textBaseline = "middle"; c.textAlign = "left";
  const buoc = e.loai === "buoc", co = buoc ? (doc ? 46 : 40) : (doc ? 40 : 34), chuCo = vuaChu(e.chu, co, W * (doc ? .72 : .5), SANS, 700); c.font = `700 ${chuCo}px ${SANS}`;
  const w = c.measureText(e.chu).width + (buoc ? 66 : 78), h = chuCo * 1.75, y = buoc ? H * (doc ? .85 : .86) : H * (doc ? .56 : .36) + e.hang * (co * 1.95); c.translate(x - (1 - k) * 60, y);
  c.shadowColor = "rgba(0,0,0,.45)"; c.shadowBlur = 18; c.shadowOffsetY = 5; c.fillStyle = buoc ? "#ff7a1a" : "rgba(255,255,255,.95)"; c.beginPath(); c.roundRect(0, -h / 2, w, h, h * .32); c.fill(); c.shadowColor = "transparent";
  if (buoc) { const s = `BƯỚC ${e.so}`; c.font = `800 ${chuCo * .52}px ${SANS}`; const w2 = c.measureText(s).width + 30; c.fillStyle = "#1c1206"; c.beginPath(); c.roundRect(20, -h / 2 - chuCo * .5, w2, chuCo * .92, 10); c.fill(); c.fillStyle = "#ffd9b8"; c.fillText(s, 35, -h / 2 - chuCo * .02); }
  else { c.fillStyle = "#2f9e44"; c.beginPath(); c.arc(34, 0, chuCo * .36, 0, 7); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = chuCo * .11; c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); c.moveTo(34 - chuCo * .16, 0); c.lineTo(34 - chuCo * .04, chuCo * .13); c.lineTo(34 + chuCo * .17, -chuCo * .13); c.stroke(); }
  c.fillStyle = buoc ? "#fff" : "#1b1b1b"; c.font = `700 ${chuCo}px ${SANS}`; c.fillText(e.chu, buoc ? 33 : 58, chuCo * (buoc ? .1 : .03)); c.restore();
}
function veKhung(app, ds, t) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, W, H);
  for (const e of ds) if (t >= e.tu && t < e.den) ({ "phong-thuy": phongThuy, "dao-ly": daoLy, "nau-an": nauAn })[app](e, t - e.tu, e.den - e.tu);
  return cv.toDataURL("image/png").split(",")[1];
}
