import test from "node:test";
import assert from "node:assert/strict";
import { canChi, napAm, menh, cung, quanHe, CHI_HOP, CHI_KY, timNam, docNam, chuHoaNam, cachDocNam, huongTot } from "../tuoi.mjs";

test("can chi và mệnh các năm đã biết", () => {
  for (const [n, c, m] of [[1984, "Giáp Tý", "Hải Trung Kim"], [1990, "Canh Ngọ", "Lộ Bàng Thổ"], [1995, "Ất Hợi", "Sơn Đầu Hỏa"], [1999, "Kỷ Mão", "Thành Đầu Thổ"], [2000, "Canh Thìn", "Bạch Lạp Kim"], [2003, "Quý Mùi", "Dương Liễu Mộc"], [1975, "Ất Mão", "Đại Khê Thủy"], [1968, "Mậu Thân", "Đại Trạch Thổ"], [2026, "Bính Ngọ", "Thiên Hà Thủy"]])
    assert.deepEqual([canChi(n), napAm(n)], [c, m]);
  assert.equal(menh(2003), "Mộc");
});
test("hợp và kỵ", () => {
  assert.deepEqual(CHI_HOP(2003), ["Mão", "Ngọ", "Hợi"]); assert.deepEqual(CHI_KY(2003), ["Sửu"]);
  assert.equal(quanHe(2003, 2002), "lục hợp"); assert.equal(quanHe(2003, 1999), "tam hợp"); assert.equal(quanHe(2003, 1997), "trực xung"); assert.equal(quanHe(2003, 2000), "tứ hành xung"); assert.equal(quanHe(2003, 2003), "");
});
test("cung bát trạch và hướng", () => {
  for (const [n, a, b] of [[1990, "Khảm", "Cấn"], [2003, "Càn", "Ly"], [1985, "Càn", "Ly"], [1988, "Chấn", "Chấn"], [1995, "Khôn", "Khảm"]]) assert.deepEqual([cung(n, "nam"), cung(n, "nu")], [a, b], String(n));
  assert.equal(huongTot("Ly")["Sinh Khí"], "Đông");
});
test("đọc năm", () => {
  assert.equal(docNam(2003), "hai ngàn không trăm lẻ ba"); assert.equal(docNam(1999, "nghìn"), "một nghìn chín trăm chín mươi chín"); assert.equal(docNam(1995), "một ngàn chín trăm chín mươi lăm"); assert.equal(docNam(2000), "hai ngàn");
  assert.equal(chuHoaNam("sinh 2015 nha"), "sinh hai ngàn không trăm mười lăm nha");
  assert.ok(cachDocNam(2003).includes("hai nghìn lẻ ba")); assert.ok(cachDocNam(2003).includes("hai ngàn linh ba"));
  assert.deepEqual(timNam("Sinh năm 2003 nên cưới tuổi nào, sinh năm 95"), [2003, 1995]);
});
