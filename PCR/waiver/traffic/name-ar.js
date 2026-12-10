/* =====================================================================
   PRS · English → Arabic names for the police transfer forms (v78)
   The Customers Base keeps names in English; the Abu Dhabi / Sharjah forms are in Arabic.
   TrNameAr.convert('LISA MARIE CARIAS') → 'ليزا ماري كارياس'
   1. a dictionary of the names most used in the Customers Base (spelled as they are written in Arabic:
      MOHAMED → محمد, ABDUL RAHMAN → عبد الرحمن, KHAN → خان …)
   2. other words are written by sound (letter rules) — a suggestion only: the form shows it for checking,
      it can be corrected, and the corrected name is kept for that customer.
   ===================================================================== */
(function (root) {
'use strict';
const D = {
  // Arabic / Muslim given and family names
  mohamed: 'محمد', mohammed: 'محمد', muhammad: 'محمد', mohammad: 'محمد', mohamad: 'محمد', muhammed: 'محمد', mohd: 'محمد', mhd: 'محمد', md: 'محمد', mohamud: 'محمود', mohamid: 'محمد',
  ahmed: 'أحمد', ahmad: 'أحمد', ahamed: 'أحمد', ali: 'علي', aly: 'علي', alee: 'علي', ibrahim: 'إبراهيم', ebrahim: 'إبراهيم', ibraheem: 'إبراهيم', hussain: 'حسين', hussein: 'حسين', husain: 'حسين', hosain: 'حسين', hossain: 'حسين', hossen: 'حسين', hussin: 'حسين',
  hassan: 'حسن', hasan: 'حسن', hasson: 'حسون', mahmoud: 'محمود', mahmood: 'محمود', mahmud: 'محمود', mahmound: 'محمود', syed: 'سيد', sayed: 'سيد', said: 'سعيد', saeed: 'سعيد', saed: 'سعيد', elsayed: 'السيد', alsayed: 'السيد', sayyed: 'سيد',
  khaled: 'خالد', khalid: 'خالد', omar: 'عمر', omer: 'عمر', umar: 'عمر', abdullah: 'عبدالله', abdulla: 'عبدالله', abdallah: 'عبدالله', abdalla: 'عبدالله', abdellah: 'عبدالله', ismail: 'إسماعيل', ismael: 'إسماعيل',
  saleh: 'صالح', salih: 'صالح', ashraf: 'أشرف', abbas: 'عباس', karim: 'كريم', kareem: 'كريم', abu: 'أبو', abou: 'أبو', shaikh: 'شيخ', sheikh: 'شيخ', salim: 'سليم', saleem: 'سليم', kamal: 'كمال', khalil: 'خليل',
  mostafa: 'مصطفى', mustafa: 'مصطفى', moustafa: 'مصطفى', mostapha: 'مصطفى', adam: 'آدم', rahman: 'رحمن', rehman: 'رحمن', anwar: 'أنور', salem: 'سالم', saad: 'سعد', aziz: 'عزيز', amin: 'أمين', ameen: 'أمين',
  youssef: 'يوسف', yousef: 'يوسف', yousuf: 'يوسف', yusuf: 'يوسف', youssif: 'يوسف', yosef: 'يوسف', joseph: 'جوزيف', sara: 'سارة', sarah: 'سارة', jamal: 'جمال', bilal: 'بلال', faisal: 'فيصل', faysal: 'فيصل',
  hamza: 'حمزة', hamzah: 'حمزة', adel: 'عادل', adil: 'عادل', farid: 'فريد', fareed: 'فريد', salman: 'سلمان', samir: 'سمير', sameer: 'سمير', fouad: 'فؤاد', fuad: 'فؤاد', abdelrahman: 'عبدالرحمن', abdulrahman: 'عبدالرحمن', abdelrahim: 'عبدالرحيم',
  abdelaziz: 'عبدالعزيز', abdulaziz: 'عبدالعزيز', abdelhamid: 'عبدالحميد', abdulhamid: 'عبدالحميد', abdelkader: 'عبدالقادر', abdulqadir: 'عبدالقادر', abdelmajid: 'عبدالمجيد', abdulmajid: 'عبدالمجيد', abdelkarim: 'عبدالكريم', abdulkarim: 'عبدالكريم',
  ullah: 'الله', allah: 'الله', nabil: 'نبيل', nabeel: 'نبيل', walid: 'وليد', waleed: 'وليد', nasser: 'ناصر', nasir: 'ناصر', naser: 'ناصر', farah: 'فرح', taha: 'طه', elias: 'إلياس', ilyas: 'إلياس', sami: 'سامي', samy: 'سامي',
  tarek: 'طارق', tariq: 'طارق', tarik: 'طارق', bin: 'بن', ben: 'بن', bint: 'بنت', hamed: 'حامد', hamid: 'حامد', hameed: 'حميد', fatima: 'فاطمة', fatimah: 'فاطمة', fatma: 'فاطمة', imran: 'عمران', malik: 'مالك', salah: 'صلاح',
  osama: 'أسامة', usama: 'أسامة', hani: 'هاني', hany: 'هاني', majid: 'ماجد', majed: 'ماجد', amir: 'أمير', ameer: 'أمير', anas: 'أنس', adnan: 'عدنان', islam: 'إسلام', arif: 'عارف', akram: 'أكرم', rashid: 'راشد', rashed: 'راشد',
  rami: 'رامي', ramy: 'رامي', asad: 'أسد', asaad: 'أسعد', asif: 'آصف', osman: 'عثمان', othman: 'عثمان', usman: 'عثمان', rizwan: 'رضوان', zahid: 'زاهد', shahid: 'شاهد', aslam: 'أسلم', amer: 'عامر', amr: 'عمرو', irfan: 'عرفان',
  mehdi: 'مهدي', mahdi: 'مهدي', shabbir: 'شبير', akhtar: 'أختر', afzal: 'أفضل', habib: 'حبيب', ghulam: 'غلام', siddiqui: 'صديقي', siddique: 'صديق', raza: 'رضا', reza: 'رضا', tahir: 'طاهر', taher: 'طاهر', hanna: 'حنا', hana: 'هناء',
  wael: 'وائل', alam: 'عالم', nour: 'نور', noor: 'نور', nadeem: 'نديم', nadim: 'نديم', sherif: 'شريف', sharif: 'شريف', yahya: 'يحيى', yehia: 'يحيى', nawaz: 'نواز', mansour: 'منصور', mansoor: 'منصور', fahad: 'فهد', fahd: 'فهد',
  arshad: 'أرشد', fadi: 'فادي', fady: 'فادي', ayman: 'أيمن', aiman: 'أيمن', bashir: 'بشير', basheer: 'بشير', ansari: 'أنصاري', maher: 'ماهر', haji: 'حاجي', qureshi: 'قريشي', javed: 'جاويد', javaid: 'جاويد', zaki: 'زكي',
  shoaib: 'شعيب', shakir: 'شاكر', shakoor: 'شكور', shakur: 'شكور', saqib: 'ثاقب', bari: 'باري', masood: 'مسعود', masud: 'مسعود', masoud: 'مسعود', gafur: 'غفور', ghafoor: 'غفور', gafoor: 'غفور', shaiful: 'سيف', saiful: 'سيف',
  kosay: 'قصي', qusai: 'قصي', qusay: 'قصي', wadid: 'وديد', alerawi: 'العراوي', abdelrahim: 'عبدالرحيم', mohsen: 'محسن', mohsin: 'محسن', sayyid: 'سيد', aly2: 'علي', elsabahy: 'الصباحي', ostadi: 'أستادي', hamdan: 'حمدان',
  zaid: 'زيد', zayed: 'زايد', zayd: 'زيد', rashad: 'رشاد', rania: 'رانيا', rana: 'رنا', reem: 'ريم', rim: 'ريم', huda: 'هدى', hoda: 'هدى', mona: 'منى', muna: 'منى', noura: 'نورة', nora: 'نورا', layla: 'ليلى', laila: 'ليلى', leila: 'ليلى',
  amal: 'أمل', asma: 'أسماء', aisha: 'عائشة', ayesha: 'عائشة', aysha: 'عائشة', khadija: 'خديجة', maryam: 'مريم', mariam: 'مريم', miriam: 'مريم', zainab: 'زينب', zeinab: 'زينب', yasmin: 'ياسمين', yasmeen: 'ياسمين', jasmine: 'ياسمين',
  dina: 'دينا', dana: 'دانة', lina: 'لينا', heba: 'هبة', iman: 'إيمان', eman: 'إيمان', nadia: 'نادية', samira: 'سميرة', salma: 'سلمى', hind: 'هند', ghada: 'غادة', nada: 'ندى', rasha: 'رشا', shaima: 'شيماء', maha: 'مها', miriana: 'ميريانا',
  yaser: 'ياسر', yasser: 'ياسر', yasir: 'ياسر', hesham: 'هشام', hisham: 'هشام', essam: 'عصام', issam: 'عصام', emad: 'عماد', imad: 'عماد', ehab: 'إيهاب', ihab: 'إيهاب', alaa: 'علاء', ala: 'علاء', bassam: 'بسام', basem: 'باسم', bassem: 'باسم',
  ziad: 'زياد', ziyad: 'زياد', hatem: 'حاتم', hatim: 'حاتم', jihad: 'جهاد', jalal: 'جلال', ramadan: 'رمضان', ramzi: 'رمزي', ramy2: 'رامي', haitham: 'هيثم', haytham: 'هيثم', mazen: 'مازن', mazin: 'مازن', marwan: 'مروان', marwa: 'مروة',
  moataz: 'معتز', mutaz: 'معتز', mounir: 'منير', munir: 'منير', nizar: 'نزار', raed: 'رائد', riad: 'رياض', riyad: 'رياض', sultan: 'سلطان', suleiman: 'سليمان', sulaiman: 'سليمان', soliman: 'سليمان', suliman: 'سليمان', talal: 'طلال',
  tamer: 'تامر', tamir: 'تامر', wesam: 'وسام', wissam: 'وسام', younes: 'يونس', younis: 'يونس', yunus: 'يونس', zakaria: 'زكريا', zakariya: 'زكريا', abdo: 'عبده', hamada: 'حمادة', hamdi: 'حمدي', helmy: 'حلمي', fawzi: 'فوزي', fathi: 'فتحي',
  galal: 'جلال', gamal: 'جمال', gaber: 'جابر', jaber: 'جابر', nasr: 'نصر', sobhy: 'صبحي', magdy: 'مجدي', magdi: 'مجدي', medhat: 'مدحت', mamdouh: 'ممدوح', reda: 'رضا', ridha: 'رضا', saber: 'صابر', sabry: 'صبري', shady: 'شادي', shadi: 'شادي',
  khan: 'خان', shah: 'شاه', iqbal: 'إقبال', patel: 'باتيل', singh: 'سينغ', kumar: 'كومار', sharma: 'شارما', nair: 'ناير', raj: 'راج', rajan: 'راجان', gupta: 'غوبتا', babu: 'بابو', lal: 'لال', raja: 'راجا', rajesh: 'راجيش', prakash: 'براكاش',
  ashok: 'أشوك', suresh: 'سوريش', ramesh: 'راميش', anil: 'أنيل', gul: 'غل', jan: 'جان', ur: 'الرحمن',
  // Western / other names
  john: 'جون', james: 'جيمس', michael: 'مايكل', thomas: 'توماس', david: 'ديفيد', paul: 'بول', maria: 'ماريا', marie: 'ماري', louise: 'لويز', daniel: 'دانيال', william: 'ويليام', robert: 'روبرت', george: 'جورج', georges: 'جورج',
  martin: 'مارتن', mark: 'مارك', peter: 'بيتر', elizabeth: 'إليزابيث', jean: 'جان', alexander: 'ألكسندر', richard: 'ريتشارد', christopher: 'كريستوفر', anthony: 'أنتوني', charles: 'تشارلز', laura: 'لورا', jane: 'جين',
  patrick: 'باتريك', samuel: 'صموئيل', anne: 'آن', ann: 'آن', anna: 'آنا', lee: 'لي', antoine: 'أنطوان', mathew: 'ماثيو', matthew: 'ماثيو', benjamin: 'بنجامين', philip: 'فيليب', michel: 'ميشيل', smith: 'سميث', van: 'فان', de: 'دي',
  jose: 'خوسيه', mary: 'ماري', jonathan: 'جوناثان', stephen: 'ستيفن', steven: 'ستيفن', nicholas: 'نيكولاس', andrew: 'أندرو', claire: 'كلير', victoria: 'فيكتوريا', ryan: 'رايان', rebecca: 'ريبيكا', kevin: 'كيفن', alexandra: 'ألكسندرا',
  santos: 'سانتوس', jessica: 'جيسيكا', silva: 'سيلفا', grace: 'غريس', jacob: 'جاكوب', wang: 'وانغ', perez: 'بيريز', pierre: 'بيير', simon: 'سيمون', francis: 'فرانسيس', andrea: 'أندريا', edward: 'إدوارد', rita: 'ريتا', fernandes: 'فرنانديز',
  elena: 'إيلينا', christian: 'كريستيان', nicola: 'نيكولا', francois: 'فرانسوا', garcia: 'غارسيا', carlos: 'كارلوس', rose: 'روز', lisa: 'ليزا', may: 'ماي', joshua: 'جوشوا', lauren: 'لورين', sabrina: 'سابرينا', ana: 'آنا',
  emma: 'إيما', olivia: 'أوليفيا', sophie: 'صوفي', sophia: 'صوفيا', chris: 'كريس', tom: 'توم', sam: 'سام', alex: 'أليكس', max: 'ماكس', jack: 'جاك', harry: 'هاري', oliver: 'أوليفر', emily: 'إيميلي', kate: 'كيت', catherine: 'كاثرين',
  // spelling variants and UAE / Gulf family names
  mohmmad: 'محمد', mohmad: 'محمد', mohamd: 'محمد', mouhamed: 'محمد', mohammedali: 'محمد علي', hilal: 'هلال', helal: 'هلال', zuhier: 'زهير', zuhair: 'زهير', zoheir: 'زهير', zuhayr: 'زهير',
  mansouri: 'منصوري', mansoori: 'منصوري', hemeiri: 'حميري', hamiri: 'حميري', humairi: 'حميري', nuaimi: 'نعيمي', naimi: 'نعيمي', shamsi: 'شامسي', ketbi: 'كتبي', kitbi: 'كتبي',
  mazrouei: 'مزروعي', mazrouie: 'مزروعي', mazroui: 'مزروعي', dhaheri: 'ظاهري', zaheri: 'ظاهري', suwaidi: 'سويدي', suwaydi: 'سويدي', falasi: 'فلاسي', falasy: 'فلاسي', marzooqi: 'مرزوقي', marzouqi: 'مرزوقي',
  hammadi: 'حمادي', kaabi: 'كعبي', kabi: 'كعبي', mheiri: 'مهيري', muhairi: 'مهيري', blooshi: 'بلوشي', balushi: 'بلوشي', baloushi: 'بلوشي', hashemi: 'هاشمي', hashmi: 'هاشمي', qasimi: 'قاسمي', qassimi: 'قاسمي',
  mansour2: 'منصور', ameri: 'عامري', amri: 'عامري', marri: 'مري', mansoury: 'منصوري', zaabi: 'زعابي', shehhi: 'شحي', shehi: 'شحي', tunaiji: 'طنيجي', mehairbi: 'محيربي', rumaithi: 'رميثي', romaithi: 'رميثي',
  otaiba: 'عتيبة', otaibi: 'عتيبي', qahtani: 'قحطاني', ghamdi: 'غامدي', zahrani: 'زهراني', harbi: 'حربي', mutairi: 'مطيري', anazi: 'عنزي', shammari: 'شمري', dosari: 'دوسري', tamimi: 'تميمي', masri: 'مصري',
  khoury: 'خوري', khouri: 'خوري', haddad: 'حداد', najjar: 'نجار', sabbagh: 'صباغ', hakim: 'حكيم', rahim: 'رحيم', raheem: 'رحيم', ghani: 'غني', latif: 'لطيف', lateef: 'لطيف', qadir: 'قادر', qader: 'قادر', kader: 'قادر',
  wahab: 'وهاب', razzaq: 'رزاق', razak: 'رزاق', jabbar: 'جبار', salam: 'سلام', khaliq: 'خالق', qayyum: 'قيوم', haq: 'حق', haque: 'حق', hai: 'حي', bari2: 'باري', mueen: 'معين', moin: 'معين', nasir2: 'ناصر', wahid: 'وحيد',
  issam: 'عصام', haytham2: 'هيثم', goush: 'غوش', askoufes: 'أسكوفيس', houyam: 'هيام', hiyam: 'هيام', dashan: 'دشان',
  carias: 'كارياس', joan: 'جوان', luis: 'لويس', juan: 'خوان', mario: 'ماريو', marco: 'ماركو', antonio: 'أنطونيو', ivan: 'إيفان', igor: 'إيغور', olga: 'أولغا', natalia: 'ناتاليا', irina: 'إيرينا', dmitry: 'دميتري', sergey: 'سيرغي'
};
// "AL" / "EL" + word → ال…  ;  ABDUL / ABDEL + word → عبد ال…
const AL = new Set(['al', 'el']);
const ABD = new Set(['abdul', 'abdel', 'abd', 'abdal']);
const SUN = 'تثدذرزسشصضطظلن';

function byRules(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  // digraphs first
  const map = [['sch', 'ش'], ['tch', 'تش'], ['sh', 'ش'], ['ch', 'تش'], ['kh', 'خ'], ['gh', 'غ'], ['th', 'ث'], ['dh', 'ذ'], ['ph', 'ف'], ['ck', 'ك'], ['qu', 'كو'], ['ou', 'و'], ['oo', 'و'], ['ee', 'ي'], ['ea', 'ي'], ['ie', 'ي'], ['ai', 'اي'], ['ay', 'اي'], ['ei', 'ي'], ['ey', 'ي'], ['au', 'و'], ['aw', 'او'], ['ow', 'او']];
  let out = '', i = 0;
  const V = c => 'aeiou'.includes(c);
  while (i < w.length) {
    const c = w[i], first = i === 0, last = i === w.length - 1;
    const dg = map.find(([k]) => w.startsWith(k, i));
    if (dg) { out += (first && /^[aeiou]/.test(dg[0]) ? 'أ' : '') + dg[1]; i += dg[0].length; continue; }
    if (c === w[i - 1] && !V(c)) { i += 1; continue; }                                    // double consonant: once
    let a;
    switch (c) {
      case 'a': a = first ? 'أ' : 'ا'; break;
      case 'e': a = first ? 'إ' : last ? (w.length > 3 ? '' : 'ي') : 'ي'; break;          // final e of "Marie" is silent
      case 'i': a = first ? 'إ' : 'ي'; break;
      case 'o': a = first ? 'أو' : 'و'; break;
      case 'u': a = first ? 'أو' : 'و'; break;
      case 'y': a = 'ي'; break;
      case 'b': a = 'ب'; break; case 'p': a = 'ب'; break; case 'd': a = 'د'; break; case 'f': a = 'ف'; break; case 'v': a = 'ف'; break;
      case 'c': a = 'eiy'.includes(w[i + 1] || '') ? 'س' : 'ك'; break;
      case 'g': a = 'غ'; break; case 'h': a = last && V(w[i - 1] || '') ? (w[i - 1] === 'a' ? '' : 'ه') : 'ه'; break;
      case 'j': a = 'ج'; break; case 'k': a = 'ك'; break; case 'l': a = 'ل'; break; case 'm': a = 'م'; break; case 'n': a = 'ن'; break;
      case 'q': a = 'ق'; break; case 'r': a = 'ر'; break;
      case 's': a = V(w[i - 1] || '') && V(w[i + 1] || '') ? 'ز' : 'س'; break;              // Lisa → ليزا
      case 't': a = 'ت'; break; case 'w': a = 'و'; break; case 'x': a = 'كس'; break; case 'z': a = 'ز'; break;
      default: a = '';
    }
    out += a; i += 1;
  }
  if (/ah$/.test(w)) out = out.replace(/ا$/, 'ة');
  return out.replace(/اا+/g, 'ا').replace(/يي+/g, 'ي').replace(/وو+/g, 'و');
}
function word(w) { const k = w.toLowerCase().replace(/[^a-z]/g, ''); return D[k] || byRules(k); }
const withAl = ar => { if (!ar) return ar; if (ar.startsWith('ال')) return ar; return 'ال' + ar.replace(/^[أإآ]/, 'ا'); };

// whole name: returns { text, guessed: [english words written by rules] }
function convert(name) {
  const parts = String(name || '').replace(/[^A-Za-z\s'-]/g, ' ').split(/[\s-]+/).filter(Boolean);
  const out = [], guessed = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].replace(/'/g, ''), k = p.toLowerCase();
    if (/^(mr|mrs|ms|miss|dr|jr|sr)$/.test(k)) continue;
    if ((AL.has(k) || ABD.has(k)) && parts[i + 1]) {
      const nk = parts[i + 1].replace(/'/g, '').toLowerCase(), n = word(nk);
      if (!D[nk]) guessed.push(parts[i + 1]);
      out.push((ABD.has(k) ? 'عبد' : '') + withAl(n)); i += 1; continue;
    }
    // Saiful / Shaiful Islam, Saif ul Islam → سيف الإسلام ; Noor ul Haq → نور الحق
    if (/^(saif|saiful|shaiful|saifu|sayful)$/.test(k) && /^islam$/i.test(parts[i + 1] || '')) { out.push('سيف الإسلام'); i += 1; continue; }
    if (/^(ul|ud|ur|al|el)$/.test((parts[i + 1] || '').toLowerCase()) && parts[i + 2] && i > 0 && false) { /* handled by AL rule */ }
    if (/^(ul|ud)$/.test(k) && parts[i + 1] && out.length) { const nk = parts[i + 1].replace(/'/g, '').toLowerCase(); if (!D[nk]) guessed.push(parts[i + 1]); out.push(withAl(word(nk))); i += 1; continue; }
    // ALxxxx / ELxxxx written together (ALHEMEIRI, ELSAYED)
    const m = /^(al|el)([a-z]{3,})$/.exec(k);
    if (!D[k] && m) { const n = word(m[2]); if (!D[m[2]]) guessed.push(p); out.push(withAl(n)); continue; }
    if (!D[k]) guessed.push(p);
    out.push(word(k));
  }
  return { text: out.join(' ').replace(/\s+/g, ' ').trim(), guessed };
}
root.TrNameAr = { convert, word, DICT: D };
})(typeof window !== 'undefined' ? window : globalThis);
