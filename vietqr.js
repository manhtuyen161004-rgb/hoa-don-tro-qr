/**
 * 100% Offline EMVCo / NAPAS 247 Dynamic VietQR Payment Code Generator
 * Uses vendored MIT kazuhikoarase/qrcode-generator (./qrcode.js)
 * Zero external network requests — works instantly even in airplane mode.
 */
(function (global) {
  "use strict";

  const VIETNAM_BANKS = [
    { bin: "970422", short: "MB Bank", name: "MB Bank (TMCP Quân đội)" },
    { bin: "970436", short: "Vietcombank", name: "Vietcombank (VCB)" },
    { bin: "970415", short: "VietinBank", name: "VietinBank" },
    { bin: "970418", short: "BIDV", name: "BIDV" },
    { bin: "970405", short: "Agribank", name: "Agribank" },
    { bin: "970407", short: "Techcombank", name: "Techcombank (TCB)" },
    { bin: "970416", short: "ACB", name: "ACB" },
    { bin: "970432", short: "VPBank", name: "VPBank" },
    { bin: "970423", short: "TPBank", name: "TPBank" },
    { bin: "970403", short: "Sacombank", name: "Sacombank" },
    { bin: "970443", short: "SHB", name: "SHB" },
    { bin: "970437", short: "HDBank", name: "HDBank" },
    { bin: "970441", short: "VIB", name: "VIB" },
    { bin: "970426", short: "MSB", name: "MSB" },
    { bin: "970448", short: "OCB", name: "OCB" },
    { bin: "970440", short: "SeABank", name: "SeABank" },
    { bin: "970431", short: "Eximbank", name: "Eximbank" },
    { bin: "970449", short: "LPBank", name: "LPBank" },
    { bin: "970425", short: "ABBank", name: "ABBank" },
    { bin: "970409", short: "Bac A Bank", name: "Bac A Bank" },
    { bin: "970428", short: "Nam A Bank", name: "Nam A Bank" },
    { bin: "970419", short: "NCB", name: "NCB" },
    { bin: "970438", short: "BaoViet Bank", name: "BaoViet Bank" },
    { bin: "970452", short: "KienlongBank", name: "KienlongBank" },
    { bin: "970446", short: "Co-opBank", name: "Co-opBank" },
    { bin: "970427", short: "VietABank", name: "VietABank" },
    { bin: "970433", short: "VietBank", name: "VietBank" },
    { bin: "970454", short: "BVBank", name: "BVBank (Bản Việt)" },
    { bin: "970412", short: "PVcomBank", name: "PVcomBank" },
    { bin: "970406", short: "Vikki / DongA", name: "Vikki Bank (Đông Á)" },
    { bin: "970414", short: "MBV / OceanBank", name: "MBV (OceanBank)" },
    { bin: "970429", short: "SCB", name: "SCB" },
    { bin: "546034", short: "Cake", name: "Cake by VPBank" },
    { bin: "546035", short: "Ubank", name: "Ubank by VPBank" },
    { bin: "963388", short: "Timo", name: "Timo by Bản Việt" }
  ];

  function findBank(bin) {
    const clean = String(bin || "").trim();
    return VIETNAM_BANKS.find((b) => b.bin === clean) || null;
  }

  function stripVietnamese(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[^A-Za-z0-9 ._\-\/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tlv(tag, value) {
    const val = String(value);
    const len = String(val.length).padStart(2, "0");
    return `${tag}${len}${val}`;
  }

  // CRC-16/CCITT-FALSE (polynomial 0x1021, initial 0xFFFF) — verified FC17 against real MB Bank QR
  function crc16CCITT(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        if (crc & 0x8000) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function buildPayload({ bin, accountNo, amount, memo }) {
    const cleanBin = String(bin || "970422").replace(/\D/g, "");
    const cleanAcc = String(accountNo || "").replace(/\s+/g, "");
    if (!cleanBin || cleanBin.length !== 6 || !cleanAcc) return "";

    const amt = Math.round(Number(amount) || 0);
    const cleanMemo = stripVietnamese(memo).slice(0, 50);

    const beneficiary = tlv("00", cleanBin) + tlv("01", cleanAcc);
    const merchantInfo = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");

    let body =
      tlv("00", "01") + // Payload Format Indicator
      tlv("01", amt > 0 ? "12" : "11") + // 12 = Dynamic Payment QR, 11 = Static
      tlv("38", merchantInfo) + // NAPAS 247 account transfer
      tlv("53", "704"); // VND

    if (amt > 0) {
      body += tlv("54", String(amt));
    }

    body += tlv("58", "VN");

    if (cleanMemo) {
      body += tlv("62", tlv("08", cleanMemo));
    }

    body += "6304";
    return body + crc16CCITT(body);
  }

  const cardCache = new Map();

  function fmtVND(n) {
    return Math.round(Number(n) || 0).toLocaleString("vi-VN") + " ₫";
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function renderCardDataUrl({ bin, bankName, accountNo, accountHolder, amount, memo }) {
    if (typeof global.qrcode !== "function") return "./icons/vietqr.png";
    const payload = buildPayload({ bin, accountNo, amount, memo });
    if (!payload) return "./icons/vietqr.png";

    const bankObj = findBank(bin);
    const shortBank = bankObj ? bankObj.short : String(bankName || "").split("(")[0].trim().slice(0, 18);
    const cleanAmt = Math.round(Number(amount) || 0);
    const cleanHolder = String(accountHolder || "").trim();
    const cleanAcc = String(accountNo || "").trim();
    const cleanMemo = stripVietnamese(memo).slice(0, 50);

    const cacheKey = `${payload}|${shortBank}|${cleanHolder}`;
    if (cardCache.has(cacheKey)) return cardCache.get(cacheKey);

    try {
      const qr = global.qrcode(0, "M");
      qr.addData(payload, "Byte");
      qr.make();

      const count = qr.getModuleCount();
      const W = 540;
      const H = 690;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");

      // Outer white card with subtle rounded border
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, W, H);
      roundRectPath(ctx, 6, 6, W - 12, H - 12, 22);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#CBD5E1";
      ctx.stroke();

      // Top header: VIETQR | Bank | napas 247
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.font = '800 30px Arial, "Segoe UI", sans-serif';
      ctx.fillStyle = "#DC2626";
      ctx.fillText("VIET", 28, 42);
      const vietW = ctx.measureText("VIET").width;
      ctx.fillStyle = "#1B365D";
      ctx.fillText("QR", 28 + vietW, 42);

      if (shortBank) {
        ctx.textAlign = "center";
        ctx.font = '700 18px Arial, "Segoe UI", sans-serif';
        ctx.fillStyle = "#334155";
        ctx.fillText(shortBank, W / 2 + 4, 42, 180);
      }

      ctx.textAlign = "right";
      ctx.font = 'italic 800 22px Arial, "Segoe UI", sans-serif';
      ctx.fillStyle = "#1D4ED8";
      ctx.fillText("napas ", W - 66, 42);
      ctx.fillStyle = "#16A34A";
      ctx.fillText("247", W - 28, 42);

      // Divider
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(26, 70);
      ctx.lineTo(W - 26, 70);
      ctx.stroke();

      // Crisp QR Matrix centered with quiet zone >= 4 modules
      const maxQrBox = 428;
      const quiet = 4;
      const totalModules = count + quiet * 2;
      const cell = Math.floor(maxQrBox / totalModules);
      const qrPx = cell * totalModules;
      const ox = Math.floor((W - qrPx) / 2);
      const oy = 84 + Math.floor((maxQrBox - qrPx) / 2);

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(ox, oy, qrPx, qrPx);
      ctx.fillStyle = "#111827";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(ox + (c + quiet) * cell, oy + (r + quiet) * cell, cell, cell);
          }
        }
      }

      // Bottom info strip (Holder, STK, exact Amount pill, Memo)
      let by = 532;
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(26, 518);
      ctx.lineTo(W - 26, 518);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.font = '800 21px Arial, "Segoe UI", sans-serif';
      ctx.fillStyle = "#1B365D";
      ctx.fillText(cleanHolder || "CHU TAI KHOAN", W / 2, by + 12, W - 48);
      by += 32;

      ctx.font = '700 20px Arial, "Segoe UI", sans-serif';
      ctx.fillStyle = "#475569";
      ctx.fillText(`STK: ${cleanAcc}`, W / 2, by + 10, W - 48);
      by += 32;

      if (cleanAmt > 0) {
        roundRectPath(ctx, 56, by + 2, W - 112, 42, 10);
        ctx.fillStyle = "#E6F4F1";
        ctx.fill();
        ctx.strokeStyle = "#0F766E";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.font = '800 23px Arial, "Segoe UI", sans-serif';
        ctx.fillStyle = "#0F766E";
        ctx.fillText(`Số tiền: ${fmtVND(cleanAmt)}`, W / 2, by + 23, W - 130);
        by += 52;
      }

      if (cleanMemo) {
        ctx.font = '600 17px Arial, "Segoe UI", sans-serif';
        ctx.fillStyle = "#334155";
        ctx.fillText(`ND: ${cleanMemo}`, W / 2, by + 12, W - 48);
      }

      const dataUrl = canvas.toDataURL("image/png");
      if (cardCache.size > 40) cardCache.clear();
      cardCache.set(cacheKey, dataUrl);
      return dataUrl;
    } catch (_) {
      return "./icons/vietqr.png";
    }
  }

  global.VietQR = {
    VIETNAM_BANKS,
    findBank,
    stripVietnamese,
    crc16CCITT,
    buildPayload,
    renderCardDataUrl
  };
})(window);
