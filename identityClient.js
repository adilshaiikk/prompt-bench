(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NVMIdentity = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SESSION_KEY = "nvm_identity_session_v1";
  const PKCE_KEY = "nvm_identity_pkce_v1";
  const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MiB
  const REFRESH_MARGIN_SEC = 60;

  function getGlobalCrypto() {
    if (typeof globalThis !== "undefined" && globalThis.crypto) {
      return globalThis.crypto;
    }
    return null;
  }

  function getDefaultFetch() {
    if (typeof globalThis !== "undefined" && typeof globalThis.fetch === "function") {
      return globalThis.fetch.bind(globalThis);
    }
    return null;
  }

  function base64UrlEncode(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = "";
    for (let i = 0; i < arr.length; i += 1) {
      binary += String.fromCharCode(arr[i]);
    }
    const b64 = typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(arr).toString("base64");
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function generateCodeVerifier(length = 64) {
    const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    const cryptoObj = getGlobalCrypto();
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
      throw new Error("Web Crypto API is required for PKCE code_verifier generation.");
    }
    const random = new Uint8Array(length);
    cryptoObj.getRandomValues(random);
    let out = "";
    for (let i = 0; i < length; i += 1) {
      out += charset[random[i] % charset.length];
    }
    return out;
  }

  async function generateCodeChallengeS256(verifier) {
    const cryptoObj = getGlobalCrypto();
    if (!cryptoObj || !cryptoObj.subtle || typeof cryptoObj.subtle.digest !== "function") {
      throw new Error("Web Crypto SubtleCrypto is required for S256 PKCE.");
    }
    const encoded = new TextEncoder().encode(String(verifier));
    const digest = await cryptoObj.subtle.digest("SHA-256", encoded);
    return base64UrlEncode(new Uint8Array(digest));
  }

  function resolveIdentityConfig(win = typeof window !== "undefined" ? window : null, doc = typeof document !== "undefined" ? document : null) {
    const winCfg = win && win.__NVM_IDENTITY_CONFIG__ && typeof win.__NVM_IDENTITY_CONFIG__ === "object"
      ? win.__NVM_IDENTITY_CONFIG__
      : null;

    let url = winCfg ? (winCfg.supabaseUrl || winCfg.url || "") : "";
    let anonKey = winCfg ? (winCfg.supabaseAnonKey || winCfg.anonKey || "") : "";

    if ((!url || !anonKey) && doc && typeof doc.querySelector === "function") {
      if (!url) {
        const metaUrl = doc.querySelector('meta[name="nvm-supabase-url"]');
        if (metaUrl) url = metaUrl.getAttribute("content") || "";
      }
      if (!anonKey) {
        const metaKey =
          doc.querySelector('meta[name="nvm-supabase-anon-key"]') ||
          doc.querySelector('meta[name="nvm-supabase-key"]');
        if (metaKey) anonKey = metaKey.getAttribute("content") || "";
      }
    }

    const cleanUrl = String(url || "").trim().replace(/\/+$/g, "");
    const cleanKey = String(anonKey || "").trim();
    return {
      configured: Boolean(cleanUrl && cleanKey),
      supabaseUrl: cleanUrl,
      supabaseAnonKey: cleanKey
    };
  }

  /**
   * Client-side magic-byte validation for avatar uploads.
   * Accepts only PNG, JPEG, and WebP up to 2 MiB; rejects SVG, XML, HTML, or spoofed MIME types.
   */
  function validateAvatarBytes(bytesInput, declaredMime = "") {
    if (!bytesInput) {
      return { valid: false, error: "No image data provided.", mime: null, ext: null };
    }
    const bytes = bytesInput instanceof Uint8Array
      ? bytesInput
      : bytesInput instanceof ArrayBuffer
        ? new Uint8Array(bytesInput)
        : ArrayBuffer.isView(bytesInput)
          ? new Uint8Array(bytesInput.buffer, bytesInput.byteOffset, bytesInput.byteLength)
          : null;

    if (!bytes) {
      return { valid: false, error: "Unsupported image buffer format.", mime: null, ext: null };
    }
    if (bytes.byteLength === 0) {
      return { valid: false, error: "Avatar file is empty.", mime: null, ext: null };
    }
    if (bytes.byteLength > MAX_AVATAR_BYTES) {
      return { valid: false, error: "Avatar exceeds maximum size of 2 MiB.", mime: null, ext: null };
    }

    const normDeclared = String(declaredMime || "").trim().toLowerCase();
    if (normDeclared.includes("svg") || normDeclared.includes("xml") || normDeclared.includes("html")) {
      return { valid: false, error: "SVG and markup files are not allowed for avatars.", mime: null, ext: null };
    }

    // Check for text/SVG/XML signatures even if MIME was spoofed
    const headText = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 64)).trimStart().toLowerCase();
    if (headText.startsWith("<svg") || headText.startsWith("<?xml") || headText.startsWith("<!doctype") || headText.startsWith("<html")) {
      return { valid: false, error: "SVG and markup content is rejected.", mime: null, ext: null };
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;

    // JPEG: FF D8 FF
    const isJpeg =
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff;

    // WebP: "RIFF" .... "WEBP"
    const isWebp =
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;

    let detectedMime = null;
    let ext = null;
    if (isPng) {
      detectedMime = "image/png";
      ext = "png";
    } else if (isJpeg) {
      detectedMime = "image/jpeg";
      ext = "jpg";
    } else if (isWebp) {
      detectedMime = "image/webp";
      ext = "webp";
    } else {
      return { valid: false, error: "Invalid image format. Only PNG, JPEG, and WebP are allowed.", mime: null, ext: null };
    }

    if (normDeclared && normDeclared !== detectedMime && !(detectedMime === "image/jpeg" && normDeclared === "image/jpg")) {
      return {
        valid: false,
        error: `Declared MIME type (${normDeclared}) does not match file signature (${detectedMime}).`,
        mime: null,
        ext: null
      };
    }

    return { valid: true, error: null, mime: detectedMime, ext };
  }

  async function validateAvatarFile(file) {
    if (!file) {
      return { valid: false, error: "No file selected.", mime: null, ext: null, bytes: null };
    }
    if (typeof file.size === "number" && file.size > MAX_AVATAR_BYTES) {
      return { valid: false, error: "Avatar exceeds maximum size of 2 MiB.", mime: null, ext: null, bytes: null };
    }
    let bytes;
    if (typeof file.arrayBuffer === "function") {
      bytes = new Uint8Array(await file.arrayBuffer());
    } else if (file instanceof Uint8Array) {
      bytes = file;
    } else {
      return { valid: false, error: "Unable to read avatar file.", mime: null, ext: null, bytes: null };
    }
    const result = validateAvatarBytes(bytes, file.type || "");
    return { ...result, bytes: result.valid ? bytes : null };
  }

  function createMemoryStorage() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => { map.set(k, String(v)); },
      removeItem: (k) => { map.delete(k); }
    };
  }

  function safeStorageGet(storage, key) {
    if (!storage || typeof storage.getItem !== "function") return null;
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeStorageSet(storage, key, val) {
    if (!storage || typeof storage.setItem !== "function") return false;
    try {
      storage.setItem(key, val);
      return true;
    } catch {
      return false;
    }
  }

  function safeStorageRemove(storage, key) {
    if (!storage || typeof storage.removeItem !== "function") return;
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage removal errors
    }
  }

  function createIdentityClient(options = {}) {
    const resolved = options.supabaseUrl && options.supabaseAnonKey
      ? {
          configured: true,
          supabaseUrl: String(options.supabaseUrl).trim().replace(/\/+$/g, ""),
          supabaseAnonKey: String(options.supabaseAnonKey).trim()
        }
      : resolveIdentityConfig(options.window, options.document);

    const fetchFn = options.fetch || getDefaultFetch();
    const sessStore = options.sessionStorage || (typeof sessionStorage !== "undefined" ? sessionStorage : createMemoryStorage());
    const localStore = options.localStorage || (typeof localStorage !== "undefined" ? localStorage : createMemoryStorage());
    const loc = options.location || (typeof window !== "undefined" ? window.location : null);
    const hist = options.history || (typeof window !== "undefined" ? window.history : null);
    const nowFn = options.now || (() => Date.now());

    let currentSession = null;
    let persistPreference = false;
    let refreshTimer = null;
    let refreshPromise = null;
    const listeners = new Set();

    function notify(event, session) {
      for (const fn of listeners) {
        try {
          fn(event, session);
        } catch {
          // Listener errors must not break auth state transitions
        }
      }
    }

    function clearRefreshTimer() {
      if (refreshTimer !== null) {
        clearTimeout(refreshTimer);
        refreshTimer = null;
      }
    }

    function normalizeSession(raw, persist = persistPreference) {
      if (!raw || !raw.access_token) return null;
      const nowSec = Math.floor(nowFn() / 1000);
      const expiresAt = raw.expires_at
        ? Number(raw.expires_at)
        : nowSec + Number(raw.expires_in || 3600);
      return {
        access_token: raw.access_token,
        refresh_token: raw.refresh_token || null,
        token_type: raw.token_type || "bearer",
        expires_in: Number(raw.expires_in || 3600),
        expires_at: expiresAt,
        user: raw.user || null,
        persist: Boolean(persist)
      };
    }

    function saveSession(session, persist = false) {
      currentSession = session ? normalizeSession(session, persist) : null;
      persistPreference = Boolean(persist);
      clearRefreshTimer();

      if (!currentSession) {
        safeStorageRemove(sessStore, SESSION_KEY);
        safeStorageRemove(localStore, SESSION_KEY);
        return null;
      }

      const serialized = JSON.stringify(currentSession);
      if (persistPreference) {
        safeStorageSet(localStore, SESSION_KEY, serialized);
        safeStorageRemove(sessStore, SESSION_KEY);
      } else {
        safeStorageSet(sessStore, SESSION_KEY, serialized);
        safeStorageRemove(localStore, SESSION_KEY);
      }

      scheduleRefresh(currentSession);
      return currentSession;
    }

    function scheduleRefresh(session) {
      clearRefreshTimer();
      if (!session || !session.refresh_token || !session.expires_at) return;
      const nowSec = Math.floor(nowFn() / 1000);
      const delayMs = Math.max(1000, (session.expires_at - nowSec - REFRESH_MARGIN_SEC) * 1000);
      refreshTimer = setTimeout(() => {
        refreshSession().catch(() => {});
      }, delayMs);
      if (refreshTimer && typeof refreshTimer.unref === "function") {
        refreshTimer.unref();
      }
    }

    function assertConfigured() {
      if (!resolved.configured) {
        throw new Error("Unified Identity is not configured (local-only mode).");
      }
      if (!fetchFn) {
        throw new Error("Fetch API is unavailable.");
      }
    }

    async function request(path, { method = "GET", body = null, headers = {}, auth = true, rawBody = false } = {}) {
      assertConfigured();
      const reqHeaders = {
        apikey: resolved.supabaseAnonKey,
        ...headers
      };
      if (auth) {
        const token = await getAccessToken();
        if (!token) {
          throw new Error("Authentication required.");
        }
        reqHeaders.Authorization = `Bearer ${token}`;
      }
      if (body !== null && !rawBody && !reqHeaders["Content-Type"]) {
        reqHeaders["Content-Type"] = "application/json";
      }
      const res = await fetchFn(`${resolved.supabaseUrl}${path}`, {
        method,
        headers: reqHeaders,
        body: body === null ? undefined : (rawBody ? body : JSON.stringify(body))
      });
      const text = typeof res.text === "function" ? await res.text() : "";
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
      if (!res.ok) {
        const msg =
          (data && typeof data === "object" && (data.error_description || data.msg || data.message || data.error)) ||
          `Request failed (${res.status})`;
        const err = new Error(String(msg));
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    }

    async function refreshSession() {
      if (refreshPromise) return refreshPromise;
      if (!currentSession || !currentSession.refresh_token) {
        saveSession(null, false);
        notify("SESSION_EXPIRED", null);
        return null;
      }
      refreshPromise = (async () => {
        try {
          const data = await request("/auth/v1/token?grant_type=refresh_token", {
            method: "POST",
            auth: false,
            body: { refresh_token: currentSession.refresh_token }
          });
          const next = saveSession(data, persistPreference);
          notify("TOKEN_REFRESHED", next);
          return next;
        } catch (err) {
          saveSession(null, false);
          notify("SESSION_EXPIRED", null);
          throw err;
        } finally {
          refreshPromise = null;
        }
      })();
      return refreshPromise;
    }

    async function getAccessToken() {
      if (!currentSession) return null;
      const nowSec = Math.floor(nowFn() / 1000);
      if (currentSession.expires_at && currentSession.expires_at - nowSec <= REFRESH_MARGIN_SEC) {
        if (currentSession.refresh_token) {
          try {
            const refreshed = await refreshSession();
            return refreshed ? refreshed.access_token : null;
          } catch {
            return null;
          }
        }
        saveSession(null, false);
        notify("SESSION_EXPIRED", null);
        return null;
      }
      return currentSession.access_token;
    }

    async function buildOAuthAuthorizeUrl({ provider = "github", redirectTo = "", persist = false } = {}) {
      assertConfigured();
      const codeVerifier = generateCodeVerifier(64);
      const codeChallenge = await generateCodeChallengeS256(codeVerifier);
      safeStorageSet(
        sessStore,
        PKCE_KEY,
        JSON.stringify({ codeVerifier, persist: Boolean(persist), createdAt: nowFn() })
      );
      const params = new URLSearchParams({
        provider: String(provider),
        code_challenge: codeChallenge,
        code_challenge_method: "S256"
      });
      if (redirectTo) {
        params.set("redirect_to", redirectTo);
      }
      return {
        url: `${resolved.supabaseUrl}/auth/v1/authorize?${params.toString()}`,
        codeVerifier,
        codeChallenge
      };
    }

    async function exchangeCodeForSession(code, { codeVerifier = null, persist = null } = {}) {
      assertConfigured();
      let verifier = codeVerifier;
      let shouldPersist = persist;

      const rawPkce = safeStorageGet(sessStore, PKCE_KEY);
      if (rawPkce) {
        try {
          const parsed = JSON.parse(rawPkce);
          if (!verifier) verifier = parsed.codeVerifier;
          if (shouldPersist === null || shouldPersist === undefined) {
            shouldPersist = Boolean(parsed.persist);
          }
        } catch {
          // Ignore corrupted PKCE state
        }
      }
      safeStorageRemove(sessStore, PKCE_KEY);

      if (!verifier) {
        throw new Error("Missing PKCE code_verifier for authorization code exchange.");
      }

      const data = await request("/auth/v1/token?grant_type=pkce", {
        method: "POST",
        auth: false,
        body: {
          auth_code: String(code),
          code_verifier: String(verifier)
        }
      });
      const session = saveSession(data, Boolean(shouldPersist));
      notify("SIGNED_IN", session);
      return session;
    }

    async function handleAuthCallback(urlString = loc ? loc.href : "") {
      if (!urlString) return null;
      let parsed;
      try {
        parsed = new URL(urlString, "https://localhost");
      } catch {
        return null;
      }

      // Never read tokens from URL hash fragments; strip if any unexpected fragment exists.
      const code = parsed.searchParams.get("code");
      if (!code) return null;

      parsed.searchParams.delete("code");
      parsed.searchParams.delete("state");
      if (hist && typeof hist.replaceState === "function") {
        const cleanUrl = `${parsed.pathname}${parsed.search}`;
        hist.replaceState({}, "", cleanUrl);
      }

      return exchangeCodeForSession(code);
    }

    async function restoreSession() {
      const callbackSession = await handleAuthCallback().catch(() => null);
      if (callbackSession) return callbackSession;

      const fromLocal = safeStorageGet(localStore, SESSION_KEY);
      const fromSess = safeStorageGet(sessStore, SESSION_KEY);
      const raw = fromLocal || fromSess;
      const isPersisted = Boolean(fromLocal);
      if (!raw) return null;

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        saveSession(null, false);
        return null;
      }

      const normalized = normalizeSession(parsed, isPersisted);
      if (!normalized) {
        saveSession(null, false);
        return null;
      }

      currentSession = normalized;
      persistPreference = isPersisted;

      const nowSec = Math.floor(nowFn() / 1000);
      if (normalized.expires_at <= nowSec + REFRESH_MARGIN_SEC) {
        if (normalized.refresh_token && resolved.configured) {
          try {
            return await refreshSession();
          } catch {
            return null;
          }
        }
        saveSession(null, false);
        notify("SESSION_EXPIRED", null);
        return null;
      }

      scheduleRefresh(normalized);
      notify("RESTORED", normalized);
      return normalized;
    }

    function rethrowEmailRateLimit(err, message) {
      if (err && err.status === 429) {
        const rateErr = new Error(message);
        rateErr.status = 429;
        rateErr.retryable = true;
        throw rateErr;
      }
      throw err;
    }

    async function signUp({ email, password, metadata = {}, persist = false } = {}) {
      let data;
      try {
        data = await request("/auth/v1/signup", {
          method: "POST",
          auth: false,
          body: {
            email: String(email || "").trim(),
            password: String(password || ""),
            data: metadata
          }
        });
      } catch (err) {
        rethrowEmailRateLimit(err, "Email rate limit exceeded. Please wait before trying to sign up again.");
      }
      if (data && data.access_token) {
        const session = saveSession(data, persist);
        notify("SIGNED_IN", session);
        return { session, user: session.user, confirmationRequired: false };
      }
      return { session: null, user: data && data.user ? data.user : data, confirmationRequired: true };
    }

    async function signInWithPassword({ email, password, persist = false } = {}) {
      const data = await request("/auth/v1/token?grant_type=password", {
        method: "POST",
        auth: false,
        body: {
          email: String(email || "").trim(),
          password: String(password || "")
        }
      });
      const session = saveSession(data, persist);
      notify("SIGNED_IN", session);
      return session;
    }

    async function resetPasswordForEmail(email, { redirectTo = "" } = {}) {
      const body = { email: String(email || "").trim() };
      if (redirectTo) body.redirect_to = redirectTo;
      try {
        return await request("/auth/v1/recover", {
          method: "POST",
          auth: false,
          body
        });
      } catch (err) {
        rethrowEmailRateLimit(err, "Email rate limit exceeded. Please wait before requesting another password reset.");
      }
    }

    async function resendConfirmation(email, { emailRedirectTo = "" } = {}) {
      const body = { type: "signup", email: String(email || "").trim() };
      if (emailRedirectTo) body.options = { email_redirect_to: emailRedirectTo };
      try {
        await request("/auth/v1/resend", {
          method: "POST",
          auth: false,
          body
        });
        return { ok: true };
      } catch (err) {
        rethrowEmailRateLimit(err, "Email rate limit exceeded. Please wait before requesting another confirmation email.");
      }
    }

    async function updatePassword(newPassword) {
      const data = await request("/auth/v1/user", {
        method: "PUT",
        body: { password: String(newPassword || "") }
      });
      if (currentSession && data) {
        saveSession({ ...currentSession, user: data }, persistPreference);
      }
      return data;
    }

    async function updateEmail(newEmail, { emailRedirectTo = "" } = {}) {
      const body = { email: String(newEmail || "").trim() };
      if (emailRedirectTo) body.email_redirect_to = emailRedirectTo;
      return request("/auth/v1/user", {
        method: "PUT",
        body
      });
    }

    async function signOut(scope = "local") {
      const validScope = scope === "global" ? "global" : "local";
      const token = currentSession ? currentSession.access_token : null;
      if (token && resolved.configured && fetchFn) {
        try {
          await fetchFn(`${resolved.supabaseUrl}/auth/v1/logout?scope=${validScope}`, {
            method: "POST",
            headers: {
              apikey: resolved.supabaseAnonKey,
              Authorization: `Bearer ${token}`
            }
          });
        } catch {
          // Always clear local session even if remote logout fails
        }
      }
      saveSession(null, false);
      notify("SIGNED_OUT", null);
      return { ok: true, scope: validScope };
    }

    function requireUserId() {
      const uid = currentSession && currentSession.user && currentSession.user.id;
      if (!uid) throw new Error("No authenticated user.");
      return uid;
    }

    async function getProfile(uid = requireUserId()) {
      const rows = await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}&select=*`);
      const row = Array.isArray(rows) ? (rows[0] || null) : rows;
      return row ? { ...row, avatar_url: row.avatar_path || row.avatar_url || null } : null;
    }

    async function upsertProfile(profile = {}) {
      const uid = requireUserId();
      const avatarPath = profile.avatar_path !== undefined ? profile.avatar_path : profile.avatar_url;
      const payload = {
        id: uid,
        username: profile.username !== undefined ? String(profile.username).trim() : undefined,
        display_name: profile.display_name !== undefined ? String(profile.display_name).trim() : undefined,
        bio: profile.bio !== undefined ? String(profile.bio) : undefined,
        avatar_path: avatarPath !== undefined ? avatarPath : undefined,
        updated_at: new Date(nowFn()).toISOString()
      };
      const rows = await request("/rest/v1/profiles", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: payload
      });
      const row = Array.isArray(rows) ? (rows[0] || payload) : rows;
      return row ? { ...row, avatar_url: row.avatar_path || row.avatar_url || null } : row;
    }

    async function getPreferences(uid = requireUserId()) {
      const rows = await request(`/rest/v1/user_preferences?user_id=eq.${encodeURIComponent(uid)}&select=*`);
      return Array.isArray(rows) ? (rows[0] || null) : rows;
    }

    async function upsertPreferences(prefs = {}) {
      const uid = requireUserId();
      const payload = {
        user_id: uid,
        ...prefs,
        updated_at: new Date(nowFn()).toISOString()
      };
      const rows = await request("/rest/v1/user_preferences", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: payload
      });
      return Array.isArray(rows) ? (rows[0] || payload) : rows;
    }

    async function uploadAvatar(fileOrBytes, declaredMime = "") {
      const uid = requireUserId();
      let validation;
      if (fileOrBytes instanceof Uint8Array || fileOrBytes instanceof ArrayBuffer || ArrayBuffer.isView(fileOrBytes)) {
        const res = validateAvatarBytes(fileOrBytes, declaredMime);
        const bytes = fileOrBytes instanceof Uint8Array ? fileOrBytes : new Uint8Array(fileOrBytes.buffer || fileOrBytes);
        validation = { ...res, bytes: res.valid ? bytes : null };
      } else {
        validation = await validateAvatarFile(fileOrBytes);
      }

      if (!validation.valid) {
        throw new Error(validation.error);
      }

      const objectPath = `${uid}/avatar.${validation.ext}`;
      const fullStoragePath = `avatars/${objectPath}`;
      await request(`/storage/v1/object/${fullStoragePath}`, {
        method: "POST",
        headers: {
          "Content-Type": validation.mime,
          "x-upsert": "true"
        },
        body: validation.bytes,
        rawBody: true
      });

      const signedUrl = await getAvatarSignedUrl(fullStoragePath);
      await upsertProfile({ avatar_path: fullStoragePath });
      return { path: fullStoragePath, signedUrl, mime: validation.mime };
    }

    async function getAvatarSignedUrl(objectPath, expiresIn = 3600) {
      if (!objectPath) return null;
      const clean = String(objectPath).replace(/^\/+/, "");
      const storagePath = clean.startsWith("avatars/") ? clean : `avatars/${clean}`;
      const data = await request(`/storage/v1/object/sign/${storagePath}`, {
        method: "POST",
        body: { expiresIn }
      });
      const signedPath = data && (data.signedURL || data.signedUrl);
      if (!signedPath) return null;
      if (/^https?:\/\//i.test(signedPath)) return signedPath;
      return `${resolved.supabaseUrl}/storage/v1${signedPath.startsWith("/") ? "" : "/"}${signedPath}`;
    }

    async function deleteAvatar(objectPath = "") {
      const uid = requireUserId();
      const targets = [];
      if (objectPath) {
        targets.push(String(objectPath).replace(/^\/+/, "").replace(/^avatars\//, ""));
      } else {
        const listed = await request("/storage/v1/object/list/avatars", {
          method: "POST",
          body: { prefix: `${uid}/`, limit: 100, offset: 0 }
        });
        if (Array.isArray(listed)) {
          for (const item of listed) {
            if (item && item.name) targets.push(`${uid}/${item.name}`);
          }
        }
      }

      for (const relPath of targets) {
        try {
          await request(`/storage/v1/object/avatars/${relPath}`, { method: "DELETE" });
        } catch (err) {
          if (!err || err.status !== 404) {
            const cleanupErr = new Error(`Avatar storage cleanup failed (${(err && err.message) || "unknown error"}). Retryable.`);
            cleanupErr.retryable = true;
            cleanupErr.stage = "storage_cleanup";
            throw cleanupErr;
          }
        }
      }

      await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}`, {
        method: "PATCH",
        body: { avatar_path: null, updated_at: new Date(nowFn()).toISOString() }
      });
      return { ok: true, deletedPaths: targets };
    }

    async function deleteAccount() {
      const uid = requireUserId();
      await deleteAvatar();
      await request("/functions/v1/delete-account", {
        method: "POST",
        body: { confirm: true }
      });
      saveSession(null, false);
      notify("SIGNED_OUT", null);
      return { ok: true, deletedUserId: uid };
    }

    async function fetchSavedPrompts(uid = requireUserId()) {
      const rows = await request(
        `/rest/v1/pb_saved_prompts?user_id=eq.${encodeURIComponent(uid)}&order=created_at.desc&select=*`
      );
      return Array.isArray(rows) ? rows : [];
    }

    async function upsertSavedPrompt(version) {
      const uid = requireUserId();
      const payload = {
        user_id: uid,
        name: version.name || "Snapshot",
        snapshot_json: version,
        created_at: version.timestamp || new Date(nowFn()).toISOString()
      };
      const rows = await request("/rest/v1/pb_saved_prompts", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: payload
      });
      return Array.isArray(rows) ? (rows[0] || payload) : rows;
    }

    async function fetchHeuristicRuns(uid = requireUserId()) {
      const rows = await request(
        `/rest/v1/pb_heuristic_runs?user_id=eq.${encodeURIComponent(uid)}&order=created_at.desc&limit=20&select=*`
      );
      return Array.isArray(rows) ? rows : [];
    }

    async function insertHeuristicRun(run) {
      const uid = requireUserId();
      const payload = {
        user_id: uid,
        method: run.method || "Static Structure & Readability Heuristic (Non-LLM)",
        snapshot_json: run,
        created_at: run.timestamp || new Date(nowFn()).toISOString()
      };
      const rows = await request("/rest/v1/pb_heuristic_runs", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: payload
      });
      return Array.isArray(rows) ? (rows[0] || payload) : rows;
    }

    async function clearHeuristicRuns(uid = requireUserId()) {
      await request(`/rest/v1/pb_heuristic_runs?user_id=eq.${encodeURIComponent(uid)}`, {
        method: "DELETE"
      });
      return true;
    }

    async function migrateLocalBatch(appName = "prompt-bench", payload = {}, explicitFingerprint = "") {
      const uid = requireUserId();
      const versions = Array.isArray(payload.versions) ? payload.versions : [];
      const history = Array.isArray(payload.history) ? payload.history : [];
      const fingerprint = String(
        explicitFingerprint ||
        payload.fingerprint ||
        `pb-${versions.length}-${history.length}-${Date.now()}`
      ).slice(0, 128);

      const rpcResult = await request("/rest/v1/rpc/migrate_local_batch", {
        method: "POST",
        body: {
          p_product: appName || "prompt-bench",
          p_fingerprint: fingerprint,
          p_payload: {
            versions,
            history
          }
        }
      });

      // Verify persistence before caller considers localStorage safe to clear
      const [cloudVersions, cloudHistory] = await Promise.all([
        versions.length ? fetchSavedPrompts(uid) : Promise.resolve([]),
        history.length ? fetchHeuristicRuns(uid) : Promise.resolve([])
      ]);

      const verified =
        (versions.length === 0 || cloudVersions.length >= versions.length) &&
        (history.length === 0 || cloudHistory.length >= Math.min(history.length, 20));

      if (!verified) {
        throw new Error("Cloud migration verification failed; local data has been preserved.");
      }

      return {
        verified: true,
        migratedVersions: versions.length,
        migratedHistory: history.length,
        rpcResult
      };
    }

    return {
      get config() { return { ...resolved }; },
      isConfigured: () => resolved.configured,
      getSession: () => currentSession,
      getUser: () => (currentSession ? currentSession.user : null),
      onAuthStateChange: (fn) => {
        if (typeof fn === "function") listeners.add(fn);
        return () => listeners.delete(fn);
      },
      destroy: () => {
        clearRefreshTimer();
        listeners.clear();
      },
      buildOAuthAuthorizeUrl,
      exchangeCodeForSession,
      handleAuthCallback,
      restoreSession,
      refreshSession,
      getAccessToken,
      signUp,
      signInWithPassword,
      resetPasswordForEmail,
      resendConfirmation,
      updatePassword,
      updateEmail,
      signOut,
      getProfile,
      upsertProfile,
      getPreferences,
      upsertPreferences,
      uploadAvatar,
      getAvatarSignedUrl,
      deleteAvatar,
      deleteAccount,
      fetchSavedPrompts,
      upsertSavedPrompt,
      fetchHeuristicRuns,
      insertHeuristicRun,
      clearHeuristicRuns,
      migrateLocalBatch,
      migrate_local_batch: migrateLocalBatch
    };
  }

  return {
    SESSION_KEY,
    PKCE_KEY,
    MAX_AVATAR_BYTES,
    resolveIdentityConfig,
    generateCodeVerifier,
    generateCodeChallengeS256,
    validateAvatarBytes,
    validateAvatarFile,
    createIdentityClient
  };
});
