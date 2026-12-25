/* Triplem VIP · Triplem's Jarvis, voice (2026-12-25)
 *
 * Hearing: the browser's own recognition (free), or OpenAI / Google Gemini with the key of the person.
 * Speaking: the voices of the device (free), or natural voices from OpenAI / Google Gemini.
 * - The microphone opens only after a click, is always shown on the screen, and nothing is recorded or
 *   stored. With OpenAI or Gemini only the piece of sound that contains speech is sent, through the own
 *   cloud service, which passes it on and does not keep it.
 * - The end of a sentence is found on the device (level against background noise), so silence costs nothing.
 * - Talking over the assistant pauses its voice at once; when real words follow, the old answer ends.
 */
(function (global) {
  "use strict";
  const C = global.TriplemJarvisCore, B = global.TriplemJarvisBrain, N = global.TriplemJarvisCloud;
  const V = { mode: "off", status: "off", muted: false, lang: "en", level: 0, wake: false, error: "", spoken: "" };
  const change = (status, error) => { if (status) V.status = status; V.error = error || ""; C.emit("voice", V); };
  let mic = null, micCtx = null, node = null, rec = null, sleepTimer = 0, speechEnd = 0, session = 0;

  // ---- which service --------------------------------------------------------------------------------------------
  const SR = () => global.SpeechRecognition || global.webkitSpeechRecognition;
  const usable = p => C.aiProviders().includes(p), allowed = () => C.can("voice") && C.cfg().voice_enabled !== false;
  /** The chosen service, if it can work now; "" when the person still has to choose. */
  const hearing = () => { const p = C.prefs().stt; return !allowed() ? "" : p === "openai" || p === "gemini" ? usable(p) ? p : "" : p === "browser" && SR() ? "browser" : ""; };
  const voiceBy = () => { const p = C.prefs().tts; return !allowed() ? "" : p === "openai" || p === "gemini" ? usable(p) ? p : "" : p === "browser" && global.speechSynthesis ? "browser" : ""; };
  /** A sensible first choice: natural voices when a key exists, otherwise the free ones of the browser. */
  const suggest = () => { const p = usable("openai") ? "openai" : usable("gemini") ? "gemini" : ""; return { stt: p || (SR() ? "browser" : ""), tts: p || (global.speechSynthesis ? "browser" : "") }; };

  // ---- speaking -----------------------------------------------------------------------------------------------------
  let outCtx = null, gain = null, analyser = null, queue = [], playing = new Set(), at = 0, run = 0, busy = false, held = false, done = new Set(), loading = null, wordMark = 0;
  function output() {
    if (!outCtx) { outCtx = new (global.AudioContext || global.webkitAudioContext)(); gain = outCtx.createGain(); analyser = outCtx.createAnalyser(); analyser.fftSize = 512; gain.connect(analyser); analyser.connect(outCtx.destination); }
    gain.gain.value = Number(C.prefs().volume || 1); if (outCtx.state === "suspended" && !held) outCtx.resume(); return outCtx;
  }
  const speaking = () => busy || playing.size > 0 || queue.length > 0;
  const wants = () => V.mode === "talk" || C.prefs().autoplay === "true";
  function silence() { run++; loading?.abort(); loading = null; queue = []; busy = false; held = false; done = new Set(); wordMark = 0; for (const s of playing) { try { s.onended = null; s.stop(); } catch (_) {} } playing.clear(); at = 0; try { global.speechSynthesis?.cancel(); } catch (_) {} if (outCtx?.state === "suspended") outCtx.resume(); V.spoken = ""; if (V.status === "speaking") change(V.mode === "talk" ? V.muted ? "muted" : "listening" : "off"); }
  function say(text, lang, { force = false, key = "" } = {}) {
    if (!force && !wants() || !voiceBy()) return; const { sentences } = B.sentences(String(text || ""), true, true);
    if (sentences[0]?.length > 75 && !speaking()) { const m = /^(.{25,90}?[,،;:])\s+(.{12,})$/.exec(sentences[0]); if (m) sentences.splice(0, 1, m[1], m[2]); }      // the voice begins earlier
    for (const s of sentences) { const spoken = B.speakable(s, lang), id = key + "|" + spoken; if (!spoken || !/[\p{L}\p{N}]/u.test(spoken) || done.has(id)) continue; done.add(id); queue.push({ text: spoken, lang }); }
    pump();
  }
  function began(item) { if (V.status !== "speaking") { change("speaking"); if (speechEnd) { V.voiceMs = performance.now() - speechEnd; C.report("voice", { reply_ms: Math.round(V.voiceMs), lang: item.lang, voice: voiceBy() }); speechEnd = 0; } } }
  async function pump() {
    if (busy) return; busy = true; const mine = run;
    try {
      while (queue.length && mine === run) {
        const item = queue.shift(); while (queue.length && queue[0].lang === item.lang && item.text.length + queue[0].text.length < 240 && playing.size) item.text += " " + queue.shift().text;      // fewer requests while something is still playing
        V.spoken = item.text; if (voiceBy() === "browser") { await deviceSay(item, mine); continue; }
        loading = new AbortController(); const r = await N.post({ action: "tts", text: item.text, lang: item.lang }, { signal: loading.signal }), ctx = output(), reader = r.body.getReader(); let rest = new Uint8Array(0);
        for (;;) {
          const { done: end, value } = await reader.read(); if (mine !== run) return reader.cancel().catch(() => {}); if (value) { const x = new Uint8Array(rest.length + value.length); x.set(rest); x.set(value, rest.length); rest = x; }
          const n = end ? rest.length >> 1 : rest.length >= 4800 ? rest.length >> 1 : 0;
          if (n) { const pcm = new DataView(rest.buffer, 0, n * 2), buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = pcm.getInt16(i * 2, true) / 32768; rest = rest.slice(n * 2);
            const src = ctx.createBufferSource(), start = Math.max(ctx.currentTime + 0.04, at); src.buffer = buf; src.connect(gain); src.start(start); at = start + buf.duration; playing.add(src); began(item); src.onended = () => { playing.delete(src); if (mine === run && !playing.size && !queue.length && !busy) finished(); }; }
          if (end) break;
        }
        at += 0.12; while (mine === run && at - ctx.currentTime > 5 && !held) await new Promise(ok => setTimeout(ok, 200));          // only a few seconds ahead
      }
    } catch (e) { if (mine === run && e.name !== "AbortError") { console.warn("Triplem's Jarvis voice", e); queue = []; change(null, C.errorText(e)); } }
    finally { if (mine === run) { busy = false; if (!playing.size && !queue.length) finished(); } }
  }
  function finished() { V.spoken = ""; if (V.status === "speaking") change(V.mode === "talk" ? V.muted ? "muted" : "listening" : "off"); armSleep(); }
  const deviceVoices = l => (global.speechSynthesis?.getVoices?.() || []).filter(v => v.lang.toLowerCase().startsWith(l));
  function deviceSay(item, mine) {
    return new Promise(ok => {
      const u = new SpeechSynthesisUtterance(item.text), want = C.prefs()[`voice_${item.lang}`], list = deviceVoices(item.lang), v = list.find(x => x.name === want) || list.sort((a, b) => /natural|premium|enhanced|neural/i.test(b.name) - /natural|premium|enhanced|neural/i.test(a.name) || b.localService - a.localService)[0]; if (v) u.voice = v; u.lang = v?.lang || { en: "en-GB", ur: "ur-PK", ar: "ar-AE" }[item.lang]; u.rate = Number(C.prefs().speed || 1); u.volume = Number(C.prefs().volume || 1);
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
    if (!text || NOISE.test(text) && !(waiting() && B.yesNo(text)) || echo(text)) { if (held) { held = false; outCtx?.resume(); } change(speaking() ? "speaking" : "listening"); return; }
    if (V.wake && V.status === "standby") { const m = /\bjarvis\b[,.!? ]*(.*)$/i.exec(text) || /(?:جارفس|جاروس|جاروِس)[،,.!؟ ]*(.*)$/.exec(text); if (!m) return; C.emit("wake"); chime(); change("listening"); armSleep(9000); if (!m[1].trim()) return; text = m[1]; }
    if (held || speaking()) { silence(); C.stop({ keepPending: true }); }
    speechEnd = info.at || performance.now(); clearTimeout(sleepTimer);
    if (/^(stop listening|go to sleep|goodbye|that'?s all|sleep)[.!]?$/i.test(text)) { V.wake ? sleep() : stop(); return; }
    if (/^(wait|stop|hold on|quiet|ruko|bas|رکو|بس|توقف)[,.! ]*(stop|wait|please)?[.!]?$/i.test(text)) { interrupt(); return; }
    C.emit("transcript", text); C.ask(text.replace(/^(wait|stop|hold on)[,.! ]+(?=\w+ \w+)/i, ""), { voice: true, voiceMs: info.ms || 0 });
  }
  function chime() { try { const c = output(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.06, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.22); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.25); } catch (_) {} }
  function armSleep(ms = 14000) { clearTimeout(sleepTimer); if (V.wake && V.mode === "talk" && !waiting()) sleepTimer = setTimeout(() => { if (["listening", "speaking"].includes(V.status) && !speaking() && C.S.state === "idle") sleep(); }, ms); }
  function sleep() { change("standby"); }

  // Speech detector: 40 ms pieces of 16 kHz sound, level against the background noise.
  const det = { noise: 0.006, on: 0, off: 0, talk: false, parts: [], pre: [], frames: 0 };
  function resetDetector() { Object.assign(det, { on: 0, off: 0, talk: false, parts: [], pre: [], frames: 0 }); }
  function frame(pcm, level) {
    V.level = V.muted ? 0 : level; if (V.muted) return; const limit = Math.max(0.011, det.noise * 3.2) * (speaking() ? 1.7 : 1), loud = level > limit;       // while it speaks, a little more is needed
    if (!det.talk) { det.noise = det.noise * 0.97 + Math.min(level, 0.03) * 0.03; det.pre.push(pcm); if (det.pre.length > 8) det.pre.shift(); det.on = loud ? det.on + 1 : Math.max(0, det.on - 1); if (det.on >= 4) { det.talk = true; det.off = 0; det.frames = det.on; det.parts = det.pre.splice(0); clearTimeout(sleepTimer); if (speaking()) { held = true; outCtx?.suspend(); try { global.speechSynthesis?.pause(); } catch (_) {} } change("hearing"); } return; }
    det.parts.push(pcm); if (loud) { det.frames++; det.off = 0; } else det.off++; const long = det.parts.length > 700; if (det.off >= (det.frames < 20 ? 14 : 20) || long) { const parts = det.parts.slice(0, det.parts.length - Math.max(0, det.off - 5)), speech = det.frames; resetDetector(); if (speech < 6) { release_(); return; } recognise(parts); }
  }
  const release_ = () => { if (held) { held = false; outCtx?.resume(); try { global.speechSynthesis?.resume(); } catch (_) {} } change(speaking() ? "speaking" : "listening"); };
  function wav(parts) { const n = parts.reduce((a, p) => a + p.byteLength, 0), b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }; w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n, true); let o = 44; for (const p of parts) { new Uint8Array(b, o).set(new Uint8Array(p)); o += p.byteLength; } return b; }
  async function recognise(parts) {
    const mine = session, t0 = performance.now(); V.endAt = t0; change("recognising");
    try { const r = await (await N.post(wav(parts), { query: `?action=stt&lang=${encodeURIComponent(C.prefs().language && C.prefs().language !== "auto" ? C.prefs().language : "auto")}`, type: "audio/wav" })).json(); if (mine !== session) return; heard(r.text, { ms: Math.round(performance.now() - t0), at: t0 }); }
    catch (e) { if (mine !== session) return; if (held) { held = false; outCtx?.resume(); } change("listening", C.errorText(e)); }
  }
  const micError = e => ({ NotAllowedError: "The microphone is blocked for this website. Allow it in the address bar, then try again.", NotFoundError: "No microphone was found on this device.", NotReadableError: "Another program is using the microphone." }[e?.name] || C.errorText(e));

  /** Starts a voice conversation. Must be called from a click. */
  async function start({ lang, wake = false } = {}) {
    if (V.mode === "talk") return; if (!allowed()) return change("error", "Voice is not allowed for your account."); const by = hearing(); if (!by) return change("error", "Choose a speech service in Settings, Voice.");
    const mine = ++session; V.lang = lang || C.langFor("en"); V.muted = false; V.mode = "talk"; V.wake = !!(wake && by === "browser" && C.cfg().wake_word_allowed !== false); change("starting"); try { output(); } catch (_) {}
    if (by === "browser") return browserListen(mine);
    try {
      const id = C.prefs().mic || ""; mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(id ? { deviceId: { ideal: id } } : {}) } }); if (mine !== session) return release();
      mic.getAudioTracks()[0].onended = () => { if (V.mode === "talk") { stop(); change("error", "The microphone was disconnected."); } };
      micCtx = new (global.AudioContext || global.webkitAudioContext)(); await micCtx.audioWorklet.addModule(new URL("Assets/app/jarvis/mic-worklet.js?v=" + global.TriplemJarvis.version, document.baseURI).href); if (mine !== session) return release();
      resetDetector(); node = new AudioWorkletNode(micCtx, "jarvis-mic"); node.port.onmessage = m => frame(m.data.pcm, m.data.level); micCtx.createMediaStreamSource(mic).connect(node); change("listening");
    } catch (e) { if (mine !== session) return; release(); V.mode = "off"; change("error", micError(e)); }
  }
  function release() { try { node?.disconnect(); } catch (_) {} node = null; try { micCtx?.close(); } catch (_) {} micCtx = null; mic?.getTracks().forEach(t => { t.onended = null; t.stop(); }); mic = null; if (rec) { rec.onend = null; try { rec.abort(); } catch (_) {} rec = null; } V.level = 0; resetDetector(); }
  function stop() { session++; clearTimeout(sleepTimer); V.mode = "off"; V.wake = false; release(); silence(); speechEnd = 0; change("off"); }
  function mute(v = !V.muted) { V.muted = v; mic?.getAudioTracks().forEach(t => { t.enabled = !v; }); resetDetector(); if (rec) { if (v) rec.abort(); else try { rec.start(); } catch (_) {} } change(v ? "muted" : V.wake ? "standby" : "listening"); }
  function setLang(l) { V.lang = l; if (rec) { rec.lang = LOCALE[l]; rec.abort(); } change(); }
  function interrupt() { silence(); C.stop({ keepPending: true }); if (V.mode === "talk") change(V.muted ? "muted" : "listening"); }

  const LOCALE = { en: "en-US", ur: "ur-PK", ar: "ar-AE" };
  function browserListen(mine) {
    rec = new (SR())(); rec.lang = LOCALE[V.lang]; rec.continuous = false; rec.interimResults = true;
    rec.onstart = () => change(V.wake && V.status !== "listening" ? "standby" : "listening"); rec.onspeechstart = () => { if (speaking()) { silence(); C.stop({ keepPending: true }); } if (V.status !== "standby") change("hearing"); V.level = 0.12; }; rec.onspeechend = () => { V.level = 0; };
    rec.onresult = e => { const r = e.results[e.results.length - 1]; V.level = 0.14; if (r.isFinal) { V.level = 0; V.endAt = performance.now(); heard(r[0].transcript, { ms: 0, at: V.endAt }); } else if (V.status !== "standby") C.emit("transcript", r[0].transcript); };
    rec.onerror = e => { if (["not-allowed", "service-not-allowed"].includes(e.error)) { stop(); change("error", "The microphone is blocked for this website. Allow it in the address bar, then try again."); } else if (e.error === "network") { stop(); change("error", "The browser's speech service is not reachable. Choose Gemini or OpenAI in Settings, Voice."); } };
    // The browser stops after every sentence; it listens again when the assistant has finished speaking (no echo cancellation here).
    rec.onend = () => { V.level = 0; const again = () => { if (mine !== session || V.mode !== "talk" || V.muted) return; if (speaking() || !["idle", "approval"].includes(C.S.state)) return setTimeout(again, 250); try { rec.start(); } catch (_) {} }; again(); };
    rec.start();
  }

  C.on("speak", e => { if (e.text) say(e.text, e.lang, { key: e.turn }); });
  C.on("silence", silence);
  C.on("done", () => { if (!speaking()) armSleep(); });
  C.on("reset", () => { if (!C.S.status) stop(); });
  global.addEventListener("pagehide", stop);

  global.TriplemJarvisVoice = { V, start, stop, mute, setLang, interrupt, silence, say: (t, l) => { silence(); say(t, l, { force: true }); }, speaking, outLevel, hearing, voiceBy, suggest, usable, deviceVoices, browser: () => ({ stt: !!SR(), tts: !!global.speechSynthesis }), devices: async () => (await navigator.mediaDevices?.enumerateDevices?.() || []).filter(d => d.kind === "audioinput"), tidy, _heard: heard, _frame: frame, _wav: wav };
})(window);
