// Câu Muse trả lời thật ngày 19/12 khi máy tạo video quá tải: phải nhận ra để chờ rồi gửi lại, không nhầm với từ chối nội dung.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const ma = fs.readFileSync(new URL("../cli/muse.mjs", import.meta.url), "utf8");
const lay = (ten) => new Function(`return ${new RegExp(`const ${ten} = (\\[[^;]*\\]);`).exec(ma)[1]}`)();
const tuChoi = lay("MAU_TU_CHOI"), quaTai = lay("MAU_QUA_TAI"), co = (ds, t) => ds.some((m) => m.test(t));

test("nhận ra Muse quá tải", () => {
  for (const t of ["clip này chưa tạo được ạ — cả lần đầu và lần thử lại đều lỗi phía máy chủ nên chưa có file video",
    "clip này chưa tạo được ạ — hệ thống tạo video đang quá tải sau 2 lần gửi nên chưa có MP4 phát được"]) assert.ok(co(tuChoi, t) && co(quaTai, t), t);
});
test("từ chối nội dung không bị coi là quá tải", () => {
  assert.equal(co(quaTai, "Em không thể tạo video này vì nội dung vi phạm chính sách"), false);
});
test("nhận đúng đoạn chat của từng cảnh, không lấy nhầm tên sản phẩm", () => {
  const dau = new Function(`return ${/const dauRieng = ([^\n]*);/.exec(ma)[1]}`)();
  assert.equal(dau('sản phẩm "Túi xách nữ": giữ đúng. Nói đúng nguyên văn: "Mình để ý cái viền đen quanh nắp túi" Giọng nữ'), "Mình để ý cái viền đen quanh nắp túi");
});
test("mốc của từng cảnh khác nhau dù câu cuối lời nhắc giống nhau", () => {
  const lay1 = (ten) => new RegExp(`const ${ten} = ([^\\n]*);`).exec(ma)[1];
  const moc = new Function(`const dauRieng = ${lay1("dauRieng")}; return ${lay1("mocRieng")}`)();
  const tin = (loi) => `sản phẩm "Túi xách nữ". Nói đúng: "${loi}" Không có chữ, phụ đề hay logo chèn lên hình.`;
  assert.notEqual(moc(tin("Đeo túi trắng có sợ khó phối không")), moc(tin("Sáng đi làm mình cầm tay, trưa vẫn hợp")));
});
