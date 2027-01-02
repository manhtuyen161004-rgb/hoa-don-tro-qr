/**
 * Hóa Đơn Trọ Kim Ngưu — Offline-first PWA
 * Pre-loaded with the user's latest edited data from HoaDonTro_KimNguu_4Phong_v5.xlsm
 */
(function () {
  "use strict";

  const STORAGE_KEY = "hoadontro_qr_state_v1";

  function getCurrentRealPeriod() {
    const now = new Date();
    let y = now.getFullYear();
    let m = now.getMonth() + 1;
    // Hóa đơn bắt đầu từ Tháng 11/2026
    if (y < 2026 || (y === 2026 && m < 11)) {
      y = 2026;
      m = 11;
    }
    return { y, m };
  }

  // Default state mirrored directly from HoaDonTro_KimNguu_4Phong_v5.xlsm (user-edited 29/12/2026)
  function createDefaultState() {
    const cur = getCurrentRealPeriod();
    return {
      config: {
        landlordName: "Thái Quảng Bình",
        landlordPhone: "",
        address: "Số 2, Ngõ 203/3/2 Kim Ngưu, Phường Vĩnh Tuy, Thành phố Hà Nội",
        bankName: "MB Bank (TMCP Quân đội)",
        bankBin: "970422",
        bankHolder: "THAI QUANG BINH",
        bankStk: "300306789",
        dueDay: 5,
        rooms: [
          {
            id: "chu_t3",
            code: "Chủ T3",
            slug: "Chu_T3",
            floor: "Tầng 3",
            isOwner: true,
            rent: 0,
            elecPrice: 3000,
            svcPrice: 0,
            members: [
              { name: "Chủ nhà (Tầng 3)", phone: "" },
              { name: "", phone: "" }
            ]
          },
          {
            id: "pn1_t3",
            code: "PN1 T3",
            slug: "PN1_T3",
            floor: "Tầng 3",
            isOwner: false,
            rent: 3000000,
            elecPrice: 3000,
            svcPrice: 100000,
            members: [
              { name: "", phone: "" },
              { name: "", phone: "" }
            ]
          },
          {
            id: "pn1_t4",
            code: "PN1 T4",
            slug: "PN1_T4",
            floor: "Tầng 4",
            isOwner: false,
            rent: 2500000,
            elecPrice: 3000,
            svcPrice: 100000,
            members: [
              { name: "Phan Mạnh Tuyển", phone: "037895540" },
              { name: "Nguyễn Phúc Nguyên", phone: "0918926219" }
            ]
          },
          {
            id: "pn2_t4",
            code: "PN2 T4",
            slug: "PN2_T4",
            floor: "Tầng 4",
            isOwner: false,
            rent: 3000000,
            elecPrice: 3000,
            svcPrice: 100000,
            members: [
              { name: "Huyền", phone: "09xx xxx 005" },
              { name: "", phone: "" }
            ]
          }
        ]
      },
      // Saved electricity readings (sorted by YYYY-MM)
      meters: [
        {
          ym: "2026-10",
          vsT3: 210,
          pn1T3: 1200,
          vsT4: 260,
          pn1T4: 850,
          pn2T4: 540,
          savedAt: "Đầu kỳ (MẪU)"
        },
        {
          ym: "2026-11",
          vsT3: 240,
          pn1T3: 1285,
          vsT4: 296,
          pn1T4: 960,
          pn2T4: 605,
          savedAt: "01/12/2026 09:00 (MẪU)"
        },
        {
          ym: "2026-12",
          vsT3: 276,
          pn1T3: 1378,
          vsT4: 338,
          pn1T4: 1075,
          pn2T4: 670,
          savedAt: "29/12/2026 20:00 (MẪU)"
        }
      ],
      // Optional one-off adjustments per room per month: { "2026-12|pn1_t4": { amount: 0, note: "" } }
      adjustments: {},
      viewMonth: cur.m,
      viewYear: cur.y,
      entryMonth: cur.m,
      entryYear: cur.y
    };
  }

  const hadSavedLocalAtBoot = (() => {
    try {
      return Boolean(localStorage.getItem(STORAGE_KEY));
    } catch (_) {
      return false;
    }
  })();

  let state = loadState();
  let showKwh = false;
  let swReady = false;

  // Chuyển các số đầu kỳ T10/2026 cũ (nếu có) thành 1 dòng 2026-10 trong sổ Nhập điện để không mất dữ liệu
  function migrateLegacyInitMeters(st) {
    if (!st || !st.config || !Array.isArray(st.config.rooms) || !Array.isArray(st.meters)) return st;
    const cfg = st.config;
    const r = cfg.rooms;
    const legacyVals = {
      vsT3: isNumVal(cfg.wcT3Init) ? Number(cfg.wcT3Init) : null,
      pn1T3: r[1] && isNumVal(r[1].initMeter) ? Number(r[1].initMeter) : null,
      vsT4: isNumVal(cfg.wcT4Init) ? Number(cfg.wcT4Init) : null,
      pn1T4: r[2] && isNumVal(r[2].initMeter) ? Number(r[2].initMeter) : null,
      pn2T4: r[3] && isNumVal(r[3].initMeter) ? Number(r[3].initMeter) : null
    };
    const hasPositiveLegacy = Object.values(legacyVals).some((v) => v !== null && v > 0);
    const hasOct2026 = st.meters.some((row) => row && row.ym === "2026-10");
    if (hasPositiveLegacy && !hasOct2026) {
      st.meters.push({
        ym: "2026-10",
        vsT3: legacyVals.vsT3,
        pn1T3: legacyVals.pn1T3,
        vsT4: legacyVals.vsT4,
        pn1T4: legacyVals.pn1T4,
        pn2T4: legacyVals.pn2T4,
        savedAt: "Chuyển từ CS đầu kỳ"
      });
      st.meters.sort((a, b) => a.ym.localeCompare(b.ym));
    }
    delete cfg.wcT3Init;
    delete cfg.wcT4Init;
    cfg.rooms.forEach((rm) => {
      if (rm && "initMeter" in rm) delete rm.initMeter;
    });
    return st;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.config && Array.isArray(parsed.config.rooms) && Array.isArray(parsed.meters)) {
          return migrateLegacyInitMeters(parsed);
        }
      }
    } catch (_) {
      // ignore corrupted storage
    }
    return createDefaultState();
  }

  function persistState(dirty = false) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast("Không lưu được vào bộ nhớ thiết bị!");
    }
    if (dirty && window.CloudSync) {
      window.CloudSync.markLocalChanged();
    }
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function ymKey(y, m) {
    return `${y}-${pad2(m)}`;
  }

  function fmtPeriod(y, m) {
    return `T${pad2(m)}/${y}`;
  }

  function addMonth(y, m, delta) {
    const t = y * 12 + (m - 1) + delta;
    return { y: Math.floor(t / 12), m: (t % 12) + 1 };
  }

  function lastDayOfMonth(y, m) {
    return new Date(y, m, 0).getDate();
  }

  function fmtDateDMY(y, m, d) {
    return `${pad2(d)}/${pad2(m)}/${y}`;
  }

  function fmtVND(n) {
    return Math.round(Number(n) || 0).toLocaleString("vi-VN") + " ₫";
  }

  function nowStamp() {
    const d = new Date();
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function vnWords(val) {
    function r3(n, full) {
      if (n === 0) return "";
      const h = Math.floor(n / 100);
      const t = Math.floor((n % 100) / 10);
      const u = n % 10;
      const nums = ["", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
      let s = h > 0 ? nums[h] + " trăm " : (full ? "không trăm " : "");
      if (t === 0) {
        if (u > 0 && (h > 0 || full)) s += "linh ";
      } else if (t === 1) {
        s += "mười ";
      } else {
        s += nums[t] + " mươi ";
      }
      if (u === 1 && t >= 2) s += "mốt";
      else if (u === 4 && t >= 2) s += "tư";
      else if (u === 5 && t >= 1) s += "lăm";
      else if (u > 0) s += nums[u];
      return s.trim();
    }
    const v = Math.round(Math.abs(val));
    if (v === 0) return "Không đồng";
    const tr = Math.floor(v / 1000000);
    const ng = Math.floor((v % 1000000) / 1000);
    const dv = v % 1000;
    const parts = [];
    if (tr > 0) parts.push(r3(tr, false) + " triệu");
    if (ng > 0) parts.push(r3(ng, tr > 0) + " nghìn");
    if (dv > 0) parts.push(r3(dv, tr > 0 || ng > 0));
    const txt = parts.join(" ");
    if (val < 0) return "Âm " + txt + " đồng chẵn.";
    return txt.charAt(0).toUpperCase() + txt.slice(1) + " đồng chẵn.";
  }

  function fmtKwh(v) {
    const r = Math.round((Number(v) || 0) * 100) / 100;
    return r.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  }

  function roomMemberCount(room) {
    return room.members.filter((m) => (m.name || "").trim().length > 0).length;
  }

  function sortMeters() {
    state.meters.sort((a, b) => a.ym.localeCompare(b.ym));
  }

  function isNumVal(v) {
    return v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));
  }

  function shortGivenName(fullName) {
    const cleaned = String(fullName || "").replace(/\(.*?\)/g, "").trim();
    if (!cleaned) return "";
    const parts = cleaned.split(/\s+/);
    return parts[parts.length - 1];
  }

  function roomShortNames(room) {
    const names = room.members
      .map((m) => shortGivenName(m.name))
      .filter(Boolean);
    return names.length ? names.join(", ") : "Trống";
  }

  function getPrevReadings(targetYM) {
    sortMeters();
    const prev = { vsT3: 0, pn1T3: 0, vsT4: 0, pn1T4: 0, pn2T4: 0 };
    for (const key of ["vsT3", "pn1T3", "vsT4", "pn1T4", "pn2T4"]) {
      for (const row of state.meters) {
        if (row.ym < targetYM && isNumVal(row[key])) {
          prev[key] = Number(row[key]);
        }
      }
    }
    return prev;
  }

  function findMeterRow(ym) {
    return state.meters.find((r) => r.ym === ym) || null;
  }

  function buildDynamicQrSrc({ bin, bankName, bankStk, bankHolder, amount, memo }) {
    if (window.VietQR && typeof window.VietQR.renderCardDataUrl === "function") {
      return window.VietQR.renderCardDataUrl({
        bin: bin || "970422",
        bankName,
        accountNo: bankStk,
        accountHolder: bankHolder,
        amount,
        memo
      });
    }
    return "./icons/vietqr.png";
  }

  function ceilToThousand(n) {
    const v = Number(n) || 0;
    if (v <= 0) return 0;
    return Math.ceil((v - 1e-6) / 1000) * 1000;
  }

  function buildInvoiceData(roomIdx, y, m) {
    const cfg = state.config;
    const room = cfg.rooms[roomIdx];
    const ym = ymKey(y, m);
    const next = addMonth(y, m, 1);
    const curRow = findMeterRow(ym);
    const prevRow = getPrevReadings(ym);

    const roomKey = ["", "pn1T3", "pn1T4", "pn2T4"][roomIdx];
    const wcKey = roomIdx === 1 ? "vsT3" : "vsT4";
    const wcPrice = Number(room.elecPrice) || 0;

    const hasRoomMeter = Boolean(curRow && isNumVal(curRow[roomKey]));
    const hasWcMeter = Boolean(curRow && isNumVal(curRow[wcKey]));
    const hasSavedMeters = hasRoomMeter || hasWcMeter;

    const roomOld = Number(prevRow[roomKey]) || 0;
    const roomNew = hasRoomMeter ? Number(curRow[roomKey]) : roomOld;
    const roomKwh = hasRoomMeter ? Math.max(0, roomNew - roomOld) : 0;
    const elecRaw = roomKwh * (Number(room.elecPrice) || 0);
    const elecAmt = ceilToThousand(elecRaw);

    const wcOld = Number(prevRow[wcKey]) || 0;
    const wcNew = hasWcMeter ? Number(curRow[wcKey]) : wcOld;
    const wcKwh = hasWcMeter ? Math.max(0, wcNew - wcOld) : 0;
    const wcTotal = wcKwh * wcPrice;

    const membersCount = roomMemberCount(room);
    const floorRooms = roomIdx === 1 ? [cfg.rooms[0], cfg.rooms[1]] : [cfg.rooms[2], cfg.rooms[3]];
    const floorPpl = floorRooms.reduce((sum, r) => sum + roomMemberCount(r), 0);
    const wcPerPerson = floorPpl > 0 ? ceilToThousand(wcTotal / floorPpl) : 0;
    const wcShareKwh = floorPpl > 0 ? (wcKwh * membersCount) / floorPpl : 0;
    const wcRaw = floorPpl > 0 ? (wcTotal * membersCount) / floorPpl : 0;
    const wcAmt = ceilToThousand(wcRaw);

    const svcPrice = Number(room.svcPrice) || 0;
    const svcAmt = membersCount * svcPrice;
    const rent = Number(room.rent) || 0;

    const adjKey = `${ym}|${room.id}`;
    const adjObj = state.adjustments[adjKey] || { amount: 0, note: "" };
    const adjAmt = Number(adjObj.amount) || 0;
    const adjNote = adjObj.note || "";

    const total = rent + elecAmt + wcAmt + svcAmt + adjAmt;
    const activeNames = room.members.map((mb) => (mb.name || "").trim()).filter(Boolean);
    const activePhones = room.members.map((mb) => (mb.phone || "").trim()).filter(Boolean);

    const ownerPpl = roomMemberCount(cfg.rooms[0]);
    const wcNoteTail = roomIdx === 1 ? `(gồm ${ownerPpl} TV chủ T3)` : "(gồm PN1 T4 & PN2 T4)";

    const memoText = `${room.code} tien tro T${pad2(m)}-${y}`;
    const bankBin = cfg.bankBin || "970422";

    return {
      roomId: room.id,
      roomCode: room.code,
      slug: room.slug,
      floor: room.floor,
      address: cfg.address,
      landlordName: cfg.landlordName,
      landlordPhone: cfg.landlordPhone,
      bankName: cfg.bankName,
      bankBin,
      bankHolder: cfg.bankHolder,
      bankStk: cfg.bankStk,
      qrSrc: buildDynamicQrSrc({
        bin: bankBin,
        bankName: cfg.bankName,
        bankStk: cfg.bankStk,
        bankHolder: cfg.bankHolder,
        amount: total,
        memo: memoText
      }),
      curPeriod: fmtPeriod(y, m),
      nextPeriod: fmtPeriod(next.y, next.m),
      curTag: `T${pad2(m)}-${y}`,
      issueDate: fmtDateDMY(y, m, lastDayOfMonth(y, m)),
      dueDate: fmtDateDMY(next.y, next.m, Math.min(28, Math.max(1, Number(cfg.dueDay) || 5))),
      membersCount,
      floorPpl,
      activeNames,
      memberNamesLine: activeNames.length ? activeNames.join("   |   ") : "(chưa cập nhật)",
      memberPhonesLine: activePhones.length ? activePhones.join("   |   ") : "(chưa cập nhật)",
      rent,
      hasSavedMeters,
      hasRoomMeter,
      hasWcMeter,
      roomOld,
      roomNew,
      roomKwh,
      elecPrice: Number(room.elecPrice) || 0,
      elecAmt,
      wcOld,
      wcNew,
      wcKwh,
      wcPrice,
      wcShareKwh,
      wcShareKwhText: fmtKwh(wcShareKwh),
      wcTotal,
      wcPerPerson,
      wcAmt,
      wcNoteTail,
      svcPrice,
      svcAmt,
      adjKey,
      adjAmt,
      adjNote,
      total,
      totalWords: vnWords(total),
      memo: memoText
    };
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function populateMonthYearSelect(mSel, ySel, curM, curY) {
    mSel.innerHTML = "";
    for (let i = 1; i <= 12; i++) {
      const opt = document.createElement("option");
      opt.value = i;
      opt.textContent = `Tháng ${pad2(i)}`;
      if (i === curM) opt.selected = true;
      mSel.appendChild(opt);
    }
    ySel.innerHTML = "";
    const maxYear = Math.max(2035, new Date().getFullYear() + 5, Number(curY) || 2026);
    for (let yr = 2026; yr <= maxYear; yr++) {
      const opt = document.createElement("option");
      opt.value = yr;
      opt.textContent = `Năm ${yr}`;
      if (yr === curY) opt.selected = true;
      ySel.appendChild(opt);
    }
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ===== TAB 1: INVOICES =====
  function renderInvoices() {
    document.getElementById("hdr-address").textContent = state.config.address;
    const y = state.viewYear;
    const m = state.viewMonth;
    const next = addMonth(y, m, 1);
    document.getElementById("meta-cur-period").textContent = fmtPeriod(y, m);
    document.getElementById("meta-next-period").textContent = fmtPeriod(next.y, next.m);
    document.getElementById("meta-due-date").textContent = fmtDateDMY(next.y, next.m, Math.min(28, Math.max(1, Number(state.config.dueDay) || 5)));

    const container = document.getElementById("invoices-container");
    container.innerHTML = "";

    let shownCount = 0;
    for (const ri of [1, 2, 3]) {
      const inv = buildInvoiceData(ri, y, m);
      if (inv.membersCount === 0) continue;
      shownCount++;
      const card = document.createElement("div");
      card.className = "invoice-card";

      card.innerHTML = `
        <div class="inv-head">
          <h3>HÓA ĐƠN TIỀN PHÒNG TRỌ — ${esc(inv.roomCode)} (${esc(inv.floor)})</h3>
        </div>
        <div class="inv-sub">
          Kỳ: ${esc(inv.curPeriod)} &nbsp;(Tiền nhà ${esc(inv.nextPeriod)} + Điện, Điện VS &amp; DV ${esc(inv.curPeriod)})
        </div>
        <div class="inv-addr">Địa chỉ: ${esc(inv.address)}</div>
        <div class="inv-meta">
          <div class="inv-meta-top">
            <span><strong>${esc(inv.roomCode)}</strong> (${esc(inv.floor)} — ${inv.membersCount} TV)</span>
            <span>Ngày lập: <strong>${inv.issueDate}</strong></span>
            <span>Hạn TT: <span class="inv-due">${inv.dueDate}</span></span>
          </div>
          <div class="inv-meta-line members-row">
            <span class="members-lbl">Thành viên:</span>
            <div class="members-stack">
              ${inv.activeNames.length ? inv.activeNames.map((nm) => `<div>${esc(nm)}</div>`).join("") : "<div>(chưa cập nhật)</div>"}
            </div>
          </div>
          <div class="inv-meta-line">SĐT liên hệ: ${esc(inv.memberPhonesLine)}</div>
        </div>
        <table class="inv-table">
          <thead>
            <tr>
              <th>Khoản mục</th>
              <th>Kỳ / SL</th>
              <th>Đơn giá</th>
              <th>Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Tiền thuê phòng (tháng ${esc(inv.nextPeriod.slice(1))})</td>
              <td class="mid">${esc(inv.nextPeriod)}</td>
              <td class="mid">${fmtVND(inv.rent)}</td>
              <td class="num">${fmtVND(inv.rent)}</td>
            </tr>
            <tr>
              <td>Tiền điện phòng</td>
              <td class="mid">${inv.roomKwh} kWh</td>
              <td class="mid">${fmtVND(inv.elecPrice)}</td>
              <td class="num">${fmtVND(inv.elecAmt)}</td>
            </tr>
            <tr class="inv-subrow">
              <td colspan="4">↳ ${inv.hasRoomMeter ? `Chỉ số cũ: ${inv.roomOld} | mới: ${inv.roomNew} (${inv.roomKwh} số)` : "Chưa nhập số điện phòng tháng này"}</td>
            </tr>
            <tr>
              <td>Điện VS ${esc(inv.floor)}</td>
              <td class="mid">${esc(inv.wcShareKwhText)} kWh</td>
              <td class="mid">${fmtVND(inv.wcPrice)}</td>
              <td class="num">${fmtVND(inv.wcAmt)}</td>
            </tr>
            <tr class="inv-subrow">
              <td colspan="4">↳ ${inv.hasWcMeter ? `VS ${esc(inv.floor)}: ${inv.wcOld} → ${inv.wcNew} (${inv.wcKwh} kWh) × ${inv.membersCount}/${inv.floorPpl} TV = ${esc(inv.wcShareKwhText)} kWh ${esc(inv.wcNoteTail)}` : "Chưa nhập số điện VS tháng này"}</td>
            </tr>
            <tr>
              <td>Dịch vụ trọn gói</td>
              <td class="mid">${inv.membersCount} người</td>
              <td class="mid">${fmtVND(inv.svcPrice)}</td>
              <td class="num">${fmtVND(inv.svcAmt)}</td>
            </tr>
            <tr>
              <td>Cộng / trừ khác</td>
              <td class="mid" colspan="2">${inv.adjNote ? esc(inv.adjNote) : "Tùy chọn"}</td>
              <td class="num">${fmtVND(inv.adjAmt)}</td>
            </tr>
          </tbody>
        </table>
        <div class="inv-adj-box">
          <div class="field">
            <label>Cộng / trừ khác (₫)</label>
            <input type="number" class="adj-amt" data-key="${esc(inv.adjKey)}" value="${inv.adjAmt || ""}" placeholder="0" inputmode="numeric" />
          </div>
          <div class="field">
            <label>Ghi chú khoản khác</label>
            <input type="text" class="adj-note" data-key="${esc(inv.adjKey)}" value="${esc(inv.adjNote)}" placeholder="Ví dụ: sửa vòi nước..." />
          </div>
        </div>
        <div class="inv-total-row">
          <span class="inv-total-label">TỔNG CỘNG</span>
          <span class="inv-total-val">${fmtVND(inv.total)}</span>
        </div>
        <div class="inv-words">Bằng chữ: ${esc(inv.totalWords)}</div>
        <div class="inv-pay-banner">THÔNG TIN CHUYỂN KHOẢN (STK &amp; MÃ THANH TOÁN VIETQR)</div>
        <div class="inv-pay-body">
          <div>
            <div class="pay-info-item">
              <div class="pay-lbl">Ngân hàng</div>
              <div class="pay-val">${esc(inv.bankName)}</div>
            </div>
            <div class="pay-info-item">
              <div class="pay-lbl">Chủ tài khoản</div>
              <div class="pay-val">${esc(inv.bankHolder)}</div>
            </div>
            <div class="pay-info-item">
              <div class="pay-lbl">Số tài khoản (STK)</div>
              <div class="pay-stk-box">
                <span class="pay-stk-num">${esc(inv.bankStk)}</span>
                <button type="button" class="pay-copy-btn" data-copy="${esc(inv.bankStk)}">Sao chép</button>
              </div>
            </div>
            <div class="pay-info-item">
              <div class="pay-lbl">Số tiền</div>
              <div class="pay-amt-box">${fmtVND(inv.total)}</div>
            </div>
            <div class="pay-info-item">
              <div class="pay-lbl">Nội dung CK gợi ý</div>
              <div class="pay-memo-box">${esc(inv.memo)}</div>
            </div>
          </div>
          <div class="qr-wrap">
            <img src="${esc(inv.qrSrc)}" alt="Mã thanh toán VietQR - ${esc(inv.bankHolder)} - ${fmtVND(inv.total)}" />
          </div>
        </div>
        <div class="inv-card-actions">
          <button type="button" class="btn btn-slate btn-sm btn-dl-one" data-ridx="${ri}">Tải ảnh JPG</button>
          <button type="button" class="btn btn-teal btn-sm btn-share-one" data-ridx="${ri}">Chia sẻ Zalo</button>
        </div>
      `;

      container.appendChild(card);
    }

    if (shownCount === 0) {
      container.innerHTML = `<div class="card"><p class="help-text" style="margin:0;text-align:center">Hiện chưa có phòng nào đang có người ở. Thêm tên thành viên ở tab <strong>Quản lý</strong> để hiện hóa đơn và công tơ điện tương ứng.</p></div>`;
    }

    container.querySelectorAll(".pay-copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copy);
          showToast("Đã sao chép STK: " + btn.dataset.copy);
        } catch (_) {
          showToast("STK: " + btn.dataset.copy);
        }
      });
    });

    container.querySelectorAll(".adj-amt, .adj-note").forEach((inp) => {
      inp.addEventListener("change", () => {
        const key = inp.dataset.key;
        const cur = state.adjustments[key] || { amount: 0, note: "" };
        if (inp.classList.contains("adj-amt")) cur.amount = Number(inp.value) || 0;
        else cur.note = inp.value.trim();
        if (cur.amount === 0 && !cur.note) delete state.adjustments[key];
        else state.adjustments[key] = cur;
        persistState(true);
        renderInvoices();
      });
    });

    container.querySelectorAll(".btn-dl-one").forEach((btn) => {
      btn.addEventListener("click", () => exportOneInvoice(Number(btn.dataset.ridx), false));
    });

    container.querySelectorAll(".btn-share-one").forEach((btn) => {
      btn.addEventListener("click", () => exportOneInvoice(Number(btn.dataset.ridx), true));
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1000);
  }

  let lastDlTag = "";
  let lastDlSeq = 0;

  function invoiceDownloadFilename(inv) {
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
    const base = `HoaDon_${inv.slug}_${inv.curTag}_${stamp}`;
    if (base === lastDlTag) {
      lastDlSeq += 1;
      return `${base}_${lastDlSeq}.jpg`;
    }
    lastDlTag = base;
    lastDlSeq = 0;
    return `${base}.jpg`;
  }

  async function exportOneInvoice(roomIdx, shareMode) {
    const inv = buildInvoiceData(roomIdx, state.viewYear, state.viewMonth);
    showToast(`Đang tạo ảnh ${inv.roomCode}...`);
    const blob = await window.InvoiceCanvas.renderInvoiceToJPG(inv);
    if (!blob) {
      showToast("Lỗi tạo ảnh JPG!");
      return;
    }
    const shareName = `HoaDon_${inv.slug}_${inv.curTag}.jpg`;

    if (shareMode && navigator.canShare) {
      const file = new File([blob], shareName, { type: "image/jpeg" });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: `Hóa đơn ${inv.roomCode} - ${inv.curPeriod}`,
            text: `Hóa đơn phòng ${inv.roomCode} (${inv.curPeriod}): ${fmtVND(inv.total)}`,
            files: [file]
          });
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
    }
    const dlName = invoiceDownloadFilename(inv);
    triggerDownload(blob, dlName);
    showToast(`Đã tải: ${dlName}`);
  }

  async function exportAllInvoices() {
    const targets = [1, 2, 3].filter((ri) => roomMemberCount(state.config.rooms[ri]) > 0);
    if (!targets.length) {
      showToast("Không có phòng nào có người ở để xuất!");
      return;
    }
    showToast(`Đang xuất ${targets.length} ảnh JPG...`);
    for (const ri of targets) {
      const inv = buildInvoiceData(ri, state.viewYear, state.viewMonth);
      const blob = await window.InvoiceCanvas.renderInvoiceToJPG(inv);
      if (blob) {
        triggerDownload(blob, invoiceDownloadFilename(inv));
        await new Promise((r) => setTimeout(r, 260));
      }
    }
    showToast(`Đã xuất ${targets.length} hóa đơn JPG!`);
  }

  // ===== TAB 2: METERS & ARCHIVE =====
  const METER_DEFS = [
    { key: "vsT3", name: "Điện VS T3", col: "VS T3", isWc: true },
    { key: "pn1T3", name: "Điện PN1 T3", col: "PN1 T3", isWc: false, roomIdx: 1 },
    { key: "vsT4", name: "Điện VS T4", col: "VS T4", isWc: true },
    { key: "pn1T4", name: "Điện PN1 T4", col: "PN1 T4", isWc: false, roomIdx: 2 },
    { key: "pn2T4", name: "Điện PN2 T4", col: "PN2 T4", isWc: false, roomIdx: 3 }
  ];

  // Ẩn phòng trống (0 TV); ẩn luôn VS T3 nếu PN1 T3 trống, ẩn VS T4 nếu cả PN1 T4 & PN2 T4 đều trống
  function getActiveMeterDefs() {
    const rooms = state.config.rooms;
    const hasPn1T3 = roomMemberCount(rooms[1]) > 0;
    const hasPn1T4 = roomMemberCount(rooms[2]) > 0;
    const hasPn2T4 = roomMemberCount(rooms[3]) > 0;
    return METER_DEFS.filter((d) => {
      if (d.key === "vsT3") return hasPn1T3;
      if (d.key === "vsT4") return hasPn1T4 || hasPn2T4;
      if (d.key === "pn1T3") return hasPn1T3;
      if (d.key === "pn1T4") return hasPn1T4;
      if (d.key === "pn2T4") return hasPn2T4;
      return true;
    });
  }

  function meterSubtitle(def) {
    const rooms = state.config.rooms;
    if (def.key === "vsT3") return `Chia Chủ T3 & ${roomShortNames(rooms[1])}`;
    if (def.key === "vsT4") return `Chia ${roomShortNames(rooms[2])} & ${roomShortNames(rooms[3])}`;
    return roomShortNames(rooms[def.roomIdx]);
  }

  function countSavedInRow(row, defs) {
    if (!row) return 0;
    return defs.filter((d) => isNumVal(row[d.key])).length;
  }

  function renderMeterInputs() {
    const ym = ymKey(state.entryYear, state.entryMonth);
    const saved = findMeterRow(ym);
    const prev = getPrevReadings(ym);
    const activeDefs = getActiveMeterDefs();
    const totalDefs = activeDefs.length;
    const savedCnt = countSavedInRow(saved, activeDefs);
    const badge = document.getElementById("entry-status-badge");
    if (totalDefs > 0 && savedCnt === totalDefs) {
      badge.className = "status-badge badge-saved";
      badge.textContent = `✔ Đã lưu ${savedCnt}/${totalDefs}`;
    } else if (savedCnt > 0) {
      badge.className = "status-badge badge-saved";
      badge.textContent = `◐ Đã lưu ${savedCnt}/${totalDefs}`;
    } else {
      badge.className = "status-badge badge-new";
      badge.textContent = "• Chưa lưu";
    }

    const prevPeriod = addMonth(state.entryYear, state.entryMonth, -1);
    const prevMonthTag = `T${pad2(prevPeriod.m)}`;

    const box = document.getElementById("meter-inputs-container");
    box.innerHTML = "";
    if (totalDefs === 0) {
      box.innerHTML = `<p class="help-text" style="margin:6px 0;text-align:center">Hiện chưa có phòng nào đang có người ở. Thêm tên thành viên ở tab <strong>Quản lý</strong> để hiện ô nhập điện.</p>`;
      renderHistoryTable();
      return;
    }
    for (const def of activeDefs) {
      const oldV = Number(prev[def.key]) || 0;
      const newV = saved && isNumVal(saved[def.key]) ? saved[def.key] : "";
      const kwh = newV !== "" ? Math.max(0, Number(newV) - oldV) : "";
      const warn = newV !== "" && Number(newV) < oldV;
      const subLabel = meterSubtitle(def);
      const isRoom = !def.isWc;

      const el = document.createElement("div");
      el.className = `meter-item${def.isWc ? " wc" : ""}${warn ? " warn" : ""}`;
      el.innerHTML = `
        <div class="meter-top">
          <div class="meter-title-wrap">
            <span class="meter-name">${def.name}</span>
            ${isRoom ? `<span class="meter-tenant-tag${subLabel === "Trống" ? " empty" : ""}">${esc(subLabel)}</span>` : `<span class="meter-desc">${esc(subLabel)}</span>`}
          </div>
          <button type="button" class="meter-save-one" data-mkey="${def.key}">${newV !== "" ? "Sửa" : "Lưu"}</button>
        </div>
        <div class="meter-grid">
          <div class="meter-old">
            <span class="meter-mini-lbl">CS cũ (${prevMonthTag})</span>
            ${oldV.toLocaleString("vi-VN")}
          </div>
          <div class="field">
            <input type="number" class="meter-in" data-mkey="${def.key}" data-old="${oldV}" value="${newV}" placeholder="Nhập CS mới" inputmode="numeric" min="0" />
          </div>
          <div class="meter-kwh">
            <span class="meter-mini-lbl">kWh</span>
            <span class="kwh-val">${kwh === "" ? "-" : kwh}</span>
          </div>
        </div>
      `;
      box.appendChild(el);
    }

    box.querySelectorAll(".meter-in").forEach((inp) => {
      inp.addEventListener("input", () => {
        const oldV = Number(inp.dataset.old) || 0;
        const wrap = inp.closest(".meter-item");
        const kwhEl = wrap.querySelector(".kwh-val");
        if (inp.value === "") {
          kwhEl.textContent = "-";
          wrap.classList.remove("warn");
        } else {
          const val = Number(inp.value);
          kwhEl.textContent = Math.max(0, val - oldV);
          wrap.classList.toggle("warn", val < oldV);
        }
      });
    });

    box.querySelectorAll(".meter-save-one").forEach((btn) => {
      btn.addEventListener("click", () => saveSingleMeter(btn.dataset.mkey));
    });

    renderHistoryTable();
  }

  function validatePeriodForSave() {
    const y = state.entryYear;
    if (y < 2026) {
      alert("Năm nhập chỉ số phải từ 2026 trở đi!");
      return false;
    }
    return true;
  }

  function emptyMeterRow(ym) {
    return { ym, vsT3: null, pn1T3: null, vsT4: null, pn1T4: null, pn2T4: null, savedAt: nowStamp() };
  }

  function saveSingleMeter(key) {
    if (!validatePeriodForSave()) return;
    const def = METER_DEFS.find((d) => d.key === key);
    const inp = document.querySelector(`.meter-in[data-mkey="${key}"]`);
    if (!inp || inp.value.trim() === "") {
      alert(`Vui lòng nhập chỉ số cho ${def.name}!`);
      return;
    }
    const num = Number(inp.value);
    if (Number.isNaN(num) || num < 0) {
      alert("Chỉ số công tơ phải là số không âm (>= 0)!");
      return;
    }
    const ym = ymKey(state.entryYear, state.entryMonth);
    const lbl = fmtPeriod(state.entryYear, state.entryMonth);
    const prev = getPrevReadings(ym);
    if (num < (Number(prev[key]) || 0)) {
      if (!confirm(`Cảnh báo: ${def.name} MỚI (${num}) nhỏ hơn CS cũ (${prev[key]}).\nBạn có chắc muốn lưu không?`)) {
        return;
      }
    }
    let row = findMeterRow(ym);
    const existedVal = row && isNumVal(row[key]);
    if (!row) {
      row = emptyMeterRow(ym);
      state.meters.push(row);
    }
    row[key] = Math.round(num);
    row.savedAt = nowStamp();
    sortMeters();
    state.viewMonth = state.entryMonth;
    state.viewYear = state.entryYear;
    persistState(true);
    populateMonthYearSelect(document.getElementById("view-month"), document.getElementById("view-year"), state.viewMonth, state.viewYear);
    renderMeterInputs();
    renderInvoices();
    showToast(existedVal ? `Đã cập nhật ${def.name} (${lbl}): ${Math.round(num)}` : `Đã lưu ${def.name} (${lbl}): ${Math.round(num)}`);
  }

  function readEnteredMeterValues() {
    const vals = {};
    let enteredCount = 0;
    let hasLower = false;
    const ym = ymKey(state.entryYear, state.entryMonth);
    const prev = getPrevReadings(ym);
    for (const def of getActiveMeterDefs()) {
      const inp = document.querySelector(`.meter-in[data-mkey="${def.key}"]`);
      const raw = inp ? inp.value.trim() : "";
      if (raw === "") continue;
      const num = Number(raw);
      if (Number.isNaN(num) || num < 0) {
        alert(`Chỉ số ${def.name} phải là số không âm (>= 0)!`);
        return null;
      }
      if (num < (Number(prev[def.key]) || 0)) hasLower = true;
      vals[def.key] = Math.round(num);
      enteredCount++;
    }
    if (enteredCount === 0) {
      alert("Vui lòng nhập ít nhất 1 chỉ số công tơ điện!");
      return null;
    }
    if (hasLower) {
      if (!confirm("Cảnh báo: Có chỉ số điện MỚI nhỏ hơn chỉ số CŨ tháng trước (ví dụ thay đồng hồ mới).\nBạn có chắc chắn muốn tiếp tục lưu không?")) {
        return null;
      }
    }
    return vals;
  }

  function saveMeters() {
    if (!validatePeriodForSave()) return;
    const y = state.entryYear;
    const m = state.entryMonth;
    const ym = ymKey(y, m);
    const lbl = fmtPeriod(y, m);
    const existing = findMeterRow(ym);

    const vals = readEnteredMeterValues();
    if (!vals) return;
    const keys = Object.keys(vals);

    let isOverwrite = false;
    if (existing) {
      isOverwrite = keys.some((k) => isNumVal(existing[k]));
      Object.assign(existing, vals, { savedAt: nowStamp() });
    } else {
      state.meters.push({ ...emptyMeterRow(ym), ...vals });
    }

    sortMeters();
    state.viewMonth = m;
    state.viewYear = y;
    persistState(true);
    populateMonthYearSelect(document.getElementById("view-month"), document.getElementById("view-year"), m, y);
    renderMeterInputs();
    renderInvoices();
    showToast(isOverwrite ? `Đã cập nhật ${keys.length} đồng hồ (${lbl})!` : `Đã lưu ${keys.length} đồng hồ (${lbl})!`);
  }

  function renderHistoryTable() {
    sortMeters();
    const activeDefs = getActiveMeterDefs();
    const thead = document.getElementById("history-thead");
    if (thead) {
      thead.innerHTML = `<tr><th>Tháng</th>${activeDefs.map((d) => `<th>${esc(d.col)}</th>`).join("")}<th></th></tr>`;
    }
    const tbody = document.getElementById("history-tbody");
    tbody.innerHTML = "";

    if (!state.meters.length) {
      const emptyTr = document.createElement("tr");
      emptyTr.innerHTML = `<td colspan="${activeDefs.length + 2}" style="text-align:center;color:#64748B;padding:12px">Chưa có số điện nào được lưu.</td>`;
      tbody.appendChild(emptyTr);
      return;
    }

    const lastVal = {};
    for (const row of state.meters) {
      const [yy, mm] = row.ym.split("-").map(Number);
      // Tính toán đủ 5 đồng hồ để giữ chính xác kWh khi ẩn/hiện lại phòng
      const cellMap = {};
      for (const def of METER_DEFS) {
        const k = def.key;
        if (!isNumVal(row[k])) {
          cellMap[k] = "—";
        } else {
          const num = Number(row[k]);
          if (showKwh) {
            cellMap[k] = Object.prototype.hasOwnProperty.call(lastVal, k)
              ? Math.max(0, num - lastVal[k])
              : "—";
          } else {
            cellMap[k] = num;
          }
          lastVal[k] = num;
        }
      }
      const tr = document.createElement("tr");
      tr.className = "data-row";
      tr.innerHTML = `
        <td><strong>${fmtPeriod(yy, mm)}</strong></td>
        ${activeDefs.map((d) => `<td>${cellMap[d.key]}</td>`).join("")}
        <td><button type="button" class="hist-del-btn" data-ym="${row.ym}" title="Xóa tháng này">×</button></td>
      `;
      tr.addEventListener("click", (e) => {
        if (e.target.closest(".hist-del-btn")) return;
        userChangedPeriodThisSession = true;
        state.entryYear = yy;
        state.entryMonth = mm;
        syncViewToEntry();
        persistState(false);
        initSelectors();
        renderMeterInputs();
        renderInvoices();
        showToast(`Đã tải số ${fmtPeriod(yy, mm)} lên để sửa`);
      });
      tr.querySelector(".hist-del-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        if (!confirm(`Xóa dữ liệu số điện tháng ${fmtPeriod(yy, mm)}?`)) return;
        state.meters = state.meters.filter((r) => r.ym !== row.ym);
        persistState(true);
        renderMeterInputs();
        renderInvoices();
        showToast(`Đã xóa tháng ${fmtPeriod(yy, mm)}`);
      });
      tbody.appendChild(tr);
    }
  }

  function populateBankSelect(selectedBin) {
    const sel = document.getElementById("cfg-bank-bin");
    if (!sel || !window.VietQR) return;
    sel.innerHTML = "";
    const banks = window.VietQR.VIETNAM_BANKS;
    for (const b of banks) {
      const opt = document.createElement("option");
      opt.value = b.bin;
      opt.textContent = `${b.short} (${b.bin})`;
      sel.appendChild(opt);
    }
    const otherOpt = document.createElement("option");
    otherOpt.value = "custom";
    otherOpt.textContent = "Ngân hàng khác (tự nhập BIN)";
    sel.appendChild(otherOpt);

    const matched = banks.some((b) => b.bin === String(selectedBin || "").trim());
    sel.value = matched ? String(selectedBin).trim() : "custom";
  }

  function updateSettingsQrPreview() {
    const sel = document.getElementById("cfg-bank-bin");
    const customRow = document.getElementById("cfg-bank-custom-row");
    const qrPrev = document.getElementById("cfg-qr-preview");
    const qrStat = document.getElementById("cfg-qr-status");
    if (!sel || !qrPrev || !qrStat) return;

    const isCustom = sel.value === "custom";
    if (customRow) customRow.hidden = !isCustom;

    const bin = isCustom
      ? (document.getElementById("cfg-bank-bin-custom").value.replace(/\D/g, "") || "970422")
      : sel.value;
    const bankObj = window.VietQR ? window.VietQR.findBank(bin) : null;
    const bankName = isCustom
      ? document.getElementById("cfg-bank").value.trim()
      : (bankObj ? bankObj.name : state.config.bankName);
    const holder = document.getElementById("cfg-holder").value.trim() || state.config.bankHolder;
    const stk = document.getElementById("cfg-stk").value.trim() || state.config.bankStk;

    qrPrev.src = buildDynamicQrSrc({
      bin,
      bankName,
      bankStk: stk,
      bankHolder: holder,
      amount: 100000,
      memo: "Mau thanh toan tien tro"
    });
    qrStat.textContent = `Mã mẫu 100.000 ₫ · BIN ${bin}`;
  }

  // ===== TAB 3: SETTINGS & ROOMS =====
  function renderSettings() {
    const cfg = state.config;
    document.getElementById("cfg-landlord").value = cfg.landlordName;
    document.getElementById("cfg-phone").value = cfg.landlordPhone;
    document.getElementById("cfg-address").value = cfg.address;
    populateBankSelect(cfg.bankBin || "970422");
    document.getElementById("cfg-bank").value = cfg.bankName;
    document.getElementById("cfg-bank-bin-custom").value = cfg.bankBin || "970422";
    document.getElementById("cfg-due-day").value = cfg.dueDay;
    document.getElementById("cfg-holder").value = cfg.bankHolder;
    document.getElementById("cfg-stk").value = cfg.bankStk;

    updateSettingsQrPreview();

    const t3Ppl = roomMemberCount(cfg.rooms[0]) + roomMemberCount(cfg.rooms[1]);
    const t4Ppl = roomMemberCount(cfg.rooms[2]) + roomMemberCount(cfg.rooms[3]);

    const box = document.getElementById("rooms-mgmt-container");
    box.innerHTML = "";
    cfg.rooms.forEach((rm, idx) => {
      const ppl = roomMemberCount(rm);
      const floorPpl = idx < 2 ? t3Ppl : t4Ppl;
      const pct = floorPpl > 0 ? Math.round((ppl / floorPpl) * 1000) / 10 : 0;

      const card = document.createElement("div");
      card.className = `room-mgmt${rm.isOwner ? " owner" : ""}`;
      card.dataset.ridx = idx;
      card.innerHTML = `
        <div class="room-mgmt-head">
          <span class="room-mgmt-title">${esc(rm.code)} — ${esc(rm.floor)} ${rm.isOwner ? "(Phòng chủ, không lập HĐ)" : ""}</span>
          <span class="room-chip">${ppl} TV · VS tầng ${pct}%</span>
        </div>
        ${rm.isOwner ? "" : `
        <div class="field" style="margin-bottom:8px">
          <label>Giá phòng / tháng (₫)</label>
          <input type="number" class="rm-rent" value="${rm.rent}" inputmode="numeric" />
        </div>
        <div class="room-grid-2">
          <div class="field">
            <label>Giá điện (₫/số)</label>
            <input type="number" class="rm-ep" value="${rm.elecPrice}" inputmode="numeric" />
          </div>
          <div class="field">
            <label>Giá dịch vụ (₫/người)</label>
            <input type="number" class="rm-sp" value="${rm.svcPrice}" inputmode="numeric" />
          </div>
        </div>
        `}
        <div class="member-row">
          <div class="field">
            <label>Thành viên 1 (để trống nếu không có)</label>
            <input type="text" class="rm-m1-name" value="${esc(rm.members[0].name)}" placeholder="Họ tên TV 1" />
          </div>
          <div class="field">
            <label>SĐT TV 1</label>
            <input type="tel" class="rm-m1-phone" value="${esc(rm.members[0].phone)}" placeholder="Số điện thoại" />
          </div>
        </div>
        <div class="member-row">
          <div class="field">
            <label>Thành viên 2 (để trống nếu chỉ ở 1 người)</label>
            <input type="text" class="rm-m2-name" value="${esc(rm.members[1].name)}" placeholder="Họ tên TV 2" />
          </div>
          <div class="field">
            <label>SĐT TV 2</label>
            <input type="tel" class="rm-m2-phone" value="${esc(rm.members[1].phone)}" placeholder="Số điện thoại" />
          </div>
        </div>
      `;
      box.appendChild(card);
    });
  }

  function saveSettings() {
    const cfg = state.config;
    cfg.landlordName = document.getElementById("cfg-landlord").value.trim() || "Thái Quảng Bình";
    cfg.landlordPhone = document.getElementById("cfg-phone").value.trim();
    cfg.address = document.getElementById("cfg-address").value.trim();
    const bankSel = document.getElementById("cfg-bank-bin");
    if (bankSel.value === "custom") {
      const customBin = document.getElementById("cfg-bank-bin-custom").value.replace(/\D/g, "");
      if (customBin.length !== 6) {
        alert("Mã BIN ngân hàng phải đủ đúng 6 chữ số!");
        return;
      }
      cfg.bankBin = customBin;
      cfg.bankName = document.getElementById("cfg-bank").value.trim() || `Ngân hàng (BIN ${customBin})`;
    } else {
      cfg.bankBin = bankSel.value;
      const bankObj = window.VietQR ? window.VietQR.findBank(bankSel.value) : null;
      cfg.bankName = bankObj ? bankObj.name : cfg.bankName;
    }
    cfg.dueDay = Math.min(28, Math.max(1, Number(document.getElementById("cfg-due-day").value) || 5));
    cfg.bankHolder = document.getElementById("cfg-holder").value.trim();
    cfg.bankStk = document.getElementById("cfg-stk").value.trim();

    document.querySelectorAll(".room-mgmt").forEach((card) => {
      const idx = Number(card.dataset.ridx);
      const rm = cfg.rooms[idx];
      if (!rm.isOwner) {
        rm.rent = Math.max(0, Number(card.querySelector(".rm-rent").value) || 0);
        rm.elecPrice = Math.max(0, Number(card.querySelector(".rm-ep").value) || 0);
        rm.svcPrice = Math.max(0, Number(card.querySelector(".rm-sp").value) || 0);
      }
      rm.members = [
        { name: card.querySelector(".rm-m1-name").value.trim(), phone: card.querySelector(".rm-m1-phone").value.trim() },
        { name: card.querySelector(".rm-m2-name").value.trim(), phone: card.querySelector(".rm-m2-phone").value.trim() }
      ];
    });

    persistState(true);
    renderSettings();
    renderMeterInputs();
    renderInvoices();
    showToast("Đã lưu cấu hình phòng & thông tin!");
  }

  // ===== BACKUP / RESTORE / RESET =====
  function backupJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const d = new Date();
    const fn = `SaoLuu_HoaDonTro_${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.json`;
    triggerDownload(blob, fn);
    showToast(`Đã tải bản sao lưu: ${fn}`);
  }

  function restoreJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed.config || !Array.isArray(parsed.config.rooms) || !Array.isArray(parsed.meters)) {
          throw new Error("invalid");
        }
        state = migrateLegacyInitMeters(parsed);
        persistState(true);
        initSelectors();
        renderInvoices();
        renderMeterInputs();
        renderSettings();
        showToast("Khôi phục dữ liệu thành công!");
      } catch (_) {
        alert("File sao lưu không hợp lệ!");
      }
    };
    reader.readAsText(file);
  }

  function syncViewToEntry() {
    state.viewMonth = state.entryMonth;
    state.viewYear = state.entryYear;
  }

  function initSelectors() {
    populateMonthYearSelect(document.getElementById("view-month"), document.getElementById("view-year"), state.viewMonth, state.viewYear);
    populateMonthYearSelect(document.getElementById("entry-month"), document.getElementById("entry-year"), state.entryMonth, state.entryYear);
  }

  function switchTab(tabId) {
    document.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabId);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === tabId);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setCloudMsg(text, kind) {
    const el = document.getElementById("cloud-auth-msg");
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      el.className = "cloud-msg";
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.className = `cloud-msg${kind === "err" ? " cloud-msg-err" : kind === "ok" ? " cloud-msg-ok" : ""}`;
  }

  function renderCloudUI(info) {
    const statusEl = document.getElementById("offline-status");
    const badge = document.getElementById("cloud-badge");
    const authBox = document.getElementById("cloud-auth-box");
    const signedBox = document.getElementById("cloud-signedin-box");
    const emailEl = document.getElementById("cloud-user-email");
    const lastEl = document.getElementById("cloud-last-sync");
    const errEl = document.getElementById("cloud-sync-err");

    if (!info) return;

    if (info.signedIn) {
      authBox.hidden = true;
      signedBox.hidden = false;
      emailEl.textContent = info.email;
      lastEl.textContent = window.CloudSync.fmtVnTime(info.lastSyncedAt || info.cloudUpdatedAt);
      if (info.lastSyncError) {
        errEl.hidden = false;
        errEl.textContent = info.lastSyncError;
      } else {
        errEl.hidden = true;
        errEl.textContent = "";
      }
    } else {
      authBox.hidden = false;
      signedBox.hidden = true;
      if (info.lastSyncError) setCloudMsg(info.lastSyncError, "err");
    }

    if (info.status === "syncing") {
      badge.className = "status-badge badge-new";
      badge.textContent = "↻ Đang đồng bộ";
      statusEl.className = "offline-pill syncing";
      statusEl.textContent = "↻ Đồng bộ";
    } else if (info.status === "synced") {
      badge.className = "status-badge badge-saved";
      badge.textContent = "☁ Đã đồng bộ";
      statusEl.className = "offline-pill synced";
      statusEl.textContent = "☁ Đã lưu";
    } else if (info.status === "pending") {
      badge.className = "status-badge badge-new";
      badge.textContent = "⏳ Chờ đồng bộ";
      statusEl.className = "offline-pill pending";
      statusEl.textContent = "☁ Chờ mạng";
    } else if (info.status === "error") {
      badge.className = "status-badge badge-vacant";
      badge.textContent = "⚠ Lỗi mạng";
      statusEl.className = "offline-pill error";
      statusEl.textContent = "⚠ Đồng bộ";
    } else {
      badge.className = "status-badge badge-vacant";
      badge.textContent = "Chưa bật";
      statusEl.className = "offline-pill";
      statusEl.textContent = swReady ? "Offline OK" : "Lưu trên máy";
    }
  }

  function applyRealPeriod() {
    const cur = getCurrentRealPeriod();
    state.entryMonth = cur.m;
    state.entryYear = cur.y;
    state.viewMonth = cur.m;
    state.viewYear = cur.y;
  }

  let userChangedPeriodThisSession = false;

  function init() {
    // Mặc định khi mở app tự động nhảy theo Tháng/Năm thực tế bên ngoài (cả Nhập điện & Hóa đơn)
    applyRealPeriod();
    initSelectors();
    renderInvoices();
    renderMeterInputs();
    renderSettings();

    // Bottom tabs
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Header pill jumps to Cloud Sync card
    document.getElementById("offline-status").addEventListener("click", () => {
      switchTab("tab-settings");
    });

    // Invoice month/year selectors
    document.getElementById("view-month").addEventListener("change", (e) => {
      userChangedPeriodThisSession = true;
      state.viewMonth = Number(e.target.value);
      persistState(false);
      renderInvoices();
    });
    document.getElementById("view-year").addEventListener("change", (e) => {
      userChangedPeriodThisSession = true;
      state.viewYear = Number(e.target.value);
      persistState(false);
      renderInvoices();
    });
    document.getElementById("btn-export-all").addEventListener("click", exportAllInvoices);

    // Meter entry month/year selectors (Hóa đơn tự động nhảy theo bên Nhập điện)
    document.getElementById("entry-month").addEventListener("change", (e) => {
      userChangedPeriodThisSession = true;
      state.entryMonth = Number(e.target.value);
      syncViewToEntry();
      persistState(false);
      populateMonthYearSelect(document.getElementById("view-month"), document.getElementById("view-year"), state.viewMonth, state.viewYear);
      renderMeterInputs();
      renderInvoices();
    });
    document.getElementById("entry-year").addEventListener("change", (e) => {
      userChangedPeriodThisSession = true;
      state.entryYear = Number(e.target.value);
      syncViewToEntry();
      persistState(false);
      populateMonthYearSelect(document.getElementById("view-month"), document.getElementById("view-year"), state.viewMonth, state.viewYear);
      renderMeterInputs();
      renderInvoices();
    });
    document.getElementById("btn-update-meters").addEventListener("click", saveMeters);
    document.getElementById("btn-toggle-kwh").addEventListener("click", (e) => {
      showKwh = !showKwh;
      e.target.textContent = showKwh ? "Xem chỉ số" : "Xem kWh";
      renderHistoryTable();
    });

    // Settings
    document.getElementById("btn-save-settings").addEventListener("click", saveSettings);
    ["cfg-bank-bin", "cfg-bank-bin-custom", "cfg-bank", "cfg-holder", "cfg-stk"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", updateSettingsQrPreview);
      el.addEventListener("input", updateSettingsQrPreview);
    });
    document.getElementById("btn-backup").addEventListener("click", backupJSON);
    document.getElementById("btn-restore").addEventListener("click", () => document.getElementById("file-restore").click());
    document.getElementById("file-restore").addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) restoreJSON(e.target.files[0]);
      e.target.value = "";
    });
    document.getElementById("btn-reset").addEventListener("click", () => {
      if (!confirm("Đặt lại toàn bộ dữ liệu về bản gốc đọc từ Excel v5?")) return;
      state = createDefaultState();
      persistState(true);
      initSelectors();
      renderInvoices();
      renderMeterInputs();
      renderSettings();
      showToast("Đã đặt lại dữ liệu gốc!");
    });

    // Cloud Sync controls (Firebase Google Sign-In)
    const btnGoogle = document.getElementById("btn-cloud-google");
    const btnSyncNow = document.getElementById("btn-cloud-sync-now");
    const btnOut = document.getElementById("btn-cloud-signout");

    btnGoogle.addEventListener("click", async () => {
      setCloudMsg("", "");
      btnGoogle.disabled = true;
      const res = await window.CloudSync.signInWithGoogle();
      btnGoogle.disabled = false;
      if (!res.ok) {
        setCloudMsg(res.error, "err");
      } else {
        setCloudMsg("", "");
      }
    });

    btnSyncNow.addEventListener("click", async () => {
      btnSyncNow.disabled = true;
      await window.CloudSync.syncNow();
      btnSyncNow.disabled = false;
    });

    btnOut.addEventListener("click", async () => {
      if (!confirm("Đăng xuất Google trên máy này?\n(Dữ liệu đang lưu trên máy vẫn được giữ nguyên.)")) return;
      await window.CloudSync.signOut();
      setCloudMsg("", "");
    });

    // Offline Service Worker registration
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").then(() => {
        swReady = true;
        if (window.CloudSync) renderCloudUI(window.CloudSync.getInfo());
      }).catch(() => {
        swReady = false;
        if (window.CloudSync) renderCloudUI(window.CloudSync.getInfo());
      });
    }

    if (window.CloudSync) {
      window.CloudSync.init({
        getState: () => state,
        hasLocalData: () => hadSavedLocalAtBoot,
        onRemoteState: (remoteState) => {
          const prevEntryM = state.entryMonth;
          const prevEntryY = state.entryYear;
          const prevViewM = state.viewMonth;
          const prevViewY = state.viewYear;
          state = migrateLegacyInitMeters(remoteState);
          if (userChangedPeriodThisSession) {
            state.entryMonth = prevEntryM;
            state.entryYear = prevEntryY;
            state.viewMonth = prevViewM;
            state.viewYear = prevViewY;
          } else {
            applyRealPeriod();
          }
          persistState(false);
          initSelectors();
          renderInvoices();
          renderMeterInputs();
          renderSettings();
        },
        onStatusChange: renderCloudUI,
        showToast
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
