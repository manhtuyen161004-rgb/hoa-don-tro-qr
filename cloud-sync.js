/**
 * Cloud Auto-Sync module for Hóa đơn trọ (Firebase Auth Google Sign-In + Cloud Firestore)
 * Uses dynamic ES imports pinned to gstatic.com Firebase JS SDK 13.5.1 so the PWA
 * still boots 100% offline with zero bundler or build step.
 * Security is strictly enforced server-side by firestore.rules (/user_app_state/{uid}).
 */
(function () {
  "use strict";

  const FIREBASE_VERSION = "13.5.1";
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBYSIELr02QEjFmJDw6GwZVQVVeW22iIkg",
    authDomain: "hoa-don-tro.firebaseapp.com",
    projectId: "hoa-don-tro",
    storageBucket: "hoa-don-tro.firebasestorage.app",
    messagingSenderId: "119578399022",
    appId: "1:119578399022:web:712dfc3cbcdbe5e46eaabf"
  };

  const COLLECTION_NAME = "user_app_state";
  const MAX_STATE_JSON_LEN = 450000;
  const META_KEY = "hoadontro_qr_fb_meta_v1";
  const LEGACY_SUPA_SESSION_KEY = "hoadontro_supabase_session_v1";
  const LEGACY_SUPA_META_KEY = "hoadontro_cloud_meta_v1";

  let fb = null; // { app, auth, db, authMod, fsMod }
  let fbLoadPromise = null;
  let currentUser = null; // { uid, email, displayName }
  let isInteractiveLogin = false;

  let meta = loadJSON(META_KEY, {
    pendingSync: false,
    localDirtyAt: null,
    lastSyncedAt: null,
    cloudUpdatedAt: null,
    lastUserId: null,
    lastSyncError: null,
    hasLocalEdits: false
  });

  let callbacks = {
    getState: () => null,
    hasLocalData: () => false,
    onRemoteState: () => {},
    onStatusChange: () => {},
    showToast: () => {}
  };

  let syncStatus = "signed_out"; // signed_out | syncing | synced | pending | error
  let syncInFlight = null;
  let pushTimer = null;
  let lastPullAttemptAt = 0;

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {
      // ignore storage quota errors
    }
  }

  function saveMeta() {
    saveJSON(META_KEY, meta);
  }

  function setStatus(status, errorMsg) {
    syncStatus = status;
    if (errorMsg !== undefined) {
      meta.lastSyncError = errorMsg;
      saveMeta();
    }
    callbacks.onStatusChange(getPublicInfo());
  }

  function getPublicInfo() {
    return {
      status: syncStatus,
      signedIn: Boolean(currentUser && currentUser.uid),
      email: currentUser ? (currentUser.email || currentUser.displayName || "") : "",
      pendingSync: Boolean(meta.pendingSync),
      lastSyncedAt: meta.lastSyncedAt,
      cloudUpdatedAt: meta.cloudUpdatedAt,
      lastSyncError: meta.lastSyncError
    };
  }

  function fmtVnTime(iso) {
    if (!iso) return "Chưa đồng bộ";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function translateError(err) {
    const code = String((err && err.code) || "").toLowerCase();
    const msg = String((err && err.message) || err || "").toLowerCase();
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return "Bạn đã đóng cửa sổ đăng nhập Google.";
    }
    if (code === "auth/popup-blocked") {
      return "Trình duyệt chặn cửa sổ đăng nhập Google. Hãy cho phép cửa sổ bật lên rồi thử lại.";
    }
    if (code === "auth/unauthorized-domain") {
      return "Tên miền này chưa được phép trong Firebase Authorized domains.";
    }
    if (code === "auth/network-request-failed" || msg.includes("failed to fetch") || msg.includes("offline")) {
      return "Không có kết nối mạng. Dữ liệu vẫn lưu trên máy và sẽ tự đồng bộ khi có mạng.";
    }
    if (code === "permission-denied" || msg.includes("missing or insufficient permissions")) {
      return "Không có quyền truy cập dữ liệu Firestore (kiểm tra Rules hoặc đăng nhập lại).";
    }
    if (code === "auth/account-exists-with-different-credential") {
      return "Email này đã liên kết với phương thức đăng nhập khác.";
    }
    return (err && err.message) || "Lỗi kết nối đám mây Google.";
  }

  async function ensureFirebase() {
    if (fb) return fb;
    if (fbLoadPromise) return fbLoadPromise;
    fbLoadPromise = (async () => {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-firestore.js`)
      ]);
      const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);
      auth.languageCode = "vi";
      const db = fsMod.getFirestore(app);
      fb = { app, auth, db, authMod, fsMod };

      authMod.onAuthStateChanged(auth, (user) => {
        if (user) {
          currentUser = {
            uid: user.uid,
            email: user.email || "",
            displayName: user.displayName || ""
          };
          if (!isInteractiveLogin) {
            setStatus(meta.pendingSync ? "pending" : "synced", null);
            lastPullAttemptAt = Date.now();
            runSync({ mode: "auto", silent: true });
          }
        } else {
          currentUser = null;
          setStatus("signed_out", null);
        }
      });

      // Complete redirect fallback if used on a mobile browser that blocked popups
      try {
        const redir = await authMod.getRedirectResult(auth);
        if (redir && redir.user) {
          currentUser = {
            uid: redir.user.uid,
            email: redir.user.email || "",
            displayName: redir.user.displayName || ""
          };
          await runSync({ mode: "login", silent: false });
        }
      } catch (err) {
        if (err && err.code && err.code !== "auth/no-current-user") {
          setStatus("signed_out", translateError(err));
        }
      }

      return fb;
    })().catch((err) => {
      fbLoadPromise = null;
      throw err;
    });
    return fbLoadPromise;
  }

  function sanitizeStateForCloud(st) {
    if (!st || typeof st !== "object") return null;
    return {
      config: st.config,
      meters: Array.isArray(st.meters) ? st.meters : [],
      adjustments: st.adjustments && typeof st.adjustments === "object" ? st.adjustments : {},
      viewMonth: Number(st.viewMonth) || 12,
      viewYear: Number(st.viewYear) || 2026,
      entryMonth: Number(st.entryMonth) || 12,
      entryYear: Number(st.entryYear) || 2026
    };
  }

  function timestampToIso(ts) {
    if (!ts) return null;
    if (typeof ts.toDate === "function") return ts.toDate().toISOString();
    if (typeof ts === "string") return ts;
    return null;
  }

  async function fetchCloudDoc(uid) {
    const inst = await ensureFirebase();
    const ref = inst.fsMod.doc(inst.db, COLLECTION_NAME, uid);
    const snap = await inst.fsMod.getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      stateJson: data.stateJson,
      schemaVersion: data.schemaVersion,
      updatedAt: timestampToIso(data.updatedAt)
    };
  }

  async function pushToCloud(uid, localState) {
    const clean = sanitizeStateForCloud(localState);
    if (!clean) throw new Error("Dữ liệu trên máy không hợp lệ.");
    const stateJson = JSON.stringify(clean);
    if (stateJson.length > MAX_STATE_JSON_LEN) {
      throw new Error("Dữ liệu (có thể do ảnh QR quá nặng) vượt giới hạn đồng bộ. Hãy chọn ảnh QR nhỏ hơn.");
    }
    const inst = await ensureFirebase();
    const ref = inst.fsMod.doc(inst.db, COLLECTION_NAME, uid);
    await inst.fsMod.setDoc(ref, {
      stateJson,
      schemaVersion: 1,
      updatedAt: inst.fsMod.serverTimestamp()
    });
    // Read server timestamp back so future conflict comparisons are exact
    let cloudTs = new Date().toISOString();
    try {
      const snap = await inst.fsMod.getDoc(ref);
      if (snap.exists()) {
        cloudTs = timestampToIso(snap.data().updatedAt) || cloudTs;
      }
    } catch (_) {
      // fall back to local ISO if read-back skipped
    }
    meta.pendingSync = false;
    meta.localDirtyAt = null;
    meta.lastSyncedAt = new Date().toISOString();
    meta.cloudUpdatedAt = cloudTs;
    meta.lastUserId = uid;
    meta.lastSyncError = null;
    saveMeta();
  }

  function applyCloudDoc(docData, uid) {
    if (!docData || typeof docData.stateJson !== "string") return false;
    let st = null;
    try {
      st = JSON.parse(docData.stateJson);
    } catch (_) {
      return false;
    }
    if (!st || !st.config || !Array.isArray(st.config.rooms) || !Array.isArray(st.meters)) {
      return false;
    }
    callbacks.onRemoteState(st);
    meta.pendingSync = false;
    meta.localDirtyAt = null;
    meta.lastSyncedAt = new Date().toISOString();
    meta.cloudUpdatedAt = docData.updatedAt || new Date().toISOString();
    meta.lastUserId = uid;
    meta.lastSyncError = null;
    meta.hasLocalEdits = true;
    saveMeta();
    return true;
  }

  async function runSync({ mode = "auto", silent = false } = {}) {
    if (!currentUser || !currentUser.uid) {
      setStatus("signed_out", null);
      return { ok: false, reason: "signed_out" };
    }
    if (!navigator.onLine) {
      setStatus(meta.pendingSync ? "pending" : "synced", null);
      return { ok: false, reason: "offline" };
    }
    if (syncInFlight) return syncInFlight;

    const uid = currentUser.uid;
    const labelEmail = currentUser.email || currentUser.displayName || "Google";

    syncInFlight = (async () => {
      setStatus("syncing", null);
      try {
        const cloudDoc = await fetchCloudDoc(uid);
        const sameUser = meta.lastUserId === uid;
        const hasLocal = Boolean(callbacks.hasLocalData() || meta.hasLocalEdits);

        if (!cloudDoc) {
          await pushToCloud(uid, callbacks.getState());
          setStatus("synced", null);
          if (!silent) callbacks.showToast("Đã sao lưu dữ liệu lên Google (Firestore)!");
          return { ok: true, action: "pushed_initial" };
        }

        const cloudMs = Date.parse(cloudDoc.updatedAt || "") || 0;
        const knownCloudMs = Date.parse(meta.cloudUpdatedAt || "") || 0;

        if (mode === "login") {
          if (hasLocal && (!sameUser || !meta.cloudUpdatedAt)) {
            const useCloud = confirm(
              `Tài khoản ${labelEmail} đã có bản sao lưu trên Google (cập nhật lúc ${fmtVnTime(cloudDoc.updatedAt)}).\n\n` +
              `• Bấm OK để TẢI dữ liệu từ Google về máy này.\n` +
              `• Bấm Hủy để GIỮ dữ liệu đang có trên máy này và ghi đè lên Google.`
            );
            if (useCloud) {
              applyCloudDoc(cloudDoc, uid);
              setStatus("synced", null);
              callbacks.showToast("Đã tải dữ liệu từ Google!");
              return { ok: true, action: "pulled" };
            }
            await pushToCloud(uid, callbacks.getState());
            setStatus("synced", null);
            callbacks.showToast("Đã lưu bản trên máy lên Google!");
            return { ok: true, action: "pushed" };
          }
          if (sameUser && meta.pendingSync) {
            if (cloudMs <= knownCloudMs || !knownCloudMs) {
              await pushToCloud(uid, callbacks.getState());
              setStatus("synced", null);
              callbacks.showToast("Đã đẩy thay đổi chưa đồng bộ lên Google!");
              return { ok: true, action: "pushed" };
            }
            const useCloud = confirm(
              `Cả máy này và đám mây Google đều có thay đổi mới (Google lúc ${fmtVnTime(cloudDoc.updatedAt)}).\n\n` +
              `• Bấm OK để TẢI bản từ Google.\n` +
              `• Bấm Hủy để GHI ĐÈ bằng bản trên máy này.`
            );
            if (useCloud) {
              applyCloudDoc(cloudDoc, uid);
              setStatus("synced", null);
              callbacks.showToast("Đã tải bản từ Google!");
              return { ok: true, action: "pulled" };
            }
            await pushToCloud(uid, callbacks.getState());
            setStatus("synced", null);
            callbacks.showToast("Đã ghi đè bằng bản trên máy!");
            return { ok: true, action: "pushed" };
          }
          applyCloudDoc(cloudDoc, uid);
          setStatus("synced", null);
          if (!silent) callbacks.showToast("Đã tải dữ liệu từ Google!");
          return { ok: true, action: "pulled" };
        }

        // Auto or manual sync
        if (meta.pendingSync) {
          if (sameUser && cloudMs > knownCloudMs && knownCloudMs > 0) {
            const useCloud = confirm(
              `Dữ liệu trên Google vừa được sửa từ thiết bị khác (${fmtVnTime(cloudDoc.updatedAt)}).\n\n` +
              `• Bấm OK để TẢI bản mới nhất từ Google.\n` +
              `• Bấm Hủy để GIỮ bản trên máy này và ghi đè lên Google.`
            );
            if (useCloud) {
              applyCloudDoc(cloudDoc, uid);
              setStatus("synced", null);
              if (!silent) callbacks.showToast("Đã tải bản mới nhất từ Google!");
              return { ok: true, action: "pulled" };
            }
          }
          await pushToCloud(uid, callbacks.getState());
          setStatus("synced", null);
          if (!silent) callbacks.showToast("Đã đồng bộ lên Google!");
          return { ok: true, action: "pushed" };
        }

        if (!sameUser || cloudMs > knownCloudMs) {
          applyCloudDoc(cloudDoc, uid);
          setStatus("synced", null);
          if (!silent) callbacks.showToast("Đã cập nhật dữ liệu mới từ Google!");
          return { ok: true, action: "pulled" };
        }

        meta.lastSyncedAt = new Date().toISOString();
        meta.lastSyncError = null;
        saveMeta();
        setStatus("synced", null);
        if (!silent) callbacks.showToast("Dữ liệu đã ở bản mới nhất!");
        return { ok: true, action: "up_to_date" };
      } catch (err) {
        const msg = translateError(err);
        setStatus(meta.pendingSync ? "pending" : "error", msg);
        if (!silent) callbacks.showToast(msg);
        return { ok: false, reason: "error", error: msg };
      } finally {
        syncInFlight = null;
      }
    })();

    return syncInFlight;
  }

  function markLocalChanged() {
    meta.hasLocalEdits = true;
    if (currentUser && currentUser.uid) {
      meta.pendingSync = true;
      meta.localDirtyAt = new Date().toISOString();
      saveMeta();
      if (!navigator.onLine) {
        setStatus("pending", null);
        return;
      }
      clearTimeout(pushTimer);
      setStatus("pending", null);
      pushTimer = setTimeout(() => {
        runSync({ mode: "auto", silent: true });
      }, 700);
    } else {
      saveMeta();
    }
  }

  async function signInWithGoogle() {
    if (!navigator.onLine) {
      return { ok: false, error: "Cần kết nối mạng để đăng nhập bằng Google." };
    }
    isInteractiveLogin = true;
    try {
      const inst = await ensureFirebase();
      const provider = new inst.authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      let res = null;
      try {
        res = await inst.authMod.signInWithPopup(inst.auth, provider);
      } catch (popErr) {
        if (popErr && popErr.code === "auth/popup-blocked") {
          await inst.authMod.signInWithRedirect(inst.auth, provider);
          return { ok: true, redirected: true };
        }
        throw popErr;
      }
      if (res && res.user) {
        currentUser = {
          uid: res.user.uid,
          email: res.user.email || "",
          displayName: res.user.displayName || ""
        };
        meta.lastSyncError = null;
        saveMeta();
        await runSync({ mode: "login", silent: false });
        return { ok: true };
      }
      return { ok: false, error: "Không nhận được thông tin tài khoản Google." };
    } catch (err) {
      return { ok: false, error: translateError(err) };
    } finally {
      isInteractiveLogin = false;
    }
  }

  async function signOut() {
    clearTimeout(pushTimer);
    try {
      if (fb) await fb.authMod.signOut(fb.auth);
    } catch (_) {
      // ignore sign-out errors
    }
    currentUser = null;
    meta.pendingSync = false;
    meta.lastSyncError = null;
    saveMeta();
    setStatus("signed_out", null);
    callbacks.showToast("Đã đăng xuất Google. Dữ liệu trên máy vẫn được giữ nguyên.");
  }

  function init(opts) {
    callbacks = Object.assign(callbacks, opts || {});

    // Clean up stale Supabase session metadata if migrating from v5–v7 (never touches local app state)
    try {
      localStorage.removeItem(LEGACY_SUPA_SESSION_KEY);
      localStorage.removeItem(LEGACY_SUPA_META_KEY);
    } catch (_) {
      // ignore
    }

    window.addEventListener("online", () => {
      if (currentUser && currentUser.uid) {
        runSync({ mode: "auto", silent: true });
      } else {
        ensureFirebase().catch(() => {});
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && currentUser && currentUser.uid && navigator.onLine) {
        const now = Date.now();
        if (now - lastPullAttemptAt > 15000) {
          lastPullAttemptAt = now;
          runSync({ mode: "auto", silent: true });
        }
      }
    });

    setStatus("signed_out", null);
    if (navigator.onLine) {
      ensureFirebase().catch(() => {
        // Offline / CDN blocked — local mode keeps working seamlessly
      });
    }
  }

  window.CloudSync = {
    init,
    signInWithGoogle,
    signOut,
    syncNow: () => runSync({ mode: "auto", silent: false }),
    markLocalChanged,
    getInfo: getPublicInfo,
    fmtVnTime
  };
})();
