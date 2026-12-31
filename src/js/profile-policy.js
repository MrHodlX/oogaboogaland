// A Character Profile's contract (character-profile.js), shared unchanged by the island page, Ooga Chat and both
// Workers (worker/src/profiles.js): what each field may hold and its one normal form. Every field is optional. Text is
// data, never HTML or a script; links are https only; tipping details are checked to be well formed (checksums
// included) and are only ever shown and copied, never paid. Mainnet Bitcoin only.
// `clean(value)` answers `{ profile, errors }`: the normal form, and per field a short reason it was refused (an
// empty `errors` is a profile to keep). `sayingError(text)` and the field readers (`npub`, `link`, `lnurl`,
// `onchain`, `silentPayment`, `display`) answer one value each, for the editor to say what is wrong as it is typed.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  // The sayings feed the character's idle lines as its file's `voice.idle` does (24 at
  // most, 160 characters each), and a bubble shows them a bubble at a time (fx.say).
  const SAYINGS_MAX = 24, SAYING_MAX = 160, BIO_MAX = 280, LINKS_MAX = 4, LABEL_MAX = 24, URL_MAX = 200;
  // The island's display name rule, shared by every page and both Workers (worker/src/db.js `sanitizeDisplay`): any
  // letters, accents, digits, punctuation, symbols (₿) and emoji, 3 to 24 UTF-16 units after NFC and collapsing
  // spaces; never angle brackets, controls, direction characters, the blank braille cell, nor any character Unicode
  // draws as nothing (Default_Ignorable_Code_Point: Hangul fillers, variation selectors, the grapheme joiner), which
  // would show as an empty name or hide inside a word. Two of those belong to emoji and stay there: the joiner U+200D
  // only between two emoji (an emoji's skin tone or U+FE0F before it), and U+FE0F only right after an emoji.
  const DISPLAY_MIN = 3, DISPLAY_MAX = 24;
  const NAME_REFUSED = /[^\p{L}\p{M}\p{N}\p{P}\p{S} \u200d]|[<>\u2800]|(?![\u200d\ufe0f])\p{Default_Ignorable_Code_Point}|(?<!\p{Extended_Pictographic}[\u{1f3fb}-\u{1f3ff}\ufe0f]?)\u200d|\u200d(?!\p{Extended_Pictographic})|(?<!\p{Emoji})\ufe0f/u, NAME_STRIP = new RegExp(NAME_REFUSED.source, "gu");
  const DISPLAY_RULE = `Use ${DISPLAY_MIN}–${DISPLAY_MAX} letters, digits, spaces, punctuation or symbols like ₿.`;
  const blocked = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const lone = (value) => {
    for (let i = 0; i < value.length; i++) {
      const c = value.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) { const low = value.charCodeAt(++i); if (!(low >= 0xdc00 && low <= 0xdfff)) return true; }
      else if (c >= 0xdc00 && c <= 0xdfff) return true;
    }
    return false;
  };
  const textError = (value, max, lines = false) => {
    if (typeof value !== "string") return "Not text.";
    if (blocked.test(value) || lone(value) || (!lines && /[\n\t]/.test(value))) return "Has characters that can't be shown.";
    return value.trim().length > max ? `Keep it to ${max} characters.` : null;
  };
  const sayingError = (value) => {
    const error = textError(value, SAYING_MAX);
    return error || (!value.trim() ? "Enter a saying or remove this row." : null);
  };
  const spaced = (value) => String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  const display = (value) => {
    const clean = spaced(value);
    return clean.length >= DISPLAY_MIN && clean.length <= DISPLAY_MAX && !NAME_REFUSED.test(clean) ? clean : null;
  };
  // The Worker's lenient form: what the rule refuses is dropped and a long name cut (never inside a surrogate pair).
  const displayLoose = (value) => {
    let clean = spaced(spaced(value).replace(NAME_STRIP, "")).slice(0, DISPLAY_MAX);
    const last = clean.charCodeAt(clean.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) clean = clean.slice(0, -1);
    clean = clean.trim();
    return clean.length >= DISPLAY_MIN ? clean : null;
  };

  // SHA-256, synchronous (a base58 address's checksum is read as it is typed; WebCrypto's digest is a promise).
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb,
    0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f,
    0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const sha256 = (bytes) => {
    const n = bytes.length, total = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(total);
    m.set(bytes); m[n] = 0x80;
    const bits = n * 8;
    for (let i = 0; i < 4; i++) m[total - 1 - i] = (bits / 2 ** (8 * i)) & 0xff;
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = (m[o + 4 * i] << 24) | (m[o + 4 * i + 1] << 16) | (m[o + 4 * i + 2] << 8) | m[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) {
        const a = W[i - 15], b = W[i - 2];
        W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) { out[4 * i] = H[i] >>> 24; out[4 * i + 1] = H[i] >>> 16; out[4 * i + 2] = H[i] >>> 8; out[4 * i + 3] = H[i]; }
    return out;
  };

  // Base58Check (BIP-13 P2PKH and P2SH on mainnet: version 0 and 5, a 20-byte hash).
  const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const base58check = (s) => {
    if (!/^[1-9A-HJ-NP-Za-km-z]{25,35}$/.test(s)) return null;
    const bytes = [0];
    for (const ch of s) {
      let carry = B58.indexOf(ch);
      for (let i = 0; i < bytes.length; i++) { carry += bytes[i] * 58; bytes[i] = carry & 0xff; carry >>= 8; }
      while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
    }
    while (bytes.length > 1 && bytes[bytes.length - 1] === 0) bytes.pop();
    for (let i = 0; i < s.length && s[i] === "1"; i++) bytes.push(0);
    const raw = Uint8Array.from(bytes.reverse());
    if (raw.length !== 25) return null;
    const sum = sha256(sha256(raw.subarray(0, 21)));
    for (let i = 0; i < 4; i++) if (sum[i] !== raw[21 + i]) return null;
    return raw;
  };

  // Bech32 and bech32m (BIP-173, BIP-350).
  const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const polymod = (values) => {
    const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
    let chk = 1;
    for (const v of values) {
      const top = chk >>> 25;
      chk = ((chk & 0x1ffffff) << 5) ^ v;
      for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= G[i];
    }
    return chk >>> 0;
  };
  // `{ hrp, data, spec }` (data the 5-bit words without the checksum), or null.
  const bech32 = (s, limit = 90) => {
    if (typeof s !== "string" || s.length > limit || (s !== s.toLowerCase() && s !== s.toUpperCase())) return null;
    s = s.toLowerCase();
    const at = s.lastIndexOf("1");
    if (at < 1 || at + 7 > s.length) return null;
    const hrp = s.slice(0, at), data = [];
    for (const ch of s.slice(at + 1)) { const v = CHARSET.indexOf(ch); if (v < 0) return null; data.push(v); }
    const expand = [];
    for (const ch of hrp) { const c = ch.charCodeAt(0); if (c < 33 || c > 126) return null; expand.push(c >> 5); }
    expand.push(0);
    for (const ch of hrp) expand.push(ch.charCodeAt(0) & 31);
    const check = polymod([...expand, ...data]);
    const spec = check === 1 ? "bech32" : check === 0x2bc830a3 ? "bech32m" : null;
    return spec ? { hrp, data: data.slice(0, -6), spec } : null;
  };
  const toBytes = (words) => {
    let acc = 0, bits = 0;
    const out = [];
    for (const v of words) {
      acc = (acc << 5) | v; bits += 5;
      while (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
    }
    return bits >= 5 || (acc & ((1 << bits) - 1)) ? null : out;
  };

  // The field readers: each the normal form, or null.
  const npub = (value) => {
    const s = String(value ?? "").trim().replace(/^nostr:/i, "").toLowerCase();
    const d = bech32(s);
    if (!d || d.hrp !== "npub" || d.spec !== "bech32") return null;
    const bytes = toBytes(d.data);
    return bytes && bytes.length === 32 ? s : null;
  };
  const link = (value) => {
    const s = String(value ?? "").trim();
    if (!s || s.length > URL_MAX || /\s/.test(s)) return null;
    let url;
    try { url = new URL(s); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".") || url.port) return null;
    return url.href;
  };
  // An LNURL (LUD-01: bech32 `lnurl1…`, any length) or a Lightning Address (LUD-16: name@domain).
  const lnurl = (value) => {
    const s = String(value ?? "").trim().replace(/^lightning:/i, "");
    if (/^lnurl1/i.test(s)) {
      const d = bech32(s, 2000);
      const bytes = d && d.hrp === "lnurl" && d.spec === "bech32" ? toBytes(d.data) : null;
      if (!bytes) return null;
      const target = String.fromCharCode(...bytes);
      return /^https:\/\/[^\s]+$/i.test(target) || /^http:\/\/[a-z0-9.-]+\.onion(\/|$)/i.test(target) ? s.toLowerCase() : null;
    }
    const address = s.toLowerCase();
    return address.length <= 120 && /^[a-z0-9._+-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(address) ? address : null;
  };
  // A mainnet on-chain address: P2PKH, P2SH, or a segwit v0 to v16 program (bech32 for v0, bech32m after).
  const onchain = (value) => {
    const s = String(value ?? "").trim().replace(/^bitcoin:/i, "").replace(/\?.*$/, "");
    if (/^bc1/i.test(s)) {
      const d = bech32(s);
      if (!d || d.hrp !== "bc" || !d.data.length) return null;
      const version = d.data[0], program = toBytes(d.data.slice(1));
      if (version > 16 || !program || program.length < 2 || program.length > 40) return null;
      if (version === 0 ? d.spec !== "bech32" || (program.length !== 20 && program.length !== 32) : d.spec !== "bech32m") return null;
      return s.toLowerCase();
    }
    const raw = base58check(s);
    return raw && (raw[0] === 0 || raw[0] === 5) ? s : null;
  };
  // A Silent Payments address (BIP-352): bech32m `sp1q…`, version 0, a scan and a spend key (33 bytes each).
  const silentPayment = (value) => {
    const s = String(value ?? "").trim().toLowerCase();
    const d = bech32(s, 1023);
    if (!d || d.hrp !== "sp" || d.spec !== "bech32m" || d.data[0] !== 0) return null;
    const bytes = toBytes(d.data.slice(1));
    return bytes && bytes.length === 66 && (bytes[0] === 2 || bytes[0] === 3) && (bytes[33] === 2 || bytes[33] === 3) ? s : null;
  };

  const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  // An X account is shown only by signing in with it (worker/src/x-link.js), so of X's own addresses a link takes a post's
  // alone.
  const X_HOST = /(?:^|\.)(?:x|twitter)\.com\.?$/, X_POST = /^\/(?:\w{1,15}|i\/web)\/status\/\d+(?:\/(?:photo|video)\/\d+)?\/?$/;
  const otherX = (href) => { const { hostname, pathname } = new URL(href); return X_HOST.test(hostname) && !X_POST.test(pathname); };
  const FIELD = { npub: [npub, "Not a valid Nostr public key (npub1…)."],
    lnurl: [lnurl, "Enter an LNURL (lnurl1…) or a Lightning Address (name@domain)."],
    onchain: [onchain, "Not a valid mainnet Bitcoin address (bc1…, 1… or 3…)."], silent: [silentPayment, "Not a valid mainnet Silent Payments address (sp1q…)."] };

  // The whole profile in its normal form. An absent or empty field is left out; `sayings` absent means the
  // character's own lines (its file's `voice.idle`), an empty list means no lines of its own.
  const clean = (value) => {
    const profile = {}, errors = {};
    if (!plain(value)) return { profile, errors: { profile: "Not a profile." } };
    if (value.display !== undefined && value.display !== null && value.display !== "") {
      const name = display(value.display);
      if (name) profile.display = name;
      else errors.display = DISPLAY_RULE;
    }
    if (typeof value.bio === "string" && value.bio.trim()) {
      const error = textError(value.bio, BIO_MAX, true);
      if (error) errors.bio = error; else profile.bio = value.bio.trim().replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");
    } else if (value.bio !== undefined && value.bio !== null && typeof value.bio !== "string") errors.bio = "Not text.";
    if (value.sayings !== undefined && value.sayings !== null) {
      if (!Array.isArray(value.sayings) || value.sayings.length > SAYINGS_MAX) errors.sayings = `Up to ${SAYINGS_MAX} sayings.`;
      else {
        const list = [];
        value.sayings.forEach((line, i) => { const error = sayingError(line); if (error) errors[`sayings.${i}`] = error; else list.push(line.trim()); });
        profile.sayings = list;
      }
    }
    for (const key of Object.keys(FIELD)) {
      const raw = value[key];
      if (raw === undefined || raw === null || (typeof raw === "string" && !raw.trim())) continue;
      const read = typeof raw === "string" ? FIELD[key][0](raw) : null;
      if (read) profile[key] = read; else errors[key] = FIELD[key][1];
    }
    if (value.links !== undefined && value.links !== null) {
      if (!Array.isArray(value.links) || value.links.length > LINKS_MAX) errors.links = `Up to ${LINKS_MAX} links.`;
      else {
        const links = [];
        value.links.forEach((row, i) => {
          if (!plain(row)) { errors[`links.${i}`] = "Not a link."; return; }
          const label = typeof row.label === "string" ? row.label.trim() : "";
          if (!row.url || (typeof row.url === "string" && !row.url.trim())) { if (label) errors[`links.${i}`] = "Add the link's address."; return; }
          const url = typeof row.url === "string" ? link(row.url) : null;
          const labelError = textError(label, LABEL_MAX);
          if (!url) errors[`links.${i}`] = "Enter a valid link starting with https://";
          else if (otherX(url)) errors[`links.${i}`] = "Connect X to show your X account. Only links to posts work here.";
          else if (labelError) errors[`links.${i}`] = `Label: ${labelError}`;
          else links.push(label ? { label, url } : { url });
        });
        if (links.length) profile.links = links;
      }
    }
    return { profile, errors };
  };
  // A link's words for the viewer: its label, or its host and path without the scheme.
  const linkText = (row) => row.label || row.url.replace(/^https:\/\//, "").replace(/\/$/, "");

  BL.profilePolicy = Object.freeze({ SAYINGS_MAX, SAYING_MAX, BIO_MAX, LINKS_MAX, LABEL_MAX, URL_MAX, DISPLAY_MIN, DISPLAY_MAX,
    DISPLAY_RULE, clean, display, displayLoose, sayingError, npub, link, lnurl, onchain, silentPayment, linkText, sha256, FIELD_HELP: Object.freeze(Object.fromEntries(Object.entries(FIELD).map(([k, v]) => [k, v[1]]))) });
})();
