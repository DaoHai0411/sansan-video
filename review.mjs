// App "Review sản phẩm": ảnh người + ảnh sản phẩm + thông tin → video review ~30 giây.
// Các bước: viết lời (Claude, hỏng thì ghép theo khung 5 câu) → anh duyệt → Muse tạo 3 clip 10 giây, người mẫu tự nói lời
// → ghép 3 clip giữ tiếng gốc (+ nhạc nền) bằng ffmpeg. Mỗi bước lưu vào data/review.json để máy chủ tắt vẫn còn.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

// Anh Hải chọn 19/12/2026: người mẫu tự nói trong clip Muse (khớp miệng, mượt), không lồng giọng máy. Tả giọng y hệt ở cả 3 cảnh cho giống nhau.
const GIONG = {
  nu: "nữ khoảng 23 tuổi, người Sài Gòn (giọng miền Nam Việt Nam), giọng trong, ấm và tươi, cao độ vừa, tốc độ nói vừa phải",
  nam: "nam khoảng 26 tuổi, người Sài Gòn (giọng miền Nam Việt Nam), giọng ấm, gần gũi, cao độ vừa, tốc độ nói vừa phải",
};
const CHU_TOI_DA = 36;            // clip 10 giây: đo 19/12 nói 31 chữ hết 9,1 giây
const KICH_THUOC = { "9:16": [720, 1280], "16:9": [1280, 720] };
const CHUYEN = 0.4;               // giây mờ chuyển giữa hai clip

// Câu nào nói ở cảnh nào: cảnh 1 = mở đầu + giới thiệu, cảnh 3 = giá + mời mua, cảnh 2 = phần giữa. (index.html có bản sao để tính token)
export function nhomCanh(loi) {
  const c = (loi || []).map((x) => String(x).trim()).filter(Boolean), n = c.length;
  const a = n >= 4 ? 2 : 1, b = n >= 5 ? n - 2 : Math.max(a, n - 1);
  return [c.slice(0, a), c.slice(a, b), c.slice(b)].map((x) => x.join(" "));
}
const soChu = (x) => x.split(/\s+/).filter(Boolean).length;

const LOI_DAN = `Bạn viết kịch bản video review sản phẩm bán hàng dài 30 giây, giọng nữ miền Nam nói chuyện tự nhiên, thân thiện kiểu TikTok/Reels.
Viết như người Sài Gòn nói: dùng nha, nè, á, dữ lắm, mấy bạn, coi, vô, liền, thôi… vừa phải, mỗi câu tối đa một hai từ; không dùng nhé, ạ, vậy đấy, cực kỳ.
Số và phần trăm viết bằng chữ để đọc đúng (278.000đ → hai trăm bảy mươi tám ngàn; 52% → năm mươi hai phần trăm).
Trả về DUY NHẤT một JSON, không markdown, dạng:
{"loi": ["câu 1", "câu 2", "câu 3", "câu 4", "câu 5"], "canh": ["cảnh 1", "cảnh 2", "cảnh 3"]}
"loi" là 5 câu đọc nối tiếp, tổng 75–90 chữ:
1. Câu dẫn chạm đúng vấn đề của người xem, kết bằng "khoan lướt vội nha" hoặc tương tự (dưới 12 chữ).
2. Giới thiệu sản phẩm là gì.
3. Công dụng nổi bật, dựa ĐÚNG thông tin người bán đưa, không bịa công dụng, không hứa chữa bệnh.
4. Giá và mức giảm (nếu có).
5. Kêu gọi bấm giỏ hàng coi giá.
Câu 1 + câu 2 tối đa 32 chữ; câu 3 tối đa 30 chữ; câu 4 + câu 5 tối đa 32 chữ.
"canh" là 3 mô tả cảnh tiếng Việt cho AI tạo clip 10 giây (người mẫu trong ảnh + sản phẩm trong ảnh):
cảnh 1 người mẫu cầm sản phẩm giới thiệu; cảnh 2 cận cảnh sản phẩm trên bàn, có tay cầm lên; cảnh 3 người mẫu cầm sản phẩm mỉm cười khuyên dùng.
Mỗi cảnh 1–2 câu: bối cảnh hợp sản phẩm, hành động, ánh sáng, chuyển động máy quay. Không nhắc chữ trên màn hình.`;

