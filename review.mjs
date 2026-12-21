// App "Review sản phẩm": ảnh người + ảnh sản phẩm + thông tin → video review ~30 giây.
// Các bước: Muse viết 3 kịch bản (hỏng thì dùng bản ghép sẵn) → anh chọn → Muse tạo 3 clip 10 giây, người mẫu tự nói lời
// → ghép 3 clip giữ tiếng gốc (+ nhạc nền) bằng ffmpeg. Mỗi bước lưu vào data/review.json để máy chủ tắt vẫn còn.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { MIEN, taGiong } from "./giong.mjs";
import { APP, chiaLoi, loiDanApp, docKichBanApp, canhMacDinhApp, moTaApp, laTay } from "./kich-ban-app.mjs";
import { timDiem, canhGio, datCho, ngheLoi, mocTuNghe, veLenVideo } from "./hieu-ung.mjs";
import { chuHoaNam } from "./tuoi.mjs";
import { ngheNhac, loiDanMv, docMv, mvMacDinh, moTaMv, dungMv, soPhu, dongLoi, MAU, CHU_HAT, MV_TOI_DA } from "./mv.mjs";

// Đồng bộ 3 cảnh: ba clip tạo riêng nên mỗi clip phải nhận y nguyên một đoạn tả người, đồ mặc, nơi quay, giọng (19/12: không có đoạn này thì cảnh 1 vest đen, cảnh 3 đồ kem).
const chuDongBo = (r, i) => [
  "QUAN TRỌNG: clip này là một đoạn của MỘT video quay liền một lần với các clip khác, nên phải giống hệt nhau:",
  `- Người: đúng người trong ảnh thứ nhất${r.nguoi ? `: ${r.nguoi}` : ""}. Giữ nguyên khuôn mặt, kiểu tóc, trang điểm.`,
  `- Quần áo: mặc ĐÚNG bộ đồ và phụ kiện đang mặc trong ảnh thứ nhất${r.doMac ? `: ${r.doMac}` : ""}. Không đổi kiểu, không đổi màu, không thêm áo khoác hay trang sức.${i === 1 ? " Thấy tay áo thì phải là tay áo của bộ này." : ""}`,
  Array.isArray(r.boiCanh) ? `- Nơi quay của cảnh này: ${r.boiCanh[i] || r.boiCanh[0]}.${i === 1 ? "" : " Cảnh 1 và cảnh 3 nếu cùng nơi thì cùng ánh sáng, cùng tông màu."}`      // từ 21/12 mỗi cảnh một nơi, cảnh 2 là nơi dùng thật
  : r.boiCanh ? `- Nơi quay: ${r.boiCanh}. Cùng chỗ, cùng ánh sáng, cùng tông màu.` : "- Nơi quay: cùng một căn phòng sáng, cùng ánh sáng ban ngày dịu từ cửa sổ bên trái, cùng tông màu.",
  `- Giọng: cùng MỘT người nói, ${r.giong === "nam" ? "giọng nam trung trầm vừa" : "giọng nữ trung, không the thé"}, tốc độ vừa phải khoảng 4 chữ mỗi giây, cùng độ cao và độ ấm từ đầu tới cuối, thu bằng cùng một micro gần miệng.`,
  "Nếu mô tả cảnh ở trên nói khác về quần áo hay nơi quay thì theo đoạn này.",
].join("\n");
const CHU_TOI_DA = 36;            // clip 10 giây: đo 19/12 nói 31 chữ hết 9,1 giây; đo 21/12 nói 24 chữ thì 7 giây đã hết, im 3 giây ⇒ viết 30–34 chữ mỗi cảnh
const KICH_THUOC = { "9:16": [720, 1280], "16:9": [1280, 720] };
const CHUYEN = 0.4;               // giây mờ chuyển giữa hai clip

// Câu nào nói ở cảnh nào: cảnh 1 = mở đầu + giới thiệu, cảnh 3 = giá + mời mua, cảnh 2 = phần giữa. (index.html có bản sao để tính token)
export function nhomCanh(loi) {
  const c = (loi || []).map((x) => String(x).trim()).filter(Boolean), n = c.length;
  const a = n >= 4 ? 2 : 1, b = n >= 5 ? n - 2 : Math.max(a, n - 1);
  return [c.slice(0, a), c.slice(a, b), c.slice(b)].map((x) => x.join(" "));
}
const soChu = (x) => x.split(/\s+/).filter(Boolean).length;
// Review: 5 câu gom thành 3 cảnh. App mới (r.app): mỗi đoạn lời đúng một cảnh, số cảnh theo thời lượng đã chọn
const soCanh = (r) => (r.app ? r.soCanh : 3), dsCanh = (r) => Array.from({ length: soCanh(r) }, (_, i) => i);
const noiCua = (r, loi = r.loi) => (r.app ? dsCanh(r).map((i) => String(loi?.[i] || "").trim()) : nhomCanh(loi));

