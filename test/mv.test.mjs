import test from "node:test"; import assert from "node:assert/strict";
import { dongLoi, chuHat, chiaDoan, chiaGoc, mocCoGian, loiDanMv, docMv, mvMacDinh, moTaMv, chenPhu, soPhu, DAI_NHAT } from "../mv.mjs";
const nhip = Array.from({ length: 300 }, (_, i) => Math.round((.3 + i * .66) * 1000) / 1000);
test("lời: bỏ nhãn đoạn, khớp lời dán vào chỗ nghe được", () => {
  assert.deepEqual(dongLoi("[Verse 1]\nĐêm nay  em nhớ\n\n[Chorus] Anh ơi"), ["Đêm nay em nhớ", "Anh ơi"]);
  const x = chuHat({ chu: [["đêm", 1, 1.2], ["nai", 1.5, 1.7], ["em", 2, 2.2], ["nhớ", 2.5, 2.8], ["anh", 5, 5.2], ["ơi", 5.5, 6]], dong: [[1, 6]] }, "Đêm nay em nhớ\nAnh ơi");
  assert.deepEqual(x.map((c) => c[0]), ["Đêm", "nay", "em", "nhớ", "Anh", "ơi"]); assert.equal(x[4][1], 5); assert.ok(x[4][2] && x[0][2] && !x[1][2]);
});
test("chia đoạn: phủ kín, không đoạn nào dài quá clip, không cắt giữa câu", () => {
  const tu = []; for (let t = 12; t < 175; t += 5) for (let k = 0; k < 7; k++) tu.push(["a", t + k * .45, k === 0]);
  for (const [T, n] of [[10, 1], [30, 3], [60, 6], [90, 9], [180, 18]]) {
    const c = tu.filter((x) => x[1] < T), d = chiaDoan(T, c, nhip.filter((x) => x < T)); assert.equal(d.length, n, `${T}s`); assert.equal(d[0][0], 0); assert.equal(d.at(-1)[1], T);
    d.forEach(([a, b], i) => { assert.ok(b - a <= DAI_NHAT + .01 && b - a >= 3.9, `${a}-${b}`); if (i) assert.equal(a, d[i - 1][1]); });
    const giua = d.slice(1).filter(([a]) => c.some((x, k) => c[k + 1] && !c[k + 1][2] && x[1] < a - .01 && c[k + 1][1] > a + .1)); assert.ok(giua.length <= Math.ceil(n / 5), `cắt giữa câu ${giua.length}/${n}`);
  }
});
test("cắt góc: liền nhau, đúng nhịp, không quá ngắn", () => { const g = chiaGoc(10, 20, nhip, true); assert.ok(g.length >= 3 && g.length <= 6); g.forEach((x, i) => { assert.ok(x[1] - x[0] > 1); if (i) assert.equal(x[0], g[i - 1][1]); }); assert.equal(g.at(-1)[1], 10); });
test("co giãn: chữ rơi đúng chỗ, luôn đi tới, đủ độ dài", () => {
  const m = mocCoGian([1, 2, 3, 4, 7], [.5, 1.6, 3.2, 4.1, 8], 10, 10); assert.equal(m[0][1], 0); assert.equal(m.at(-1)[1], 10); m.forEach((x, i) => { if (i) assert.ok(x[0] > m[i - 1][0] && x[1] > m[i - 1][1]); }); assert.ok(m.some((x) => x[0] === 1 && x[1] === .5));
  assert.ok(!mocCoGian([1, 2, 3.6, 4, 5], [2, 3, 4, 5, 6], 10, 10).some((x) => x[0] === 3.6), "chữ nghe nhầm chỗ phải bỏ");
  const nghi = mocCoGian([1, 2, 3, 5, 5.5, 6], [1, 2, 3, 6.6, 7.1, 7.6], 10, 10); assert.ok(nghi.some((x) => x[0] === 5 && x[1] === 6.6), "bài nghỉ lâu giữa hai câu: câu sau vẫn phải đúng chỗ");
  assert.deepEqual(mocCoGian(null, [1], 10, 9.5), [[0, 0], [9.5, 9.5]]); assert.ok(mocCoGian([.1, 1, 2], [3, 4, 5], 10, 9)[0][0] >= 0);
});
test("lệnh cho Muse: đoạn hát có lời, đoạn dạo không hát; đọc bối cảnh", () => {
  const r = { ten: "Noel", anhDo: [], khung: "16:9", mv: { bpm: 91, T: 20, doan: [[0, 10], [10, 20]], loi: ["", "Đêm nay em nhớ anh\nanh ơi"], tu: [["Đêm", 11, true], ["ơi", 18, false]], manh: [false, true], nhip } };
  const l = loiDanMv(r); assert.match(l, /Đoạn 1 \(0:00–0:10, nhạc nhẹ\): chỉ có nhạc/); assert.match(l, /nhớ anh \/ anh ơi/); assert.doesNotMatch(l, /undefined|NaN/);
  const k = docMv(r, { noi: ["quán bar", "sân khấu"], mau: "am", canh: [{ noi: 1, ta: "nhìn ra cửa" }, { noi: "2", ta: "hát" }] }); assert.deepEqual(r.mv.noi, [0, 1]); assert.match(k[0].canh[1], /^sân khấu\. hát\.$/);
  assert.throws(() => docMv(r, { noi: ["a"], canh: [{ noi: 1, ta: "x" }] }), /sai khuôn/); assert.throws(() => docMv(r, { noi: ["a"], canh: [{ noi: 1, ta: "x" }, { noi: 3, ta: "x" }] }));
  const a = moTaMv(r, 0, k[0].canh[0], ""), b = moTaMv(r, 1, k[0].canh[1], r.mv.loi[1], "khac"); assert.match(a, /KHÔNG hát/); assert.doesNotMatch(a, /Hát đúng nguyên văn/); assert.match(b, /giây 1\.0/); assert.match(b, /"Đêm nay em nhớ anh, anh ơi"/);      // lời phải một dòng: cli dò tin nhắn đã gửi bằng câu này
  assert.match(b, /KHÔNG lấy nơi quay/); assert.doesNotMatch(a + b, /undefined|NaN/);
  assert.equal(mvMacDinh(r)[0].canh.length, 2);
});
test("điệp khúc hát hai lần, lời dán một lần: khớp cả hai chỗ", () => {
  const cau = (t, x) => x.split(" ").map((c, i) => [c, t + i * .4, t + i * .4 + .3]), nghe = { chu: [...cau(5, "một hai ba bốn"), ...cau(10, "ta viết nên rất mờ"), ...cau(40, "năm sáu bảy tám chín mười"), ...cau(50, "ta biết nên giấc mơ")], dong: [[5, 7], [10, 12], [40, 43], [50, 52]] };
  const x = chuHat(nghe, "Một hai ba bốn\nTa viết nên giấc mơ"); assert.equal(x.filter((c) => c[0] === "giấc").length, 2); assert.equal(x.filter((c) => c[0] === "Ta" && c[2]).map((c) => c[1]).join(), "10,50"); assert.ok(x.some((c) => c[0] === "bảy"));
  x.forEach((c, i) => { if (i) assert.ok(c[1] >= x[i - 1][1]); });
});
test("cảnh phụ: đan xen với góc hát, không đè nhau, không mất góc mở đầu và kết", () => {
  assert.deepEqual([soPhu("khong", 3), soPhu("vua", 3), soPhu("nhieu", 3)], [0, 2, 3]);
  const gocs = [0, 240, 480].map((x) => [0, 60, 120, 180].map((y) => ({ p: x + y, q: x + y + 60 }))), kho = ["a", "b"].map((t) => Array.from({ length: 5 }, (_, i) => ({ tep: t, tu: i * 2, dai: 1.9 }))), { chen, cat } = chenPhu(gocs, kho, nhip, "hien-dai", 720);
  assert.ok(chen.length >= 6, String(chen.length)); chen.forEach((x, i) => { assert.ok(x[1] > x[0] && x[4] <= 1); if (i) assert.ok(x[0] >= chen[i - 1][1]); }); assert.ok(chen[0][0] > 0 && chen.at(-1)[1] < 720);
  const dai = [[{ p: 0, q: 60 }, { p: 60, q: 120 }, { p: 120, q: 240 }]], ket = chenPhu(dai, [kho[0].slice(0, 3)], nhip, "manh", 240).chen; assert.equal(ket.at(-1)[1], 240); assert.equal(ket.at(-1)[3], 4); assert.ok(ket.at(-1)[0] > 170);
  const tong = chen.reduce((t, x) => t + x[1] - x[0], 0); assert.ok(tong > 200 && tong < 420, `phụ ${tong}/720`); assert.ok(new Set(cat.map((x) => x[1])).size >= 4); assert.deepEqual(chenPhu(gocs, [], nhip, "manh", 720).chen, []);
  const r = { ten: "AI", anhDo: [], mv: { bpm: 100, phu: 1, doan: [[0, 10]], loi: ["ta bay cao"], tu: [], manh: [true] } }, l = loiDanMv(r); assert.match(l, /đủ 1 nhóm/); assert.match(l, /nhóm 1 đi với lời "ta bay cao"/); assert.doesNotMatch(l, /undefined/);
  const k = docMv(r, { noi: ["x"], mau: "lanh", nhip: "hien-dai", canh: [{ noi: 1, ta: "hát" }], phu: [["Góc 1: robot", "2. drone", "máy chủ"]] })[0]; assert.equal(k.canh.length, 2); assert.equal(k.loi[1], ""); assert.equal(k.canh[1], "1. robot\n2. drone\n3. máy chủ");
  const p = moTaMv(r, 1, k.canh[1], "", "khac"); assert.match(p, /trailer/); assert.doesNotMatch(p, /"[^"]{20,}"|undefined/); assert.throws(() => docMv(r, { noi: ["x"], canh: [{ noi: 1, ta: "h" }] }), /cảnh phụ/); assert.equal(mvMacDinh(r)[0].canh.length, 2);
});