function canhMacDinh(ten) {
  return [
    `Người mẫu đứng trong không gian sáng sủa, sạch sẽ, hai tay cầm ${ten} đưa lên ngang mặt, mỉm cười nói chuyện với máy quay như đang giới thiệu. Cảnh trung, máy quay đẩy chậm vào.`,
    `Cận cảnh ${ten} đặt trên mặt bàn trắng sáng, phía trước có lá cây xanh mờ; một bàn tay cầm sản phẩm lên, xoay nhẹ cho thấy rõ nhãn. Máy quay trượt ngang chậm, ánh sáng mềm.`,
    `Người mẫu trong căn phòng sáng có hoa, cầm ${ten} trước ngực, mỉm cười, gật đầu, tay chỉ vào sản phẩm như khuyên dùng. Cảnh trung cận, máy quay ổn định.`,
  ];
}

function loiMacDinh({ ten, congDung, gia, giam }) {
  const cd = congDung.trim().replace(/\s+/g, " ");
  return [
    "Khoan lướt vội nha, món này đáng coi lắm nè!",
    `Nay mình giới thiệu cho mấy bạn ${ten} nè, món này dạo này nhiều người hỏi dữ lắm.`,
    /[.!?…]$/.test(cd) ? cd : `${cd}.`,
    gia ? `Giá đang có ${gia} thôi${giam ? `, giảm tới ${giam} lận` : ""}.` : "Giá đang tốt lắm nha.",
    "Bạn nào đang cần thì bấm vô giỏ hàng coi giá liền nha!",
  ];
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
const doDai = async (tep) => Number((await chay("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", tep])).trim());