export const loiDan = (r) => `Chỉ trả lời bằng chữ: KHÔNG tạo video, KHÔNG tạo ảnh, KHÔNG tạo tệp, không hỏi lại. Viết ngay trong tin trả lời này.
Bạn viết kịch bản video review sản phẩm bán hàng dài 30 giây, người mẫu ${r.giong === "nam" ? "nam" : "nữ"} nói chuyện tự nhiên, thân thiện kiểu TikTok/Reels.
Tên sản phẩm: ${r.ten}
Xem ảnh sản phẩm đính kèm để biết đó là món gì, nhãn ghi gì, rồi TỰ PHÂN TÍCH trước khi viết: đây là loại sản phẩm gì, người ta dùng nó Ở ĐÂU, LÚC NÀO, thao tác dùng đặc trưng nhất là gì. Ví dụ: máy quay hành động thì kẹp lên quai ba lô, gắn lên xe, cầm đi ngoài đường, ra biển; túi xách thì đeo đi phố, mở ra bỏ đồ vào; thực phẩm bổ sung thì lấy viên ra cạnh ly nước; bàn ghế thì ngồi vào dùng, chỉnh độ cao; đồ bếp thì đang nấu. Video phải cho thấy sản phẩm ĐƯỢC DÙNG THẬT ở đúng nơi của nó, không chỉ cầm lên cho xem trong phòng.
Sau đó chọn 3 HƯỚNG kịch bản khác hẳn nhau, mỗi hướng một nơi dùng hoặc một cách dùng khác nhau, hợp nhất với sản phẩm (ví dụ: chạm đúng nỗi lo, tình huống đời thường, hỏi đáp nhanh, mẹo hay, khui hàng xem cận, so thói quen cũ và mới, hài nhẹ…). Ba câu mở đầu phải khác kiểu nhau.
${(MIEN[r.mien] || MIEN.nam).viet}
${r.dongBo ? `Ảnh CUỐI CÙNG đính kèm là người mẫu, các ảnh trước là sản phẩm. Tả người mẫu để 3 cảnh quay giống hệt nhau, chỉ tả cái thấy rõ trong ảnh, bỏ qua đồ vật đang cầm.
` : ""}Số viết bằng chữ để đọc đúng. Không dùng từ tiếng Anh (routine, combo chỉ khi nằm trong tên sản phẩm…), trừ tên sản phẩm và tên chất.
Trả về DUY NHẤT một JSON đúng cú pháp, đặt trong khối mã, dạng:
{${r.dongBo ? `"nguoi": "kiểu tóc, màu tóc, trang điểm, 10–20 chữ", "doMac": "từng món đang mặc: loại, màu, kiểu cổ, kiểu tay, chi tiết, phụ kiện, 15–35 chữ", ` : ""}"phanTich": "loại sản phẩm, dùng ở đâu, thao tác đặc trưng, 15–30 chữ", "kichBan": [{"ten": "tên hướng, 2–4 chữ", "canh2": "nguoi hoặc tay", ${r.dongBo ? `"boiCanh": ["nơi quay cảnh 1: ở đâu, phía sau có gì, ánh sáng từ đâu, 15–30 chữ", "nơi quay cảnh 2 (nơi dùng thật)", "nơi quay cảnh 3"], ` : ""}"loi": ["câu 1", "câu 2", "câu 3", "câu 4", "câu 5"], "canh": ["cảnh 1", "cảnh 2", "cảnh 3"]}, …đủ 3 hướng]}
"loi" là 5 đoạn nói nối tiếp, là LỜI NÓI MIỆNG chứ không phải văn viết, nghe như đang kể cho bạn thân:
1. Mở đầu như buột miệng nói ra, đúng hướng đó (8–12 chữ).
2. Nói món này là gì một cách tự nhiên, gọi "cái túi này", "chai này"… nhắc tên sản phẩm một lần (20–24 chữ). Mở bằng một từ nối để dính liền với đoạn 1.
3. Chỉ MỘT điểm đáng chú ý nhất, nói vì sao mình để ý nó, kể thành một mạch (30–34 chữ). Đoạn này nói trong lúc đang dùng thử ở cảnh 2, nên lời phải khớp với việc đang làm trong cảnh đó. CHỈ dựa vào tên, nhãn và hình dáng thấy trong ảnh hoặc điều ai cũng biết về loại sản phẩm đó. Thực phẩm bổ sung, mỹ phẩm chỉ nói "hỗ trợ", không hứa chữa bệnh hay kết quả chắc chắn.
4. Một tình huống đời thường cụ thể để dùng (19–23 chữ).
5. Rủ xem giỏ hàng nhẹ nhàng, mỗi hướng một kiểu nói khác nhau (10–13 chữ). Mở bằng một từ nối để dính liền với đoạn 4.
Cho giống người nói thật:
- Mỗi phần 10 giây là MỘT MẠCH NÓI LIỀN HƠI: các ý nối nhau bằng từ nối miệng (mà, thì, xong rồi, tại vì, kiểu, thiệt ra, nên là…) chứ không ngắt thành nhiều câu cụt. Mỗi đoạn tối đa 2 dấu phẩy, không dùng dấu ba chấm, không xuống giọng nghỉ giữa chừng.
- KHÔNG liệt kê một loạt chi tiết ngăn bằng dấu phẩy, KHÔNG tả từng bộ phận như trang bán hàng, KHÔNG mở đầu "Đây là…", không dùng chữ văn viết như: kèm, sở hữu, nổi bật, tinh tế, điểm nhấn, vui mắt, sang trọng.
- Từ đệm cuối câu chỉ dùng ở 2 trong 5 đoạn, đừng câu nào cũng có.
- Đọc thầm thành tiếng, chỗ nào nghe như quảng cáo thì viết lại.
Ví dụ giọng kể đúng kiểu (chỉ học cách nói, đừng chép): "${(MIEN[r.mien] || MIEN.nam).mau}"
KHÔNG nhắc giá, giảm giá, quà tặng, số người mua, chứng nhận; không bịa là người nói đã dùng và có kết quả.
Độ dài BẮT BUỘC (mỗi tiếng là một chữ, "Vitamin C" là 2 chữ), vì mỗi phần nói vừa đủ 10 giây: đoạn 1 + đoạn 2 cộng lại từ 30 đến 34 chữ; riêng đoạn 3 từ 30 đến 34 chữ; đoạn 4 + đoạn 5 cộng lại từ 30 đến 34 chữ. Ít hơn 30 chữ thì clip bị im lặng cuối cảnh, nhiều hơn 34 chữ thì nói không kịp. Đếm lại từng phần trước khi trả lời.
"canh" là 3 mô tả cảnh tiếng Việt cho AI tạo clip 10 giây (người mẫu trong ảnh + sản phẩm trong ảnh):
cảnh 1 người mẫu cầm sản phẩm nói chuyện với máy quay, mở đầu câu chuyện;
cảnh 2 là cảnh DÙNG THẬT theo phân tích ở trên: tả rõ đang ở đâu, thao tác cụ thể từng bước với sản phẩm (kẹp vào đâu, mở ra sao, đặt lên đâu, cầm thế nào). Sản phẩm luôn ở gần máy quay, chiếm ít nhất một phần tư khung hình, giữ đúng kích cỡ thật so với bàn tay. Máy quay đi theo ở cự ly gần, không quay toàn cảnh xa;
cảnh 3 người mẫu cầm sản phẩm mỉm cười khuyên dùng.
"canh2": ghi "nguoi" nếu cảnh 2 thấy rõ người mẫu đang dùng sản phẩm (đi đường, đeo, ngồi vào dùng…), ghi "tay" nếu cảnh 2 chỉ là cận cảnh bàn tay với sản phẩm (đồ nhỏ đặt trên bàn, viên uống, mỹ phẩm…).
Cảnh 2 KHÔNG chiếu hình ảnh hay đoạn phim do chính sản phẩm tạo ra, không tả kết quả sau khi dùng; chỉ quay việc đang dùng.
Mỗi cảnh 1–2 câu: nơi quay, hành động, ánh sáng, chuyển động máy quay. Nơi quay được khác nhau giữa các cảnh nếu hợp lý (trong nhà, ngoài đường, quán cà phê, công viên…); cảnh 1 và cảnh 3 nên cùng một nơi. ${r.dongBo ? `Nơi quay của từng cảnh phải khớp với "boiCanh" của cảnh đó. "canh" KHÔNG nhắc tới quần áo, màu quần áo, kiểu tóc.` : ""} Không nhắc chữ trên màn hình. Chỉ in ra JSON, không thêm câu nào khác.`;

function canhMacDinh(ten) {
  return [
    `Người mẫu đứng trong không gian sáng sủa, sạch sẽ, hai tay cầm ${ten} đưa lên ngang mặt, mỉm cười nói chuyện với máy quay như đang giới thiệu. Cảnh trung, máy quay đẩy chậm vào.`,
    `Cận cảnh ${ten} đặt trên mặt bàn trắng sáng, phía trước có lá cây xanh mờ; một bàn tay cầm sản phẩm lên, xoay nhẹ cho thấy rõ nhãn. Máy quay trượt ngang chậm, ánh sáng mềm.`,
    `Người mẫu trong căn phòng sáng có hoa, cầm ${ten} trước ngực, mỉm cười, gật đầu, tay chỉ vào sản phẩm như khuyên dùng. Cảnh trung cận, máy quay ổn định.`,
  ];
}

// Muse không viết được thì dùng 3 hướng ghép sẵn này, không nêu công dụng vì không biết chắc.
function kichBanMacDinh(r) {
  const d = (MIEN[r.mien] || MIEN.nam).duoi, canh = canhMacDinh(r.ten);
  return [
    ["Giới thiệu nhanh", `Khoan lướt đã, xem món này chút ${d}!`, `Đây là ${r.ten}, mình giới thiệu nhanh cho mọi người.`],
    ["Hỏi đáp", "Có ai đang tìm món này giống mình không?", `Hôm nay mình cầm trên tay ${r.ten} đây.`],
    ["Xem cận sản phẩm", "Mình cho mọi người xem tận tay luôn!", `Đây là ${r.ten}, nhìn kỹ từng chi tiết ${d}.`],
  ].map(([ten, c1, c2]) => ({ ten, loi: [c1, c2, "Mọi người nhìn kỹ bao bì, nhãn ghi rõ ràng, cầm lên gọn tay, để đâu cũng tiện.", `Ai đang cần thì tìm hiểu thêm ${d}.`, `Bấm vào giỏ hàng để xem chi tiết ${d}!`], canh: [...canh] }));
}

