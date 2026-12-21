import test from "node:test";
import assert from "node:assert/strict";
import { timDiem, canhGio } from "../hieu-ung.mjs";
const pt = (l, chuDe = "Sinh năm 2003 nên kết hôn với tuổi nào") => timDiem("phong-thuy", [l], { chuDe })[0].map((e) => [e.loai, e.chu, e.phu].filter(Boolean).join("|"));

test("phong thủy: bắt đúng tuổi, mệnh, hướng", () => {
  assert.deepEqual(pt("Sinh năm hai ngàn không trăm lẻ ba tuổi Quý Mùi mệnh Mộc thì nên kết hôn với tuổi Ngọ, Mão, Hợi"), ["con-giap|Tuổi Quý Mùi|Sinh năm 2003", "menh|Mệnh Mộc", "hy|Duyên phận", "con-giap|Tuổi Ngọ", "con-giap|Tuổi Mão", "con-giap|Tuổi Hợi"]);
  assert.deepEqual(pt("Bếp nên quay về hướng Đông Nam để giữ tài lộc"), ["huong|Hướng Đông Nam", "tien"]);
  assert.deepEqual(pt("Tránh tuổi Sửu vì tứ hành xung nha"), ["con-giap|Tuổi Sửu", "ky|Tứ hành xung"]);
});
test("phong thủy: chữ thường trùng tên con giáp thì không bắt", () => assert.deepEqual(pt("bản thân mình dần dần thấy mùi thơm, hai ngàn đồng một ly"), []));
test("cụm đã bị sửa khỏi lời thì bỏ", () => assert.deepEqual(timDiem("nau-an", ["Cho hành tím vô phi thơm"], { hien: [[{ khi: "hành tím", chu: "Hành tím" }, { khi: "nước mắm", chu: "Nước mắm" }]] })[0].map((e) => e.chu), ["Hành tím"]));
test("canh giờ: bỏ khoảng lặng, không chồng nhau", () => {
  const loi = "một hai ba bốn tuổi Ngọ bảy tám chín mười", d = timDiem("phong-thuy", [loi], { chuDe: "" });
  const [a, b] = canhGio("phong-thuy", d, [{ loi, lang: [[0, 1]], cuoi: 9, dau: .7, batDau: 0, dai: 8.5 }], 8.5);
  assert.equal(a.loai, "la-ban"); assert.equal(b.chi, "Ngọ"); assert.ok(b.tu > 4 && b.tu < 5.6, String(b.tu)); assert.ok(a.den <= b.tu);
});
