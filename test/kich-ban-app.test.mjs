import test from "node:test";
import assert from "node:assert/strict";
import { chiaLoi, loiDanApp, docKichBanApp, moTaApp } from "../kich-ban-app.mjs";
const r = (o) => ({ app: "phong-thuy", ten: "Sinh năm 2003 nên kết hôn với tuổi nào", soCanh: 3, giong: "nu", mien: "nam", anhDo: [], anhMon: [], ...o }), dem = (x) => x.split(/\s+/).length;
test("chia lời: đủ chữ, cắt cuối câu, không quá 36", () => {
  const cau = (n) => `${Array(n - 1).fill("chữ").join(" ")} hết.`, goc = [cau(20), cau(9), cau(31), cau(12), cau(17)].join(" "), d = chiaLoi(goc, 3);
  assert.equal(d.join(" "), goc); assert.deepEqual(d.map(dem), [29, 31, 29]);
  const lien = Array(108).fill("a").join(" "); assert.deepEqual(chiaLoi(lien, 3).map(dem), [36, 36, 36]); assert.deepEqual(chiaLoi("một hai", 1), ["một hai"]);
});
test("lời dặn có dữ kiện tuổi, đúng số cảnh", () => {
  const x = loiDanApp(r(), 2026); assert.match(x, /Quý Mùi, mệnh Mộc/); assert.match(x, /ĐÚNG 3 phần tử/);
  const y = loiDanApp(r({ app: "nau-an", ten: "Thịt kho", soCanh: 1, loiGoc: ["kho thịt"] }), 2026); assert.match(y, /GIỮ NGUYÊN TỪNG CHỮ/); assert.match(y, /nguyen-lieu/); assert.doesNotMatch(y, /undefined/);
});
test("đọc kịch bản: tự viết thì giữ lời gốc, sai số cảnh thì báo", () => {
  const k = { ten: "A", loi: ["x"], canh: ["c"], boiCanh: "nhà" };
  assert.deepEqual(docKichBanApp(r({ soCanh: 1, loiGoc: ["lời của anh"] }), { kichBan: [k] })[0].loi, ["lời của anh"]);
  assert.throws(() => docKichBanApp(r(), { kichBan: [k, k, k] }));
});
test("tả cảnh: có quần áo, đúng lời, nấu ăn cảnh giữa quay tay", () => {
  const m = moTaApp(r({ anhDo: ["a"] }), 0, "cảnh", "lời nè"); assert.match(m, /Ảnh thứ hai là QUẦN ÁO/); assert.match(m, /"lời nè"/); assert.doesNotMatch(m, /undefined/);
  assert.match(moTaApp(r({ app: "nau-an" }), 1, "cảnh", "lời"), /không cần thấy mặt/); assert.doesNotMatch(moTaApp(r({ app: "nau-an", soCanh: 2 }), 1, "cảnh", "lời"), /không cần thấy mặt/);
});
