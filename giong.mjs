// Giọng nói và cách nói từng miền, dùng chung cho Review sản phẩm, Phong Thủy, Đạo Lý, Nấu Ăn
// Anh Hải chọn 19/12/2026: người mẫu tự nói trong clip Muse (khớp miệng, mượt), không lồng giọng máy. Tả giọng y hệt ở cả 3 cảnh cho giống nhau.
export const GIONG = {
  nu: "nữ khoảng 25 tuổi, giọng đời thường, ấm và tươi, không trau chuốt",
  nam: "nam khoảng 26 tuổi, giọng đời thường, ấm, gần gũi, không trau chuốt",
};
export const MIEN = {
  bac: { giong: "người Hà Nội, nói chuẩn giọng miền Bắc Việt Nam", duoi: "nhé",
    viet: "Viết như người Hà Nội nói: dùng nhé, này, đấy, lắm luôn, các bạn, vào, xem… vừa phải; không dùng nha, nè, á, dữ lắm, coi, vô.",
    mau: "Ơ hay thật, tớ cứ tưởng nó bé lắm, thế mà nhét điện thoại với ví vào vẫn còn thừa chỗ." },
  trung: { giong: "người Huế, nói giọng miền Trung Việt Nam nhẹ nhàng, rõ chữ, dễ nghe", duoi: "nghe",
    viet: "Viết như người miền Trung nói mà cả nước vẫn hiểu: dùng nghe, nì, hỉ, ni, mấy bạn… vừa phải, mỗi câu tối đa một từ; không dùng nhé, nè, dữ lắm.",
    mau: "Mới đầu mình cũng tưởng hắn nhỏ xíu, ai dè bỏ điện thoại với ví vô vẫn còn chỗ nghe." },
  nam: { giong: "người Sài Gòn, nói giọng miền Nam Việt Nam", duoi: "nha",
    viet: "Viết như người Sài Gòn nói: dùng nha, nè, á, dữ lắm, mấy bạn, coi, vô, liền, thôi… vừa phải, mỗi câu tối đa một hai từ; không dùng nhé, ạ, vậy đấy.",
    mau: "Ủa mới đầu mình tưởng nó nhỏ xíu à, ai dè bỏ điện thoại với bóp vô vẫn còn dư chỗ luôn." },
};
export const taGiong = (r) => { const [a, ...b] = (GIONG[r.giong] || GIONG.nu).split(", "); return [a, (MIEN[r.mien] || MIEN.nam).giong, ...b].join(", "); };
