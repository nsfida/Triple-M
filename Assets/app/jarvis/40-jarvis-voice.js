/* Triplem VIP · JARVIS voice (2026-12-23)
 *
 * Speech recognition and voices run in the JARVIS Engine on the user's own computer. The microphone
 * is opened only after a click, is always shown on the screen, and no sound is stored anywhere.
 * - Talking over JARVIS pauses the voice at once; if real words follow, the old answer is dropped.
 * - Answers are spoken sentence by sentence: the next sentence is prepared while one is playing.
 * - Without the engine the browser's own speech service can be used, but only when the user switches
 *   it on, because many browsers send the sound to their maker for recognition.
 */
(function (global) {
  "use strict";
  const C = global.TriplemJarvisCore, B = global.TriplemJarvisBrain;
  const V = { mode: "off", status: "off", muted: false, lang: "en", level: 0, wake: false, error: "", engine: false, spoken: "" };
  const change = (status, error) => { if (status) V.status = status; V.error = error || ""; C.emit("voice", V); };
  let mic = null, micCtx = null, node = null, ws = null, rec = null, sleepTimer = 0, speechEnd = 0, session = 0;

  // ---- speaking -------------------------------------------------------------------------------------
  let outCtx = null, gain = null, analyser = null, queue = [], playing = new Set(), at = 0, run = 0, busy = false, held = false, done = new Set(), loading = null;
  function output() {
    if (!outCtx) { outCtx = new (global.AudioContext || global.webkitAudioContext)(); gain = outCtx.createGain(); analyser = outCtx.createAnalyser(); analyser.fftSize = 256; gain.connect(analyser); analyser.connect(outCtx.destination); }
    if (outCtx.state === "suspended" && !held) outCtx.resume(); return outCtx;
  }
  const speaking = () => busy || playing.size > 0 || queue.length > 0;
  const wants = () => V.mode === "talk" || C.prefs().autoplay === "true";
  function silence() { run++; loading?.abort(); loading = null; queue = []; busy = false; held = false; done = new Set(); for (const s of playing) { try { s.onended = null; s.stop(); } catch (_) {} } playing.clear(); at = 0; try { global.speechSynthesis?.cancel(); } catch (_) {} if (outCtx?.state === "suspended") outCtx.resume(); if (V.status === "speaking") change(V.mode === "talk" ? "listening" : "off"); }
  function say(text, lang, { force = false, key = "" } = {}) {
    if (!force && !wants()) return; if (!(C.voiceReady() || browserSpeech())) return;
    const { sentences } = B.sentences(String(text || ""), true, true);
    // A long first sentence starts with its first part, so that the voice begins earlier.
    if (sentences[0]?.length > 75 && !speaking()) { const m = /^(.{25,90}?[,،;:])\s+(.{12,})$/.exec(sentences[0]); if (m) sentences.splice(0, 1, m[1], m[2]); }
    for (const s of sentences) { const spoken = B.speakable(s, lang), id = key + "|" + spoken; if (!spoken || !/[\p{L}\p{N}]/u.test(spoken) || done.has(id)) continue; done.add(id); queue.push({ text: spoken, lang }); }
    pump();
  }
  async function pump() {
    if (busy) return; busy = true; const mine = run;
    try {
      while (queue.length && mine === run) {
        const item = queue.shift(); V.spoken = item.text;
        if (!C.voiceReady()) { await browserSay(item, mine); continue; }
        loading = new AbortController(); const res = await C.engineFetch("/tts", { text: item.text, lang: item.lang, voice: C.voiceName(item.lang), speed: Number(C.prefs().speed || C.cfg().voice_speed || 1) }, { timeout: 45000, signal: loading.signal });
        if (mine !== run) return; if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || "The voice did not answer."); }
        const ctx = output(), buf = await ctx.decodeAudioData(await res.arrayBuffer()); if (mine !== run) return;
        const src = ctx.createBufferSource(); src.buffer = buf; src.connect(gain); const start = Math.max(ctx.currentTime + 0.03, at); src.start(start); at = start + buf.duration + 0.06; playing.add(src);
        if (V.status !== "speaking") { change("speaking"); if (speechEnd) { V.voiceMs = performance.now() - speechEnd; C.report("voice", { reply_ms: Math.round(V.voiceMs), lang: item.lang }); speechEnd = 0; } }
        src.onended = () => { playing.delete(src); if (mine === run && !playing.size && !queue.length && !busy) finished(); };
        while (mine === run && at - ctx.currentTime > 6 && !held) await new Promise(r => setTimeout(r, 200));   // prepare at most a few seconds ahead
      }
    } catch (e) { if (mine === run) { console.warn("JARVIS voice", e); queue = []; change(null, C.errorText(e)); } }
    finally { if (mine === run) { busy = false; if (!playing.size && !queue.length) finished(); } }
  }
  function finished() { V.spoken = ""; if (V.status === "speaking") change(V.mode === "talk" ? "listening" : "off"); armSleep(); }
  const browserVoices = l => (global.speechSynthesis?.getVoices?.() || []).filter(v => v.lang.toLowerCase().startsWith(l));
  function browserSay(item, mine) { return new Promise(ok => { const u = new SpeechSynthesisUtterance(item.text), v = browserVoices(item.lang).sort((a, b) => b.localService - a.localService)[0]; if (v) u.voice = v; u.lang = v?.lang || { en: "en-GB", ur: "ur-PK", ar: "ar-AE" }[item.lang]; u.rate = Number(C.prefs().speed || 1); change("speaking"); u.onend = u.onerror = ok; global.speechSynthesis.speak(u); const t = setInterval(() => { if (mine !== run) { clearInterval(t); ok(); } }, 150); u.addEventListener("end", () => clearInterval(t)); }); }
  function outLevel() { if (!analyser || !playing.size) return 0; const d = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(d); let s = 0; for (const x of d) s += ((x - 128) / 128) ** 2; return Math.sqrt(s / d.length); }

  // ---- hearing ----------------------------------------------------------------------------------------
  // Words the recognition often writes differently.
  const FIX = [[/\bdu?rh?a?ms?\b|\bdirams?\b|\bder?hams?\b/gi, "dirhams"], [/\b(travis|jarvi|charvis|jervis|jarvice|javis|javas|jarves|jervas|jarvas)\b/gi, "Jarvis"], [/\bover[ -]?do(?=\s+(instal|pay|loan|invoice|bill))/gi, "overdue"], [/\binstal+ments?\b/gi, m => /s$/i.test(m) ? "installments" : "installment"], [/ترحن|ترهم|درهن/g, "درهم"], [/\b(\d+)\s*(?:point|\.)\s*(\d+)\b/gi, "$1.$2"]];
  const tidy = s => FIX.reduce((t, [re, to]) => t.replace(re, to), String(s || "").trim());
  // Sounds without words that recognition models turn into typical phrases.
  const NOISE = /^(\W*|you|thank you( very much)?|thanks for watching[!.]?|bye|\[.*\]|\(.*\)|\.+|موسيقى|شكرا للمشاهدة)[.!]?$/i;
  function echo(text) { if (!V.spoken) return false; const a = new Set(B.norm(V.spoken).split(" ")), w = B.norm(text).split(" "); return w.length > 2 && w.filter(x => a.has(x)).length / w.length > 0.8; }

  function heard(text, info = {}) {
    text = tidy(text); V.recognizeMs = info.ms;
    if (!text || NOISE.test(text) && !(C.S.pending && B.yesNo(text)) || echo(text)) { if (held) { held = false; outCtx?.resume(); } change(speaking() ? "speaking" : "listening"); return; }
    if (held || speaking()) { silence(); C.stop({ keepPending: true }); }
    speechEnd = info.at || performance.now(); clearTimeout(sleepTimer);
    if (/^(stop listening|go to sleep|goodbye|that'?s all|sleep)[.!]?$/i.test(text)) { V.wake ? sleep() : stop(); return; }
    C.emit("transcript", text); C.ask(text, { voice: true, voiceMs: info.ms || 0 });
  }
  function onEvent(ev) {
    if (ev.type === "ready") change(ev.wake ? "standby" : V.muted ? "muted" : "listening");
    else if (ev.type === "wake") { clearTimeout(sleepTimer); change("listening"); C.emit("wake"); chime(); armSleep(8000); }
    else if (ev.type === "start") { clearTimeout(sleepTimer); V.startedAt = performance.now(); if (speaking() && outCtx) { held = true; outCtx.suspend(); } change("hearing"); }
    else if (ev.type === "end") { V.endAt = performance.now(); change("recognising"); }
    else if (ev.type === "text") heard(ev.text, { ms: ev.ms, at: V.endAt });
    else if (ev.type === "error") change("error", { not_paired: "The engine is not paired.", bad_ticket: "The connection to the engine expired. Start the voice again." }[ev.error] || ev.error);
  }
  function chime() { try { const c = output(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.06, c.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.22); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.25); } catch (_) {} }
  function armSleep(ms = 14000) { clearTimeout(sleepTimer); if (V.wake && V.mode === "talk" && !C.S.pending) sleepTimer = setTimeout(() => { if (["listening", "speaking"].includes(V.status) && !speaking() && C.S.state === "idle") sleep(); }, ms); }
  function sleep() { if (ws?.readyState === 1) { ws.send(JSON.stringify({ type: "sleep" })); change("standby"); } }

  const micError = e => ({ NotAllowedError: "The microphone is blocked for this website. Allow it in the address bar, then try again.", NotFoundError: "No microphone was found on this device.", NotReadableError: "Another program is using the microphone." }[e?.name] || C.errorText(e));

  /** Starts a voice conversation. Must be called from a click. */
  async function start({ lang, wake = false } = {}) {
    if (V.mode === "talk") return; if (!C.can("voice")) return change("error", "Voice is not allowed for your account.");
    const mine = ++session; V.lang = lang || C.langFor("en"); V.muted = false; V.mode = "talk"; change("starting"); try { output(); } catch (_) {}
    if (C.engine.state !== "ready") await C.checkEngine(); if (mine !== session) return;
    if (!C.voiceReady() || !C.engine.info.voice.stt) { V.engine = false; if (browserHearing()) return browserListen(mine); V.mode = "off"; return change("error", C.engine.state === "ready" ? "The speech models are not installed in the engine yet." : "Voice needs the JARVIS Engine on this computer."); }
    V.engine = true; V.wake = !!(wake && C.cfg().wake_word_allowed !== false && C.engine.info.voice.wake_word);
    try {
      const id = C.prefs().mic || "";
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(id ? { deviceId: { ideal: id } } : {}) } }); if (mine !== session) return release();
      mic.getAudioTracks()[0].onended = () => { if (V.mode === "talk") { stop(); change("error", "The microphone was disconnected."); } };
      micCtx = new (global.AudioContext || global.webkitAudioContext)(); await micCtx.audioWorklet.addModule(new URL("Assets/app/jarvis/mic-worklet.js?v=" + global.TriplemJarvis.version, document.baseURI).href);
      ws = new WebSocket(C.base().replace(/^http/, "ws") + "/listen"); ws.binaryType = "arraybuffer"; const t = await C.ticket();
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("The engine did not accept the microphone connection.")); setTimeout(() => no(new Error("The engine did not answer.")), 8000); }); if (mine !== session) return release();
      ws.send(JSON.stringify({ type: "start", ticket: t, lang: V.lang, wake: V.wake })); ws.onmessage = m => { try { onEvent(JSON.parse(m.data)); } catch (e) { console.warn(e); } };
      ws.onclose = () => { if (mine === session && V.mode === "talk") { stop(); change("error", "The connection to the engine was closed."); C.checkEngine(); } };
      node = new AudioWorkletNode(micCtx, "jarvis-mic"); node.port.onmessage = m => { V.level = V.muted ? 0 : m.data.level; if (!V.muted && ws?.readyState === 1 && ws.bufferedAmount < 256000) ws.send(m.data.pcm); };
      micCtx.createMediaStreamSource(mic).connect(node); C.warm(V.lang);
    } catch (e) { if (mine !== session) return; release(); V.mode = "off"; change("error", micError(e)); }
  }
  function release() { try { node?.disconnect(); } catch (_) {} node = null; try { micCtx?.close(); } catch (_) {} micCtx = null; mic?.getTracks().forEach(t => { t.onended = null; t.stop(); }); mic = null; if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} ws = null; } if (rec) { rec.onend = null; try { rec.abort(); } catch (_) {} rec = null; } V.level = 0; }
  function stop() { session++; clearTimeout(sleepTimer); V.mode = "off"; V.wake = false; release(); silence(); speechEnd = 0; change("off"); }
  function mute(v = !V.muted) { V.muted = v; mic?.getAudioTracks().forEach(t => { t.enabled = !v; }); if (rec) { if (v) rec.abort(); else try { rec.start(); } catch (_) {} } change(v ? "muted" : V.wake ? "standby" : "listening"); }
  function setLang(l) { V.lang = l; if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "lang", lang: l })); if (rec) { rec.lang = LOCALE[l]; rec.abort(); } change(); }
  function interrupt() { silence(); C.stop({ keepPending: true }); if (V.mode === "talk") change(V.muted ? "muted" : "listening"); }

  // ---- the browser's own speech service (only when the user allowed it) --------------------------------------
  const LOCALE = { en: "en-US", ur: "ur-PK", ar: "ar-AE" };
  const allowed = () => C.prefs().browser_voice === "true" && C.can("voice") && C.cfg().voice_enabled !== false;
  const browserSpeech = () => allowed() && !!global.speechSynthesis;
  const browserHearing = () => allowed() && !!(global.SpeechRecognition || global.webkitSpeechRecognition);
  function browserListen(mine) {
    const R = global.SpeechRecognition || global.webkitSpeechRecognition; rec = new R(); rec.lang = LOCALE[V.lang]; rec.continuous = false; rec.interimResults = true;
    rec.onstart = () => change("listening"); rec.onspeechstart = () => { if (speaking()) { silence(); C.stop({ keepPending: true }); } change("hearing"); };
    rec.onresult = e => { const r = e.results[e.results.length - 1]; if (r.isFinal) { V.endAt = performance.now(); heard(r[0].transcript, { ms: 0, at: V.endAt }); } else C.emit("transcript", r[0].transcript); };
    rec.onerror = e => { if (["not-allowed", "service-not-allowed"].includes(e.error)) { stop(); change("error", "The microphone is blocked for this website."); } else if (e.error === "network") { stop(); change("error", "The browser's speech service is not reachable."); } };
    // The browser stops after every sentence; listening again waits until JARVIS has finished speaking (no echo cancellation here).
    rec.onend = () => { const again = () => { if (mine !== session || V.mode !== "talk" || V.muted) return; if (speaking() || C.S.state !== "idle") return setTimeout(again, 250); try { rec.start(); } catch (_) {} }; again(); };
    rec.start();
  }

  C.on("speak", e => { if (e.text) say(e.text, e.lang, { key: e.turn }); });
  C.on("silence", silence);
  C.on("done", () => { if (!speaking()) armSleep(); });
  C.on("reset", () => { if (!C.S.status) stop(); });
  global.addEventListener("pagehide", stop);

  global.TriplemJarvisVoice = { V, start, stop, mute, setLang, interrupt, silence, say: (t, l) => { silence(); say(t, l, { force: true }); }, speaking, outLevel, browserHearing, browserVoices, available: () => C.voiceReady() || browserHearing(), devices: async () => (await navigator.mediaDevices?.enumerateDevices?.() || []).filter(d => d.kind === "audioinput"), tidy, _heard: heard, _event: onEvent };
})(window);
