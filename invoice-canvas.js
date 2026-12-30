/**
 * Renders a razor-sharp Vietnamese boarding house invoice directly to a high-res JPG Blob
 * (1240 px wide — crystal clear on Zalo / Messenger / printing, 100% offline, zero dependencies).
 */
(function (global) {
  "use strict";

  const FONT = 'Arial, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
  let cachedQrSrc = null;
  let cachedQrPromise = null;

  function loadQRImage(src) {
    const target = src && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(src)
      ? src
      : "./icons/vietqr.png";
    if (cachedQrSrc === target && cachedQrPromise) return cachedQrPromise;
    cachedQrSrc = target;
    cachedQrPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        if (target !== "./icons/vietqr.png") {
          const fb = new Image();
          fb.onload = () => resolve(fb);
          fb.onerror = () => resolve(null);
          fb.src = "./icons/vietqr.png";
        } else {
          resolve(null);
        }
      };
      img.src = target;
    });
    return cachedQrPromise;
  }

  function fmtVND(n) {
    const num = Math.round(Number(n) || 0);
    return num.toLocaleString("vi-VN") + " ₫";
  }

  function wrapLines(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? cur + " " + w : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  }

  function drawRect(ctx, x, y, w, h, fill, stroke, lineWidth) {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.strokeRect(x, y, w, h);
    }
  }

  function drawText(ctx, text, x, y, opts = {}) {
    ctx.font = `${opts.italic ? "italic " : ""}${opts.bold ? "bold " : ""}${opts.size || 24}px ${FONT}`;
    ctx.fillStyle = opts.color || "#1E293B";
    ctx.textAlign = opts.align || "left";
    ctx.textBaseline = opts.baseline || "middle";
    ctx.fillText(String(text || ""), x, y, opts.maxWidth);
  }

  async function renderInvoiceToJPG(inv) {
    const W = 1240;
    const PAD = 36;
    const IW = W - PAD * 2; // 1168
    const H = 1740;

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    // White page
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);

    const NAVY = "#1B365D";
    const SLATE = "#2C5282";
    const TEAL = "#0F766E";
    const ICE = "#EBF3FA";
    const ALT = "#F8FAFC";
    const BORDER = "#CBD5E1";
    const MUTED = "#64748B";
    const BODY = "#1E293B";
    const AMBER = "#B45309";
    const RED = "#B91C1C";

    let y = 28;

    // 1. Header Banner
    drawRect(ctx, PAD, y, IW, 76, NAVY, NAVY, 2.5);
    drawText(ctx, `HÓA ĐƠN TIỀN PHÒNG TRỌ  —  ${inv.roomCode} (${inv.floor})`, W / 2, y + 39, {
      bold: true, size: 36, color: "#FFFFFF", align: "center"
    });
    y += 76;

    drawRect(ctx, PAD, y, IW, 42, SLATE, NAVY, 2);
    drawText(ctx, `KỲ HÓA ĐƠN: THÁNG ${inv.curPeriod.slice(1)}   (Tiền nhà ${inv.nextPeriod}  +  Điện, Điện VS & Dịch vụ ${inv.curPeriod})`, W / 2, y + 21, {
      bold: true, size: 19, color: "#FFFFFF", align: "center", maxWidth: IW - 24
    });
    y += 42;

    drawRect(ctx, PAD, y, IW, 40, ICE, NAVY, 2);
    drawText(ctx, `Địa chỉ: ${inv.address}`, W / 2, y + 20, {
      bold: true, italic: true, size: 19, color: NAVY, align: "center", maxWidth: IW - 28
    });
    y += 58;

    // 2. Metadata Box (Thành viên stacked vertically left-aligned!)
    const namesList = Array.isArray(inv.activeNames) && inv.activeNames.length
      ? inv.activeNames
      : [inv.memberNamesLine || "(chưa cập nhật)"];
    const nameBlockH = namesList.length > 1 ? namesList.length * 33 + 16 : 42;
    const metaH = 48 + nameBlockH + 42;
    drawRect(ctx, PAD, y, IW, metaH, ALT, NAVY, 2.5);

    // Row 1: Phòng | Ngày lập | Hạn thanh toán
    drawText(ctx, `Phòng:  ${inv.roomCode}  (${inv.floor} — ${inv.membersCount} thành viên)`, PAD + 22, y + 24, {
      bold: true, size: 22, color: NAVY, maxWidth: 540
    });
    drawText(ctx, "Ngày lập:", PAD + 620, y + 24, { size: 18, color: MUTED, align: "right" });
    drawText(ctx, inv.issueDate, PAD + 695, y + 24, { bold: true, size: 20, color: BODY, align: "center" });
    drawText(ctx, "Hạn thanh toán:", PAD + 955, y + 24, { size: 18, color: MUTED, align: "right" });
    drawText(ctx, inv.dueDate, PAD + 1068, y + 24, { bold: true, size: 20, color: AMBER, align: "center" });

    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(PAD, y + 48);
    ctx.lineTo(PAD + IW, y + 48);
    ctx.moveTo(PAD, y + 48 + nameBlockH);
    ctx.lineTo(PAD + IW, y + 48 + nameBlockH);
    ctx.stroke();

    // Row 2: Thành viên (label muted & smaller, names big bold navy stacked vertically)
    drawText(ctx, "Thành viên:", PAD + 22, y + 48 + 22, {
      size: 18.5, color: MUTED
    });
    namesList.forEach((nm, idx) => {
      drawText(ctx, nm, PAD + 148, y + 48 + 22 + idx * 33, {
        bold: true, size: 24, color: NAVY, maxWidth: IW - 170
      });
    });
    // Row 3: SĐT liên hệ
    drawText(ctx, `SĐT liên hệ:   ${inv.memberPhonesLine}`, PAD + 22, y + 48 + nameBlockH + 21, {
      size: 21, color: BODY, maxWidth: IW - 44
    });
    y += metaH + 22;

    // 3. Itemized Table
    const cols = [
      { w: 68, align: "center", title: "STT" },
      { w: 468, align: "left", title: "Khoản mục thanh toán" },
      { w: 146, align: "center", title: "Kỳ tính" },
      { w: 136, align: "center", title: "Số lượng" },
      { w: 162, align: "right", title: "Đơn giá" },
      { w: 188, align: "right", title: "Thành tiền" }
    ];
    const colX = [PAD];
    for (let i = 0; i < cols.length; i++) colX.push(colX[i] + cols[i].w);

    const drawGridRow = (rowY, rowH, fill) => {
      drawRect(ctx, PAD, rowY, IW, rowH, fill, BORDER, 1);
      ctx.strokeStyle = BORDER;
      ctx.lineWidth = 1;
      for (let i = 1; i < cols.length; i++) {
        ctx.beginPath();
        ctx.moveTo(colX[i], rowY);
        ctx.lineTo(colX[i], rowY + rowH);
        ctx.stroke();
      }
    };

    // Table header
    const thH = 50;
    drawRect(ctx, PAD, y, IW, thH, NAVY, NAVY, 2.5);
    for (let i = 0; i < cols.length; i++) {
      const cx = colX[i] + cols[i].w / 2;
      drawText(ctx, cols[i].title, cx, y + thH / 2, {
        bold: true, size: 19, color: "#FFFFFF", align: "center"
      });
    }
    const tableTopY = y;
    y += thH;

    const drawItem = (stt, label, period, qty, price, amt, subDetail) => {
      const rh = 52;
      drawGridRow(y, rh, "#FFFFFF");
      drawText(ctx, stt, colX[0] + cols[0].w / 2, y + rh / 2, { size: 19, color: BODY, align: "center" });
      drawText(ctx, label, colX[1] + 16, y + rh / 2, { bold: true, size: 19.5, color: BODY, maxWidth: cols[1].w - 24 });
      drawText(ctx, period, colX[2] + cols[2].w / 2, y + rh / 2, { size: 18.5, color: BODY, align: "center" });
      drawText(ctx, qty, colX[3] + cols[3].w / 2, y + rh / 2, { size: 18.5, color: BODY, align: "center" });
      drawText(ctx, price, colX[4] + cols[4].w - 14, y + rh / 2, { size: 18.5, color: BODY, align: cols[4].align });
      drawText(ctx, amt, colX[5] + cols[5].w - 14, y + rh / 2, { bold: true, size: 19.5, color: BODY, align: "right" });
      y += rh;

      if (subDetail) {
        const sh = 38;
        drawRect(ctx, PAD, y, IW, sh, ALT, BORDER, 1);
        ctx.strokeStyle = BORDER;
        ctx.beginPath();
        ctx.moveTo(colX[1], y);
        ctx.lineTo(colX[1], y + sh);
        ctx.stroke();
        drawText(ctx, "↳ " + subDetail, colX[1] + 20, y + sh / 2, {
          italic: true, size: 16.5, color: MUTED, maxWidth: IW - cols[0].w - 30
        });
        y += sh;
      }
    };

    drawItem(1, `Tiền thuê phòng (tháng ${inv.nextPeriod.slice(1)})`, inv.nextPeriod, "1 tháng", fmtVND(inv.rent), fmtVND(inv.rent), null);
    drawItem(
      2,
      "Tiền điện phòng (công tơ riêng)",
      inv.curPeriod,
      `${inv.roomKwh} kWh`,
      fmtVND(inv.elecPrice),
      fmtVND(inv.elecAmt),
      inv.hasRoomMeter
        ? `Chỉ số cũ: ${inv.roomOld}   |   Chỉ số mới: ${inv.roomNew}   |   Tiêu thụ: ${inv.roomKwh} số (kWh)`
        : "Chưa nhập số điện phòng tháng này — vui lòng nhập ở tab Nhập điện"
    );
    drawItem(
      3,
      `Điện vệ sinh ${inv.floor} (tỷ lệ TV)`,
      inv.curPeriod,
      `${inv.wcShareKwhText || "0"} kWh`,
      fmtVND(inv.wcPrice || inv.elecPrice),
      fmtVND(inv.wcAmt),
      inv.hasWcMeter
        ? `Công tơ VS ${inv.floor}: ${inv.wcOld} → ${inv.wcNew} (${inv.wcKwh} kWh) × ${inv.membersCount}/${inv.floorPpl} TV = ${inv.wcShareKwhText} kWh ${inv.wcNoteTail}`
        : `Chưa nhập số điện VS ${inv.floor} tháng này`
    );
    drawItem(
      4,
      "Phí dịch vụ trọn gói",
      inv.curPeriod,
      `${inv.membersCount} người`,
      fmtVND(inv.svcPrice),
      fmtVND(inv.svcAmt),
      "Bao gồm: Nước sinh hoạt, internet/Wi-Fi, vệ sinh chung, thang máy, ..."
    );
    drawItem(
      5,
      "Khoản cộng / trừ khác (nếu có)",
      inv.curPeriod,
      "-",
      "-",
      fmtVND(inv.adjAmt),
      inv.adjNote ? `Ghi chú: ${inv.adjNote}` : "Ghi chú thêm (tùy chọn): ..."
    );

    // Total row
    const totH = 66;
    drawRect(ctx, PAD, y, IW, totH, ICE, NAVY, 2.5);
    ctx.beginPath();
    ctx.moveTo(colX[5], y);
    ctx.lineTo(colX[5], y + totH);
    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawText(ctx, "TỔNG CỘNG THANH TOÁN", colX[5] - 24, y + totH / 2, {
      bold: true, size: 25, color: NAVY, align: "right"
    });
    drawText(ctx, fmtVND(inv.total), colX[5] + cols[5].w - 16, y + totH / 2, {
      bold: true, size: 28, color: NAVY, align: "right"
    });
    // Double bottom line
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, y + totH + 4);
    ctx.lineTo(PAD + IW, y + totH + 4);
    ctx.stroke();
    y += totH;

    // Words row
    const wrdH = 48;
    drawRect(ctx, PAD, y, IW, wrdH, "#FFFFFF", NAVY, 2);
    drawText(ctx, `Bằng chữ: ${inv.totalWords}`, PAD + 22, y + wrdH / 2, {
      italic: true, size: 19, color: "#334155", maxWidth: IW - 44
    });

    // Crisp outer border around table
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(PAD, tableTopY, IW, y + wrdH - tableTopY);
    y += wrdH + 26;

    // 4. Payment & VietQR Section
    const payHdrH = 48;
    drawRect(ctx, PAD, y, IW, payHdrH, SLATE, NAVY, 2.5);
    drawText(ctx, "THÔNG TIN THANH TOÁN CHUYỂN KHOẢN (STK & MÃ THANH TOÁN VIETQR)", W / 2, y + payHdrH / 2, {
      bold: true, size: 21, color: "#FFFFFF", align: "center"
    });
    y += payHdrH;

    const payBodyH = 490;
    const leftW = 670;
    const rightW = IW - leftW;
    drawRect(ctx, PAD, y, leftW, payBodyH, ALT, NAVY, 2);
    drawRect(ctx, PAD + leftW, y, rightW, payBodyH, "#FFFFFF", NAVY, 2);

    let py = y + 28;
    const lx = PAD + 28;
    const boxW = leftW - 56;

    drawText(ctx, "Ngân hàng", lx, py, { size: 17, color: MUTED });
    py += 29;
    drawText(ctx, inv.bankName, lx, py, { bold: true, size: 24, color: NAVY, maxWidth: boxW });
    py += 40;

    drawText(ctx, "Chủ tài khoản", lx, py, { size: 17, color: MUTED });
    py += 29;
    drawText(ctx, inv.bankHolder, lx, py, { bold: true, size: 24, color: NAVY, maxWidth: boxW });
    py += 40;

    drawText(ctx, "Số tài khoản (STK)", lx, py, { size: 17, color: MUTED });
    py += 16;
    drawRect(ctx, lx, py, boxW, 56, "#FFFFFF", NAVY, 1.8);
    drawText(ctx, inv.bankStk, lx + 18, py + 28, { bold: true, size: 34, color: RED });
    py += 76;

    drawText(ctx, "Số tiền cần chuyển khoản", lx, py, { size: 17, color: MUTED });
    py += 16;
    drawRect(ctx, lx, py, boxW, 48, "#FFFFFF", NAVY, 1.8);
    drawText(ctx, fmtVND(inv.total), lx + 18, py + 24, { bold: true, size: 26, color: TEAL });
    py += 68;

    drawText(ctx, "Nội dung chuyển khoản gợi ý", lx, py, { size: 17, color: MUTED });
    py += 16;
    drawRect(ctx, lx, py, boxW, 44, ICE, NAVY, 1.8);
    drawText(ctx, inv.memo, lx + 18, py + 22, { bold: true, size: 22, color: NAVY, maxWidth: boxW - 32 });
    py += 64;

    drawText(ctx, "Quét mã thanh toán bên cạnh để tự điền sẵn số tiền & nội dung CK.", lx, py, {
      italic: true, size: 16.5, color: MUTED, maxWidth: boxW
    });
    py += 25;
    const footerNote = inv.landlordPhone
      ? `Liên hệ / Zalo chủ trọ: ${inv.landlordPhone} — Xin cảm ơn!`
      : "Vui lòng giữ biên lai / ảnh chụp CK để đối chiếu. Xin cảm ơn!";
    drawText(ctx, footerNote, lx, py, { italic: true, size: 16.5, color: MUTED, maxWidth: boxW });

    // Draw exact VietQR image centered in right box
    const qrImg = await loadQRImage(inv.qrSrc);
    if (qrImg) {
      const maxH = payBodyH - 48;
      const maxW = rightW - 60;
      const ratio = qrImg.naturalWidth / qrImg.naturalHeight;
      let dw = maxH * ratio;
      let dh = maxH;
      if (dw > maxW) {
        dw = maxW;
        dh = dw / ratio;
      }
      const qx = PAD + leftW + (rightW - dw) / 2;
      const qy = y + (payBodyH - dh) / 2;
      ctx.drawImage(qrImg, qx, qy, dw, dh);
    } else {
      drawText(ctx, "Chưa tải được ảnh VietQR", PAD + leftW + rightW / 2, y + payBodyH / 2, {
        size: 18, color: MUTED, align: "center"
      });
    }

    y += payBodyH + 34;

    // 5. Signatures
    const sigL = PAD + IW * 0.25;
    const sigR = PAD + IW * 0.75;
    drawText(ctx, "Đại diện phòng thuê", sigL, y, { bold: true, size: 20, color: BODY, align: "center" });
    drawText(ctx, "Người lập hóa đơn / Chủ trọ", sigR, y, { bold: true, size: 20, color: BODY, align: "center" });
    drawText(ctx, "(Ký và ghi rõ họ tên)", sigL, y + 28, { italic: true, size: 16.5, color: MUTED, align: "center" });
    drawText(ctx, "(Ký và ghi rõ họ tên)", sigR, y + 28, { italic: true, size: 16.5, color: MUTED, align: "center" });
    drawText(ctx, inv.landlordName, sigR, y + 106, { bold: true, size: 20, color: NAVY, align: "center" });

    // Wrap lines check for tiny clean bottom margin (already clean)
    void wrapLines;

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.94);
    });
  }

  global.InvoiceCanvas = { renderInvoiceToJPG };
})(window);
