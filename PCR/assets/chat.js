/* =====================================================================
   PCR website — live chat (v127): side panel for customers with an account.
   Loaded the first time the chat is opened, or while a chat is running.
   Messages are asked for with the customer's session; nothing is public.
   ===================================================================== */
(function () {
'use strict';
const A = window.PCRApp, { cfg, L, ar, $, $$, e, ico, rpc, P, S, ses, loc, wait, toast, vals, field, bad, cap, when } = A, C = () => A.C;
const TOPIC = [['new', L('A new booking', 'حجز جديد')], ['booking', L('My booking', 'حجزي')], ['rental', L('My running rental', 'إيجاري الحالي')], ['documents', L('Documents', 'المستندات')], ['payment', L('Payment or deposit', 'الدفع أو التأمين')], ['other', L('Something else', 'أمر آخر')]];
const cid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10), dxb = s => new Date(Date.parse(s) + 4 * 3600e3).toISOString(), hm = s => A.h12(dxb(s).slice(11, 16)), dayOf = s => dxb(s).slice(0, 10);
let c = null, M = [], online = false, on = true, V = null, tm = 0, typed = 0, act = Date.now(), busy = false, more = false; // c = the running (or just ended) chat, M = its messages, V = the open panel
const last = () => M.reduce((a, m) => Math.max(a, m.id || 0), 0), here = () => V && P.el && P.top() === V, live = () => c && c.status !== 'closed', unread = () => M.filter(m => m.who === 'agent' && m.id > (c ? c.seen || 0 : 0)).length;

/* ---------- asking for news: fast while the chat is open, slower in the background, not at all without a chat ---------- */
function plan() { clearTimeout(tm); if (!live() || !S.token()) return; const idle = Date.now() - act > 120000; tm = setTimeout(poll, document.hidden ? 20000 : here() ? (idle ? 6000 : 2500) : idle ? 15000 : 7000); }
async function poll() {
  if (busy) return plan(); busy = true; const t = here() && !document.hidden, ty = Date.now() - typed < 3500 && live(); if (t) c.seen = last();
  try { const r = await rpc('web_chat', { p_s: S.token(), p_chat: c ? c.id : null, p_after: last(), p_read: t ? last() : 0, p_typing: !!ty }); if (r && r.ok) take(r); else if (r && r.code === 'signin') { c = null; M = []; pill(); } } finally { busy = false; plan(); }
}
function take(r) {
  online = r.online; on = r.on; const was = c, add = (r.msgs || []).filter(m => !M.some(x => x.id === m.id)); if (!r.chat) { c = null; M = []; ses('ch').set(null); pill(); return; }
  if (was && was.id !== r.chat.id) M = []; c = { ...r.chat, seen: was && was.id === r.chat.id ? was.seen || 0 : last0(r) }; ses('ch').set(live() ? c.id : null);
  add.forEach(m => { M.push(m); }); M.sort((a, b) => (a.id || 9e15) - (b.id || 9e15)); if (add.some(m => m.who === 'agent')) { act = Date.now(); if (!here() || document.hidden) ping(); } if (here() && !document.hidden) c.seen = last();
  if (here()) paint(add.length || !was || was.status !== c.status, !was || was.status !== c.status); pill();
}
const last0 = r => (r.chat.unread ? Math.min(...r.msgs.filter(m => m.who === 'agent').slice(-r.chat.unread).map(m => m.id)) - 1 : r.msgs.reduce((a, m) => Math.max(a, m.id), 0));
function ping() { try { const x = new (window.AudioContext || window.webkitAudioContext)(), g = x.createGain(); g.gain.setValueAtTime(.0001, x.currentTime); g.gain.exponentialRampToValueAtTime(.09, x.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, x.currentTime + .4); g.connect(x.destination); [660, 880].forEach((f, i) => { const o = x.createOscillator(); o.frequency.value = f; o.connect(g); o.start(x.currentTime + i * .12); o.stop(x.currentTime + .42); }); setTimeout(() => x.close(), 700); } catch (z) { /* sound needs a first tap */ } }

/* ---------- the button at the edge of the page; with a running chat it shows who answers and new messages ---------- */
function pill() {
  const b = $('.ch-b'); if (!b) return; const n = live() ? unread() : 0; b.classList.toggle('on', !!live()); b.classList.toggle('new', n > 0);
  b.innerHTML = PCRAed.mark(`${ico('msg')}<span>${live() ? e(c.agent || L('Live chat', 'محادثة مباشرة')) : L('Live chat', 'محادثة مباشرة')}</span>${n ? `<i>${n}</i>` : ''}`); b.setAttribute('aria-label', `${L('Live chat', 'محادثة مباشرة')}${n ? `, ${n} ${L('new', 'جديد')}` : ''}`);
}

/* ---------- messages ---------- */
const links = t => e(t).replace(/https:\/\/[^\s<]+[^\s<.,;:!?)\]]/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`);
const sys = m => { const k = m.meta || {}; if (k.k === 'join') return `<p class="cm-s">${L(`${e(k.n)} joined the chat`, `انضم ${e(k.n)} إلى المحادثة`)}</p>`; if (k.k === 'end') return `<p class="cm-s">${k.by === 'customer' ? L('You ended the chat', 'أنهيت المحادثة') : L('The chat has ended', 'انتهت المحادثة')} · ${hm(m.at)}</p>`; return `<div class="cm a"><div class="cb">${e(m.text)}</div></div>`; };
function lines(l, ch) { let d = '', w = ''; const mine = l.filter(m => m.who === 'customer' && m.id); const lm = mine.length ? mine[mine.length - 1].id : 0;
  return l.map(m => { let h = ''; if (m.at && dayOf(m.at) !== d) { d = dayOf(m.at); w = ''; h = `<p class="cm-d">${d === A.today() ? L('Today', 'اليوم') : C().day(d)}</p>`; } if (m.who === 'system') { w = ''; return h + sys(m); } const me = m.who === 'customer', f = w !== m.who + (m.name || ''); w = m.who + (m.name || '');
    return `${h}<div class="cm ${me ? 'me' : 'a'} ${f ? 'f' : ''} ${m.fail ? 'bad' : ''}">${!me && f ? `<b class="cn"><span aria-hidden="true">${e((m.name || 'P')[0])}</span>${e(m.name || '')}</b>` : ''}<div class="cb" dir="auto">${me ? e(m.text) : links(m.text)}</div>${m.fail ? `<button type="button" class="lnk" data-retry="${m.cid}">${L('Not sent. Try again', 'لم تُرسل. حاول مجدداً')}</button>` : `<small>${m.at ? hm(m.at) : L('Sending…', 'جارٍ الإرسال…')}${me && m.id && m.id === lm && ch ? ` · ${ch.read >= m.id ? L('Seen', 'تمت القراءة') : L('Sent', 'أُرسلت')}` : ''}</small>`}</div>`; }).join(''); }
const title = () => `<span class="ch-t"><span class="ch-i ${online ? 'on' : ''}">${ico('msg')}</span><span>${L('Live chat', 'محادثة مباشرة')}<small>${live() && c.agent ? L(`${e(c.agent)} is with you`, `${e(c.agent)} معك`) : online ? L('We are online', 'نحن متصلون') : L('We answer during opening hours', 'نجيب خلال ساعات العمل')}</small></span></span>`;
const MIN = `<button type="button" class="ib" data-min aria-label="${L('Minimize', 'تصغير')}" title="${L('Minimize', 'تصغير')}">${ico('min')}</button>`;

/* ---------- panel ---------- */
const put = v => { V = Object.assign({ dirty: () => false, onclose: () => { V = null; pill(); plan(); } }, v); if (P.el) P.swap(V); else P.open(V); };
async function open() {
  await A.data(); act = Date.now(); if (here()) return; if (!S.token()) return gate();
  if (!c || !live()) { const r = await rpc('web_chat', { p_s: S.token(), p_chat: null, p_after: 0 }); if (r && r.code === 'signin') { A.signOut(); return gate(); } if (!r || !r.ok) return toast((r && r.error) || A.OFFLINE); M = []; c = null; take(r); if (!on && !live()) return toast(L('The live chat is closed at the moment. Please call us.', 'المحادثة المباشرة مغلقة حالياً. يرجى الاتصال بنا.')); }
  live() ? thread() : start();
}
function gate() { // the chat needs an account: the login opens in the same window
  put({ title, html: `<div class="ch-w"><div class="ring">${ico('user')}</div><h3>${L('Please log in to chat', 'يرجى تسجيل الدخول للمحادثة')}</h3><p>${L('So we know who we are talking to, can see your booking, and keep the conversation in your account.', 'لنعرف مع من نتحدث، ونطّلع على حجزك، ونحفظ المحادثة في حسابك.')}</p><button type="button" class="btn red big full" data-li>${C().t('login')}</button><button type="button" class="btn ghost big full" data-rg>${C().t('register')}</button></div>`, foot: '',
    mount(p, b) { const go = () => { V = null; P.stack = P.stack.slice(-1); c = null; M = []; open2(); }; go.note = L('Log in or create an account to start the chat.', 'سجّل الدخول أو أنشئ حساباً لبدء المحادثة.'); const k = n => x => wait(x.currentTarget, () => A.book().then(z => z[n](go, true))); $('[data-li]', b).onclick = k('login'); $('[data-rg]', b).onclick = k('register'); } });
}
const open2 = () => rpc('web_chat', { p_s: S.token(), p_chat: null, p_after: 0 }).then(r => { if (r && r.ok) take(r); live() ? thread() : start(); });
function start(tx) {
  put({ title, html: `<p class="ch-lead">${online ? L('Ask us anything. An agent answers you here.', 'اسألنا عن أي شيء. سيجيبك أحد موظفينا هنا.') : L('Our team is not online right now. Leave your question: the answer appears here and in your account.', 'فريقنا غير متصل الآن. اترك سؤالك وسيظهر الرد هنا وفي حسابك.')}</p><fieldset class="chs"><legend>${L('What is it about?', 'ما موضوع سؤالك؟')}</legend>${TOPIC.map((t, i) => `<label><input type="radio" name="topic" value="${t[0]}" ${i ? '' : 'checked'}><span>${t[1]}</span></label>`).join('')}</fieldset>${field('text', L('Your question', 'سؤالك'), { area: 4, max: 2000, v: tx })}${cap.html()}<p class="note" style="margin-top:12px">${L('Please never send card numbers, passwords or photos of documents in the chat. Documents belong in your account under Documents.', 'لا ترسل أرقام البطاقات أو كلمات المرور أو صور المستندات في المحادثة. مكان المستندات هو قسم المستندات في حسابك.')}</p><p style="margin-top:10px"><button type="button" class="lnk" data-old>${L('Earlier conversations', 'المحادثات السابقة')}</button></p>`, foot: `<p class="err" role="alert"></p><button type="button" class="btn red big" data-ok>${L('Start chat', 'بدء المحادثة')}</button>`,
    mount(p, b, f) { $('[data-old]', b).onclick = () => old(); $('[data-ok]', f).onclick = x => wait(x.currentTarget, async () => { const v = vals(b), er = $('.err', f); er.textContent = ''; bad(b); if ((v.text || '').trim().length < 2) return bad(b, 'text', L('Write your question.', 'اكتب سؤالك.')); if (cap.need(b)) return;
      const r = await rpc('web_chat_start', { p_s: S.token(), p_data: { topic: v.topic, text: v.text, page: cfg.route.path || '', lang: ar ? 'ar' : 'en', cid: cid(), check: cap.val(b) } }); if (!r.ok) { cap.again(b); if (!bad(b, r.code, r.error)) er.textContent = r.error; return; } M = []; c = null; act = Date.now(); take(r); thread(); plan(); }); } });
}
function thread() {
  put({ title, head: MIN, html: '<div class="ch-m" role="log" aria-live="polite"></div><p class="ch-y" hidden></p>', foot: '', mount(p) { $('[data-min]', p).onclick = () => P.close(true); $('[data-pclose]', p).onclick = () => (live() ? endAsk() : P.close(true)); const o = $('.pn-b', p); o.onscroll = () => { more = o.scrollHeight - o.scrollTop - o.clientHeight > 90; }; foot(p); more = false; paint(true); plan(); } });
}
function foot(p) {
  const f = $('.pn-f', p); if (live()) { f.innerHTML = PCRAed.mark(`<p class="err" role="alert"></p><div class="ch-c"><textarea rows="1" maxlength="2000" dir="auto" placeholder="${L('Write a message', 'اكتب رسالة')}" aria-label="${L('Write a message', 'اكتب رسالة')}">${e(ses('chd').get() || '')}</textarea><button type="button" class="btn red" data-send aria-label="${L('Send', 'إرسال')}">${ico('send', 'flip')}</button></div>`);
    const t = $('textarea', f), fit = () => { t.style.height = 'auto'; t.style.height = Math.min(132, t.scrollHeight) + 'px'; }; t.oninput = () => { typed = act = Date.now(); ses('chd').set(t.value); fit(); }; t.onkeydown = x => { if (x.key === 'Enter' && !x.shiftKey && !x.isComposing && matchMedia('(hover: hover)').matches) { x.preventDefault(); say(); } }; $('[data-send]', f).onclick = say; fit(); if (matchMedia('(hover: hover)').matches) setTimeout(() => t.focus({ preventScroll: true }), 60); return; }
  f.innerHTML = PCRAed.mark(`<div class="ch-e"><p>${c.rating ? L('Thank you for your rating.', 'شكراً لتقييمك.') : L('How was the chat?', 'كيف كانت المحادثة؟')}</p><div class="stars" role="group" aria-label="${L('Rating', 'التقييم')}">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" class="${c.rating >= n ? 'on' : ''}" aria-label="${n} ${L('of 5', 'من 5')}">${ico('star')}</button>`).join('')}</div><button type="button" class="btn dark big full" data-new>${L('Start a new chat', 'بدء محادثة جديدة')}</button></div>`);
  $$('[data-star]', f).forEach(b => { b.onclick = async () => { const r = await rpc('web_chat_do', { p_s: S.token(), p_chat: c.id, p_action: 'rate', p_data: { n: b.dataset.star } }); if (r.ok) { c.rating = r.chat.rating; foot(p); } }; }); $('[data-new]', f).onclick = () => { c = null; M = []; start(); };
}
function paint(moved, state) {
  const p = P.el, b = p && $('.ch-m', p); if (!b) return; $('#pnt', p).innerHTML = PCRAed.mark(title()); b.innerHTML = PCRAed.mark(lines(M, c)); $$('[data-retry]', b).forEach(x => { x.onclick = () => { const m = M.find(k => k.cid === x.dataset.retry); m.fail = 0; send(m); }; });
  const y = $('.ch-y', p); y.hidden = !(live() && c.typing); y.innerHTML = PCRAed.mark(c.typing ? `<i></i><i></i><i></i> ${L(`${e(c.agent || '')} is writing`, `${e(c.agent || '')} يكتب`)}` : ''); if (state) foot(p); if (moved && !more || moved === 2) { const o = $('.pn-b', p); o.scrollTop = o.scrollHeight; }
}
async function say() { const f = $('.pn-f', P.el), t = $('textarea', f), v = t.value.trim(); $('.err', f).textContent = ''; if (!v) return t.focus(); act = Date.now(); typed = 0; const m = { who: 'customer', text: v, cid: cid() }; M.push(m); t.value = ''; ses('chd').set(null); t.oninput && (t.style.height = 'auto'); t.focus(); paint(2); send(m); }
async function send(m) { paint(2); const r = await rpc('web_chat_send', { p_s: S.token(), p_chat: c.id, p_text: m.text, p_cid: m.cid }); if (r && r.ok) { if (M.some(x => x !== m && x.id === r.msg.id)) M = M.filter(x => x !== m); else Object.assign(m, r.msg); M.sort((a, b) => (a.id || 9e15) - (b.id || 9e15)); c.seen = Math.max(c.seen || 0, m.id || 0); paint(2); return plan(); }
  if (r && ['text', 'wait', 'closed', 'off'].includes(r.code)) { M = M.filter(x => x !== m); paint(2); if (r.code === 'closed') return poll(); const f = P.el && $('.pn-f', P.el); if (f && $('textarea', f)) { $('textarea', f).value = m.text; $('.err', f).textContent = r.error; } return; } m.fail = 1; paint(2); }
