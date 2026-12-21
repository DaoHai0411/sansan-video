// Ba app nói theo chủ đề: Phong Thủy, Đạo Lý, Nấu Ăn. Khác Review sản phẩm: không cần ảnh sản phẩm, có ảnh quần áo muốn mặc,
// chọn 10 / 20 / 30 giây (mỗi 10 giây một cảnh), tự viết lời được. Lời cảnh i là loi[i].
import { MIEN, taGiong } from "./giong.mjs";
import { duKien } from "./tuoi.mjs";

export const APP = {
  mv: { oTen: "tên bài hát" },                 // phần riêng nằm ở mv.mjs
  "phong-thuy": { oTen: "chủ đề", chu: [30, 34], nghe: "người chia sẻ kiến thức phong thủy, tử vi dân gian",
    noi: "nơi quay hợp chủ đề và ấm cúng: phòng khách có bàn trà gỗ và cây xanh, bàn làm việc gọn, hiên nhà có chậu kim ngân, phòng ngủ sáng… Có bàn phong thủy bày vài món gọn gàng. Không bàn thờ, không nhang khói, không áo thầy cúng",
    canh: "người mẫu ngồi sau bàn phong thủy, nói chuyện với máy quay, tay ra hiệu theo lời, có lúc chỉ hoặc chạm nhẹ vào một món trên bàn hợp với lời",
    loi: (r, nam) => { const d = duKien(r.ten, nam); return `DỮ KIỆN ĐÃ TÍNH SẴN, chỉ được dùng đúng những điều này khi nói về tuổi, mệnh, con giáp, hướng, màu; KHÔNG tự tính, KHÔNG nói điều trái với bảng này:
${d.chu}
Đoạn đầu trả lời thẳng vào câu hỏi hoặc gợi tò mò đúng câu hỏi đó; các đoạn sau nói rõ từng ý, có lý do ngắn gọn.
Nhắc con giáp thì viết hoa và có chữ "tuổi" phía trước (tuổi Quý Mùi, tuổi Ngọ); nhắc mệnh thì viết "mệnh Mộc"; nhắc hướng thì viết "hướng Đông Nam". Năm sinh viết bằng chữ, đọc đủ: "${"hai ngàn không trăm lẻ ba"}".
Nói rõ một lần đây là theo quan niệm dân gian. KHÔNG hứa chắc giàu có, khỏi bệnh, đổi vận; KHÔNG dọa xui rủi, chết chóc, ly tan; tuổi kỵ thì nói nhẹ nhàng là nên nhường nhịn, tìm hiểu kỹ. KHÔNG bán vật phẩm.`; } },
  "dao-ly": { oTen: "chủ đề", chu: [26, 31], nghe: "người từng trải, kể chuyện đời và chiêm nghiệm",
    noi: "nơi quay yên tĩnh, có chiều sâu: hiên nhà lúc chiều, quán cà phê vắng, bờ sông hoàng hôn, bên cửa sổ có mưa, ghế đá công viên…",
    canh: "người mẫu ngồi hoặc đứng nói chậm rãi với máy quay, ánh mắt chân thành, có lúc nhìn xa rồi quay lại ống kính",
    loi: () => `Đoạn đầu mở bằng một tình huống đời thật rất cụ thể, ai nghe cũng thấy mình trong đó; đoạn cuối chốt bằng một câu đắt, ngắn, dễ nhớ.
Nói như người trong nhà tâm sự, không lên lớp, không ra lệnh "hãy", "phải"; không chép câu nói nổi tiếng, không gán câu nói cho nhân vật có thật.
"hien" của mỗi đoạn: đúng 1 mục là câu hoặc vế đắt nhất trong đoạn đó, 5–14 chữ, "khi" chép nguyên văn từ "loi", "chu" giống hệt "khi" và viết hoa chữ đầu, "loai": "cau".` },
  "nau-an": { oTen: "tên món", chu: [30, 34], nghe: "người nấu ăn ngon chia sẻ công thức nhà làm",
    noi: "gian bếp gia đình sáng sủa, sạch, có đồ thật: bếp, nồi, thớt, rổ rau",
    canh: "",
    loi: (r) => `Công thức phải ĐÚNG và nấu được thật cho món "${r.ten}": nguyên liệu, định lượng, thứ tự, thời gian, lửa. Thịt, cá, trứng phải được nấu chín.
${{ 1: "Đoạn duy nhất: món gì, nguyên liệu chính, bước quyết định vị ngon.", 2: "Đoạn 1: món gì và nguyên liệu chính kèm định lượng. Đoạn 2: các bước nấu chính, lửa, thời gian, thành phẩm ra sao.", 3: "Đoạn 1: món gì, nguyên liệu chính kèm định lượng. Đoạn 2: các bước nấu chính, lửa và thời gian. Đoạn 3: mẹo cho ngon, thành phẩm ra sao, rủ mọi người nấu thử." }[r.soCanh]}
"hien" của mỗi đoạn: 2–4 mục theo thứ tự xuất hiện trong lời. Nguyên liệu: "loai": "nguyen-lieu", "chu" là tên kèm lượng viết bằng số, ngắn (ví dụ "Thịt ba chỉ 500g"). Bước nấu: "loai": "buoc", "chu" 2–5 chữ (ví dụ "Kho lửa nhỏ 40 phút"). "khi" là cụm 2–5 chữ chép NGUYÊN VĂN từ "loi" ngay chỗ nhắc tới.` },
};
const soChu = (x) => String(x).split(/\s+/).filter(Boolean).length;
// Nấu ăn 3 cảnh: cảnh giữa quay cận tay đang nấu, đầu và cuối thấy người
export const laTay = (r, i) => r.app === "nau-an" && r.soCanh === 3 && i === 1;