function chay(lenh, doiSo, { hetGioMs = 300_000, cwd, gomLoi = false } = {}) {
  return new Promise((ok, loi) => {
    const p = spawn(lenh, doiSo, { windowsHide: true, cwd });
    let ra = "", e = "";
    p.stdout.on("data", (d) => { ra += d; });
    p.stderr.on("data", (d) => { e += d; });
    const hen = setTimeout(() => p.kill(), hetGioMs);
    p.on("error", loi);
    p.on("close", (ma) => { clearTimeout(hen); ma === 0 ? ok(gomLoi ? ra + e : ra) : loi(new Error((e || ra || `${lenh} thoát mã ${ma}`).trim().split("\n").slice(-3).join(" ").slice(0, 400))); });
  });
}
async function chayNhe(doiSo, tuyChon) {
  for (let lan = 1; ; lan++) {
    try { return await chay("ffmpeg", ["-filter_complex_threads", "2", ...doiSo], tuyChon); }
    catch (e) { if (lan >= 4 || !/allocate memory|error code: -12|Resource temporarily/i.test(e.message)) throw /allocate memory|code: -12/i.test(e.message) ? new Error("Máy đang hết bộ nhớ, đóng bớt phần mềm rồi bấm Chạy tiếp") : e; await new Promise((r) => setTimeout(r, 15_000)); }
  }
}
const doDai = async (tep) => Number((await chay("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", tep])).trim());

