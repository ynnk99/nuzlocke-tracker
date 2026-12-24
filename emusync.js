/* emusync.js – Emulator-Sync für den Pokémon-Tracker (Gen 3 GBA, Gen 4/5 DS, Gen 6/7 3DS)
   Liest Teamdaten, die ein Lua-Skript im Emulator in eine Datei schreibt, und entschlüsselt sie.
   Enthält: Dekoder (Gen 3/4/5), Speicher-Scanner, Lua-Generator, Datei-Parser. */
(function (root) {
  'use strict';
  const G3NAT = [252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 270, 271, 272, 273, 274, 275, 290, 291, 292, 276, 277, 285, 286, 327, 278, 279, 283, 284, 320, 321, 300, 301, 352, 343, 344, 299, 324, 302, 339, 340, 370, 341, 342, 349, 350, 318, 319, 328, 329, 330, 296, 297, 309, 310, 322, 323, 363, 364, 365, 331, 332, 361, 362, 337, 338, 298, 325, 326, 311, 312, 303, 307, 308, 333, 334, 360, 355, 356, 315, 287, 288, 289, 316, 317, 357, 293, 294, 295, 366, 367, 368, 359, 353, 354, 336, 335, 369, 304, 305, 306, 351, 313, 314, 345, 346, 347, 348, 280, 281, 282, 371, 372, 373, 374, 375, 376, 377, 378, 379, 382, 383, 384, 380, 381, 385, 386, 358]; // interne Gen-3-Artnummer 277..411 -> Nationaldex
  const G3ORD = 'GAEM GAME GEAM GEMA GMAE GMEA AGEM AGME AEGM AEMG AMGE AMEG EGAM EGMA EAGM EAMG EMGA EMAG MGAE MGEA MAGE MAEG MEGA MEAG'.split(' ');
  const G45ORD = 'ABCD ABDC ACBD ACDB ADBC ADCB BACD BADC BCAD BCDA BDAC BDCA CABD CADB CBAD CBDA CDAB CDBA DABC DACB DBAC DBCA DCAB DCBA'.split(' ');
  const STRIDE = { 3: 100, 4: 236, 5: 220, 6: 484 }; // 6 = 3DS (Gen 6 und 7): 232 Byte Pokémon, Kampfwerte 344 oder 232 Byte nach Slot-Beginn
  // 3DS: bekannte Team-Adressen je Spielversion und das zugehörige Orden-Byte (Gen 7 hat keine Orden)
  const KNOWN6 = { 0x08CE1CE8: { n: 'X/Y', bad: 0x08C6A6A0 }, 0x08CE1CF8: { n: 'X/Y', bad: 0x08C6A6B0 }, 0x08CF727C: { n: 'Omega Rubin/Alpha Saphir', bad: 0x08C6DDD4 }, 0x08CFB26C: { n: 'Omega Rubin/Alpha Saphir', bad: 0x08C71DC4 }, 0x34195E10: { n: 'Sonne/Mond' }, 0x33F7FA44: { n: 'Ultrasonne/Ultramond' } };
  const KNOWN3 = { 0x020244EC: 'Smaragd', 0x02024190: 'Smaragd', 0x02024284: 'Feuerrot/Blattgrün', 0x020241E4: 'Blattgrün', 0x03004360: 'Rubin/Saphir' };
  const g3nat = i => (i >= 1 && i <= 251) ? i : (i >= 277 && i <= 411) ? G3NAT[i - 277] : 0;

  // ---------- Namen ----------
  function ch3(b){
    if (b >= 0xA1 && b <= 0xAA) return String.fromCharCode(48 + b - 0xA1);
    if (b >= 0xBB && b <= 0xD4) return String.fromCharCode(65 + b - 0xBB);
    if (b >= 0xD5 && b <= 0xEE) return String.fromCharCode(97 + b - 0xD5);
    const m = { 0x00: ' ', 0xAB: '!', 0xAC: '?', 0xAD: '.', 0xAE: '-', 0xB8: ',', 0xB4: "'", 0xBA: '/', 0xB5: '♂', 0xB6: '♀', 0xF1: 'Ä', 0xF2: 'Ö', 0xF3: 'Ü', 0xF4: 'ä', 0xF5: 'ö', 0xF6: 'ü', 0x15: 'ß', 0x1B: 'é' };
    return m[b] || '';
  }
  function ch4(c){
    if (c >= 0x121 && c <= 0x12A) return String.fromCharCode(48 + c - 0x121);
    if (c >= 0x12B && c <= 0x144) return String.fromCharCode(65 + c - 0x12B);
    if (c >= 0x145 && c <= 0x15E) return String.fromCharCode(97 + c - 0x145);
    const m = { 0x1DE: ' ', 0x1AB: '!', 0x1AC: '?', 0x1AD: ',', 0x1AE: '.', 0x1B3: "'", 0x1BE: '-', 0x163: 'Ä', 0x175: 'Ö', 0x17B: 'Ü', 0x183: 'ä', 0x195: 'ö', 0x19B: 'ü', 0x17E: 'ß', 0x188: 'é' };
    return m[c] || '';
  }

  // ---------- Dekoder ----------
  // Box-Pokémon haben kein Level gespeichert, nur die Erfahrungspunkte: Level aus Wachstumsrate (PokeAPI: 1 langsam, 2 mittel, 3 schnell, 4 mittel-langsam, 5 unregelmäßig, 6 schwankend)
  const GROWTH = "4444444442222224442222222222444444332233224442222222222221144444444444411444222222222222211444222222211222222211322222211222221111122222222221111111114444444444222233332112333322444433244443442222242322222242332241422221132231111222213222221311111111444444444422222222244444444221112266111555444663233431112211225646611662223334444455563322662255555524333313422244455513111111111111111144444444444422444444455552224422222223662234333222222342111144111122155111422122232224121232211111111111141144444444422444222222223344422444222234444442244444422222444442222222222222244334444442211122222222232222444111224441112222224422222211112211111111111111111";
  function expAt(rate, n){
    const c = n * n * n;
    switch (rate){
      case 1: return Math.floor(5 * c / 4);
      case 3: return Math.floor(4 * c / 5);
      case 4: return Math.max(0, Math.floor(6 * c / 5) - 15 * n * n + 100 * n - 140);
      case 5: return n < 50 ? Math.floor(c * (100 - n) / 50) : n < 68 ? Math.floor(c * (150 - n) / 100) : n < 98 ? Math.floor(c * Math.floor((1911 - 10 * n) / 3) / 500) : Math.floor(c * (160 - n) / 100);
      case 6: return n < 15 ? Math.floor(c * (Math.floor((n + 1) / 3) + 24) / 50) : n < 36 ? Math.floor(c * (n + 14) / 50) : Math.floor(c * (Math.floor(n / 2) + 32) / 50);
      default: return c;
    }
  }
  function lvlOf(sp, exp){
    const r = +GROWTH[sp - 1] || 2; let lv = 1;
    for (let n = 2; n <= 100; n++){ if (exp >= expAt(r, n)) lv = n; else break; }
    return lv;
  }
  const evOk = a => a.reduce((x, y) => x + y, 0) <= 510 ? a : [0, 0, 0, 0, 0, 0];
  const ivOf = v => [v & 31, (v >>> 5) & 31, (v >>> 10) & 31, (v >>> 20) & 31, (v >>> 25) & 31, (v >>> 15) & 31]; // Bits: KP, Ang, Vert, Init, SpA, SpV -> Ausgabe KP, Ang, Vert, SpA, SpV, Init
  // liefert { pid, sp (Nationaldex), lvl, hp, mhp, egg, nick, loc, eloc, gen, it (Item-Nr.), ab (Fähigkeits-Nr., Gen 3: 0), as (Gen 3: Fähigkeits-Platz 0/1), ev[6], iv[6] } oder null
  function dec3(dv, o, box){
    if (o + (box ? 80 : 100) > dv.byteLength) return null;
    const pid = dv.getUint32(o, true), otid = dv.getUint32(o + 4, true); if (!pid) return null;
    const key = (pid ^ otid) >>> 0, w = new Array(12); let sum = 0;
    for (let k = 0; k < 12; k++){ const v = (dv.getUint32(o + 0x20 + 4 * k, true) ^ key) >>> 0; w[k] = v; sum += (v & 0xFFFF) + (v >>> 16); }
    if ((sum & 0xFFFF) !== dv.getUint16(o + 0x1C, true)) return null;
    const ord = G3ORD[pid % 24], sp = g3nat(w[ord.indexOf('G') * 3] & 0xFFFF); if (!sp) return null;
    let lvl, hp = 0, mhp = 0;
    if (box) lvl = lvlOf(sp, w[ord.indexOf('G') * 3 + 1]);
    else { lvl = dv.getUint8(o + 0x54); hp = dv.getUint16(o + 0x56, true); mhp = dv.getUint16(o + 0x58, true); if (lvl < 1 || lvl > 100 || mhp < 1 || mhp > 999 || hp > mhp) return null; }
    const egg = (w[ord.indexOf('M') * 3 + 1] >>> 30) & 1;
    let nick = ''; for (let k = 0; k < 10; k++){ const b = dv.getUint8(o + 8 + k); if (b === 0xFF) break; nick += ch3(b); }
    const mi = ord.indexOf('M'), loc = (w[mi * 3] >>> 8) & 0xFF, lm = (w[mi * 3] >>> 16) & 0x7F; // Gen 3: Fundort-Byte + „Level beim Fang“ (0 = geschlüpft)
    const gi = ord.indexOf('G'), ei = ord.indexOf('E'), iw = w[mi * 3 + 1], e0 = w[ei * 3], e1 = w[ei * 3 + 1];
    const ev = [e0 & 255, (e0 >>> 8) & 255, (e0 >>> 16) & 255, e1 & 255, (e1 >>> 8) & 255, (e0 >>> 24) & 255]; // KP, Ang, Vert, SpA, SpV, Init
    return { box: !!box, pid, sp, lvl, hp, mhp, egg, nick, loc, eloc: lm === 0 ? 1 : 0, gen: 3, ot: otid >>> 0, na: pid % 25 + 1, it: w[gi * 3] >>> 16, ab: 0, as: (iw >>> 31) & 1, ev: evOk(ev), iv: ivOf(iw) };
  }
  function dec45(dv, o, gen, box){
    const size = box ? 136 : STRIDE[gen]; if (o + size > dv.byteLength) return null;
    const pid = dv.getUint32(o, true), chk = dv.getUint16(o + 6, true); if (!pid) return null;
    let seed = chk, sum = 0; const w = new Array(64);
    for (let k = 0; k < 64; k++){ seed = (Math.imul(seed, 0x41C64E6D) + 0x6073) >>> 0; const v = (dv.getUint16(o + 8 + 2 * k, true) ^ (seed >>> 16)) & 0xFFFF; w[k] = v; sum += v; }
    if ((sum & 0xFFFF) !== chk) return null;
    const ord = G45ORD[(((pid >>> 13) & 0x1F)) % 24], pa = ord.indexOf('A'), pb = ord.indexOf('B'), pc = ord.indexOf('C');
    const sp = w[pa * 16]; if (sp < 1 || sp > (gen === 4 ? 493 : 649)) return null;
    seed = pid; const n = (size - 0x88) / 2, b = new Array(n);
    for (let k = 0; k < n; k++){ seed = (Math.imul(seed, 0x41C64E6D) + 0x6073) >>> 0; b[k] = (dv.getUint16(o + 0x88 + 2 * k, true) ^ (seed >>> 16)) & 0xFFFF; }
    let lvl, hp = 0, mhp = 0;
    if (box) lvl = lvlOf(sp, (w[pa * 16 + 4] | (w[pa * 16 + 5] << 16)) >>> 0);
    else { lvl = b[2] & 0xFF; hp = b[3]; mhp = b[4]; if (lvl < 1 || lvl > 100 || mhp < 1 || mhp > 999 || hp > mhp) return null; }
    const iv = (w[pb * 16 + 8] | (w[pb * 16 + 9] << 16)) >>> 0, egg = (iv >>> 30) & 1;
    let nick = ''; for (let k = 0; k < 11; k++){ const c = w[pc * 16 + k]; if (c === 0xFFFF || c === 0) break; nick += gen === 5 ? String.fromCharCode(c) : ch4(c); }
    const pd = ord.indexOf('D'), dl = w[pd * 16 + 12], de = w[pd * 16 + 11]; // Fundort 0x80, Ei-Ort 0x7E (Block D)
    let loc = dl, eloc = de;
    if (gen === 4){ const xb = ord.indexOf('B'); loc = w[xb * 16 + 15] || dl; eloc = w[xb * 16 + 14] || de; } // Gen 4: Platin/HGSS speichern den echten Ort in Block B (0x46 / 0x44), Diamant/Perl in Block D
    const ea = w[pa * 16 + 8], eb = w[pa * 16 + 9], ec = w[pa * 16 + 10], ev = [ea & 255, ea >>> 8, eb & 255, ec & 255, ec >>> 8, eb >>> 8]; // KP, Ang, Vert, SpA, SpV, Init
    const nb = gen === 5 ? w[pb * 16 + 12] >>> 8 : pid % 25; // Gen 3/4: Wesen = Persönlichkeitswert mod 25; Gen 5: eigenes Byte (0x41)
    return { box: !!box, pid, sp, lvl, hp, mhp, egg, nick, loc, eloc, gen, ot: ((w[pa * 16 + 3] << 16) | w[pa * 16 + 2]) >>> 0, na: (nb < 25 ? nb : pid % 25) + 1, it: w[pa * 16 + 1], ab: w[pa * 16 + 6] >>> 8, as: 0, ev: evOk(ev), iv: ivOf(iv) };
  }
  function dec67(dv, o){ // Gen 6/7 (PK6/PK7): Schlüssel ist die Verschlüsselungskonstante am Anfang
    if (o + STRIDE[6] > dv.byteLength) return null;
    const ec = dv.getUint32(o, true); if (!ec || dv.getUint16(o + 4, true)) return null;
    let seed = ec, sum = 0; const w = new Array(112), next = () => (seed = (Math.imul(seed, 0x41C64E6D) + 0x6073) >>> 0) >>> 16;
    for (let k = 0; k < 112; k++){ const v = (dv.getUint16(o + 8 + 2 * k, true) ^ next()) & 0xFFFF; w[k] = v; sum += v; }
    if ((sum & 0xFFFF) !== dv.getUint16(o + 6, true)) return null;
    const ord = G45ORD[((ec >>> 13) & 31) % 24], A = ord.indexOf('A') * 28, B = ord.indexOf('B') * 28, D = ord.indexOf('D') * 28; // Blöcke zu je 56 Byte
    const sp = w[A]; if (sp < 1 || sp > 807) return null;
    let lvl = 0, hp = 0, mhp = 0;
    for (const so of [344, 232]){ // Kampfwerte: Level 0xEC, KP 0xF0, max. KP 0xF2
      seed = ec; const s = []; for (let k = 0; k < 6; k++) s.push((dv.getUint16(o + so + 2 * k, true) ^ next()) & 0xFFFF);
      const l = s[2] & 0xFF; if (l >= 1 && l <= 100 && s[5] >= 1 && s[5] <= 999 && s[4] <= s[5]){ lvl = l; hp = s[4]; mhp = s[5]; break; }
    }
    if (!lvl) return null;
    const iv = (w[B + 26] | (w[B + 27] << 16)) >>> 0, by = q => (w[A + (q >> 1)] >>> ((q & 1) * 8)) & 0xFF; // by: Byte in Block A (ab 0x08)
    let nick = ''; for (let k = 0; k < 12; k++){ const c = w[B + k]; if (c === 0 || c === 0xFFFF) break; nick += String.fromCharCode(c); }
    nick = nick.replace(/\uE08E/g, '♂').replace(/\uE08F/g, '♀');
    const nb = by(0x14);
    return { box: false, pid: ec, sp, lvl, hp, mhp, egg: (iv >>> 30) & 1, nick, loc: w[D + 21], eloc: w[D + 20], gen: 6, ot: ((w[A + 3] << 16) | w[A + 2]) >>> 0, na: (nb < 25 ? nb : 0) + 1, it: w[A + 1], ab: by(0x0C), as: 0, ev: evOk([by(0x16), by(0x17), by(0x18), by(0x1A), by(0x1B), by(0x19)]), iv: ivOf(iv) };
  }
  const dec = (dv, o, gen) => gen === 3 ? dec3(dv, o) : gen === 6 ? dec67(dv, o) : dec45(dv, o, gen);
  // PC-Boxen: a = Speicherauszug ab Boxbeginn; Rückgabe: Pokémon mit Box- und Platz-Nr. (ohne Eier)
  function readBoxes(u, kind){
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), out = [], seen = new Set();
    const put = (m, b, s) => { if (m && !m.egg && !seen.has(m.pid)){ seen.add(m.pid); m.bx = b; m.bs = s; out.push(m); } };
    if (kind === 'g3'){ for (let b = 0; b < 14; b++) for (let s = 0; s < 30; s++) put(dec3(dv, 4 + (b * 30 + s) * 80, true), b, s); return out; }
    const run = (gap, stride, gen, base) => { const r = []; seen.clear(); for (let b = 0; b < (gen === 5 ? 24 : 18); b++) for (let s = 0; s < 30; s++){ const m = dec45(dv, base + b * stride + s * 136, gen, true); if (m && !m.egg && !seen.has(m.pid)){ seen.add(m.pid); m.bx = b; m.bs = s; r.push(m); } } return r; };
    if (kind === 's4') return run(0, 0xFF0, 4, 4);
    if (kind === 'g5') return run(0, 0x1000, 5, 0);
    if (kind === 'h4'){ const a = run(0, 0x1000, 4, 0xD8), b = run(0, 0x1000, 4, 0); return b.length > a.length ? b : a; } // Spielstand-Lücke im Speicher: je nachdem, wo gültige Pokémon liegen
    return out;
  }

  // Eine Gruppe aus bis zu sechs Pokémon ab Adresse o lesen (bis zum ersten ungültigen Platz)
  function readTeam(bytes, o, gen){
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), st = STRIDE[gen], out = [];
    for (let i = 0; i < 6; i++){ const m = dec(dv, o + i * st, gen); if (!m) break; out.push(m); }
    return out;
  }

  // ---------- Scanner ----------
  // regions: [{ base, data: Uint8Array }]; liefert Kandidaten [{ addr, mons, known }] (längste Teams zuerst)
  function scan(regions, gen){
    const st = STRIDE[gen], res = [];
    regions.forEach(r => {
      const d = r.data, dv = new DataView(d.buffer, d.byteOffset, d.byteLength), n = d.byteLength - st, ok = new Uint8Array(Math.max(0, n >> 2) + 1);
      for (let o = 0; o <= n; o += 4){ if (dec(dv, o, gen)) ok[o >> 2] = 1; }
      const step = st >> 2;
      for (let i = 0; i < ok.length; i++){
        if (!ok[i] || (i - step >= 0 && ok[i - step])) continue; // nur Anfänge von Reihen
        const o = i << 2, mons = []; let k = 0;
        while (k < 6 && i + k * step < ok.length && ok[i + k * step]){ mons.push(dec(dv, o + k * st, gen)); k++; }
        res.push({ addr: r.base + o, mons, known: gen === 3 ? (KNOWN3[r.base + o] || '') : gen === 6 && KNOWN6[r.base + o] ? KNOWN6[r.base + o].n : '' });
      }
    });
    const live = res.filter(c => c.mons.some(m => !m.egg));
    live.sort((a, b) => (!!b.known - !!a.known) || (b.mons.length - a.mons.length) || (a.addr - b.addr));
    return live;
  }

  // ---------- Dateien ----------
  const rd32 = (dv, o) => dv.getUint32(o, true);
  const magic = (dv, s) => { for (let i = 0; i < 4; i++) if (dv.getUint8(i) !== s.charCodeAt(i)) return false; return true; };
  function parseTeamFile(buf){ // PKT1 + Zähler + Adresse + Länge + Daten + Zähler
    const u = new Uint8Array(buf); if (u.length < 20) return null; const dv = new DataView(u.buffer);
    if (!magic(dv, 'PKT1')) return null; const c = rd32(dv, 4), addr = rd32(dv, 8), len = rd32(dv, 12);
    if (u.length !== 16 + len + 4 || rd32(dv, 16 + len) !== c) return null; // halb geschrieben
    return { counter: c, addr, data: u.subarray(16, 16 + len) };
  }
  function parseDumpFile(buf){ // PKD1 + Zähler + Anzahl + (Basis, Länge)* + Daten + Zähler
    const u = new Uint8Array(buf); if (u.length < 16) return null; const dv = new DataView(u.buffer);
    if (!magic(dv, 'PKD1')) return null; const c = rd32(dv, 4), n = rd32(dv, 8); if (n < 1 || n > 8) return null;
    let o = 12, regs = [], tot = 0; for (let i = 0; i < n; i++){ regs.push({ base: rd32(dv, o), len: rd32(dv, o + 4) }); tot += regs[i].len; o += 8; }
    if (u.length !== o + tot + 4 || rd32(dv, o + tot) !== c) return null;
    regs.forEach(r => { r.data = u.subarray(o, o + r.len); o += r.len; });
    return { counter: c, regions: regs };
  }

  function parseExtraFile(buf){ // PKX1 + Zähler + Kennung + Anzahl + (Adresse, Länge, Daten)* + Zähler
    const u = new Uint8Array(buf); if (u.length < 20) return null; const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (!magic(dv, 'PKX1')) return null; const c = rd32(dv, 4), sig = rd32(dv, 8), n = rd32(dv, 12); if (n < 1 || n > 8) return null;
    let o = 16; const recs = [];
    for (let i = 0; i < n; i++){ if (o + 8 > u.length) return null; const a = rd32(dv, o), l = rd32(dv, o + 4); o += 8; if (l > 131072 || o + l > u.length) return null; recs.push({ addr: a, data: u.subarray(o, o + l) }); o += l; }
    if (o + 4 !== u.length || rd32(dv, o) !== c) return null;
    return { counter: c, sig, recs };
  }
  const specSig = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; };

  // ---------- Orden-Erkennung ----------
  // Gen 3: Orden sind Event-Flags im SaveBlock1 (Smaragd/Feuerrot/Blattgrün über Zeiger im IWRAM, Rubin/Saphir feste Adresse).
  // Gen 4: Orden-Bytes liegen im selben Speicherblock wie das Team (feste Abstände zur Team-Adresse). Gen 5: nicht unterstützt.
  const BD3 = {
    e: { name: 'Smaragd', f0: 0x867, fo: 0x1270, d: 0xFAC },
    fl: { name: 'Feuerrot/Blattgrün', f0: 0x820, fo: 0xEE0, d: 0xFA4 },
    rs: { name: 'Rubin/Saphir', f0: 0x807, fo: 0x1220, sb1: 0x02025734, sb2: 0x02024EA4, stor: 0x020300A0 }
  };
  const BD4 = [{ n: 'Platin', P: 0xA0, T: 0x68, gs: 0xCF2C }, { n: 'Diamant/Perl', P: 0x98, T: 0x64, gs: 0xC100 }];
  const BD5 = { party: 0x18E08, tid: 0x19414, box: 0x400, bw: 0x21204, b2: 0x21100 + 4 }; // Gen 5: Speicher = Savegame-Layout (Party-Block 0x18E00, Trainerdaten 0x19400, Boxen ab 0x400)
  const hx = n => (n >>> 0).toString(16).toUpperCase();
  const u32at = (u, i) => ((u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24)) >>> 0);
  const popc = b => { let n = 0; b &= 255; while (b){ n += b & 1; b >>= 1; } return n; };
  const ptrOk = p => p >= 0x02000000 && p < 0x02040000 && (p & 3) === 0;
  const bdLen3 = g => ((g.f0 + 7) >> 3) - (g.f0 >> 3) + 1;
  const bdOfs3 = g => g.fo + (g.f0 >> 3);
  function bdCount3(g, d){ let n = 0, m = 0; for (let i = 0; i < 8; i++){ const id = g.f0 + i, by = (id >> 3) - (g.f0 >> 3); if ((d[by] >> (id & 7)) & 1){ n++; m |= 1 << i; } } return { n, m }; }
  function bdSpecDisc(fam, addr){
    if (fam === 6) return KNOWN6[addr] && KNOWN6[addr].bad ? { v6: KNOWN6[addr] } : null; // 3DS: feste Adresse je Spielversion
    if (fam === 3) return ['A 3000000 32768', 'A ' + hx(BD3.rs.sb2 + 0xA) + ' 4'];
    if (fam === 4 && addr > 0x02000060) return ['A ' + hx(addr - 0x60) + ' 96', 'A 23FFE00 32'];
    if (fam === 5 && addr > BD5.party + 0x02000000) return ['A ' + hx(addr - BD5.party + BD5.tid) + ' 4', 'A 23FFE00 32'];
    return null;
  }
  function bdStep3(recs, ots){ // Zeiger-Paare (SaveBlock1-Zeiger, SaveBlock2-Zeiger) im IWRAM suchen: Abstand der Blöcke ist je Spiel fest
    if (recs.length < 2 || !recs[0].addr) return null;
    const out = { cands: [], rs: false }, d = recs[0].data;
    for (let o = 0; o + 8 <= d.length && out.cands.length < 6; o += 4){
      const a = u32at(d, o), b = u32at(d, o + 4); if (!ptrOk(a) || !ptrOk(b)) continue;
      const df = (a - b) >>> 0; if (df === BD3.e.d || df === BD3.fl.d) out.cands.push({ ptr: 0x03000000 + o, k: df === BD3.e.d ? 'e' : 'fl' });
    }
    out.rs = !!(recs[1].addr && ots.has(u32at(recs[1].data, 0)));
    return out;
  }
  function bdStep4(recs, ots, addr){ // Variante über die Trainer-ID erkennen (liegt kurz vor dem Team), HG/SS über den ROM-Kopf
    if (recs.length < 2 || !recs[0].addr) return null; const d = recs[0].data;
    let code = ''; if (recs[1].addr) for (let i = 12; i < 16; i++){ const c = recs[1].data[i]; code += c >= 32 && c < 127 ? String.fromCharCode(c) : '?'; }
    for (const v of BD4){
      const idx = 0x60 - (v.P - v.T - 0x10);
      if (idx >= 0 && idx + 4 <= d.length && ots.has(u32at(d, idx))){
        const pt = v.n === 'Platin', hg = !pt && /^IP[KG]/.test(code);
        return { n: pt ? 'Platin' : hg ? 'HeartGold/SoulSilver' : 'Diamant/Perl', hg, bad: addr - (v.P - v.T - 0x1A), id: addr - (v.P - v.T - 0x10), stor: addr - v.P + (hg ? 0xF628 : v.gs), bk: hg ? 'h4' : 's4' };
      }
    }
    return null;
  }

  function bdStep5(recs, ots, addr){
    if (recs.length < 2 || !recs[0].addr || !ots.has(u32at(recs[0].data, 0))) return null;
    let code = ''; if (recs[1].addr) for (let i = 12; i < 16; i++){ const c = recs[1].data[i]; code += c >= 32 && c < 127 ? String.fromCharCode(c) : '?'; }
    const b2 = /^IR[ED]/.test(code), base = addr - BD5.party; // Schwarz 2/Weiß 2: IRE… / IRD…, Schwarz/Weiß: IRB… / IRA…
    return { n: b2 ? 'Schwarz 2/Weiß 2' : 'Schwarz/Weiß', bad: base + (b2 ? BD5.b2 : BD5.bw), id: base + BD5.tid, stor: base + BD5.box, bk: 'g5' };
  }

  // ---------- Lua-Skript ----------
  function lua(opt){
    const gen = +opt.gen === 3 ? 3 : +opt.gen === 5 ? 5 : 4, folder = String(opt.folder || '').replace(/\\/g, '/').replace(/\/+$/, '').replace(/"/g, '');
    return `-- Pokemon-Overlay Emulator-Sync (automatisch erzeugt) – Spielgeneration ${gen}
-- Laeuft in DeSmuME, mGBA, BizHawk (und VBA-rr, ungetestet). Nur lesend: das Skript schreibt kleine Dateien in diesen Ordner:
local FOLDER = "${folder}"
local FAMILY = ${gen === 3 ? 3 : 4}
local TEAM_EVERY = 20   -- Frames zwischen zwei Team-Updates
local DUMP_EVERY = 300  -- Frames zwischen zwei Speicher-Abzuegen (nur solange noch keine Adresse gefunden ist)

local unpack_ = table.unpack or unpack
local EMU = nil
if callbacks ~= nil and emu ~= nil and emu.readRange ~= nil then EMU = "mgba"
elseif client ~= nil and emu ~= nil and emu.frameadvance ~= nil then EMU = "bizhawk"
elseif emu ~= nil and (emu.registerbefore ~= nil or emu.registerafter ~= nil) then EMU = "classic" end
if EMU == nil then print("Emulator-Sync: Emulator nicht erkannt."); return end

local REG
if FAMILY == 3 then
  REG = { { base = 0x02000000, len = 0x40000, dom = "EWRAM", off = 0x02000000 }, { base = 0x03000000, len = 0x8000, dom = "IWRAM", off = 0x03000000 } }
else
  REG = { { base = 0x02000000, len = 0x400000, dom = "Main RAM", off = 0x02000000 } }
end

local function tbl2str(t, len)
  if t == nil then return nil end
  local first = (t[0] ~= nil) and 0 or 1
  local out, i, last = {}, first, first + len - 1
  while i <= last do
    local j = i + 2047; if j > last then j = last end
    out[#out + 1] = string.char(unpack_(t, i, j))
    i = j + 1
  end
  return table.concat(out)
end

local function regionOf(addr, len)
  for _, r in ipairs(REG) do if addr >= r.base and addr + len <= r.base + r.len then return r end end
  return nil
end

local function rd(addr, len, reg)
  reg = reg or regionOf(addr, len); if reg == nil then return nil end
  local ok, res
  if EMU == "mgba" then
    ok, res = pcall(function() return emu:readRange(addr, len) end)
    if ok and type(res) == "string" then return res end
    return nil
  elseif EMU == "bizhawk" then
    ok, res = pcall(memory.readbyterange, addr - reg.off, len, reg.dom)
  else
    ok, res = pcall(memory.readbyterange, addr, len)
  end
  if not ok then return nil end
  local ok2, s = pcall(tbl2str, res, len)
  if ok2 then return s end
  return nil
end

local function u32(n)
  n = n % 4294967296
  return string.char(n % 256, math.floor(n / 256) % 256, math.floor(n / 65536) % 256, math.floor(n / 16777216) % 256)
end

local counter = 0
local function readAddr()
  local f = io.open(FOLDER .. "/addr.txt", "r"); if not f then return nil end
  local s = f:read("*a"); f:close()
  local a, l = string.match(s or "", "(%x+)%s+(%d+)")
  if a then return tonumber(a, 16), tonumber(l) end
  return nil
end

local function writeTeam(addr, len)
  local data = rd(addr, len); if data == nil or #data ~= len then return false end
  counter = counter + 1
  local f = io.open(FOLDER .. "/team.bin", "wb"); if not f then return false end
  f:write("PKT1", u32(counter), u32(addr), u32(len), data, u32(counter)); f:close()
  return true
end

local function writeDump()
  counter = counter + 1
  local f = io.open(FOLDER .. "/dump.bin", "wb"); if not f then return false end
  f:write("PKD1", u32(counter), u32(#REG))
  for _, r in ipairs(REG) do f:write(u32(r.base), u32(r.len)) end
  for _, r in ipairs(REG) do
    local pos = 0
    while pos < r.len do
      local n = 65536; if pos + n > r.len then n = r.len - pos end
      local s = rd(r.base + pos, n, r)
      if s == nil or #s ~= n then s = string.rep("\\0", n) end
      f:write(s); pos = pos + n
    end
  end
  f:write(u32(counter)); f:close()
  return true
end

-- Zusaetzliche Speicherstellen (z. B. Orden): der Editor schreibt extra.txt, dieses Skript antwortet in extra.bin
local exLast, exSpec, exSig = "", {}, 0
local function exLoad()
  local f = io.open(FOLDER .. "/extra.txt", "r")
  if not f then exSpec = {}; exSig = 0; return end
  local s = f:read("*a"); f:close(); s = s or ""
  local h = 0
  for i = 1, #s do h = (h * 31 + string.byte(s, i)) % 4294967296 end
  if h == exSig and #exSpec > 0 then return end
  exSig = h; exSpec = {}
  for line in string.gmatch(s, "[^\\r\\n]+") do
    local a, l = string.match(line, "^A%s+(%x+)%s+(%d+)")
    if a then exSpec[#exSpec + 1] = { k = "A", a = tonumber(a, 16), l = tonumber(l) }
    else
      local p, o, l2 = string.match(line, "^P%s+(%x+)%s+(%x+)%s+(%d+)")
      if p then exSpec[#exSpec + 1] = { k = "P", a = tonumber(p, 16), o = tonumber(o, 16), l = tonumber(l2) } end
    end
  end
end

local function le32(s, i)
  local a, b, c, d = string.byte(s, i, i + 3)
  return a + b * 256 + c * 65536 + d * 16777216
end

local exN = 0
local function writeExtra()
  exLoad()
  if #exSpec == 0 or #exSpec > 8 then return end
  exN = exN + 1
  local parts = {}
  for _, r in ipairs(exSpec) do
    if r.l > 20000 and r.cache ~= nil and exN % 5 ~= 0 then
      parts[#parts + 1] = r.cache  -- grosse Bereiche (Boxen) nur jedes 5. Mal neu lesen
    else
      local addr, data = r.a, nil
      if r.k == "P" then
        local pv = rd(r.a, 4)
        addr = nil
        if pv ~= nil and #pv == 4 then
          local p = le32(pv, 1) + r.o
          if regionOf(p, r.l) ~= nil then addr = p end
        end
      end
      if addr ~= nil and r.l > 0 and r.l <= 131072 then data = rd(addr, r.l) end
      if data == nil or #data ~= r.l then addr = 0; data = string.rep("\\0", r.l) end
      parts[#parts + 1] = u32(addr) .. u32(r.l) .. data
      if r.l > 20000 then r.cache = parts[#parts] end
    end
  end
  local body = table.concat(parts)
  local key = exSig .. ":" .. body
  if key == exLast then return end
  exLast = key; counter = counter + 1
  local f = io.open(FOLDER .. "/extra.bin", "wb"); if not f then return end
  f:write("PKX1", u32(counter), u32(exSig), u32(#exSpec), body, u32(counter)); f:close()
end

local frame, started = 0, false
local function onFrame()
  frame = frame + 1
  if frame % TEAM_EVERY ~= 0 then return end
  local addr, len = readAddr()
  if addr ~= nil then
    writeTeam(addr, len or 600)
    pcall(writeExtra)
  elseif not started or frame % DUMP_EVERY == 0 then
    started = true; writeDump()
  end
end

local pf = io.open(FOLDER .. "/probe.txt", "w")
if not pf then print("Emulator-Sync: Ordner nicht beschreibbar: " .. FOLDER); return end
pf:write("ok"); pf:close()
print("Emulator-Sync aktiv (" .. EMU .. ") – Ordner: " .. FOLDER)

if EMU == "mgba" then callbacks:add("frame", onFrame)
elseif EMU == "bizhawk" then while true do onFrame(); emu.frameadvance() end
elseif emu.registerbefore ~= nil then emu.registerbefore(onFrame)
else emu.registerafter(onFrame) end
`;
  }


  // ---------- 3DS: Hilfsprogramm für Azahar / Lime3DS / Citra (eine .bat-Datei mit PowerShell, unter Windows ohne Installation) ----------
  const N3DS = "<# :\n@echo off\ntitle Pokemon 3DS-Sync\nset \"PKSELF=%~f0\"\n\"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -NoProfile -Command \"Invoke-Expression ([IO.File]::ReadAllText($env:PKSELF))\"\necho.\npause\nexit /b\n#>\n# Pokemon-Overlay 3DS-Sync (automatisch erzeugt) fuer Azahar, Lime3DS und Citra.\n# Liest nur: fragt den Emulator auf diesem PC nach dem Team und schreibt kleine Dateien in den Austausch-Ordner.\n$ErrorActionPreference = 'Stop'\n$Folder = '@@FOLDER@@'\n$Port = 45987\nif (-not (Test-Path -LiteralPath $Folder -PathType Container)) {\n  try { [void][IO.Directory]::CreateDirectory($Folder) } catch { Write-Host ('Ordner nicht gefunden: ' + $Folder); return }\n}\n$utf = New-Object System.Text.UTF8Encoding($false)\nfunction PathOf($n) { return [IO.Path]::Combine($Folder, $n) }\nfunction SaveBytes($n, [byte[]]$b) { try { [IO.File]::WriteAllBytes((PathOf $n), $b); return $true } catch { return $false } }\nfunction SaveText($n, $t) { return (SaveBytes $n ($utf.GetBytes($t))) }\nfunction LoadText($n) { try { $p = PathOf $n; if ([IO.File]::Exists($p)) { return [IO.File]::ReadAllText($p) } } catch { }; return $null }\nif (-not (SaveText 'probe.txt' 'ok')) { Write-Host ('Ordner nicht beschreibbar: ' + $Folder); return }\n\n$script:udp = $null; $script:id = 1; $script:ver = 0; $script:chunk = 0; $script:gone = $false\nfunction OpenUdp {\n  if ($null -ne $script:udp) { try { $script:udp.Close() } catch { } }\n  $script:udp = New-Object System.Net.Sockets.UdpClient\n  $script:udp.Client.ReceiveBufferSize = 262144\n  $script:udp.Connect('127.0.0.1', $Port)\n}\n# Eine Anfrage: 16 Byte Kopf (Version, Nummer, Art, Laenge) + 2 Werte. Antwort: Daten (leer = abgelehnt) oder $null (keine Antwort)\nfunction Ask([uint32]$v, [uint32]$type, [uint32]$a, [uint32]$b, [int]$ms) {\n  $script:id = ($script:id + 1) % 1000000000\n  $q = New-Object byte[] 24; $i = 0\n  foreach ($x in @($v, [uint32]$script:id, $type, [uint32]8, $a, $b)) { [BitConverter]::GetBytes([uint32]$x).CopyTo($q, $i); $i += 4 }\n  $script:gone = $false\n  try {\n    $script:udp.Client.ReceiveTimeout = $ms\n    [void]$script:udp.Send($q, 24)\n    $ep = New-Object System.Net.IPEndPoint([System.Net.IPAddress]::Any, 0)\n    for ($n = 0; $n -lt 50; $n++) {\n      $r = $script:udp.Receive([ref]$ep)\n      if ($r.Length -lt 16) { continue }\n      if ([BitConverter]::ToUInt32($r, 4) -ne [uint32]$script:id) { continue }\n      $d = New-Object byte[] ($r.Length - 16); [Array]::Copy($r, 16, $d, 0, $d.Length)\n      return , $d\n    }\n  } catch { $script:gone = $true; try { OpenUdp } catch { } }\n  return $null\n}\nfunction ReadMem([uint32]$addr, [int]$len) {\n  $out = New-Object byte[] $len; $o = 0\n  while ($o -lt $len) {\n    $n = [Math]::Min($script:chunk, $len - $o); $d = $null\n    for ($t = 0; $t -lt 3 -and $null -eq $d; $t++) { $d = Ask $script:ver 1 ([uint32]($addr + $o)) $n 700 }\n    if ($null -eq $d) { $script:ver = 0; return $null }\n    if ($d.Length -ne $n) { return $null }\n    [Array]::Copy($d, 0, $out, $o, $n); $o += $n\n  }\n  return , $out\n}\n# Titel-ID -> Spiel\n$Titles = @{ '55D00' = 'XY'; '55E00' = 'XY'; '11C400' = 'ORAS'; '11C500' = 'ORAS'; '164800' = 'SM'; '175E00' = 'SM'; '1B5000' = 'USUM'; '1B5100' = 'USUM' }\n$script:game = ''; $script:procs = $false\nfunction PickProcess([uint32]$v) { # neuere Emulatoren nennen laufende Prozesse; dort das Spiel auswaehlen\n  $script:game = ''; $script:procs = $false; $start = 0\n  for ($k = 0; $k -lt 8; $k++) {\n    $d = Ask $v 3 $start 40 700\n    if ($null -eq $d -or $d.Length -lt 4) { return $false }\n    $cnt = [BitConverter]::ToUInt32($d, 0); if ($cnt -eq 0) { break }\n    $script:procs = $true\n    for ($i = 0; $i -lt $cnt -and (4 + ($i + 1) * 20) -le $d.Length; $i++) {\n      $o = 4 + $i * 20; $lo = [BitConverter]::ToUInt32($d, $o + 4); $hi = [BitConverter]::ToUInt32($d, $o + 8)\n      $key = '{0:X}' -f $lo\n      if ($hi -eq 0x40000 -and $Titles.ContainsKey($key)) { $script:game = $Titles[$key]; [void](Ask $v 4 1 ([BitConverter]::ToUInt32($d, $o)) 700); return $true }\n    }\n    $start += $cnt\n  }\n  return $false\n}\nfunction Detect {\n  $script:ver = 0; $probe = [uint32]0x08C70000\n  $d = Ask 1 1 $probe 1024 500\n  if ($null -ne $d) {\n    if ($d.Length -eq 1024) { $script:ver = 1; $script:chunk = 1024; [void](PickProcess 1); return }\n    if (PickProcess 1) { $d = Ask 1 1 $probe 1024 700; if ($null -ne $d -and $d.Length -eq 1024) { $script:ver = 1; $script:chunk = 1024; return } }\n  }\n  if ($script:gone -and $null -eq $d) { Start-Sleep -Milliseconds 50 }\n  $d = Ask 1 1 $probe 32 500\n  if ($null -ne $d -and $d.Length -eq 32) { $script:ver = 1; $script:chunk = 32; $script:game = ''; $script:procs = $false; return }\n  [void](PickProcess 2)\n  $d = Ask 2 1 $probe 1024 700\n  if ($null -ne $d -and $d.Length -eq 1024) { $script:ver = 2; $script:chunk = 32768 }\n}\n# Bekannte Stellen des Teams (Beginn, Laenge); X/Y und OR/AS je nach Update-Version verschieden\n$Places = @(\n  @('XY', 0x08CE1CE0, 2944), @('ORAS', 0x08CF7270, 2928), @('ORAS', 0x08CFB260, 2928), @('SM', 0x34195E00, 2928), @('USUM', 0x33F7FA40, 2912)\n)\n$script:cnt = [uint32]([DateTime]::Now.TimeOfDay.TotalSeconds * 10)\nfunction U32($x) { return , [BitConverter]::GetBytes([uint32]$x) }\nfunction Pack($magic, $parts) {\n  $script:cnt++; $m = New-Object IO.MemoryStream\n  $h = [Text.Encoding]::ASCII.GetBytes($magic); $m.Write($h, 0, 4); $c = U32 $script:cnt; $m.Write($c, 0, 4)\n  foreach ($p in $parts) { $m.Write([byte[]]$p, 0, ([byte[]]$p).Length) }\n  $m.Write($c, 0, 4); return , $m.ToArray()\n}\nfunction WriteTeam([uint32]$addr, [int]$len) {\n  $d = ReadMem $addr $len; if ($null -eq $d) { return }\n  [void](SaveBytes 'team.bin' (Pack 'PKT1' @((U32 $addr), (U32 $len), $d)))\n}\nfunction WriteDump([bool]$deep) {\n  $reg = New-Object System.Collections.ArrayList\n  foreach ($p in $Places) {\n    if ($script:game -ne '' -and $p[0] -ne $script:game) { continue }\n    $d = ReadMem ([uint32]$p[1]) $p[2]; if ($script:ver -eq 0) { return }\n    if ($null -ne $d) { [void]$reg.Add(@([uint32]$p[1], $d)) }\n  }\n  if ($deep) { $d = ReadMem 0x08C00000 0x200000; if ($null -ne $d) { $reg = New-Object System.Collections.ArrayList; [void]$reg.Add(@([uint32]0x08C00000, $d)) } }\n  if ($reg.Count -eq 0) { return }\n  $parts = New-Object System.Collections.ArrayList; [void]$parts.Add((U32 $reg.Count))\n  foreach ($r in $reg) { [void]$parts.Add((U32 $r[0])); [void]$parts.Add((U32 $r[1].Length)) }\n  foreach ($r in $reg) { [void]$parts.Add($r[1]) }\n  [void](SaveBytes 'dump.bin' (Pack 'PKD1' $parts))\n}\n$script:exLast = ''\nfunction WriteExtra { # zusaetzliche Speicherstellen (Orden), die der Editor in extra.txt anfordert\n  $t = LoadText 'extra.txt'; if ([string]::IsNullOrEmpty($t)) { return }\n  [uint64]$h = 0; foreach ($b in $utf.GetBytes($t)) { $h = ($h * 31 + $b) % 4294967296 }\n  $parts = New-Object System.Collections.ArrayList; $n = 0\n  foreach ($line in $t.Split(\"`n\")) {\n    if ($line -match '^A\\s+([0-9A-Fa-f]+)\\s+(\\d+)') {\n      $a = [Convert]::ToUInt32($Matches[1], 16); $l = [int]$Matches[2]; if ($l -lt 1 -or $l -gt 131072 -or $n -ge 8) { continue }\n      $d = ReadMem $a $l; if ($null -eq $d) { $a = 0; $d = New-Object byte[] $l }\n      [void]$parts.Add((U32 $a)); [void]$parts.Add((U32 $l)); [void]$parts.Add($d); $n++\n    }\n  }\n  if ($n -eq 0) { return }\n  $all = @((U32 $h), (U32 $n)) + $parts.ToArray()\n  $key = ($all | ForEach-Object { [BitConverter]::ToString([byte[]]$_) }) -join '|'\n  if ($key -eq $script:exLast) { return }\n  if (SaveBytes 'extra.bin' (Pack 'PKX1' $all)) { $script:exLast = $key }\n}\n$script:stat = ''; $script:statAt = [DateTime]::MinValue\nfunction Status($s, $txt) { # kurze Meldung fuer Fenster und Webseite\n  $now = [DateTime]::Now\n  if ($s -ne $script:stat) { Write-Host ($now.ToString('HH:mm:ss') + '  ' + $txt) }\n  elseif (($now - $script:statAt).TotalSeconds -lt 2) { return }\n  $script:stat = $s; $script:statAt = $now; [void](SaveText 'status.txt' $s)\n}\nWrite-Host 'Pokemon 3DS-Sync laeuft. Dieses Fenster offen lassen, solange du spielst.'\nWrite-Host ('Ordner: ' + $Folder); Write-Host ''\nOpenUdp\n$dumpAt = [DateTime]::MinValue; $deepAt = [DateTime]::Now; $procAt = [DateTime]::Now; $lost = 0\n$names = @{ 'XY' = 'X / Y'; 'ORAS' = 'Omega Rubin / Alpha Saphir'; 'SM' = 'Sonne / Mond'; 'USUM' = 'Ultrasonne / Ultramond' }\nwhile ($true) {\n  try {\n    $now = [DateTime]::Now\n    if ($script:ver -eq 0) {\n      Detect\n      if ($script:ver -eq 0) { $lost++; if ($lost -ge 2) { Status 'noemu' 'Warte auf den Emulator: Spiel gestartet? Azahar: Einstellungen, Debug, \"Enable RPC server\" einschalten.' }; Start-Sleep -Milliseconds 1500; continue }\n      $lost = 0; $procAt = $now; $deepAt = $now; $dumpAt = [DateTime]::MinValue\n    }\n    if ($script:procs -and ($now - $procAt).TotalSeconds -ge 5) { $procAt = $now; [void](PickProcess ([uint32]$script:ver)) } # Spiel neu gestartet oder gewechselt?\n    if ($script:procs -and $script:game -eq '') { Status 'nogame' 'Emulator gefunden, aber es laeuft kein Pokemon-Spiel der 6. oder 7. Generation.'; Start-Sleep -Milliseconds 1000; continue }\n    $adr = LoadText 'addr.txt'\n    if ($adr -match '^([0-9A-Fa-f]+)\\s+(\\d+)') {\n      $a = [Convert]::ToUInt32($Matches[1], 16); $l = [int]$Matches[2]\n      WriteTeam $a $l; WriteExtra; $deepAt = $now\n      if ($script:ver -ne 0) { $g = $script:game; if ($g -ne '') { $g = ' (' + $names[$g] + ')' }; Status ('ok ' + $script:game) ('Verbunden' + $g + ' - Team wird uebertragen.') }\n    } else {\n      if (($now - $dumpAt).TotalSeconds -ge 3) {\n        $dumpAt = $now; $deep = $false\n        if ($script:chunk -ge 1024 -and ($script:game -eq '' -or $script:game -eq 'XY' -or $script:game -eq 'ORAS') -and ($now - $deepAt).TotalSeconds -ge 30) { $deep = $true; $deepAt = $now } # andere Spielversion: groesseren Bereich absuchen\n        WriteDump $deep\n      }\n      if ($script:ver -ne 0) { Status ('search ' + $script:game) 'Emulator gefunden. Suche das Team: Spielstand laden und im Tracker den Ordner verbinden.' }\n    }\n  } catch { Write-Host ('Fehler: ' + $_.Exception.Message); $script:ver = 0; Start-Sleep -Milliseconds 1000 }\n  Start-Sleep -Milliseconds 400\n}\n";
  function n3ds(opt){ const f = String(opt.folder || '').replace(/["\r\n]/g, '').replace(/[\\/]+$/, '').replace(/'/g, "''"); return N3DS.replace('@@FOLDER@@', () => f).replace(/\n/g, '\r\n'); }
  // Datei zum Herunterladen für die gewählte Generation: { name, text }
  const script = opt => +opt.gen === 6 ? { name: 'pokemon-3ds-sync.bat', text: n3ds(opt) } : { name: 'pokemon-sync-gen' + (+opt.gen) + '.lua', text: lua(opt) };

  // ---------- Engine: Ordner überwachen, Team suchen/verriegeln, stabilen Stand melden (Editor und Partner-Seite) ----------
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hex = a => '0x' + (a >>> 0).toString(16).toUpperCase().padStart(8, '0');
  // o: { onMons(mons) -> true wenn übernommen, onLock(addr), onUi() }
  function Engine(o){ this.o = o || {}; this.reset(); }
  Engine.prototype.reset = function(){ Object.assign(this, { on: false, dir: null, fam: 4, timer: null, busy: false, addr: 0, lastCnt: 0, lastDump: 0, seen: 0, bad: 0, cands: null, prev: null, zero: {}, sig: '', pend: '', pendN: 0, msg: '', probe: null, mons: [], applied: 0, bdSt: '', bdPlan: null, bdCands: null, bdPend: '', bdPendInfo: null, bdAt: 0, bdSig: '', bdInfo: null, bdOld: false, bxSig: '', bxPend: '', bxPendList: null, bxAt: 0, bxCnt: -1, bxOn: false, exTxt: '', exSig: 0, exCnt: 0, exAt: 0, exGot: false }); };
  Engine.prototype.ui = function(){ if (this.o.onUi) this.o.onUi(); };
  Engine.prototype.len = function(){ return (STRIDE[this.fam] || 236) * 6; };
  Engine.prototype.file = async function(n){ try { return await (await this.dir.getFileHandle(n)).getFile(); } catch (e){ return null; } };
  Engine.prototype.write = async function(n, text){ const w = await (await this.dir.getFileHandle(n, { create: true })).createWritable(); await w.write(text); await w.close(); };
  Engine.prototype.remove = async function(n){ try { await this.dir.removeEntry(n); } catch (e){} };
  Engine.prototype.start = async function(handle, fam, savedAddr){
    this.reset(); this.dir = handle; this.fam = +fam; this.seen = Date.now(); this.on = true; this.probe = !!(await this.file('probe.txt')); this.n3 = '';
    await this.remove('dump.bin'); await this.remove('extra.txt'); await this.remove('extra.bin');
    if (savedAddr){ try { this.addr = savedAddr; await this.write('addr.txt', hex(savedAddr).slice(2) + ' ' + this.len()); } catch (e){ this.addr = 0; } }
    if (!this.addr) await this.remove('addr.txt');
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 500); this.tick(); this.ui();
  };
  Engine.prototype.exSet = async function(lines){
    const txt = lines && lines.length ? lines.join('\n') + '\n' : '';
    if (txt === this.exTxt) return;
    this.exTxt = txt; this.exSig = txt ? specSig(txt) : 0; this.exCnt = 0; this.exAt = Date.now(); this.exGot = false; this.bdOld = false;
    try { if (txt) await this.write('extra.txt', txt); else { await this.remove('extra.txt'); await this.remove('extra.bin'); } } catch (e){}
  };
  Engine.prototype.bdStop = function(){ this.bdSt = ''; this.bdPlan = null; this.bdCands = null; this.bdPend = ''; this.bdPendInfo = null; this.bdSig = ''; this.bdInfo = null; this.bdOld = false; return this.exSet([]); };
  Engine.prototype.bdStart = function(){
    this.bdPlan = null; this.bdPend = ''; this.bdPendInfo = null; this.bdSig = ''; this.bdInfo = null; this.bxSig = ''; this.bxPend = ''; this.bxPendList = null; this.bxCnt = -1; this.bxOn = this.bxWant();
    const sp = bdSpecDisc(this.fam, this.addr);
    if (!sp){ this.bdSt = 'no'; this.exSet([]); return; }
    if (sp.v6){ this.bdLive(sp); return; }
    this.bdSt = 'disc'; this.exSet(sp);
  };
  Engine.prototype.bdLive = function(plan){
    this.bdPlan = plan; this.bdSt = 'live'; this.bdCands = null;
    if (plan.g){
      const g = plan.g, len = bdLen3(g);
      const bx = this.bxWant() ? [plan.ptr ? 'P ' + hx(plan.ptr + 8) + ' 0 33604' : 'A ' + hx(g.stor) + ' 33604'] : [];
      this.exSet((plan.ptr ? ['P ' + hx(plan.ptr) + ' ' + hx(bdOfs3(g)) + ' ' + len, 'P ' + hx(plan.ptr + 4) + ' A 4'] : ['A ' + hx(g.sb1 + bdOfs3(g)) + ' ' + len, 'A ' + hx(g.sb2 + 0xA) + ' 4']).concat(bx));
    } else if (plan.v6){ this.exSet(['A ' + hx(plan.v6.bad) + ' 1']);
    } else if (plan.v5){ this.exSet(['A ' + hx(plan.v5.bad) + ' 1', 'A ' + hx(plan.v5.id) + ' 4'].concat(this.bxWant() ? ['A ' + hx(plan.v5.stor) + ' 98304'] : [])); }
    else this.exSet(['A ' + hx(plan.v4.bad) + ' 6', 'A ' + hx(plan.v4.id) + ' 4'].concat(this.bxWant() ? ['A ' + hx(plan.v4.stor) + ' ' + (plan.v4.bk === 'h4' ? 73984 : 73444)] : []));
  };
  Engine.prototype.bxWant = function(){ return this.o.onBoxes ? (this.o.wantBoxes ? this.o.wantBoxes() !== false : true) : false; };
  Engine.prototype.onExtra = function(x){
    const ots = new Set((this.mons || []).map(m => m.ot >>> 0)), r = x.recs;
    if (this.bdSt === 'disc'){
      if (this.fam === 3){
        const s = bdStep3(r, ots);
        if (!s){ this.bdSt = 'nf'; return; }
        if (s.cands.length){ this.bdCands = s.cands; this.bdSt = 'val'; this.exSet(s.cands.map(c => 'P ' + hx(c.ptr + 4) + ' A 4')); }
        else if (s.rs) this.bdLive({ g: BD3.rs });
        else this.bdSt = 'nf';
      } else if (this.fam === 5){ const s = bdStep5(r, ots, this.addr); if (s) this.bdLive({ v5: s }); else this.bdSt = 'nf'; }
      else { const s = bdStep4(r, ots, this.addr); if (s) this.bdLive({ v4: s }); else this.bdSt = 'nf'; }
    } else if (this.bdSt === 'val'){
      let hit = null; (this.bdCands || []).forEach((c, i) => { if (!hit && r[i] && r[i].addr && ots.has(u32at(r[i].data, 0))) hit = c; });
      if (hit) this.bdLive({ g: BD3[hit.k], ptr: hit.ptr }); else this.bdSt = 'nf';
    } else if (this.bdSt === 'live'){
      const p = this.bdPlan, rec = r[0]; if (!p || !rec || !rec.addr) return; // Zeiger (noch) ungültig, z. B. beim Neustart des Spiels
      const info = p.g ? { n: bdCount3(p.g, rec.data).n, game: p.g.name } : p.v6 ? { n: popc(rec.data[0]), game: p.v6.n } : p.v5 ? { n: popc(rec.data[0]), game: p.v5.n } : { n: popc(rec.data[0]), n2: p.v4.hg ? popc(rec.data[5]) : null, game: p.v4.n };
      const bxr = r[p.g ? 2 : 2];
      if (bxr && bxr.addr){ const bk = p.g ? 'g3' : p.v5 ? p.v5.bk : p.v4.bk, list = readBoxes(bxr.data, bk), bs = list.map(m => m.pid + ':' + m.bx + '.' + m.bs).join(','); this.bxCnt = list.length; if (bs !== this.bxSig && bs !== this.bxPend){ this.bxPend = bs; this.bxPendList = list; this.bxAt = Date.now(); } }
      const sg = JSON.stringify(info);
      if (sg === this.bdSig){ this.bdPend = ''; this.bdPendInfo = null; return; }
      this.bdPend = sg; this.bdPendInfo = info; this.bdAt = Date.now(); // erst übernehmen, wenn der Wert kurz stabil bleibt
    }
  };
  Engine.prototype.exTick = async function(now){
    const want = this.o.wantBadges ? this.o.wantBadges() !== false : true;
    if (!want){ if (this.bdSt && this.bdSt !== 'off'){ await this.bdStop(); this.bdSt = 'off'; } return; }
    if (this.bdSt === 'off') this.bdSt = '';
    if (!this.bdSt){ if (this.mons.length) this.bdStart(); return; }
    if (this.exTxt){
      const f = await this.file('extra.bin'), x = f ? parseExtraFile(await f.arrayBuffer()) : null;
      if (x && x.sig === this.exSig){ this.exGot = true; this.bdOld = false; if (x.counter !== this.exCnt){ this.exCnt = x.counter; this.onExtra(x); } }
      else if (!this.exGot && now - this.exAt > 9000) this.bdOld = true;
    }
    if (this.bdSt === 'live' && this.bxOn !== this.bxWant()){ this.bdStart(); return; } // Box-Schalter geändert
    if (this.bdSt === 'live' && this.bxPend && this.bxPend !== this.bxSig && now - this.bxAt >= 1500){
      const list = this.bxPendList, sg = this.bxPend; this.bxPend = ''; this.bxPendList = null; this.bxSig = sg;
      if (list && list.length && this.o.onBoxes) this.o.onBoxes(list);
    }
    if (this.bdSt === 'live' && this.bdPend && this.bdPend !== this.bdSig && now - this.bdAt >= 1500){
      const info = this.bdPendInfo, sg = this.bdPend; this.bdPend = ''; this.bdPendInfo = null;
      this.bdInfo = info; this.bdSig = sg; if (this.o.onBadges) this.o.onBadges(info);
    }
  };
  Engine.prototype.bdHtml = function(){
    const st = this.bdSt; if (!st || st === 'off') return '';
    let t;
    if (this.bdOld && st !== 'live') t = this.fam === 6 ? 'Orden-Erkennung: keine Antwort vom Hilfsprogramm.' : 'Orden-Erkennung: keine Antwort vom Skript – bitte das Lua-Skript neu herunterladen und im Emulator neu laden.';
    else if (st === 'no') t = this.fam === 6 && KNOWN6[this.addr] ? 'Dieses Spiel hat keine Orden, trage die Prüfungen bitte von Hand ein.' : 'Orden-Erkennung: für dieses Spiel nicht verfügbar.';
    else if (st === 'nf') t = 'Orden-Erkennung: im Speicher nicht gefunden (unterstützt: Gen 3, Gen 4 und Schwarz/Weiß – ROM-Hacks können abweichen).';
    else if (st === 'live' && this.bdInfo) t = '🎖 Orden: <b>' + (this.bdInfo.n + (this.bdInfo.n2 || 0)) + '</b>' + (this.bdInfo.n2 != null ? ' (Johto ' + this.bdInfo.n + ' + Kanto ' + this.bdInfo.n2 + ')' : '') + ' · ' + esc(this.bdInfo.game) + (this.bxOn && this.bxCnt >= 0 ? ' · 📦 ' + this.bxCnt + ' in den Boxen' : '');
    else t = '🎖 Orden-Erkennung: suche …';
    return '<div style="margin-top:4px;opacity:.85">' + t + '</div>';
  };
  Engine.prototype.stop = function(msg){ this.on = false; clearInterval(this.timer); this.timer = null; this.msg = msg || ''; this.ui(); };
  Engine.prototype.lock = async function(c){
    this.bdStop(); this.addr = c.addr; this.cands = null; this.lastCnt = 0; this.seen = Date.now(); this.bad = 0; this.prev = c.mons.map(m => m.pid);
    if (this.o.onLock) this.o.onLock(c.addr);
    await this.write('addr.txt', hex(c.addr).slice(2) + ' ' + this.len()); await this.remove('dump.bin'); this.ui();
  };
  Engine.prototype.relock = async function(){
    this.bdStop(); this.addr = 0; this.bad = 0; this.cands = null; this.lastDump = 0; this.sig = ''; this.pend = '';
    await this.remove('addr.txt'); await this.remove('dump.bin'); this.msg = 'Team nicht mehr an der alten Adresse – suche neu …'; this.ui();
  };
  Engine.prototype.onDump = function(d){
    const cs = scan(d.regions, this.fam); this.msg = '';
    if (!cs.length){ this.cands = null; this.msg = 'Im Speicher wurde noch kein Team gefunden. Lade einen Spielstand (am besten mit mehreren Pokémon im Team) – es wird automatisch neu gesucht.'; return; }
    if (this.prev && this.prev.length){ let best = null, bs = 0; cs.forEach(c => { const s = c.mons.filter(m => this.prev.indexOf(m.pid) >= 0).length; if (s > bs){ bs = s; best = c; } }); if (best){ this.lock(best); return; } }
    const kn = cs.filter(c => c.known);
    if (cs.length === 1) this.lock(cs[0]); else if (kn.length === 1) this.lock(kn[0]); else this.cands = cs.slice(0, 6);
  };
  Engine.prototype.tick = async function(){
    if (!this.on || this.busy) return; this.busy = true;
    try {
      const now = Date.now();
      if (this.fam === 6){ const sf = await this.file('status.txt'); this.n3 = sf && now - sf.lastModified < 9000 ? (await sf.text()).trim() || this.n3 || 'noemu' : 'off'; this.probe = this.n3 !== 'off'; }
      if (!this.addr){
        const f = await this.file('dump.bin');
        if (f && f.size > 1000){ const d = parseDumpFile(await f.arrayBuffer()); if (d && d.counter !== this.lastDump){ this.lastDump = d.counter; this.onDump(d); } }
        if (this.probe === false){ const pf = await this.file('probe.txt'); if (pf) this.probe = true; }
      } else {
        const f = await this.file('team.bin'), t = f ? parseTeamFile(await f.arrayBuffer()) : null;
        if (t && t.addr === this.addr && t.counter !== this.lastCnt){ this.lastCnt = t.counter; this.seen = now; this.onTeam(t); }
        if (this.bad && now - this.bad > 8000) await this.relock();
        else if (this.addr && this.mons.length) await this.exTick(now);
      }
    } catch (e){ this.msg = 'Fehler: ' + (e && e.message || e); }
    this.busy = false; this.ui();
  };
  Engine.prototype.onTeam = function(t){
    const mons = readTeam(t.data, 0, this.fam).filter(m => !m.egg), now = Date.now();
    if (!mons.length){ if (!this.bad) this.bad = now; return; }
    this.bad = 0; this.prev = mons.map(m => m.pid); this.mons = mons;
    const z = {}; mons.forEach(m => { z[m.pid] = m.hp === 0 ? (this.zero[m.pid] || 0) + 1 : 0; m.dead = z[m.pid] >= 3; }); this.zero = z;
    const sig = JSON.stringify(mons.map(m => [m.pid, m.sp, m.lvl, m.dead ? 1 : 0, m.it, m.ab, m.as, m.ev && m.ev.join(), m.iv && m.iv.join(), m.na]));
    if (sig === this.sig){ this.pend = ''; return; }
    if (sig !== this.pend){ this.pend = sig; this.pendN = 1; return; } // erst melden, wenn der Stand zweimal gleich war (kurze Zwischenzustände beim Tauschen ignorieren)
    if (++this.pendN < 2) return;
    if (this.o.onMons && this.o.onMons(mons)){ this.sig = sig; this.pend = ''; this.applied = Date.now(); }
  };
  const monTxt = (m, nameFn) => nameFn(m.sp) + ' Lv.' + m.lvl + (m.hp === 0 ? ' 💀' : '');
  Engine.prototype.statusHtml = function(nameFn){
    nameFn = nameFn || (sp => '#' + sp);
    if (!this.on) return '<b>Nicht verbunden.</b> ' + esc(this.msg || '');
    let h = '';
    if (this.fam === 6){ // 3DS: Meldung des Hilfsprogramms
      const s = this.n3 || '', t = s === 'off' ? '⏸ <b>Das Hilfsprogramm läuft nicht.</b> Starte pokemon-3ds-sync.bat und lass das Fenster offen. Prüfe sonst, ob hier derselbe Ordner verbunden ist.' : s === 'noemu' ? '⏳ <b>Hilfsprogramm läuft, aber der Emulator antwortet nicht.</b> Starte das Spiel. In Azahar muss unter Einstellungen → Debug „RPC-Server aktivieren“ (Enable RPC server) an sein (bei geschlossenem Spiel einschalten).' : s === 'nogame' ? '⏳ Emulator gefunden, aber es läuft kein Pokémon-Spiel der 6. oder 7. Generation.' : '';
      if (t) h += '<div>' + t + '</div>';
    } else if (this.probe === false && !this.addr) h += '<div style="opacity:.8">Noch keine Antwort vom Skript – läuft es im Emulator und zeigt es denselben Ordner?</div>';
    if (!this.addr){
      if (this.cands) h += '<div><b>Mehrere mögliche Teams gefunden</b> – wähle das aktuelle (Reihenfolge im Spiel ändern und beobachten hilft):</div>' + this.cands.map((c, i) => '<button type="button" class="small-btn" style="margin:4px 4px 0 0;width:auto" data-emupick="' + i + '">' + esc(c.mons.map(m => monTxt(m, nameFn)).join(', ')) + (c.known ? ' · ' + esc(c.known) : '') + ' <span style="opacity:.55">' + hex(c.addr) + '</span></button>').join('');
      else if (this.fam !== 6 || /^search|^ok/.test(this.n3 || '')) h += '<div>🔎 Suche das Team im Emulator-Speicher …</div>';
    } else {
      const age = Math.round((Date.now() - this.seen) / 1000);
      h += this.fam === 6 && /^(off|noemu|nogame)$/.test(this.n3 || '') ? '' : age > 4 ? '<div>⏸ Seit ' + age + ' s keine neuen Daten (Emulator pausiert oder ' + (this.fam === 6 ? 'Hilfsprogramm' : 'Skript') + ' beendet?)</div>' : '<div>✅ <b>Verbunden</b> · Adresse ' + hex(this.addr) + '</div>';
      if (this.mons.length) h += '<div style="margin-top:4px">' + this.mons.map(m => esc(monTxt(m, nameFn))).join(' · ') + '</div>';
      else if (this.bad) h += '<div>Kein gültiges Team an dieser Adresse (' + Math.round((Date.now() - this.bad) / 1000) + ' s) …</div>';
      if (this.applied) h += '<div style="opacity:.6;margin-top:4px">Zuletzt abgeglichen vor ' + Math.round((Date.now() - this.applied) / 1000) + ' s</div>';
      h += this.bdHtml();
    }
    if (this.msg) h += '<div style="margin-top:4px">' + esc(this.msg) + '</div>';
    return h + '<div style="margin-top:6px"><button type="button" class="small-btn" style="width:auto" data-emu="stop">Trennen</button> <button type="button" class="small-btn" style="width:auto" data-emu="rescan">Team neu suchen</button></div>';
  };
  Engine.prototype.click = function(el){ // true, wenn der Klick zu den Status-Schaltflächen gehörte
    const pk = el.closest && el.closest('[data-emupick]'); if (pk){ if (this.cands && this.cands[+pk.dataset.emupick]) this.lock(this.cands[+pk.dataset.emupick]); return true; }
    const b = el.closest && el.closest('[data-emu]'); if (!b) return false;
    if (b.dataset.emu === 'stop'){ this.stop(''); return true; }
    if (b.dataset.emu === 'rescan'){ if (this.on){ this.prev = this.mons.map(m => m.pid); this.relock(); } return true; }
    return false;
  };
  // Datei-/Ordner-Merkzettel (IndexedDB) für „letzten Ordner fortsetzen“
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('emusync', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function hPut(k, v){ try { const d = await idb(); await new Promise((res, rej) => { const t = d.transaction('h', 'readwrite'); t.objectStore('h').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e){} }
  async function hGet(k){ try { const d = await idb(); return await new Promise((res, rej) => { const q = d.transaction('h').objectStore('h').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch (e){ return null; } }

  const api = { STRIDE, KNOWN3, g3nat, dec3, dec45, dec67, KNOWN6, n3ds, script, dec, readTeam, readBoxes, lvlOf, expAt, scan, parseTeamFile, parseDumpFile, parseExtraFile, specSig, lua, Engine, hex, esc, hPut, hGet };
  root.EMU = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