export function taoAppReview({ DATA, THU_MUC_VIDEO, THU_MUC_ANH, taoVideo, phat, luuAnh, hoiClaude, maMoi, gioVN }) {
  const TEP = path.join(DATA, "review.json");
  const THU_MUC = path.join(DATA, "review");
  fs.mkdirSync(THU_MUC, { recursive: true });
  let ds = [];
  try { ds = JSON.parse(fs.readFileSync(TEP, "utf8")); } catch { ds = []; }
  for (const r of ds) {
    if (r.trangThai === "viet-loi") { r.loi = loiMacDinh(r); r.canh = canhMacDinh(r.ten); r.trangThai = "cho-duyet"; }
    if (r.trangThai === "dang-chay") {
      r.trangThai = "loi";
      r.loiChu = "Máy chủ tắt khi đang chạy. Clip đang tạo dở có thể đã gửi Muse — bấm Chạy tiếp để làm nốt các bước còn lại.";
    }
  }
  const luu = () => { fs.writeFileSync(TEP + ".tmp", JSON.stringify(ds, null, 1)); fs.renameSync(TEP + ".tmp", TEP); };
  const bao = (r) => { luu(); phat("review", r); };
  luu();

  async function vietLoi(r) {
    try {
      const tra = await hoiClaude(LOI_DAN, [`Tên sản phẩm: ${r.ten}`, `Công dụng / điểm nổi bật: ${r.congDung}`,
        `Giá bán: ${r.gia || "(không ghi)"}`, `Mức giảm: ${r.giam || "(không ghi)"}`].join("\n"));
      const j = JSON.parse(tra.slice(tra.indexOf("{"), tra.lastIndexOf("}") + 1));
      if (!Array.isArray(j.loi) || j.loi.length < 3 || !Array.isArray(j.canh) || j.canh.length !== 3) throw new Error("Claude trả sai khuôn");
      r.loi = j.loi.map(String); r.canh = j.canh.map(String);
    } catch (e) {
      r.loi = loiMacDinh(r); r.canh = canhMacDinh(r.ten);
      r.canhBao = `Claude không viết được (${String(e.message).slice(0, 120)}) — đang dùng lời ghép sẵn, anh sửa lại cho hay rồi bấm Tạo video`;
    }
    r.trangThai = "cho-duyet"; bao(r);
  }

  async function chayViec(r) {
    r.trangThai = "dang-chay"; delete r.loiChu; r.batDau = Date.now(); bao(r);
    try {
      const anh = [r.anhNguoi, ...r.anhSp].map((a) => path.join(THU_MUC_ANH, a));
      r.clip ||= [];
      const thuMuc = path.join(THU_MUC, r.id);
      fs.mkdirSync(thuMuc, { recursive: true });
      const noi = nhomCanh(r.loi);
      const thieu = () => [0, 1, 2].filter((i) => !(r.clip[i] && fs.existsSync(path.join(THU_MUC_VIDEO, r.clip[i]))));
      const moTaCanh = (i) => [
        `Ảnh đính kèm thứ nhất là người mẫu: giữ đúng khuôn mặt, kiểu tóc. ${r.anhSp.length > 1 ? `${r.anhSp.length} ảnh sau` : "Ảnh thứ hai"} là sản phẩm "${r.ten}": giữ đúng bao bì, nhãn chữ, màu sắc, hình dáng.`,
        i === 1 ? "Cảnh này chỉ cần sản phẩm và bàn tay, không cần thấy mặt người mẫu." : "",
        r.canh[i],
        i === 1 ? "Video có tiếng: giọng người mẫu nói bằng tiếng Việt phía sau hình (không thấy người nói)."
          : "Video có tiếng: người mẫu nhìn thẳng ống kính và TỰ NÓI thành tiếng bằng tiếng Việt, miệng cử động khớp từng chữ.",
        `Nói đúng nguyên văn, không thêm bớt, không lặp:\n"${noi[i]}"`,
        `Giọng: ${GIONG[r.giong] || GIONG.nu}. Nói chuyện tự nhiên như đang quay TikTok tâm sự với bạn bè, có ngắt nghỉ và nhấn nhá, không đọc như phát thanh viên. Nói liền mạch, xong lời trước khi hết clip. Hết câu cuối thì ${i === 1 ? "im lặng" : "ngậm miệng mỉm cười, im lặng"} tới hết clip, tuyệt đối không nói thêm chữ nào ngoài lời trên.`,
        "Âm thanh chỉ có giọng nói này và tiếng phòng rất nhẹ, không nhạc nền, không có giọng người khác. Nhãn sản phẩm luôn rõ nét, không xoay nhanh. Không có chữ, phụ đề hay logo chèn lên hình.",
      ].filter(Boolean).join("\n");
      // Gửi mọi cảnh còn thiếu cùng lúc. Chỉ gọi lại khi Muse báo hết lượt giữa chừng (cảnh đó chưa tạo gì) để sang acc khác.
      r.buoc = "clip"; r.canhTt = [0, 1, 2].map((i) => (thieu().includes(i) ? "cho" : "xong")); bao(r);
      for (let con = thieu(); con.length; con = thieu()) {
        const tepCanh = path.join(thuMuc, "canh.json");
        fs.writeFileSync(tepCanh, JSON.stringify(con.map((i) => ({ so: i + 1, moTa: moTaCanh(i), anh: anh.slice(0, 4), url: r.canhUrl?.[i] || undefined })), null, 1));
        const phu = (v) => { if (v) r.buocPhu = v; else delete r.buocPhu; r.batDau = Date.now(); bao(r); };
        const { kq } = await taoVideo(["nhieu-video", tepCanh, "--khung", r.khung, "--giay", "10", "--ra", THU_MUC_VIDEO], {
          choDong: (c) => phu(c && "cho-dong"),
          doiAcc: (_, ten) => { r.accDang = ten; delete r.canhUrl; for (const i of con) r.canhTt[i] = "cho"; phu(); },
          tienDo: ({ so, buoc, tep, url }) => { r.canhTt[so - 1] = buoc; if (url) { (r.canhUrl ||= [])[so - 1] = url; (r.loiGui ||= [])[so - 1] = noi[so - 1]; } if (tep) r.clip[so - 1] = tep; bao(r); },
          lamLai: async (k, goi) => {                 // Muse từ chối thẳng vì khu vực (chưa tạo gì) → đổi IP VPN, thử lại 1 lần
            if (k.status === "ok" || k.error?.type !== "khu-vuc" || k.canh?.some((c) => c.error?.type !== "khu-vuc")) return k;
            for (const i of con) r.canhTt[i] = "cho";
            phu("doi-vpn");
            const k2 = await goi(["--doi-vpn"]);
            phu();
            return k2;
          },
        });
        delete r.buocPhu;
        for (const c of kq.canh || []) if (c.path) { r.clip[c.so - 1] = path.basename(c.path); r.canhTt[c.so - 1] = "xong"; }
        const hong = (kq.canh || []).filter((c) => c.error);
        // Muse đã trả lời là không làm cảnh này ⇒ lần sau gửi mới; còn lại (hết giờ, tải hỏng) thì lần sau chỉ tải về
        for (const c of hong) if (["het-han-muc", "khu-vuc", "tu-choi"].includes(c.error.type) && r.canhUrl) r.canhUrl[c.so - 1] = null;
        if (kq.status === "ok" && hong.every((c) => c.error.type === "het-han-muc")) continue;
        const e = hong.find((c) => c.error.type !== "het-han-muc")?.error || kq.error || {};
        throw new Error(`${hong.length ? `Cảnh ${hong.map((c) => c.so).join(", ")}: ` : ""}${e.detail || "Muse lỗi"}${e.remediation ? `. ${e.remediation}` : ""}`);
      }

      r.buoc = "ghep"; bao(r);
      const dClip = [], dau = [];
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
        dClip.push((i < 2 ? Math.max(3, Math.min(dai, cuoi + 0.15 + CHUYEN)) : dai) - dau[i]);
      }
      const dVideo = dClip.reduce((a, b) => a + b, 0) - 2 * CHUYEN;

      const [W, H] = KICH_THUOC[r.khung] || KICH_THUOC["9:16"];
      const vao = [];
      for (const c of r.clip) vao.push("-i", path.join(THU_MUC_VIDEO, c));
      const o1 = dClip[0] - CHUYEN, o2 = o1 + dClip[1] - CHUYEN, batDau = [0, o1, o2];
      const loc = r.clip.flatMap((_, i) => [
        `[${i}:v]trim=start=${dau[i].toFixed(3)}:duration=${dClip[i].toFixed(3)},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=24,setsar=1,format=yuv420p[v${i}]`,
        `[${i}:a]atrim=start=${dau[i].toFixed(3)}:duration=${dClip[i].toFixed(3)},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.04,afade=t=out:st=${(dClip[i] - 0.2).toFixed(3)}:d=0.2,adelay=${Math.round(batDau[i] * 1000)}:all=1[t${i}]`,
      ]);
      loc.push(`[v0][v1]xfade=transition=fade:duration=${CHUYEN}:offset=${o1.toFixed(3)}[x1]`,
        `[x1][v2]xfade=transition=fade:duration=${CHUYEN}:offset=${o2.toFixed(3)}[v]`);
      if (r.nhac) {
        vao.push("-stream_loop", "-1", "-i", path.join(THU_MUC, r.id, r.nhac));
        loc.push(`[3:a]volume=0.14,aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=${(dVideo - 1.5).toFixed(2)}:d=1.5[n]`, "[t0][t1][t2][n]amix=inputs=4:duration=longest:normalize=0,alimiter=limit=0.9[a]");
      } else loc.push("[t0][t1][t2]amix=inputs=3:duration=longest:normalize=0,alimiter=limit=0.9[a]");
      const ra = path.join(THU_MUC_VIDEO, `review-${r.id}-${Date.now().toString(36)}.mp4`);
      await chay("ffmpeg", ["-v", "error", "-y", ...vao, "-filter_complex", loc.join(";"), "-map", "[v]", "-map", "[a]",
        "-t", dVideo.toFixed(3), "-c:v", "libx264", "-crf", "19", "-preset", "veryfast", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", ra],
        { hetGioMs: 600_000 });
      r.video = path.basename(ra); r.giay = Math.round(dVideo * 10) / 10; delete r.tempo;
      r.trangThai = "xong"; delete r.buoc; r.xongLuc = gioVN(); bao(r);
    } catch (e) {
      r.trangThai = "loi"; r.loiChu = e.message; bao(r);
    }
  }

  // Trả true nếu đã xử lý yêu cầu.
  return async function xuLy(req, res, p, { guiJson, docBody }) {
    if (req.method === "GET" && p === "/api/review") { guiJson(res, 200, ds); return true; }

    if (req.method === "POST" && p === "/api/review") {
      const b = await docBody(req, 60 * 1024 * 1024);
      const ten = String(b.ten || "").trim().slice(0, 120), congDung = String(b.congDung || "").trim().slice(0, 1500);
      if (!ten) { guiJson(res, 400, { loi: "Thiếu tên sản phẩm" }); return true; }
      if (!congDung) { guiJson(res, 400, { loi: "Thiếu công dụng / điểm nổi bật" }); return true; }
      if (!b.anhNguoi) { guiJson(res, 400, { loi: "Thiếu ảnh người mẫu" }); return true; }
      if (!Array.isArray(b.anhSp) || !b.anhSp.length) { guiJson(res, 400, { loi: "Thiếu ảnh sản phẩm" }); return true; }
      const [anhNguoi] = luuAnh([b.anhNguoi]);
      const anhSp = luuAnh(b.anhSp.slice(0, 3));
      const r = { id: maMoi(), luc: gioVN(), ten, congDung, gia: String(b.gia || "").trim().slice(0, 40), giam: String(b.giam || "").trim().slice(0, 40),
        giong: b.giong === "nam" ? "nam" : "nu", khung: b.khung === "16:9" ? "16:9" : "9:16", anhNguoi, anhSp, trangThai: "viet-loi" };
      if (b.nhac?.dataUrl) {
        const m = /^data:audio\/(mpeg|mp3|wav|x-wav|mp4|x-m4a|aac);base64,(.+)$/.exec(b.nhac.dataUrl);
        if (!m) { guiJson(res, 400, { loi: "Nhạc nền phải là MP3/WAV/M4A" }); return true; }
        fs.mkdirSync(path.join(THU_MUC, r.id), { recursive: true });
        r.nhac = `nhac.${/wav/.test(m[1]) ? "wav" : /mp4|m4a|aac/.test(m[1]) ? "m4a" : "mp3"}`;
        fs.writeFileSync(path.join(THU_MUC, r.id, r.nhac), Buffer.from(m[2], "base64"));
      }
      ds.unshift(r); bao(r);
      guiJson(res, 200, r);
      vietLoi(r);
      return true;
    }

    const m = /^\/api\/review\/([a-f0-9]+)\/(chay|xoa|lam-lai|sua-loi)$/.exec(p);
    if (req.method === "POST" && m) {
      const r = ds.find((x) => x.id === m[1]);
      if (!r) { guiJson(res, 404, { loi: "Không thấy video review này" }); return true; }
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
        const { ten, congDung, gia, giam, giong, khung, anhNguoi, anhSp, nhac, loi, canh } = r;
        const moi = { id: maMoi(), luc: gioVN(), ten, congDung, gia, giam, giong, khung, anhNguoi, anhSp, loi: [...loi], canh: [...canh], trangThai: "cho-duyet" };
        if (nhac) { fs.mkdirSync(path.join(THU_MUC, moi.id), { recursive: true }); fs.copyFileSync(path.join(THU_MUC, r.id, nhac), path.join(THU_MUC, moi.id, nhac)); moi.nhac = nhac; }
        ds.unshift(moi); bao(moi);
        guiJson(res, 200, moi); return true;
      }
      if (!["cho-duyet", "loi"].includes(r.trangThai)) { guiJson(res, 409, { loi: "Video này đang chạy hoặc đã xong" }); return true; }
      if (ds.some((x) => x.trangThai === "dang-chay")) { guiJson(res, 409, { loi: "Đang làm một video review khác, chờ xong rồi bấm" }); return true; }
      const b = await docBody(req);
      if (Array.isArray(b.loi) && b.loi.some((c) => String(c).trim())) {
        const moi = b.loi.map((c) => String(c).trim().slice(0, 400));
        const dai = nhomCanh(moi).findIndex((x) => soChu(x) > CHU_TOI_DA || !x);
        if (dai >= 0) { guiJson(res, 400, { loi: nhomCanh(moi)[dai] ? `Lời cảnh ${dai + 1} dài quá ${CHU_TOI_DA} chữ, 10 giây nói không hết. Anh cắt bớt rồi bấm lại` : `Cảnh ${dai + 1} chưa có lời` }); return true; }
        r.loi = moi;
      }
      if (Array.isArray(b.canh) && b.canh.length === 3) {
        const moi = b.canh.map((c) => String(c).trim().slice(0, 800));
        moi.forEach((c, i) => { if (c === r.canh[i]) return; if (r.clip?.[i]) r.clip[i] = null; if (r.canhUrl?.[i]) r.canhUrl[i] = null; });   // đổi mô tả cảnh ⇒ làm lại clip đó
        r.canh = moi;
      }
      // Clip đang có nói lời khác (hoặc clip kiểu cũ không có tiếng nói) ⇒ tạo lại cảnh đó
      nhomCanh(r.loi).forEach((x, i) => { if (r.loiGui?.[i] === x) return; if (r.clip?.[i]) r.clip[i] = null; if (r.canhUrl?.[i]) r.canhUrl[i] = null; });
      delete r.canhBao;
      guiJson(res, 200, { ok: true });
      chayViec(r);
      return true;
    }
    return false;
  };
}