export function taoAppReview({ DATA, THU_MUC_VIDEO, THU_MUC_ANH, taoVideo, accDangDung = () => "", chonAcc = () => true, phat, luuAnh, maMoi, gioVN, ghi = () => {}, ghiViec = () => {} }) {
  const TEP = path.join(DATA, "review.json");
  const THU_MUC = path.join(DATA, "review");
  fs.mkdirSync(THU_MUC, { recursive: true });
  let ds = [];
  try { ds = JSON.parse(fs.readFileSync(TEP, "utf8")); } catch { ds = []; }
  for (const r of ds) {
    if (r.accUrl) { r.canhAcc ||= (r.canhUrl || []).map((u) => (u ? r.accUrl : null)); delete r.accUrl; }      // từ 20/12 nhớ acc theo từng cảnh
    r.chatCu ||= (r.canhUrl || []).filter(Boolean);
    if (r.trangThai === "viet-loi") { if (!r.app) r.kichBan = kichBanMacDinh(r); r.trangThai = "cho-duyet"; r.canhBao = "Máy chủ tắt khi đang viết, bấm Viết 3 hướng khác"; }
    if (r.trangThai === "dang-chay") {
      r.trangThai = "loi";
      r.loiChu = "Máy chủ tắt khi đang chạy. Clip đang tạo dở có thể đã gửi Muse — bấm Chạy tiếp để làm nốt các bước còn lại.";
    }
  }
  const luu = () => { fs.writeFileSync(TEP + ".tmp", JSON.stringify(ds, null, 1)); fs.renameSync(TEP + ".tmp", TEP); };
  const bao = (r) => { luu(); phat("review", r); if (r.chuViec) ghiViec(r.chuViec, { id: r.id, app: r.app || "review", ten: r.ten, luc: r.luc, xongLuc: r.video ? r.xongLuc : null, ton: r.ton || 0, lam: ["viet-loi", "dang-chay"].includes(r.trangThai) }); };
  luu();

  function docKichBanReview(r, j) {
    const kb = (j.kichBan || []).slice(0, 3).map((k) => ({ ten: String(k.ten || "").trim().slice(0, 40), loi: (k.loi || []).map(String), canh: (k.canh || []).map(String), ...(k.canh2 === "nguoi" || k.canh2 === "tay" ? { canh2: k.canh2 } : {}),
      ...(Array.isArray(k.boiCanh) && k.boiCanh.length === 3 ? { boiCanh: k.boiCanh.map((x) => String(x).trim().replace(/\.$/, "").slice(0, 300)) } : k.boiCanh ? { boiCanh: String(k.boiCanh).trim().replace(/\.$/, "").slice(0, 300) } : {}) }));
    if (j.phanTich) r.phanTich = String(j.phanTich).trim().slice(0, 300);
    if (kb.length !== 3 || kb.some((k) => !k.ten || k.loi.length < 3 || k.canh.length !== 3)) throw new Error("Muse trả sai khuôn");
    return kb;
  }
  const chonKb = (r, i) => { const k = r.kichBan[i]; r.chon = i; r.loi = [...k.loi]; r.canh = [...k.canh]; r.boiCanh = k.boiCanh; r.canh2 = k.canh2; if (r.app) r.hien = k.hien; };
  async function vietLoi(r) {
    delete r.canhBao; delete r.loiChu; const laMv = r.app === "mv";
    if (laMv && !r.mv) try {
      r.buocPhu = "nghe-nhac"; bao(r);
      r.mv = await ngheNhac({ tep: path.join(THU_MUC, r.id, r.nhac), tu0: r.tuGiay || 0, dai: r.daiMv || 0, loiBai: r.loiBai }); r.mv.phu = soPhu(r.canhPhu, r.mv.doan.length); r.soCanh = r.mv.doan.length + r.mv.phu;
      delete r.buocPhu; bao(r);
    } catch (e) { delete r.buocPhu; r.trangThai = "loi"; r.loiChu = `Không nghe được file nhạc: ${e.message}`; bao(r); return; }
    try {
      const thuMuc = path.join(THU_MUC, r.id), tep = path.join(thuMuc, "hoi.json");
      fs.mkdirSync(thuMuc, { recursive: true });
      fs.writeFileSync(tep, JSON.stringify({ tin: laMv ? loiDanMv(r) : r.app ? loiDanApp(r, Number(gioVN().slice(0, 4))) : loiDan(r), anh: [...r.anhSp, ...(r.dongBo || r.app ? [r.anhNguoi] : [])].map((a) => path.join(THU_MUC_ANH, a)) }));
      let j, kb;
      for (let lan = 1; !kb; lan++) {            // Muse có lúc trả sai khuôn: hỏi lại một lần rồi mới báo (không tốn lượt video)
        try {
        const { kq } = await taoVideo(["hoi", tep], { ten: r.ten, choDong: (c) => { if (c) r.buocPhu = "cho-dong"; else delete r.buocPhu; bao(r); } });
          congTon(r, kq);
          if (kq.status !== "ok") throw new Error(kq.error?.detail || "Muse lỗi");
          j = kq.tra;
          kb = laMv ? docMv(r, j) : r.app ? docKichBanApp(r, j) : docKichBanReview(r, j);
        } catch (e) { console.error(`Viết kịch bản ${r.id} lần ${lan}: ${e.message}`); if (lan >= 2 || !/sai khuôn|đúng khuôn/.test(e.message)) throw e; }
      }
      r.kichBan = kb;
      for (const k of ["nguoi", "doMac"]) if ((r.dongBo || r.app) && j[k]) r[k] = String(j[k]).trim().replace(/\.$/, "").slice(0, 300);
    } catch (e) {
      if (laMv) { console.error(`Bối cảnh MV ${r.id}: ${e.message}`); r.kichBan = mvMacDinh(r); r.canhBao = "Muse chưa nghĩ được bối cảnh, đang dùng cảnh có sẵn"; }
      else if (r.app) { r.kichBan = r.loiGoc ? [canhMacDinhApp(r)] : []; r.canhBao = r.loiGoc ? "Muse chưa tả được cảnh, đang dùng cảnh có sẵn" : "Muse chưa viết được, bấm Viết 3 hướng khác để thử lại"; }
      else {
        r.kichBan = kichBanMacDinh(r);
        r.canhBao = `Muse chưa viết được (${String(e.message).slice(0, 120)}) — đang dùng kịch bản ghép sẵn, bấm Viết 3 hướng khác để thử lại`;
      }
    }
    delete r.chon; delete r.loi; delete r.canh; delete r.buocPhu;
    if ((r.loiGoc || laMv) && r.kichBan.length) chonKb(r, 0);            // tự viết lời: chỉ có một bản, khỏi chọn
    r.trangThai = "cho-duyet"; bao(r);
  }

  const congTon = (r, kq) => { if (kq?.ton) r.ton = Math.round(((r.ton || 0) + kq.ton) * 10) / 10; };      // tổng token tuần cả video đã dùng, gồm viết kịch bản và các cảnh
  const dangChay = new Map();                       // mã việc → { dung, p } của lượt đang chạy, để bấm Dừng
  // Lưu lời và mô tả cảnh anh vừa sửa trên màn hình; trả về câu báo lỗi nếu không được
  function luuChu(r, b) {
    if (r.app === "mv") {
      if (Array.isArray(b.loi) && b.loi.length === r.soCanh) { const moi = b.loi.map((c) => dongLoi(c).join("\n").slice(0, 600)), dai = moi.findIndex((x) => soChu(x) > CHU_HAT); if (dai >= 0) return `Lời đoạn ${dai + 1} dài quá ${CHU_HAT} chữ, một clip hát không kịp`; r.loi = moi; r.mv.loi = moi.slice(0, r.mv.doan.length); }
    } else
    if (Array.isArray(b.loi) && b.loi.some((c) => String(c).trim())) {
      const moi = b.loi.map((c) => String(c).trim().slice(0, 400)).map((c) => (r.app ? chuHoaNam(c, r.mien === "bac" ? "nghìn" : "ngàn") : c));
      const noi = noiCua(r, moi), dai = noi.findIndex((x) => soChu(x) > CHU_TOI_DA || !x);
      if (dai >= 0) return noi[dai] ? `Lời cảnh ${dai + 1} dài quá ${CHU_TOI_DA} chữ, 10 giây nói không hết. Anh cắt bớt rồi bấm lại` : `Cảnh ${dai + 1} chưa có lời`;
      r.loi = moi;
    }
    if (Array.isArray(b.canh) && b.canh.length === soCanh(r)) {
      const moi = b.canh.map((c) => String(c).trim().slice(0, 1200));
      moi.forEach((c, i) => { if (c === r.canh[i]) return; if (r.clip?.[i]) r.clip[i] = null; if (r.canhUrl?.[i]) r.canhUrl[i] = null; });   // đổi mô tả cảnh ⇒ làm lại clip đó
      r.canh = moi;
    }
  }

  // chi = số thứ tự cảnh: chỉ làm cảnh đó. Mặc định tải lại clip từ Muse (không tạo mới); taoMoi: gửi Muse tạo clip khác. Hỏng thì trả lại như cũ
  // Mỗi lúc một video. Có việc khác đang chạy thì đứng chờ (trangThai "dang-chay", buoc "cho-hang"), bấm Dừng lúc chờ thì trả về như cũ.
  let duoiHang = Promise.resolve(), soViec = 0;
  async function chayViec(r, chi = null, taoMoi = false) {
    const truoc = duoiHang, cho = { tt: r.trangThai, buoc: r.buoc, huy: false }; let xong; duoiHang = new Promise((ok) => { xong = ok; });
    try {
      if (soViec++) {
        dangCho.set(r.id, cho); r.trangThai = "dang-chay"; r.buoc = "cho-hang"; r.batDau = Date.now(); bao(r);
        await truoc; dangCho.delete(r.id);
        if (cho.huy) return;
        r.trangThai = cho.tt; if (cho.buoc) r.buoc = cho.buoc; else delete r.buoc;
      }
      await lamViec(r, chi, taoMoi);
    } finally { soViec--; xong(); }
  }
  const dangCho = new Map();
  async function lamViec(r, chi = null, taoMoi = false) {
    const mot = chi !== null;
    const taiLai = mot && !taoMoi, TEN_O = ["clip", "canhUrl", "canhAcc", "canhBia", "loiGui", "canhGui"];
    const cu = { tt: r.trangThai, loiChu: r.loiChu, acc: accDangDung(), o: Object.fromEntries(TEN_O.map((k) => [k, r[k]?.[chi] ?? null])) };
    const luot = { dung: false, p: null }; dangChay.set(r.id, luot);
    const doDuong = !mot && r.trangThai === "loi";            // lượt trước hỏng: gửi 1 cảnh thử, ra clip mới gửi các cảnh còn lại
    const nk = (chu) => ghi(r.canhAcc?.find(Boolean) || accDangDung(), `Video ${r.ten}: ${chu}`); let luotTon = 0;
    ghi(accDangDung(), `Video ${r.ten}: bắt đầu${mot ? ` ${taoMoi ? "tạo lại" : "tải lại"} cảnh ${chi + 1}` : ""}`);
    r.trangThai = "dang-chay"; delete r.loiChu; delete r.canhTu; delete r.canhLai; r.batDau = Date.now(); bao(r);
    try {
      const anh = [r.anhNguoi, ...r.anhSp].map((a) => path.join(THU_MUC_ANH, a));
      r.clip ||= [];
      if (mot) r.clip[chi] = null;
      if (taoMoi) for (const k of ["canhUrl", "canhAcc", "canhBia"]) if (r[k]) r[k][chi] = null;
      const thuMuc = path.join(THU_MUC, r.id);
      fs.mkdirSync(thuMuc, { recursive: true });
      const noi = noiCua(r);
      // App mới, bật Đồng bộ: làm một cảnh trước, lấy khung hình cảnh đó làm ảnh mẫu cho các cảnh còn lại ⇒ cùng tóc, cùng đồ, cùng phòng (anh Hải 21/12)
      const dongHinh = r.app && r.dongBo && soCanh(r) > 1, tepKhung = path.join(thuMuc, "khung.jpg");
      const mv = r.app === "mv", theoMv = {};      // mv: cảnh i theo khung hình cảnh nào, "cung" nơi hay "khac" nơi
      const coClip = (i) => r.clip[i] && fs.existsSync(path.join(THU_MUC_VIDEO, r.clip[i]));
      let khung = false;
      const layKhung = async (con) => {
        if (!dongHinh) return;
        if (mv) {
          const co = dsCanh(r).filter((i) => coClip(i) && !con.includes(i)); khung = co.length > 0;
          for (const i of khung ? con : []) {
            const m = co.find((k) => r.mv.noi?.[k] === r.mv.noi?.[i]) ?? co[0], tep = path.join(thuMuc, `khung-${m}-${r.clip[m].replace(/\W/g, "")}.jpg`);
            if (!fs.existsSync(tep)) await chay("ffmpeg", ["-v", "error", "-y", "-ss", "1.5", "-i", path.join(THU_MUC_VIDEO, r.clip[m]), "-frames:v", "1", "-q:v", "2", tep]);
            theoMv[i] = { tep, kieu: r.mv.noi?.[m] === r.mv.noi?.[i] ? "cung" : "khac" };
          }
          return;
        }
        const m = dsCanh(r).filter((i) => coClip(i) && !con.includes(i)).sort((a, b) => laTay(r, a) - laTay(r, b))[0];
        khung = m !== undefined;
        if (khung) await chay("ffmpeg", ["-v", "error", "-y", "-ss", "1.5", "-i", path.join(THU_MUC_VIDEO, r.clip[m]), "-frames:v", "1", "-q:v", "2", tepKhung]);
      };
      const anhCanh = (i) => (theoMv[i] ? [anh[0], theoMv[i].tep] : khung ? [anh[0], tepKhung, ...(r.anhMon || []).map((a) => path.join(THU_MUC_ANH, a))] : anh).slice(0, 4);
      const thieu = () => dsCanh(r).filter((i) => (!mot || i === chi) && !(r.clip[i] && fs.existsSync(path.join(THU_MUC_VIDEO, r.clip[i]))));
      const moTaCanh = (i, canh = r.canh[i], loi = noi[i], tay = i === 1 && r.canh2 !== "nguoi") => mv ? moTaMv(r, i, canh, loi, theoMv[i]?.kieu) : r.app ? moTaApp(r, i, canh, loi, khung) : [
        `Ảnh đính kèm thứ nhất là người mẫu: giữ đúng khuôn mặt, kiểu tóc. ${r.anhSp.length > 1 ? `${r.anhSp.length} ảnh sau` : "Ảnh thứ hai"} là sản phẩm "${r.ten}": giữ đúng bao bì, nhãn chữ, màu sắc, hình dáng.`,
        tay ? "Cảnh này chỉ cần sản phẩm và bàn tay, không cần thấy mặt người mẫu." : "",
        canh,
        i === 1 && !tay ? "Cảnh này người mẫu đang DÙNG THẬT sản phẩm đúng như mô tả trên, vừa làm vừa nói với máy quay. Sản phẩm luôn ở gần máy quay và thấy rõ, chiếm ít nhất một phần tư khung hình, đúng hình dáng, màu sắc và kích cỡ thật so với bàn tay như trong ảnh, không biến dạng, không đổi mẫu." : "",
        r.dongBo ? chuDongBo(r, i) : "",
        tay ? "Video có tiếng: chính người mẫu đang tự cầm điện thoại quay sản phẩm vừa quay vừa nói bằng tiếng Việt, không thấy mặt, tiếng nói gần máy như quay thật."
          : "Video có tiếng: người mẫu nhìn thẳng ống kính và TỰ NÓI thành tiếng bằng tiếng Việt, miệng cử động khớp từng chữ.",
        `Nói đúng nguyên văn, không thêm bớt, không lặp:\n"${loi}"`,
        `Giọng: ${taGiong(r)}. Đang kể cho bạn thân nghe, KHÔNG phải đọc kịch bản: có hơi thở thật, chỗ nhanh chỗ chậm, lên xuống giọng theo cảm xúc, nhấn vào chữ quan trọng, hơi cười trong giọng, các chữ nối vào nhau tự nhiên. Không đọc rời từng chữ, không ngắt đều sau mỗi dấu phẩy, không giọng quảng cáo, không giọng đọc máy.`,
        tay ? "" : "Mặt và tay cử động theo lời: chớp mắt, nhướn mày, gật nhẹ, có lúc liếc xuống sản phẩm rồi nhìn lại ống kính, không đứng yên một dáng.",
        `Bắt đầu nói ngay từ khung hình đầu tiên và nói LIỀN MẠCH suốt clip: các câu nối sát nhau, chỗ dấu chấm dấu phẩy chỉ lấy hơi rất ngắn, không dừng quá nửa giây, không đứng im giữa chừng. Lời kéo tới khoảng giây thứ 9 mới hết, xong lời trước khi hết clip. Hết câu cuối thì ${tay ? "im lặng" : "ngậm miệng mỉm cười, im lặng"} tới hết clip, tuyệt đối không nói thêm chữ nào ngoài lời trên.`,
        "Âm thanh chỉ có giọng nói này và tiếng nền rất nhẹ của nơi quay, không nhạc nền, không có giọng người khác. Nhãn sản phẩm luôn rõ nét, không xoay nhanh. Không có chữ, phụ đề hay logo chèn lên hình.",
      ].filter(Boolean).join("\n");
      // Gửi mọi cảnh còn thiếu cùng lúc. Chỉ gọi lại khi Muse báo hết lượt giữa chừng (cảnh đó chưa tạo gì) để sang acc khác.
      r.buoc = "clip"; r.canhTt = dsCanh(r).map((i) => (thieu().includes(i) ? "cho" : r.clip[i] ? "xong" : "chua")); bao(r);
      for (let con = thieu(); con.length; con = thieu()) {
        // Đoạn chat chỉ mở được bằng đúng acc đã tạo nó; đổi acc mà vẫn dùng địa chỉ cũ thì Muse mở khung chat khác, lấy nhầm clip (19/12)
        const daCo = con.find((i) => r.canhUrl?.[i] && r.canhAcc?.[i]), acc = r.canhAcc?.[daCo];
        if (acc) {
          if (acc !== accDangDung() && !chonAcc(acc)) throw new Error(`Clip đang nằm ở ${acc.replace("acc-", "Acc ")} mà acc này chưa nối. Bấm Nối acc đó ở tool Quản lý Chrome rồi Chạy tiếp, hoặc Làm lại từ đầu để tạo mới`);
          con = con.filter((i) => r.canhUrl?.[i] && r.canhAcc?.[i] === acc);      // lấy clip có sẵn của acc này trước, cảnh còn lại để vòng sau
        } else for (const i of con) if (r.canhUrl) r.canhUrl[i] = null;             // không rõ của acc nào thì không dùng được
        const chiLay = !!acc;
        if (!chiLay) {
          await layKhung(con);
          if (dongHinh && !khung && con.length > 1) { for (const i of con.slice(1)) r.canhTt[i] = "cho-luot"; con = con.slice(0, 1); bao(r); }
          if (mv && con.length > 4) { for (const i of con.slice(4)) r.canhTt[i] = "cho-luot"; con = con.slice(0, 4); bao(r); }      // MV dài: gửi mỗi đợt 4 clip
        }
        if (taiLai && !chiLay) throw new Error("Cảnh này chưa có clip trên Muse để tải");
        const tepCanh = path.join(thuMuc, "canh.json");
        const ghiCanh = () => fs.writeFileSync(tepCanh, JSON.stringify(con.map((i) => ({ so: i + 1, moTa: chiLay ? moTaCanh(i, r.canhGui?.[i], r.loiGui?.[i]) : moTaCanh(i), anh: anhCanh(i), url: r.canhUrl?.[i] || undefined, boQua: r.canhUrl?.[i] ? undefined : r.chatCu })), null, 1));      // boQua: tạo mới thì không nhận nhầm đoạn chat cũ cùng lời (20/12)
        ghiCanh();
        const phu = (v) => { if (v) r.buocPhu = v; else delete r.buocPhu; r.batDau = Date.now(); bao(r); };
        const { kq } = await taoVideo(["nhieu-video", tepCanh, "--khung", r.khung, "--giay", "10", "--ra", THU_MUC_VIDEO, ...(doDuong ? ["--do-duong"] : []), ...(taiLai ? ["--chi-tai"] : [])], {
          motAcc: chiLay, ten: r.ten, gop: true,
          choDong: (c) => phu(c && "cho-dong"),
          huy: () => luot.dung,
          nhanTienTrinh: (p) => { luot.p = p; if (luot.dung) p.stdin.write("dung\n"); },
          doiAcc: (id, ten) => { r.accDang = ten; for (const i of con) { r.canhTt[i] = "cho"; if (r.canhUrl) r.canhUrl[i] = null; } ghiCanh(); phu(); },
          tienDo: ({ so, buoc, tep, url, lan, den, bo, bia }) => { if (bia) (r.canhBia ||= [])[so - 1] = bia; else if (buoc === "dang-tao" && !url && r.canhBia) r.canhBia[so - 1] = null; if (r.canhTt[so - 1] !== buoc) (r.canhTu ||= [])[so - 1] = Date.now(); r.canhTt[so - 1] = buoc; if (lan) (r.canhLai ||= [])[so - 1] = { lan, den }; if ((buoc === "cho-lai" || bo) && r.canhUrl) r.canhUrl[so - 1] = null; if (url) { (r.canhUrl ||= [])[so - 1] = url; if (!(r.chatCu ||= []).includes(url)) r.chatCu.push(url); (r.canhAcc ||= [])[so - 1] = accDangDung(); (r.loiGui ||= [])[so - 1] = noi[so - 1]; (r.canhGui ||= [])[so - 1] = r.canh[so - 1]; } if (tep) r.clip[so - 1] = tep; bao(r); },
          lamLai: async (k, goi) => {                 // Muse từ chối thẳng vì khu vực (chưa tạo gì) → đổi IP VPN, thử lại 1 lần
            if (k.status === "ok" || k.error?.type !== "khu-vuc" || k.canh?.some((c) => c.error?.type !== "khu-vuc")) return k;
            for (const i of con) r.canhTt[i] = "cho";
            phu("doi-vpn");
            const k2 = await goi(["--doi-vpn"]);
            phu();
            return k2;
          },
        });
        delete r.buocPhu; luot.p = null;
        congTon(r, kq); luotTon += kq.ton || 0;
        if (luot.dung) throw new Error("Đã dừng. Bấm Chạy tiếp để làm nốt, cảnh nào Muse đã tạo xong thì chỉ tải về");
        for (const c of kq.canh || []) if (c.path) { r.clip[c.so - 1] = path.basename(c.path); r.canhTt[c.so - 1] = "xong"; }
        const hong = (kq.canh || []).filter((c) => c.error);
        // Muse đã trả lời là không làm cảnh này ⇒ lần sau gửi mới; còn lại (hết giờ, tải hỏng) thì lần sau chỉ tải về
        for (const c of hong) if (["het-han-muc", "khu-vuc", "tu-choi", "qua-tai"].includes(c.error.type) && r.canhUrl) r.canhUrl[c.so - 1] = null;
        if ((kq.status === "ok" || (chiLay && !taiLai && hong.length)) && hong.every((c) => c.error.type === "het-han-muc")) continue;
        const e = hong.find((c) => c.error.type !== "het-han-muc")?.error || kq.error || {};
        throw new Error(`${hong.length ? `Cảnh ${hong.map((c) => c.so).join(", ")}: ` : ""}${e.detail || "Muse lỗi"}${e.remediation ? `. ${e.remediation}` : ""}`);
      }

      if (mot) {                                 // đang sửa lời, còn cảnh chưa có, hoặc cảnh khác đã sửa lời: để nguyên, chưa ghép
        const con = dsCanh(r).filter((i) => !r.clip[i]);
        const lech = dsCanh(r).filter((i) => r.clip[i] && ((r.loiGui?.[i] && r.loiGui[i] !== noi[i]) || (r.canhGui?.[i] && r.canhGui[i] !== r.canh[i])));
        if (cu.tt === "cho-duyet" || con.length || (cu.tt === "loi" && lech.length)) {
          r.trangThai = cu.tt; delete r.buoc; nk(`xong cảnh ${chi + 1}, chưa ghép`);
          if (cu.tt === "loi") r.loiChu = con.length ? `Cảnh ${con.map((i) => i + 1).join(", ")} chưa có clip` : `Cảnh ${lech.map((i) => i + 1).join(", ")} đã sửa lời, chưa tạo lại`;
          bao(r); return;
        }
      }
      r.buoc = "ghep"; r.batDau = Date.now(); bao(r);
      const xongVideo = (ra, giay) => {
        r.video = path.basename(ra); r.giay = Math.round(giay * 10) / 10; delete r.tempo; delete r.ghepTt;
        r.trangThai = "xong"; delete r.buoc; r.xongLuc = gioVN(); bao(r);
        nk(`xong cả video${r.ton ? `, tốn ${mot && luotTon ? `thêm ${luotTon}%, tổng ` : ""}${r.ton}% token` : ""}`);
      };
      if (mv) {
        const ra = path.join(THU_MUC_VIDEO, `mv-${r.id}-${Date.now().toString(36)}.mp4`);
        const x = await dungMv({ r, noi, thuMuc, clip: r.clip.slice(0, r.mv.doan.length).map((c) => path.join(THU_MUC_VIDEO, c)), phu: r.clip.slice(r.mv.doan.length).map((c) => path.join(THU_MUC_VIDEO, c)), nhac: path.join(thuMuc, r.nhac), ra, chay: chayNhe, doDai, tienDo: (i) => { r.ghepTt = i; bao(r); } });
        r.mv.khop = x.khop; return xongVideo(ra, x.giay);
      }
      const dClip = [], dau = [], dem = [], N = soCanh(r);
      for (const [i, c] of r.clip.entries()) {
        const tep = path.join(THU_MUC_VIDEO, c);
        const tieng = await chay("ffmpeg", ["-hide_banner", "-i", tep, "-vn", "-af", "silencedetect=n=-35dB:d=0.3", "-f", "null", "-"], { gomLoi: true }).catch(() => "");
        if (!/Audio:/.test(tieng)) {
          r.clip[i] = null; if (r.canhUrl) r.canhUrl[i] = null;
          throw new Error(`Cảnh ${i + 1} Muse làm ra không có tiếng. Bấm Chạy tiếp để tạo lại cảnh này`);
        }
        const dai = await doDai(tep);
        // Cảnh 1, 2: nói xong thì chuyển cảnh luôn, bỏ đoạn im lặng cuối clip. Cảnh 2, 3: bỏ đoạn im lặng đầu clip.
        const vaoLoi = /silence_start: -?0(?:\.0\d*)?\s[\s\S]*?silence_end: ([\d.]+)/.exec(tieng);
        dau.push(i && vaoLoi ? Math.max(0, Math.min(2, Number(vaoLoi[1]) - 0.3)) : 0);
        const lang = [...tieng.matchAll(/silence_start: ([\d.]+)(?:[\s\S]*?silence_end: ([\d.]+))?/g)].at(-1);
        const cuoi = lang && (!lang[2] || Number(lang[2]) > dai - 0.15) ? Number(lang[1]) : dai;
        dClip.push(Math.max(3, Math.min(dai, cuoi + (i < N - 1 ? 0.15 + CHUYEN : 0.7))) - dau[i]);      // cảnh cuối: nói xong giữ nụ cười 0,7 giây rồi hết, không để im lặng dài (21/12)
        dem.push({ loi: noi[i], cuoi, dau: dau[i], dai: dClip[i], lang: [...tieng.matchAll(/silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => [Math.max(0, Number(m[1])), Number(m[2])]) });
      }
      const dVideo = dClip.reduce((a, b) => a + b, 0) - (N - 1) * CHUYEN;

      const [W, H] = KICH_THUOC[r.khung] || KICH_THUOC["9:16"];
      const vao = [];
      for (const c of r.clip) vao.push("-threads", "2", "-i", path.join(THU_MUC_VIDEO, c));
      const batDau = dClip.map((_, i) => dClip.slice(0, i).reduce((a, b) => a + b - CHUYEN, 0));
      const loc = r.clip.flatMap((_, i) => [
        `[${i}:v]trim=start=${dau[i].toFixed(3)}:duration=${dClip[i].toFixed(3)},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=24,setsar=1,format=yuv420p[v${i}]`,
        `[${i}:a]atrim=start=${dau[i].toFixed(3)}:duration=${dClip[i].toFixed(3)},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.04,afade=t=out:st=${(dClip[i] - 0.2).toFixed(3)}:d=0.2,adelay=${Math.round(batDau[i] * 1000)}:all=1[t${i}]`,
      ]);
      for (let i = 1; i < N; i++) loc.push(`[${i > 1 ? `x${i - 1}` : "v0"}][v${i}]xfade=transition=fade:duration=${CHUYEN}:offset=${batDau[i].toFixed(3)}[${i === N - 1 ? "v" : `x${i}`}]`);
      if (N === 1) loc.push("[v0]null[v]");
      const tiengs = batDau.map((_, i) => `[t${i}]`).join("");
      if (r.nhac) {
        vao.push("-stream_loop", "-1", "-i", path.join(THU_MUC, r.id, r.nhac));
        loc.push(`[${N}:a]volume=0.14,aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${(dVideo - 1.5).toFixed(2)}:d=1.5[n]`, `${tiengs}[n]amix=inputs=${N + 1}:duration=longest:normalize=0,alimiter=limit=0.9[a]`);
      } else loc.push(`${tiengs}amix=inputs=${N}:duration=longest:normalize=0,alimiter=limit=0.9[a]`);
      const coHu = r.app && r.hieuUng !== false;      // ghép ra bản nền trước, rồi vẽ hiệu ứng đè lên
      const ra = path.join(THU_MUC_VIDEO, `${r.app || "review"}-${r.id}-${Date.now().toString(36)}.mp4`);
      await chayNhe(["-v", "error", "-y", ...vao, "-filter_complex", loc.join(";"), "-map", "[v]", "-map", "[a]",
        "-t", dVideo.toFixed(3), "-c:v", "libx264", "-crf", coHu ? "14" : "19", "-preset", "veryfast", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", coHu ? path.join(thuMuc, "nen.mp4") : ra],
        { hetGioMs: 600_000 });
      if (coHu) {
        r.buoc = "hieu-ung"; r.batDau = Date.now(); bao(r);
        const xem = await ngheLoi(path.join(thuMuc, "nen.mp4"));
        const diem = datCho(canhGio(r.app, timDiem(r.app, noi, { chuDe: r.ten, hien: r.hien }), dem.map((x, i) => ({ ...x, batDau: batDau[i] })), dVideo, mocTuNghe(noi, xem.chu)), xem.mat, W, H);
        await veLenVideo({ app: r.app, diem, vao: path.join(thuMuc, "nen.mp4"), ra, W, H, dai: dVideo });
        fs.rmSync(path.join(thuMuc, "nen.mp4"), { force: true });
      }
      xongVideo(ra, dVideo);
    } catch (e) {
      r.trangThai = "loi"; r.loiChu = e.message; nk(luot.dung ? "đã dừng" : `lỗi — ${e.message}`);
      if (mot) {
        const noi = noiCua(r), urlMoi = taoMoi && r.canhUrl?.[chi];
        // Đã sửa lời thì clip cũ không dùng lại được; còn lại thì trả về đúng như trước khi bấm
        if (taiLai || cu.tt === "xong" || (cu.o.loiGui === noi[chi] && (!cu.o.canhGui || cu.o.canhGui === r.canh[chi]))) {
          if (!r.clip[chi]) r.clip[chi] = cu.o.clip;
          if (!r.canhUrl?.[chi]) for (const k of TEN_O.slice(1)) if (r[k] || cu.o[k]) (r[k] ||= [])[chi] = cu.o[k];
        }
        if (r.canhTt) r.canhTt[chi] = r.clip[chi] ? "xong" : "chua";
        r.trangThai = cu.tt; delete r.buoc; delete r.buocPhu;
        r.loiChu = luot.dung ? (urlMoi ? `Đã dừng. Muse đã nhận cảnh ${chi + 1}, chờ vài phút rồi bấm Tải lại để lấy clip mới` : cu.loiChu)
          : `${taoMoi ? "Tạo lại" : "Tải lại"} ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)}${urlMoi ? `. Muse đã nhận cảnh này, bấm Tải lại để lấy clip mới` : ""}`;
        if (!r.loiChu) delete r.loiChu;
      }
      bao(r);
    } finally { if (taiLai && accDangDung() !== cu.acc) chonAcc(cu.acc); dangChay.delete(r.id); }
  }

  // Trả true nếu đã xử lý yêu cầu.
  async function xuLy(req, res, p, { guiJson, docBody }) {
    if (req.method === "GET" && p === "/api/review") { guiJson(res, 200, req.ngoai ? ds.filter((r) => r.chuViec === req.ngoai.ten) : ds); return true; }

    if (req.method === "POST" && p === "/api/review") {
      const b = await docBody(req, 60 * 1024 * 1024);
      const ten = String(b.ten || "").trim().slice(0, 120);
      const app = Object.hasOwn(APP, b.app) ? b.app : "";
      const loiGoc = app ? chuHoaNam(String(b.loiGoc || "").trim().slice(0, 2000), b.mien === "bac" ? "nghìn" : "ngàn") : "", so = [1, 2, 3].includes(Number(b.soCanh)) ? Number(b.soCanh) : 3;
      if (!ten) { guiJson(res, 400, { loi: app ? `Thiếu ${APP[app].oTen}` : "Thiếu tên sản phẩm" }); return true; }
      if (!b.anhNguoi) { guiJson(res, 400, { loi: "Thiếu ảnh người mẫu" }); return true; }
      if (!app && (!Array.isArray(b.anhSp) || !b.anhSp.length)) { guiJson(res, 400, { loi: "Thiếu ảnh sản phẩm" }); return true; }
      if (loiGoc && soChu(loiGoc) > so * CHU_TOI_DA) { guiJson(res, 400, { loi: `Lời dài ${soChu(loiGoc)} chữ, ${so * 10} giây nói được tối đa ${so * CHU_TOI_DA} chữ. ${so < 3 ? "Chọn thời lượng dài hơn hoặc cắt bớt lời" : "Anh cắt bớt lời"}` }); return true; }
      if (loiGoc && soChu(loiGoc) < so * 8) { guiJson(res, 400, { loi: `Lời mới có ${soChu(loiGoc)} chữ, ít quá so với ${so * 10} giây. Chọn thời lượng ngắn hơn hoặc viết thêm` }); return true; }
      const laMv = app === "mv", daiMv = Math.max(0, Math.min(MV_TOI_DA, Number(b.daiMv) || 0));
      if (laMv && !b.nhac?.dataUrl) { guiJson(res, 400, { loi: "Thiếu file nhạc" }); return true; }
      const [anhNguoi] = luuAnh([b.anhNguoi]);
      const anhCanh = app ? luuAnh((b.anhCanh || []).slice(0, 1)) : [], anhMon = app === "nau-an" ? luuAnh((b.anhMon || []).slice(0, 1)) : [];
      const anhDo = app ? luuAnh((b.anhDo || []).slice(0, app === "nau-an" ? 1 : 2)) : [], khungCanh = app ? String(b.khungCanh || "").replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, 500) : "";
      const anhSp = app ? [...anhDo, ...anhCanh, ...anhMon] : luuAnh(b.anhSp.slice(0, 3));
      const r = { id: maMoi(), luc: gioVN(), ten,
        giong: b.giong === "nam" ? "nam" : "nu", mien: MIEN[b.mien] ? b.mien : "nam", khung: b.khung === "16:9" ? "16:9" : "9:16", anhNguoi, anhSp, dongBo: b.dongBo !== false, trangThai: "viet-loi",
        ...(app ? { app, soCanh: so, anhDo, anhCanh, anhMon, khungCanh, hieuUng: !laMv && b.hieuUng !== false, ...(laMv ? { dongBo: true, canhPhu: ["khong", "vua", "nhieu"].includes(b.canhPhu) ? b.canhPhu : "vua", daiMv, tuGiay: Math.max(0, Number(b.tuGiay) || 0), loiBai: String(b.loiBai || "").slice(0, 6000), mau: Object.hasOwn(MAU, b.mau) ? b.mau : "" } : {}), ...(loiGoc && !laMv ? { loiGoc: chiaLoi(loiGoc, so, CHU_TOI_DA) } : {}) } : {}) };
      if (b.nhac?.dataUrl) {
        const m = /^data:audio\/(mpeg|mp3|wav|x-wav|mp4|x-m4a|aac);base64,(.+)$/.exec(b.nhac.dataUrl);
        if (!m) { guiJson(res, 400, { loi: "Nhạc nền phải là MP3/WAV/M4A" }); return true; }
        fs.mkdirSync(path.join(THU_MUC, r.id), { recursive: true });
        r.nhac = `nhac.${/wav/.test(m[1]) ? "wav" : /mp4|m4a|aac/.test(m[1]) ? "m4a" : "mp3"}`;
        fs.writeFileSync(path.join(THU_MUC, r.id, r.nhac), Buffer.from(m[2], "base64"));
      }
      if (req.ngoai) r.chuViec = req.ngoai.ten;
      ds.unshift(r); bao(r);
      guiJson(res, 200, r);
      vietLoi(r);
      return true;
    }

    const m = /^\/api\/review\/([a-f0-9]+)\/(chay|xoa|lam-lai|sua-loi|chon|viet-lai|dung|tai-lai|tao-lai)$/.exec(p);
    if (req.method === "POST" && m) {
      const r = ds.find((x) => x.id === m[1]);
      if (!r || (req.ngoai && r.chuViec !== req.ngoai.ten)) { guiJson(res, 404, { loi: "Không thấy video này" }); return true; }
      if (m[2] === "dung") {                     // tắt êm; quá 8 giây chưa tắt thì cắt hẳn đúng tiến trình đó
        const c = dangCho.get(r.id);
        if (c) { c.huy = true; dangCho.delete(r.id); r.trangThai = c.tt; if (c.buoc) r.buoc = c.buoc; else delete r.buoc; bao(r); guiJson(res, 200, { ok: true }); return true; }
        const l = dangChay.get(r.id);
        if (!l || r.buoc !== "clip") { guiJson(res, 409, { loi: "Video này không ở khúc dừng được" }); return true; }
        l.dung = true; r.buocPhu = "dang-dung"; bao(r);
        const p = l.p;
        if (p) { p.stdin.write("dung\n"); setTimeout(() => { if (p.exitCode === null) spawn("taskkill", ["/PID", String(p.pid), "/T", "/F"], { windowsHide: true }); }, 8000); }
        guiJson(res, 200, { ok: true }); return true;
      }
      if (m[2] === "tai-lai") {                  // tải lại clip một cảnh; đang chạy thì bỏ lượt tải đang kẹt, mở lại ngay
        const i = Number((await docBody(req)).i);
        if (!dsCanh(r).includes(i) || !r.canhUrl?.[i] || !r.canhAcc?.[i]) { guiJson(res, 409, { loi: "Cảnh này chưa có clip trên Muse để tải" }); return true; }
        if (r.trangThai === "dang-chay") {
          const p = dangChay.get(r.id)?.p;
          if (!p || r.canhTt?.[i] !== "cho-tai") { guiJson(res, 409, { loi: "Cảnh này chưa tới lúc tải" }); return true; }
          p.stdin.write(`tai ${i + 1}\n`); guiJson(res, 200, { ok: true }); return true;
        }
        guiJson(res, 200, { ok: true });
        chayViec(r, i); return true;
      }
      if (m[2] === "tao-lai") {                  // Muse tạo clip khác cho một cảnh, tốn lượt; xong thì tự ghép lại
        const b = await docBody(req), i = Number(b.i);
        if (!dsCanh(r).includes(i) || !r.loi?.length || !["xong", "loi", "cho-duyet"].includes(r.trangThai)) { guiJson(res, 409, { loi: "Cảnh này chưa tạo lại được lúc này" }); return true; }
        const saiChu = r.trangThai === "xong" ? "" : luuChu(r, b);
        if (saiChu) { guiJson(res, 400, { loi: saiChu }); return true; }
        guiJson(res, 200, { ok: true });
        chayViec(r, i, true); return true;
      }
      if (m[2] === "xoa") {
        if (r.trangThai === "dang-chay") { guiJson(res, 409, { loi: "Đang chạy, chờ xong rồi xoá" }); return true; }
        ds = ds.filter((x) => x !== r); luu(); phat("review-xoa", { id: r.id });
        guiJson(res, 200, { ok: true }); return true;
      }
      if (m[2] === "sua-loi") {                  // mở lại lời nói; chỉ cảnh nào đổi lời mới tạo lại
        if (r.trangThai !== "xong") { guiJson(res, 409, { loi: "Video này chưa xong" }); return true; }
        r.trangThai = "cho-duyet"; bao(r);
        guiJson(res, 200, r); return true;
      }
      if (m[2] === "lam-lai") {                  // bản mới cùng ảnh, lời và cảnh; bản cũ giữ nguyên
        if (!r.loi?.length || r.trangThai === "dang-chay") { guiJson(res, 409, { loi: "Video này đang chạy, chờ xong rồi làm lại" }); return true; }
        const { ten, giong, mien, khung, anhNguoi, anhSp, dongBo, nguoi, doMac, boiCanh, canh2, nhac, loi, canh, kichBan, chon, app, soCanh: so, anhDo, anhCanh, anhMon, khungCanh, hieuUng, loiGoc, hien, mv, daiMv, tuGiay, loiBai, mau, canhPhu } = r;
        const moi = { id: maMoi(), luc: gioVN(), ten, giong, mien, khung, anhNguoi, anhSp, dongBo, nguoi, doMac, boiCanh, canh2, loi: [...loi], canh: [...canh], kichBan: structuredClone(kichBan), chon, trangThai: "cho-duyet", ...(app ? { app, soCanh: so, anhDo, anhCanh, anhMon, khungCanh, hieuUng, loiGoc, hien, ...(mv ? { mv: structuredClone(mv), daiMv, tuGiay, loiBai, mau, canhPhu } : {}) } : {}) };
        if (nhac) { fs.mkdirSync(path.join(THU_MUC, moi.id), { recursive: true }); fs.copyFileSync(path.join(THU_MUC, r.id, nhac), path.join(THU_MUC, moi.id, nhac)); moi.nhac = nhac; }
        if (req.ngoai) moi.chuViec = req.ngoai.ten;
        ds.unshift(moi); bao(moi);
        guiJson(res, 200, moi); return true;
      }
      if (!["cho-duyet", "loi"].includes(r.trangThai)) { guiJson(res, 409, { loi: "Video này đang chạy hoặc đã xong" }); return true; }
      if (m[2] === "viet-lai") {                 // xin 3 hướng khác; chưa tạo cảnh nào nên không tốn lượt Muse
        r.trangThai = "viet-loi"; delete r.loiChu; bao(r);
        guiJson(res, 200, r);
        vietLoi(r); return true;
      }
      if (m[2] === "chon") {                     // chọn 1 trong 3 kịch bản; chữ đang sửa dở ở kịch bản cũ được giữ lại
        const b = await docBody(req), k = r.kichBan?.[b.i];
        if (!k) { guiJson(res, 400, { loi: "Không có kịch bản này" }); return true; }
        const cu = r.kichBan[r.chon];
        if (cu && Array.isArray(b.loi) && b.loi.length) { cu.loi = b.loi.map((c) => String(c).slice(0, 400)); if (b.canh?.length === soCanh(r)) cu.canh = b.canh.map((c) => String(c).slice(0, 800)); }
        chonKb(r, Number(b.i)); bao(r);
        guiJson(res, 200, r); return true;
      }
      const b = await docBody(req);
      if (!r.loi?.length) { guiJson(res, 400, { loi: "Chọn 1 trong 3 kịch bản trước" }); return true; }
      const saiChu = luuChu(r, b);
      if (saiChu) { guiJson(res, 400, { loi: saiChu }); return true; }
      // Clip đang có nói lời khác (hoặc clip kiểu cũ không có tiếng nói) ⇒ tạo lại cảnh đó
      noiCua(r).forEach((x, i) => { if (r.loiGui?.[i] === x && (!r.canhGui?.[i] || r.canhGui[i] === r.canh[i])) return; if (r.clip?.[i]) r.clip[i] = null; if (r.canhUrl?.[i]) r.canhUrl[i] = null; });
      delete r.canhBao;
      guiJson(res, 200, { ok: true });
      chayViec(r);
      return true;
    }
    return false;
  }
  // Mỗi acc: bao nhiêu video đã ghép xong, trung bình một video tốn bao nhiêu % token (chỉ tính video có số đo)
  xuLy.demViec = () => ds.map((r) => ({ xongLuc: r.video ? r.xongLuc || r.luc || "" : null, lam: ["dang-chay", "viet-loi"].includes(r.trangThai) }));
  xuLy.thongKe = () => {
    const tk = {};
    for (const r of ds) { const a = r.video && r.canhAcc?.find(Boolean); if (!a) continue; const t = (tk[a] ||= { so: 0, tong: 0, n: 0 }); t.so++; if (r.ton && r.trangThai === "xong") { t.tong += r.ton; t.n++; } }
    return Object.fromEntries(Object.entries(tk).map(([a, t]) => [a, { so: t.so, ton: t.n ? Math.round(t.tong / t.n) : null }]));
  };
  return xuLy;
}
