/* Triplem VIP · Triplem's Jarvis, voice (2026-12-25)
 *
 * Hearing: the browser's own recognition (free), or OpenAI / Google Gemini with the key of the person.
 * Speaking: the voices of the device (free), or natural voices from OpenAI / Google Gemini.
 * - The microphone opens only after a click, is always shown on the screen, and nothing is recorded or
 *   stored. With OpenAI or Gemini only the piece of sound that contains speech is sent, through the own
 *   cloud service, which passes it on and does not keep it.
 * - The end of a sentence is found on the device, so silence costs nothing. The measure is the loudness of
 *   the person at this microphone (learned from recognised sentences and from the test in the settings):
 *   other people in the room are quieter, do not start a recording and do not keep one open.
 * - Normally the microphone closes after each question. "Keep listening" makes it a conversation; that
 *   ends by itself after two minutes without a word.
 * - Few requests: after a short beginning, the rest of an answer is spoken in long pieces, because the
 *   providers count requests (free Gemini keys have only a few per day).
 * - When the natural voice is refused, the reason is shown and a voice that is installed on this device
 *   goes on. Hearing never moves to another service by itself; the page offers it as a button.
 * - Talking over the assistant pauses its voice at once; when real words follow, the old answer ends.
 */
(function (global) {
  "use strict";
  const C = global.TriplemJarvisCore, B = global.TriplemJarvisBrain, N = global.TriplemJarvisCloud;
  const V = { mode: "off", status: "off", muted: false, lang: "en", level: 0, wake: false, error: "", note: "", offer: "", hint: "", once: true, reply: false, spoken: "" };
  let paused = { until: 0, by: "" }, reasonNow = "";                                                                      // why the natural voice rests: stays visible while the device voice speaks
  const change = (status, error) => { if (status) V.status = status; if (V.note && paused.by !== C.prefs().tts) V.note = ""; if (!V.note) reasonNow = ""; V.error = error || reasonNow; if (status !== "error" && status) V.offer = ""; C.emit("voice", V); };
  let mic = null, micCtx = null, node = null, rec = null, sleepTimer = 0, speechEnd = 0, session = 0, fails = 0, turned = false;

  // ---- which service --------------------------------------------------------------------------------------------
  const SR = () => global.SpeechRecognition || global.webkitSpeechRecognition;
  const usable = p => C.aiProviders().includes(p), allowed = () => C.can("voice") && C.cfg().voice_enabled !== false;
  /** The chosen service, if it can work now; "" when the person still has to choose. */
  const hearing = () => { const p = C.prefs().stt; return !allowed() ? "" : p === "openai" || p === "gemini" ? usable(p) ? p : "" : p === "browser" && SR() ? "browser" : ""; };
  const chosen = () => { const p = C.prefs().tts; return !allowed() ? "" : p === "openai" || p === "gemini" ? usable(p) ? p : "" : p === "browser" && global.speechSynthesis ? "browser" : ""; };
  /** After a refusal the natural voice rests; until then a voice installed on this device speaks (no text leaves the device for it). */
  const resting = () => paused.by === C.prefs().tts && paused.until > Date.now(), REST = { busy: 60e3, network: 60e3, failed: 300e3 };
  const localVoice = l => (global.speechSynthesis?.getVoices?.() || []).some(v => v.localService && v.lang.toLowerCase().startsWith(l));
  const voiceBy = (lang = "en") => { const p = chosen(); return p && p !== "browser" && resting() && localVoice(lang) ? "browser" : p; };
  /** A sensible first choice: natural voices when a key exists, otherwise the free ones of the browser. */
  const suggest = () => { const p = usable("openai") ? "openai" : usable("gemini") ? "gemini" : ""; return { stt: p || (SR() ? "browser" : ""), tts: p || (global.speechSynthesis ? "browser" : "") }; };

  // ---- speaking -----------------------------------------------------------------------------------------------------
  let outCtx = null, gain = null, analyser = null, queue = [], playing = new Set(), at = 0, run = 0, busy = false, held = false, done = new Set(), loading = null, wordMark = 0;
  function output() {
    if (!outCtx) { outCtx = new (global.AudioContext || global.webkitAudioContext)(); gain = outCtx.createGain(); analyser = outCtx.createAnalyser(); analyser.fftSize = 512; gain.connect(analyser); analyser.connect(outCtx.destination); }
    gain.gain.value = Number(C.prefs().volume || 1); if (outCtx.state === "suspended" && !held) outCtx.resume(); return outCtx;
  }
  const speaking = () => busy || playing.size > 0 || queue.length > 0;
  let probe = null;                                                                    // the test in the settings waits for the real outcome
  const settle = (e, r) => { const x = probe; probe = null; if (x) e ? x.no(e) : x.ok(r); };
  const wants = () => V.mode === "talk" || V.reply || C.prefs().autoplay === "true";
  function silence() { run++; settle(new DOMException("Stopped", "AbortError")); loading?.abort(); loading = null; queue = []; busy = false; held = false; done = new Set(); wordMark = 0; for (const s of playing) { try { s.onended = null; s.stop(); } catch (_) {} } playing.clear(); at = 0; try { global.speechSynthesis?.cancel(); } catch (_) {} if (outCtx?.state === "suspended") outCtx.resume(); V.spoken = ""; if (V.status === "speaking") change(V.mode === "talk" ? V.muted ? "muted" : "listening" : "off"); }
  function say(text, lang, { force = false, key = "" } = {}) {
    if (!force && !wants() || !voiceBy()) return; const { sentences } = B.sentences(String(text || ""), true, true);
    if (sentences[0]?.length > 75 && !speaking() && chosen() !== "gemini") { const m = /^(.{25,90}?[,،;:])\s+(.{12,})$/.exec(sentences[0]); if (m) sentences.splice(0, 1, m[1], m[2]); }      // the voice begins earlier
    for (const s of sentences) { const spoken = B.speakable(s, lang), id = key + "|" + spoken; if (!spoken || !/[\p{L}\p{N}]/u.test(spoken) || done.has(id)) continue; done.add(id); queue.push({ text: spoken, lang }); }
    pump();
  }
  function began(item) { if (V.status !== "speaking") { change("speaking"); if (speechEnd) { V.voiceMs = performance.now() - speechEnd; C.report("voice", { reply_ms: Math.round(V.voiceMs), lang: item.lang, voice: voiceBy() }); speechEnd = 0; } } }
  async function pump() {
    if (busy) return; busy = true; const mine = run;
    try {
      while (queue.length && mine === run) {
        const item = queue.shift(); while (queue.length && queue[0].lang === item.lang && item.text.length + queue[0].text.length < (playing.size ? 900 : 160)) item.text += " " + queue.shift().text;      // a short beginning, then long pieces
        V.spoken = item.text; if (voiceBy(item.lang) === "browser") { await deviceSay(item, mine); continue; } let sound = false;
        try { loading = new AbortController(); const r = await N.voice({ action: "tts", text: item.text, lang: item.lang }, { signal: loading.signal }), ctx = output(), reader = r.body.getReader(); let rest = new Uint8Array(0);
        for (;;) {
          const { done: end, value } = await reader.read(); if (mine !== run) return reader.cancel().catch(() => {}); if (value) { const x = new Uint8Array(rest.length + value.length); x.set(rest); x.set(value, rest.length); rest = x; }
          const n = end ? rest.length >> 1 : rest.length >= 4800 ? rest.length >> 1 : 0;
          if (n) { const pcm = new DataView(rest.buffer, 0, n * 2), buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = pcm.getInt16(i * 2, true) / 32768; rest = rest.slice(n * 2);
            const src = ctx.createBufferSource(), start = Math.max(ctx.currentTime + 0.04, at); src.buffer = buf; src.connect(gain); src.start(start); at = start + buf.duration; playing.add(src); began(item); if (!sound) { sound = true; paused = { until: 0, by: "" }; V.note = ""; settle(null, { by: chosen(), model: r.headers.get("X-Model") || "" }); } src.onended = () => { playing.delete(src); if (mine === run && !playing.size && !queue.length && !busy) finished(); }; }
          if (end) break;
        }
        } catch (e) {
          if (mine !== run || e.name === "AbortError") throw e; console.warn("Triplem's Jarvis voice", e); if (probe) { settle(e); queue = []; return; }
          paused = { until: Date.now() + (REST[e.code] || 1800e3), by: C.prefs().tts }; const go = voiceBy(item.lang) === "browser"; V.note = go ? "A voice of this device speaks instead." : "The answer stays on the screen as text."; change(null, C.errorText(e)); reasonNow = V.error; if (!go) { queue = []; return; } if (!sound) queue.unshift(item); continue;
        }
        at += 0.12; while (mine === run && outCtx && at - outCtx.currentTime > 5 && !held) await new Promise(ok => setTimeout(ok, 200));          // only a few seconds ahead
      }
    } catch (e) { if (mine === run && e.name !== "AbortError") { console.warn("Triplem's Jarvis voice", e); queue = []; change(null, C.errorText(e)); } }
    finally { if (mine === run) { busy = false; if (!playing.size && !queue.length) finished(); } }
  }
  function finished() { V.spoken = ""; if (C.S.state === "idle") V.reply = false; if (V.status === "speaking") change(V.mode === "talk" ? V.muted ? "muted" : "listening" : "off"); armSleep(); }
  const deviceVoices = l => (global.speechSynthesis?.getVoices?.() || []).filter(v => v.lang.toLowerCase().startsWith(l));
  function deviceSay(item, mine) {
    return new Promise(ok => {
      const u = new SpeechSynthesisUtterance(item.text), want = C.prefs()[`voice_${item.lang}`], list = deviceVoices(item.lang).filter(x => chosen() === "browser" || x.localService), v = list.find(x => x.name === want && (chosen() === "browser" || x.localService)) || list.sort((a, b) => /natural|premium|enhanced|neural/i.test(b.name) - /natural|premium|enhanced|neural/i.test(a.name) || b.localService - a.localService)[0]; if (v) u.voice = v; u.lang = v?.lang || { en: "en-GB", ur: "ur-PK", ar: "ar-AE" }[item.lang]; u.rate = Number(C.prefs().speed || 1); u.volume = Number(C.prefs().volume || 1);
      const end = () => { clearInterval(t); wordMark = 0; ok(); }, t = setInterval(() => { if (mine !== run) end(); }, 120); u.onstart = () => { wordMark = performance.now(); began(item); }; u.onend = u.onerror = end; u.onboundary = () => { wordMark = performance.now(); }; global.speechSynthesis.speak(u); setTimeout(() => { if (!wordMark && mine === run && !global.speechSynthesis.speaking) end(); }, 4000);
    });
  }
  /** Loudness of the voice that is playing (0 to 1), for the picture. Device voices give no sound data, so their word marks are used. */
  function outLevel() { if (wordMark) return 0.12 + 0.1 * Math.exp(-(performance.now() - wordMark) / 180); if (!analyser || !playing.size || held) return 0; const d = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(d); let s = 0; for (const x of d) s += ((x - 128) / 128) ** 2; return Math.sqrt(s / d.length); }

  // ---- hearing ----------------------------------------------------------------------------------------------------------
  const FIX = [[/\bdu?rh?a?ms?\b|\bdirams?\b|\bder?hams?\b/gi, "dirhams"], [/\b(travis|jarvi|charvis|jervis|jarvice|javis|javas|jarves|jervas|jarvas)\b/gi, "Jarvis"], [/\btriple ?(m|em|and|am)'?s? jarvis\b/gi, "Triplem's Jarvis"], [/\bover[ -]?do(?=\s+(instal|pay|loan|invoice|bill))/gi, "overdue"], [/\binstal+ments?\b/gi, m => /s$/i.test(m) ? "installments" : "installment"], [/ترحن|ترهم|درهن/g, "درهم"], [/\b(\d+)\s*(?:point|\.)\s*(\d+)\b/gi, "$1.$2"]];
  const tidy = s => FIX.reduce((t, [re, to]) => t.replace(re, to), String(s || "").trim());
  const NOISE = /^(\W*|you|thank you( very much)?|thanks for watching[!.]?|bye|\[.*\]|\(.*\)|\.+|موسيقى|شكرا للمشاهدة)[.!]?$/i;     // what recognition makes out of sounds without words
  function echo(text) { if (!V.spoken) return false; const a = new Set(B.norm(V.spoken).split(" ")), w = B.norm(text).split(" "); return w.length > 2 && w.filter(x => a.has(x)).length / w.length > 0.8; }
  const waiting = () => C.S.approvals?.length || C.S.pending;
  function heard(text, info = {}) {
    text = tidy(text); V.recognizeMs = info.ms;
    if (!text || NOISE.test(text) && !(waiting() && B.yesNo(text)) || echo(text)) { if (held) { held = false; outCtx?.resume(); } change(speaking() ? "speaking" : "listening"); if (!speaking()) { if (V.mode === "talk" && ++det.blank >= 3) { stop(); change("off", "No words were understood. Please say it again."); } else hint("No words were understood. Please say it again."); } return false; }
    if (V.wake && V.status === "standby") { const m = /\bjarvis\b[,.!? ]*(.*)$/i.exec(text) || /(?:جارفس|جاروس|جاروِس)[،,.!؟ ]*(.*)$/.exec(text); if (!m) return; C.emit("wake"); chime(); change("listening"); armSleep(9000); if (!m[1].trim()) return; text = m[1]; }
    if (held || speaking()) { silence(); C.stop({ keepPending: true }); }
    speechEnd = info.at || performance.now(); clearTimeout(sleepTimer);
    if (/^(stop listening|go to sleep|goodbye|that'?s all|sleep)[.!]?$/i.test(text)) { V.wake ? sleep() : stop(); return; }
    if (/^(wait|stop|hold on|quiet|ruko|bas|رکو|بس|توقف)[,.! ]*(stop|wait|please)?[.!]?$/i.test(text)) { interrupt(); return; }
    if (V.once && V.mode === "talk") { session++; release(); V.mode = "off"; V.reply = true; change("off"); }      // one question per press: the microphone closes before the answer
    C.emit("transcript", text); C.ask(text.replace(/^(wait|stop|hold on)[,.! ]+(?=\w+ \w+)/i, ""), { voice: true, voiceMs: info.ms || 0 }); return true;
  }
  let hintTimer = 0; function hint(t, ms = 5000) { V.hint = t; clearTimeout(hintTimer); hintTimer = setTimeout(() => { V.hint = ""; C.emit("voice", V); }, ms); C.emit("voice", V); }
  function chime() { try { const c = output(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.06, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.22); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.25); } catch (_) {} }
  function armSleep(ms = 14000) { clearTimeout(sleepTimer); if (V.wake && V.mode === "talk" && !waiting()) sleepTimer = setTimeout(() => { if (["listening", "speaking"].includes(V.status) && !speaking() && C.S.state === "idle") sleep(); }, ms); }
  function sleep() { change("standby"); }

  // Speech detector: 40 ms pieces of 16 kHz sound. All levels are relative to the room and to the voice of the person.
  const LEVELS = "jarvis-voice-level", TALK = "jarvis-talk", keep = { get: k => { try { return localStorage.getItem(k) || ""; } catch (_) { return ""; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
  const learned = () => { try { const v = JSON.parse(keep.get(LEVELS) || "{}"); return v && typeof v === "object" ? v : {}; } catch (_) { return {}; } }, micId = () => C.prefs().mic || "standard";
  let near = 0;                                                                        // how loud the person is at this microphone; 0 = not known yet
  /** Learns from sentences that were understood; "sure" = the person was asked to speak (test in the settings). */
  function learn(level, sure) { if (!(level > 0.004)) return; near = !near || sure ? level : near + (level - near) * (level > near ? 0.5 : 0.1); const l = learned(); l[micId()] = +near.toFixed(4); keep.set(LEVELS, JSON.stringify(Object.fromEntries(Object.entries(l).slice(-8)))); }
  /** Pressed Talk, only quieter sound came: perhaps the person sits further away now. The next time a little less is enough. */
  const learnLess = () => { const l = learned(); l[micId()] = +(near * 0.75).toFixed(4); keep.set(LEVELS, JSON.stringify(l)); };
  const det = { noise: 0.004, on: 0, off: 0, talk: false, parts: [], levels: [], pre: [], preLevels: [], frames: 0, peak: 0, far: 0, idle: 0, env: 0, zero: 0, seen: false, blank: 0 };
  function resetDetector() { Object.assign(det, { on: 0, off: 0, talk: false, parts: [], levels: [], pre: [], preLevels: [], frames: 0, peak: 0, far: 0, idle: 0, env: 0, zero: 0 }); }
  /** Level from which a sound counts as the person: more is needed while an answer is prepared or spoken. */
  function gate() { const working = !["idle", "approval"].includes(C.S.state), room = Math.max(0.004, det.noise * 3), part = speaking() ? 0.5 : working ? 0.65 : 0.33; return near ? Math.max(Math.min(room, near * 0.55), near * part) : room * (speaking() || working ? 1.7 : 1); }
  const loudness = l => { const x = [...l].sort((a, b) => a - b); return x[Math.floor(x.length * 0.8)] || 0; };
  function frame(pcm, level) {
    V.level = V.muted ? 0 : level; if (V.muted || V.once && V.status === "recognising") return; const limit = gate();
    if (!det.talk) {
      det.noise += level < det.noise ? (level - det.noise) * 0.1 : (Math.min(level, 0.05) - det.noise) * 0.006; det.pre.push(pcm); if (det.pre.length > 10) det.pre.shift();
      det.env = Math.max(level, det.env * 0.85); const loud = det.env > limit; det.preLevels.push(level); if (det.preLevels.length > 10) det.preLevels.shift(); det.on = loud ? det.on + 1 : Math.max(0, det.on - 1);
      if (det.on >= 5) { Object.assign(det, { talk: true, off: 0, frames: det.on, parts: det.pre.splice(0), levels: det.preLevels.splice(0), peak: level, far: 0 }); clearTimeout(sleepTimer); if (speaking()) { held = true; outCtx?.suspend(); try { global.speechSynthesis?.pause(); } catch (_) {} } change("hearing"); return; }
      if (V.status !== "listening" || C.S.state !== "idle") return;
      det.zero = level === 0 ? det.zero + 1 : 0; if (det.zero === 200) hint("The microphone gives no sound. Choose another microphone in Settings, Voice.", 15000);
      if (level > Math.max(0.006, near * 0.08)) { if (++det.far >= 10) det.seen = true; if (det.far >= 40) { det.far = 0; hint("Quieter voices in the background are ignored."); } } else det.far = Math.max(0, det.far - 0.25);
      if (++det.idle >= (V.once ? 300 : 3000)) { const once = V.once, far = near && det.seen; if (once && far) learnLess(); stop(); change("off", once && far ? "Only quieter voices were heard. Press Talk again and speak closer to the microphone." : once ? "Nothing was heard. Check the microphone and speak louder." : "Voice was ended because nothing was said for two minutes."); } return;
    }
    // The sentence is over when the sound falls clearly below the loudness of this sentence, not only when the room is silent.
    det.parts.push(pcm); det.levels.push(level); det.peak = Math.max(level, det.peak * 0.997); if (level > Math.max(limit * 0.7, det.peak * 0.35)) { det.frames++; det.off = Math.max(0, det.off - 3); } else det.off++;      // single loud moments of others do not keep it open
    if (det.off >= (det.frames < 15 ? 18 : 25) || det.parts.length > 500) complete();
    else if (near && det.parts.length % 75 === 0 && loudness(det.levels) < near * 0.42) complete();      // only others so far: do not wait for them to finish
  }
  /** What comes before the person (others, noise) and the silence at the end are cut off; a recording clearly quieter than the person is dropped here. */
  function complete(now) { const from = Math.max(0, det.levels.findIndex(x => x > det.peak * 0.45) - 8), parts = det.parts.slice(from, det.parts.length - Math.max(0, det.off - 14)), n = det.frames, loud = loudness(det.levels.filter(x => x > det.peak * 0.3)); const idle = det.idle + det.parts.length; resetDetector(); if (!now && n < 6) { det.idle = idle; release_(); return; } if (!now && near && loud < near * 0.42) { det.seen = true; det.idle = idle; release_(); if (!speaking()) hint("Quieter voices in the background are ignored."); return; } recognise(parts, loud); }
  /** The person ends the sentence with the button instead of a pause. */
  function send() { if (rec) { try { rec.stop(); } catch (_) {} } else if (det.talk) complete(true); }
  const release_ = () => { if (held) { held = false; outCtx?.resume(); try { global.speechSynthesis?.resume(); } catch (_) {} } change(speaking() ? "speaking" : "listening"); };
  /** A recording in one file. Quiet microphones are amplified here, after the decision who is speaking. */
  function wav(parts) { let top = 0; for (const p of parts) for (const x of new Int16Array(p)) { const a = Math.abs(x); if (a > top) top = a; } const by = top > 0 ? Math.min(12, 23000 / top) : 1; if (by > 1.2) parts = parts.map(p => Int16Array.from(new Int16Array(p), x => Math.round(x * by)).buffer); const n = parts.reduce((a, p) => a + p.byteLength, 0), b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n, true); let o = 44; for (const p of parts) { new Uint8Array(b, o).set(new Uint8Array(p)); o += p.byteLength; } return b; }
  const write = async parts => (await N.voice(wav(parts), { query: `?action=stt&lang=${encodeURIComponent(C.prefs().language || "auto")}`, type: "audio/wav" })).json();
  async function recognise(parts, loud = 0) {
    const mine = session, t0 = performance.now(); V.endAt = t0; change("recognising");
    try { const r = await write(parts); if (mine !== session) return; fails = 0; if (heard(r.text, { ms: Math.round(performance.now() - t0), at: t0 })) { learn(loud); det.blank = 0; } }
    catch (e) {
      if (mine !== session) return; if (held) { held = false; outCtx?.resume(); } fails++;
      // A refusal that will not change by itself ends the conversation, instead of sending every sentence again.
      if (["bad_key", "no_credit", "quota", "region", "setup", "denied"].includes(e.code) || fails >= (e.code === "busy" ? 3 : 2)) { stop(); V.offer = SR() ? "browser" : ""; return change("error", C.errorText(e)); } change("listening", C.errorText(e));
    }
  }
  /** No automatic gain: it would make people far away as loud as the person in front of the microphone. */
  const openMic = () => { const id = C.prefs().mic || ""; return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, voiceIsolation: true, channelCount: 1, ...(id ? { deviceId: { ideal: id } } : {}) } }); };
  const micError = e => ({ NotAllowedError: "The microphone is blocked for this website. Allow it in the address bar, then try again.", NotFoundError: "No microphone was found on this device.", NotReadableError: "Another program is using the microphone." }[e?.name] || C.errorText(e));

  /** Starts a voice conversation. Must be called from a click. */
  async function start({ lang, wake = false } = {}) {
    if (V.mode === "talk") return; if (!allowed()) return change("error", "Voice is not allowed for your account."); const by = hearing(); if (!by) return change("error", "Choose a speech service in Settings, Voice.");
    const mine = ++session; fails = 0; V.note = ""; V.lang = lang || C.langFor("en"); V.muted = false; V.mode = "talk"; V.wake = !!(wake && by === "browser" && C.cfg().wake_word_allowed !== false); V.once = !V.wake && keep.get(TALK) !== "on"; V.reply = false; V.hint = ""; if (speaking()) silence(); near = Number(learned()[micId()]) || 0; Object.assign(det, { noise: 0.004, seen: false, blank: 0 }); change("starting"); try { output(); } catch (_) {}
    if (by === "browser") return browserListen(mine);
    try {
      mic = await openMic(); if (mine !== session) return release();
      mic.getAudioTracks()[0].onended = () => { if (V.mode === "talk") { stop(); change("error", "The microphone was disconnected."); } };
      micCtx = new (global.AudioContext || global.webkitAudioContext)(); if (micCtx.state === "suspended") await micCtx.resume().catch(() => {}); await micCtx.audioWorklet.addModule(new URL("Assets/app/jarvis/mic-worklet.js?v=" + global.TriplemJarvis.version, document.baseURI).href); if (mine !== session) return release();
      resetDetector(); node = new AudioWorkletNode(micCtx, "jarvis-mic"); node.port.onmessage = m => frame(m.data.pcm, m.data.level); micCtx.createMediaStreamSource(mic).connect(node); change("listening");
    } catch (e) { if (mine !== session) return; release(); V.mode = "off"; change("error", micError(e)); }
  }
  function release() { try { node?.disconnect(); } catch (_) {} node = null; try { micCtx?.close(); } catch (_) {} micCtx = null; mic?.getTracks().forEach(t => { t.onended = null; t.stop(); }); mic = null; if (rec) { rec.onend = null; try { rec.abort(); } catch (_) {} rec = null; } V.level = 0; resetDetector(); }
  function stop() { session++; clearTimeout(sleepTimer); V.mode = "off"; V.wake = false; V.reply = false; V.hint = ""; release(); silence(); speechEnd = 0; change("off"); }
  function mute(v = !V.muted) { V.muted = v; mic?.getAudioTracks().forEach(t => { t.enabled = !v; }); resetDetector(); if (rec) { if (v) rec.abort(); else try { rec.start(); } catch (_) {} } change(v ? "muted" : V.wake ? "standby" : "listening"); }
  function setLang(l) { V.lang = l; if (rec) { rec.lang = LOCALE[l]; turned = true; rec.abort(); } change(); }
  function interrupt() { silence(); C.stop({ keepPending: true }); if (V.mode === "talk") change(V.muted ? "muted" : "listening"); }

  const LOCALE = { en: "en-US", ur: "ur-PK", ar: "ar-AE" };
  function browserListen(mine) {
    rec = new (SR())(); rec.lang = LOCALE[V.lang]; rec.continuous = false; rec.interimResults = true;
    rec.onstart = () => change(V.wake && V.status !== "listening" ? "standby" : "listening"); rec.onspeechstart = () => { if (speaking()) { silence(); C.stop({ keepPending: true }); } if (V.status !== "standby") change("hearing"); V.level = 0.12; }; rec.onspeechend = () => { V.level = 0; };
    rec.onresult = e => { const r = e.results[e.results.length - 1]; V.level = 0.14; if (r.isFinal) { V.level = 0; V.endAt = performance.now(); heard(r[0].transcript, { ms: 0, at: V.endAt }); } else if (V.status !== "standby") C.emit("transcript", r[0].transcript); };
    rec.onerror = e => { if (["not-allowed", "service-not-allowed"].includes(e.error)) { stop(); change("error", "The microphone is blocked for this website. Allow it in the address bar, then try again."); } else if (e.error === "network") { stop(); change("error", "The browser's speech service is not reachable. Choose Gemini or OpenAI in Settings, Voice."); } };
    // The browser stops after every sentence; it listens again when the assistant has finished speaking (no echo cancellation here).
    rec.onend = () => { V.level = 0; if (V.muted) return; if (V.once && !turned && mine === session) { stop(); return change("off", "Nothing was heard. Check the microphone and speak louder."); } turned = false; const again = () => { if (mine !== session || V.mode !== "talk" || V.muted) return; if (speaking() || !["idle", "approval"].includes(C.S.state)) return setTimeout(again, 250); try { rec.start(); } catch (_) {} }; again(); };
    rec.start();
  }

  // ---- tests in the settings: they use the chosen services for real and give back what came out ------------------------
  async function testVoice(text, lang) { stop(); paused = { until: 0, by: "" }; V.note = ""; if (chosen() === "browser") { say(text, lang, { force: true }); return { by: "browser", model: "" }; } const p = new Promise((ok, no) => { probe = { ok, no }; }); say(text, lang, { force: true }); return p; }
  /** Listens once, for at most eight seconds. "on" is told when the microphone is open and when the sound is being written down. */
  async function testHearing(on) {
    stop(); const by = hearing(); if (!by) throw new Error("Choose a speech service in Settings, Voice.");
    if (by === "browser") return new Promise((ok, no) => { const r = new (SR())(); let t = ""; r.lang = LOCALE[C.prefs().language] || LOCALE.en; r.onstart = () => on("open"); r.onresult = e => { t = e.results[0][0].transcript; }; r.onerror = e => no(new Error(e.error === "network" ? "The browser's speech service is not reachable. Choose Gemini or OpenAI in Settings, Voice." : e.error === "no-speech" ? "Nothing was heard. Check the microphone and speak louder." : micError({ name: "NotAllowedError" }))); r.onend = () => t ? ok({ text: t, by, model: "" }) : no(new Error("Nothing was heard. Check the microphone and speak louder.")); r.start(); });
    let m, c; try {
      try { m = await openMic(); } catch (e) { throw new Error(micError(e)); }
      c = new (global.AudioContext || global.webkitAudioContext)(); await c.audioWorklet.addModule(new URL("Assets/app/jarvis/mic-worklet.js?v=" + global.TriplemJarvis.version, document.baseURI).href); if (c.state === "suspended") await c.resume().catch(() => {}); const n = new AudioWorkletNode(c, "jarvis-mic"), parts = [], levels = []; let loud = 0, quiet = 0, top = 0, floor = 1; on("open");
      await new Promise(ok => { const t = setTimeout(ok, 8000); n.port.onmessage = x => { const v = x.data.level; parts.push(x.data.pcm); levels.push(v); if (levels.length > 5) floor = Math.min(floor, Math.max(v, 0.0005)); top = Math.max(v, top * 0.997); if (v > Math.max(0.004, floor * 3, top * 0.3)) { loud++; quiet = 0; } else quiet++; if (loud > 8 && quiet > 25) { clearTimeout(t); ok(); } }; c.createMediaStreamSource(m).connect(n); });
      n.disconnect(); if (loud < 4) throw new Error("Nothing was heard. Check the microphone and speak louder."); m.getTracks().forEach(t => t.stop()); on("writing"); const r = await write(parts); if (!r.text) throw new Error("Nothing was heard. Check the microphone and speak louder."); near = Number(learned()[micId()]) || 0; learn(loudness(levels.filter(x => x > top * 0.3)), true); return { text: tidy(r.text), by, model: r.model || "" };
    } finally { m?.getTracks().forEach(t => t.stop()); try { c?.close(); } catch (_) {} }
  }

  C.on("speak", e => { if (e.text) say(e.text, e.lang, { key: e.turn }); });
  C.on("silence", silence);
  C.on("done", () => { if (!speaking()) { V.reply = false; armSleep(); } });
  C.on("reset", () => { if (!C.S.status) stop(); });
  global.addEventListener("pagehide", stop);

  global.TriplemJarvisVoice = { V, start, stop, mute, setLang, interrupt, silence, send, once: v => { if (v === undefined) return keep.get(TALK) !== "on"; keep.set(TALK, v ? "" : "on"); if (V.mode === "talk" && !V.wake) V.once = v; C.emit("voice", V); return v; }, use: async s => { V.offer = ""; await C.savePrefs({ stt: s }); }, say: (t, l) => { silence(); say(t, l, { force: true }); }, testVoice, testHearing, speaking, outLevel, hearing, voiceBy, suggest, usable, deviceVoices, browser: () => ({ stt: !!SR(), tts: !!global.speechSynthesis }), devices: async () => (await navigator.mediaDevices?.enumerateDevices?.() || []).filter(d => d.kind === "audioinput"), tidy, _heard: heard, _frame: frame, _wav: wav, _det: det };
})(window);