// Chia lời tự viết thành n đoạn gần bằng nhau, ưu tiên cắt ở cuối câu rồi tới dấu phẩy, không đoạn nào quá max chữ
export function chiaLoi(chu, n, max = 36) {
  const tu = String(chu).replace(/\s+/g, " ").trim().split(" "), N = tu.length; if (n === 1) return [tu.join(" ")];
  const y = N / n, phat = (i) => (/[.!?…]["”]?$/.test(tu[i - 1]) ? 0 : /[,;:]$/.test(tu[i - 1]) ? 14 : 70), nho = new Map();
  const tim = (tu0, k) => { const khoa = tu0 * 10 + k; if (nho.has(khoa)) return nho.get(khoa); let tot = [Infinity, null]; if (k === 1) { const d = N - tu0; tot = d > 0 && d <= max ? [(d - y) ** 2, [N]] : tot; } else for (let i = tu0 + 1; i < N && i - tu0 <= max; i++) { const [g, c] = tim(i, k - 1), v = (i - tu0 - y) ** 2 + phat(i) + g; if (v < tot[0]) tot = [v, [i, ...c]]; } nho.set(khoa, tot); return tot; };
  const cat = tim(0, n)[1] || Array.from({ length: n }, (_, i) => Math.round(y * (i + 1))); let a = 0;
  return cat.map((b) => { const x = tu.slice(a, b).join(" "); a = b; return x; });
}

// Ảnh gửi kèm: quần áo, khung cảnh, món ăn. Lúc viết kịch bản thì ảnh người mẫu để cuối, lúc tạo clip thì để đầu.
const TEN_VAI = { do: "quần áo muốn mặc", canh: "khung cảnh nơi quay", mon: "món ăn thành phẩm" };
export const vaiAnh = (r) => [...(r.anhDo || []).map(() => "do"), ...(r.anhCanh || []).map(() => "canh"), ...(r.anhMon || []).map(() => "mon")];
const taAnh = (r) => { const v = vaiAnh(r); return v.length ? `Có ${v.length + 1} ảnh đính kèm: ${v.map((x, i) => `ảnh ${i + 1} là ${TEN_VAI[x]}`).join(", ")}, ảnh ${v.length + 1} (cuối cùng) là người mẫu. Nhìn kỹ từng ảnh rồi mới tả.` : "Tin này có MỘT ảnh đính kèm: đó là người mẫu. Nhìn kỹ ảnh rồi mới tả."; };
const NGOI = (r) => (r.app === "phong-thuy" ? "Người mẫu NGỒI sau bàn, mặt bàn và đồ trên bàn nằm ở phía trước, thấy rõ; ngồi yên một chỗ suốt video, không đứng dậy, không đi lại." : "");
export function loiDanApp(r, namNay) {
  const a = APP[r.app], n = r.soCanh, m = MIEN[r.mien] || MIEN.nam, [it, nhieu] = a.chu, tuViet = !!r.loiGoc;
  const canh = r.app === "nau-an" ? (n === 3 ? "cảnh 1 người mẫu đứng ở bếp cạnh nguyên liệu nói với máy quay; cảnh 2 cận cảnh BÀN TAY đang nấu đúng bước trong lời, thấy rõ đồ ăn trong nồi chảo, không thấy mặt; cảnh 3 người mẫu cầm hoặc đứng cạnh món đã xong, mỉm cười" : "người mẫu vừa nấu vừa nói với máy quay, thấy rõ nguyên liệu hoặc món ăn đúng với lời; cảnh cuối thấy món đã xong") : `mỗi cảnh ${a.canh}`;
  return `Chỉ trả lời bằng chữ: KHÔNG tạo video, KHÔNG tạo ảnh, KHÔNG tạo tệp, không hỏi lại. Viết ngay trong tin trả lời này.
Bạn là ${a.nghe}, viết kịch bản video ${n * 10} giây kiểu TikTok/Reels, người mẫu ${r.giong === "nam" ? "nam" : "nữ"} tự nói trước máy quay.
${r.app === "nau-an" ? "Tên món" : "Chủ đề"}: ${r.ten}
${taAnh(r)} Tả người mẫu và bộ đồ để các cảnh quay giống hệt nhau. Chỉ tả ĐÚNG cái thấy trong ảnh (tóc thẳng hay xoăn, dài tới đâu, áo màu gì, kiểu gì), không đoán, không tô thêm; bỏ qua đồ vật đang cầm.
${tuViet ? `LỜI NÓI ĐÃ CÓ SẴN, GIỮ NGUYÊN TỪNG CHỮ, không sửa, không thêm bớt:
${r.loiGoc.map((x, i) => `Đoạn ${i + 1}: "${x}"`).join("\n")}
Việc của bạn là tả cảnh quay hợp với từng đoạn${r.app === "phong-thuy" ? "" : ` và điền "hien"`}. Chỉ trả về 1 hướng.` : `Viết 3 HƯỚNG kịch bản khác hẳn nhau về cách mở đầu và góc nhìn. ${m.viet}
Lời nói:
${a.loi(r, namNay)}`}
${tuViet && r.app !== "phong-thuy" ? a.loi(r, namNay).split("\n").at(-1) : ""}
Trả về DUY NHẤT một JSON đúng cú pháp, đặt trong khối mã, dạng:
{"nguoi": "kiểu tóc, màu tóc, trang điểm, 10–20 chữ", "doMac": "${r.anhDo?.length ? "từng món trong ảnh quần áo muốn mặc" : "từng món người mẫu đang mặc"}: loại, màu, kiểu cổ, kiểu tay, chi tiết, 15–35 chữ", "kichBan": [{"ten": "tên hướng, 2–4 chữ", "boiCanh": "MỘT nơi quay duy nhất cho cả video: phòng gì hoặc chỗ nào, màu tường, từng đồ vật phía sau và nằm bên nào, ánh sáng từ đâu, 25–40 chữ", ${tuViet ? "" : `"loi": ["đoạn 1"${n > 1 ? ", …" : ""}], `}"canh": ["cảnh 1"${n > 1 ? ", …" : ""}]${r.app === "phong-thuy" ? "" : `, "hien": [[{"khi": "cụm chữ trong đoạn 1", "chu": "chữ hiện lên", "loai": "…"}]${n > 1 ? ", …" : ""}]`}}${tuViet ? "" : ", …đủ 3 hướng"}]}
Mỗi mảng "canh"${tuViet ? "" : `, "loi"`}${r.app === "phong-thuy" ? "" : `, "hien"`} có ĐÚNG ${n} phần tử.
${tuViet ? "" : `Mỗi đoạn "loi" nói trong một cảnh 10 giây, BẮT BUỘC từ ${it} đến ${nhieu} chữ (mỗi tiếng là một chữ), ít hơn thì clip bị im lặng, nhiều hơn thì nói không kịp. Đếm lại từng đoạn trước khi trả lời.
Lời là LỜI NÓI MIỆNG, mỗi đoạn là một mạch nói liền hơi, các ý nối bằng từ nối (mà, thì, tại vì, nên là…), không câu cụt, không dấu ba chấm, tối đa 3 dấu phẩy. Các đoạn nối nhau thành một câu chuyện. Số viết bằng chữ. Không dùng từ tiếng Anh. Không nghe như đọc quảng cáo.
Ví dụ giọng kể đúng kiểu (chỉ học cách nói, đừng chép): "${m.mau}"
`}"canh" là mô tả cho AI tạo clip 10 giây: ${canh}. Mỗi cảnh 1–2 câu: hành động, ánh sáng, chuyển động máy quay, khớp với lời của đoạn đó. Nơi quay: ${a.noi}. ${r.khungCanh ? `Nơi quay ĐÃ CHỌN, "boiCanh" chép lại đúng ý này, không đổi: ${r.khungCanh}.` : r.anhCanh?.length ? `Nơi quay ĐÃ CHỌN là đúng chỗ trong ảnh khung cảnh, "boiCanh" tả lại ảnh đó thật kỹ: đồ vật nào nằm bên nào, màu gì.` : `Tự nghĩ khung cảnh đẹp, hợp với chủ đề và từng hướng${r.app === "phong-thuy" ? ", BẮT BUỘC có bàn phong thủy: kể rõ 4–6 món trên bàn (la bàn phong thủy, tượng linh vật nhỏ, ấm trà, cây nhỏ, đá, sách cổ…), món nào nằm bên nào" : ""}; "boiCanh" được dài tới 60 chữ.`} ${NGOI(r)} Mọi cảnh ở đúng nơi ghi trong "boiCanh", "canh" không tả lại nơi quay.
"canh" KHÔNG nhắc quần áo, kiểu tóc, không nhắc chữ hay hình vẽ trên màn hình. Chỉ in ra JSON, không thêm câu nào khác.`.replace(/\n{2,}/g, "\n");
}

const gonCau = (x, d = 300) => String(x || "").trim().replace(/\.$/, "").slice(0, d);
const docHien = (h, n) => Array.from({ length: n }, (_, i) => (Array.isArray(h?.[i]) ? h[i] : []).filter((x) => x?.khi && x?.chu).slice(0, 6).map((x) => ({ khi: gonCau(x.khi, 120), chu: gonCau(x.chu, 90), loai: String(x.loai || "").trim() })));
export function docKichBanApp(r, j) {
  const n = r.soCanh, ds = (j.kichBan || []).slice(0, r.loiGoc ? 1 : 3).map((k) => ({ ten: gonCau(k.ten, 40) || "Lời tự viết", loi: r.loiGoc ? [...r.loiGoc] : (k.loi || []).map((x) => String(x).trim()), canh: (k.canh || []).map(String), boiCanh: [k.boiCanh].flat().filter(Boolean).map((x) => gonCau(x)), hien: docHien(k.hien, n) }));
  if (ds.length !== (r.loiGoc ? 1 : 3) || ds.some((k) => k.loi.length !== n || k.canh.length !== n || k.loi.some((x) => !x) || !k.boiCanh.length)) throw new Error("Muse trả sai khuôn");
  return ds;
}
export function canhMacDinhApp(r) {
  const noi = { "phong-thuy": "Phòng khách ấm cúng có bàn trà gỗ, cây xanh phía sau, ánh sáng dịu từ cửa sổ bên trái", "dao-ly": "Hiên nhà yên tĩnh buổi chiều, phía sau có cây xanh, nắng vàng nhạt chiếu nghiêng", "nau-an": "Gian bếp gia đình sáng sủa, phía sau có kệ gia vị và rổ rau, ánh sáng ban ngày" }[r.app];
  return { ten: "Lời tự viết", loi: [...r.loiGoc], boiCanh: [r.khungCanh || noi], hien: docHien(null, r.soCanh),
    canh: r.loiGoc.map((_, i) => (laTay(r, i) ? `Cận cảnh bàn tay đang nấu món ${r.ten} trong nồi chảo trên bếp, thấy rõ đồ ăn, máy quay đẩy chậm vào.` : r.app === "nau-an" ? `Người mẫu đứng ở bếp cạnh món ${r.ten}, vừa làm vừa nói với máy quay, máy quay đứng yên ngang ngực.` : "Người mẫu nói chuyện với máy quay từ ngực trở lên, tay ra hiệu nhẹ theo lời, máy quay tiến rất chậm.")) };
}

// Lời gửi Muse để tạo clip một cảnh
// khung = true: có ảnh chụp từ cảnh đã làm xong kèm theo, cảnh này phải giống hệt ảnh đó (chữ tả thôi thì Muse đổi tóc, đổi phòng, đo 21/12)
export function moTaApp(r, i, canh, loi, khung = false) {
  const n = r.soCanh, tay = laTay(r, i), cham = r.app === "dao-ly", v = khung ? ["khung", ...(r.anhMon || []).map(() => "mon")] : vaiAnh(r);
  const noi = r.khungCanh || (r.anhCanh?.length ? "" : [r.boiCanh].flat().filter(Boolean)[0]) || "", nam = r.giong === "nam", nDo = v.includes("do"), nCanh = v.includes("canh");
  const NOI_ANH = { do: "là QUẦN ÁO cần mặc: người mẫu mặc đúng bộ này, đúng màu, đúng kiểu; chỉ lấy bộ đồ, không lấy người hay phông nền trong ảnh đó", canh: "là KHUNG CẢNH nơi quay: quay đúng chỗ này, đúng từng đồ vật và vị trí của nó", mon: `là món "${r.ten}" lúc hoàn thành: món ăn trong video phải giống vậy`,
    khung: "là KHUNG HÌNH CẮT TỪ CẢNH TRƯỚC của chính video này: clip mới phải trông như quay tiếp ngay sau đó, GIỐNG HỆT về khuôn mặt, kiểu tóc, độ thẳng hay xoăn và độ dài tóc, quần áo, căn phòng, bàn và từng món đồ, vị trí đồ vật, ánh sáng, màu hình" };
  return [
    `Ảnh đính kèm thứ nhất là người mẫu: giữ đúng khuôn mặt, kiểu tóc.${v.map((x, k) => ` Ảnh thứ ${k + 2} ${NOI_ANH[x]}.`).join("")}`,
    tay ? "Cảnh này chỉ cần bàn tay và đồ ăn, không cần thấy mặt người mẫu." : "",
    canh,
    r.app === "nau-an" ? "Đồ ăn trông thật, đúng nguyên liệu, tươi ngon, có hơi nóng khi đang nấu. Tay cầm dao, muỗng, đũa đúng cách." : `${r.app === "phong-thuy" ? "Khung hình lấy từ mặt bàn trở lên: mặt người mẫu ở nửa trên và thấy rõ, mặt bàn cùng đồ trên bàn ở phần dưới." : "Khung hình từ ngực trở lên, mặt người mẫu ở nửa trên khung hình và thấy rõ, hai tay để thấp."} ${NGOI(r)} Hình phủ kín khung, không có dải màu hay khoảng trống.`,
    [n > 1 ? "QUAN TRỌNG: clip này là một đoạn của MỘT video quay liền một lần với các clip khác, nên phải giống hệt nhau:" : "Yêu cầu:",
      `- Người: đúng người trong ảnh thứ nhất${r.nguoi ? `: ${r.nguoi}` : ""}. Giữ nguyên khuôn mặt, kiểu tóc, độ thẳng hay xoăn của tóc, trang điểm; chữ tả khác ảnh thì theo ảnh.`,
      `- Quần áo: ${khung ? "mặc ĐÚNG bộ đồ trong khung hình cắt từ cảnh trước" : nDo ? "mặc ĐÚNG bộ đồ trong ảnh quần áo" : "mặc ĐÚNG bộ đồ đang mặc trong ảnh thứ nhất"}${r.doMac ? `: ${r.doMac}` : ""}. Không đổi kiểu, không đổi màu, không thêm trang sức.${tay ? " Thấy tay áo thì phải là tay áo của bộ này." : ""}`,
      khung || nCanh || noi ? `- Nơi quay: ${khung ? "đúng căn phòng trong khung hình cắt từ cảnh trước" : nCanh ? "đúng chỗ trong ảnh khung cảnh" : ""}${(khung || nCanh) && noi ? ": " : ""}${noi}. Đúng một chỗ này, cùng đồ vật phía sau, cùng ánh sáng, cùng tông màu với các clip khác.` : "",
      `- Giọng: cùng MỘT người nói, ${nam ? "giọng nam trung trầm vừa" : "giọng nữ trung, không the thé"}, ${cham ? "tốc độ chậm rãi khoảng 3,3 chữ mỗi giây" : "tốc độ vừa phải khoảng 4 chữ mỗi giây"}, cùng độ cao và độ ấm từ đầu tới cuối, thu bằng cùng một micro gần miệng.`,
      "Nếu mô tả cảnh ở trên nói khác về quần áo hay nơi quay thì theo đoạn này."].filter(Boolean).join("\n"),
    tay ? "Video có tiếng: chính người mẫu vừa nấu vừa nói bằng tiếng Việt, không thấy mặt, tiếng nói gần máy như quay thật." : "Video có tiếng: người mẫu nhìn thẳng ống kính và TỰ NÓI thành tiếng bằng tiếng Việt, miệng cử động khớp từng chữ.",
    `Nói đúng nguyên văn, không thêm bớt, không nói lặp lại câu nào, nói đúng MỘT lần:\n"${loi}"`,
    `Giọng: ${taGiong(r)}. ${cham ? "Đang tâm sự với người thân, trầm, ấm, từ tốn, có sức nặng ở câu cuối, có hơi thở thật" : "Đang kể cho bạn thân nghe, KHÔNG phải đọc kịch bản: có hơi thở thật, chỗ nhanh chỗ chậm, lên xuống giọng theo cảm xúc, nhấn vào chữ quan trọng, hơi cười trong giọng"}, các chữ nối vào nhau tự nhiên. Không đọc rời từng chữ, không ngắt đều sau mỗi dấu phẩy, không giọng quảng cáo, không giọng đọc máy.`,
    tay ? "" : `Mặt và tay cử động theo lời: chớp mắt, nhướn mày, gật nhẹ, ${cham ? "ánh mắt chân thành, cử chỉ ít và chậm" : "tay ra hiệu tự nhiên"}, không đứng yên một dáng.`,
    `Bắt đầu nói ngay từ khung hình đầu tiên và nói LIỀN MẠCH suốt clip: các câu nối sát nhau, chỗ dấu chấm dấu phẩy chỉ lấy hơi ngắn, không dừng quá nửa giây. Lời kéo tới khoảng giây thứ 9 mới hết, xong lời trước khi hết clip. Hết câu cuối thì ${tay ? "im lặng" : cham ? "nhìn ống kính, im lặng" : "ngậm miệng mỉm cười, im lặng"} tới hết clip, tuyệt đối không nói thêm chữ nào ngoài lời trên.`,
    `Âm thanh chỉ có giọng nói này và ${r.app === "nau-an" ? "tiếng bếp nấu nhỏ" : "tiếng nền rất nhẹ của nơi quay"}, không nhạc nền, không có giọng người khác. KHÔNG có chữ, phụ đề, biểu tượng, hình vẽ hay logo trên hình.`,
  ].filter(Boolean).join("\n");
}