function endAsk() { if ($('.guard', P.el)) return; const g = document.createElement('div'); g.className = 'guard'; g.setAttribute('role', 'alertdialog'); g.innerHTML = PCRAed.mark(`<p>${L('End this chat? The conversation stays in your account.', 'هل تريد إنهاء المحادثة؟ ستبقى محفوظة في حسابك.')}</p><button type="button" class="btn dark sm" data-e>${L('End chat', 'إنهاء المحادثة')}</button><button type="button" class="btn ghost sm" data-m>${L('Minimize', 'تصغير')}</button>`); $('.pn-h', P.el).after(g); $('[data-m]', g).onclick = () => P.close(true); $('[data-e]', g).onclick = x => wait(x.currentTarget, async () => { const r = await rpc('web_chat_do', { p_s: S.token(), p_chat: c.id, p_action: 'close' }); g.remove(); if (r.ok) { more = false; c.status = 'open'; take(r); } else toast(r.error); }); $('[data-m]', g).focus(); }

/* ---------- earlier conversations ---------- */
const row = x => `<button type="button" class="rw im cr" data-ch="${x.id}"><span class="ch-i ${x.status === 'closed' ? '' : 'on'}">${ico('msg')}</span><b>${(TOPIC.find(t => t[0] === x.topic) || TOPIC[5])[1]}</b><small dir="auto">${e(x.last || '')}</small><span class="e">${x.status === 'closed' ? `<small>${C().day(dayOf(x.last_at))}</small>` : `<span class="tag ok">${L('Running', 'جارية')}</span>`}${x.unread ? `<i class="un">${x.unread}</i>` : ''}</span></button>`;
async function list(el) { const l = await rpc('web_chats', { p_s: S.token() }); if (!el || !el.isConnected) return; if (!Array.isArray(l)) { el.innerHTML = PCRAed.mark(`<p class="note">${e((l && l.error) || A.OFFLINE)}</p>`); return; } el.innerHTML = PCRAed.mark(l.length ? l.map(row).join('') : `<p class="note">${L('Your conversations are kept here.', 'تُحفظ محادثاتك هنا.')}</p>`); $$('[data-ch]', el).forEach(b => { b.onclick = x => { x.stopPropagation(); const k = l.find(z => z.id === +b.dataset.ch); if (k.status !== 'closed') return open(); wait(b, () => read(k)); }; }); }
async function read(k) { const r = await rpc('web_chat', { p_s: S.token(), p_chat: k.id, p_after: 0, p_read: Number.MAX_SAFE_INTEGER }); if (!r || !r.ok) return toast((r && r.error) || A.OFFLINE); P.open({ title: `${L('Conversation', 'محادثة')}<small style="display:block;font-weight:500">${when(dxb(k.started_at))}</small>`, html: `<div class="ch-m">${lines(r.msgs)}</div>`, foot: '' }); }
function old() { P.open({ title: L('Earlier conversations', 'المحادثات السابقة'), html: '<div data-l><div class="skel"><i></i><i></i></div></div>', foot: '', mount(p, b) { list($('[data-l]', b)); } }); }

document.addEventListener('visibilitychange', () => { if (!document.hidden && live()) { act = Date.now(); clearTimeout(tm); poll(); } });
window.PCRChat = { open, list, resume: () => poll().then(pill) };
})();
