import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { chayDoiAcc, mocHoi, dsAccNgoai, accTuId } from "../acc-ngoai.mjs";
const DS = ["mac-dinh", "acc-01", "acc-02", "acc-03"].map((id) => ({ id }));
const HET = { status: "fail", exit_code: 42, error: { type: "het-han-muc" } }, OK = { status: "ok", exit_code: 0 };
const CHUA = { status: "fail", exit_code: 3, error: { type: "chua-dang-nhap" } };
async function chay(kb, { tu = "mac-dinh", hetHan = {}, tt = {}, cho = true } = {}) {
  const goi = [], doi = [], dem = {};
  const r = await chayDoiAcc({ tu, ds: () => DS, hetHan, tt, chay: async (id) => { goi.push(id); const k = kb[id]; return Array.isArray(k) ? k[(dem[id] = (dem[id] ?? -1) + 1)] : k; },
    danhDauHet: (id) => { hetHan[id] = Date.now() + 1e6; }, danhDauTt: () => {}, doiAcc: (id) => doi.push(id), choChrome: async () => cho });
  return { ...r, goi, doi };
}
test("hết lượt thì sang acc kế, bỏ acc chưa đăng nhập", async () => {
  const r = await chay({ "mac-dinh": HET, "acc-01": CHUA, "acc-02": OK });
  assert.equal(r.kq.status, "ok"); assert.equal(r.id, "acc-02"); assert.deepEqual(r.goi, ["mac-dinh", "acc-01", "acc-02"]);
});
test("acc đã biết hết lượt thì không gọi lại", async () => {
  const r = await chay({ "acc-01": OK }, { hetHan: { "mac-dinh": Date.now() + 1e6 } });
  assert.deepEqual(r.goi, ["acc-01"]); assert.deepEqual(r.doi, ["acc-01"]);
});
test("lỗi khác thì dừng, không gửi sang acc khác", async () => {
  for (const type of ["het-gio", "vpn", "khu-vuc", "tu-choi"]) {
    const r = await chay({ "mac-dinh": { status: "fail", exit_code: 44, error: { type } }, "acc-01": OK });
    assert.deepEqual(r.goi, ["mac-dinh"]); assert.equal(r.kq.error.type, type);
  }
});
test("hết sạch thì báo, mỗi acc gọi một lần", async () => {
  const r = await chay({ "mac-dinh": HET, "acc-01": HET, "acc-02": HET, "acc-03": HET });
  assert.equal(r.kq.error.type, "het-han-muc"); assert.equal(r.goi.length, 4);
  const r2 = await chay({}, { hetHan: Object.fromEntries(DS.map((d) => [d.id, Date.now() + 1e6])) });
  assert.equal(r2.goi.length, 0);
});
test("Chrome chen vào thì chạy lại đúng acc đó; chờ quá lâu thì thôi", async () => {
  const r = await chay({ "acc-01": [{ status: "fail", exit_code: 24, error: { type: "chrome-ban" } }, OK] }, { tu: "acc-01" });
  assert.deepEqual(r.goi, ["acc-01", "acc-01"]); assert.equal(r.kq.status, "ok");
  assert.equal((await chay({}, { tu: "acc-01", cho: false })).goi.length, 0);
});
test("ngày hồi theo giờ VN, qua năm", () => {
  assert.equal(new Date(mocHoi("Dec 25", Date.UTC(2026, 11, 19))).toISOString(), "2026-12-25T17:00:00.000Z");
  assert.equal(new Date(mocHoi("Jan 2", Date.UTC(2026, 11, 28))).toISOString(), "2027-01-02T17:00:00.000Z");
});
test("đọc acc.json: chỉ acc có muse", () => {
  const f = path.join(os.tmpdir(), `acc-${process.pid}.json`);
  fs.writeFileSync(f, JSON.stringify([{ id: "Acc 01", ten: "A", muse: true }, { id: "Acc 02", ten: "B" }, { id: "../x", muse: true }]));
  assert.deepEqual(dsAccNgoai(f), [{ id: "acc-01", ten: "A", ngoai: true }]); fs.unlinkSync(f);
  assert.equal(accTuId("acc-07"), "Acc 07"); assert.equal(accTuId("muse-2"), null);
});
