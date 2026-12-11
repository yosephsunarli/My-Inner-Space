// "Pertanyaan pemantik": one surprise question per day, revealed by a tap. It is stored on the
// page as a number (its place in the list), so it shows in whichever language the app is in,
// and the user cannot edit it.
import { getLang } from './i18n.js';

const ID = [
  'Apa satu hal kecil yang bikin kamu senyum hari ini?',
  'Siapa orang yang paling sering kamu pikirin hari ini, dan kenapa?',
  'Kalau hari ini jadi judul film, judulnya apa?',
  'Apa yang pengin kamu bilang ke dirimu yang tadi pagi?',
  'Tiga hal yang kamu syukuri hari ini.',
  'Apa yang bikin kamu capek hari ini? Ada yang bisa dilepas?',
  'Momen paling lucu hari ini apa?',
  'Makanan apa yang kamu makan hari ini, dan gimana rasanya?',
  'Apa yang lagi kamu tunggu-tunggu minggu ini?',
  'Ada obrolan yang masih kepikiran sampai sekarang?',
  'Hal apa yang hari ini kamu kerjain lebih baik dari kemarin?',
  'Kalau bisa ulang satu momen hari ini, momen yang mana?',
  'Lagu apa yang paling cocok jadi soundtrack hari ini?',
  'Apa yang kamu pelajari hari ini, sekecil apa pun?',
  'Apa yang lagi bikin kamu khawatir? Tulis aja biar lega.',
  'Siapa yang pengin kamu ucapin terima kasih, dan buat apa?',
  'Gimana cuaca hari ini, dan gimana cuaca di hatimu?',
  'Kebiasaan apa yang lagi pengin kamu mulai?',
  'Apa yang kamu lakuin cuma buat dirimu sendiri hari ini?',
  'Ceritain satu tempat yang kamu datangi hari ini.',
  'Kalau dirimu 10 tahun lagi baca catatan ini, apa yang mau kamu sampaikan?',
  'Apa keputusan terbaik yang kamu ambil hari ini?',
  'Ada rencana yang batal hari ini? Gimana rasanya?',
  'Apa hal yang bikin kamu bangga sama dirimu belakangan ini?',
  'Tulis satu kalimat yang kamu dengar hari ini dan nempel di kepala.',
  'Kalau hari ini warna, warnanya apa?',
  'Siapa yang bikin harimu lebih ringan?',
  'Apa yang pengin kamu lakuin besok?',
  'Ada yang bikin kamu kesel hari ini? Ceritain dari sudut pandangmu.',
  'Kapan terakhir kali kamu ketawa sampai sakit perut?',
  'Apa hal sederhana yang dulu kamu anggap biasa, sekarang kamu kangenin?',
  'Ceritain satu kenangan masa kecil yang tiba-tiba keingat.',
  'Apa yang lagi kamu baca, tonton, atau dengerin akhir-akhir ini?',
  'Kalau punya satu jam ekstra hari ini, mau dipakai buat apa?',
  'Apa yang pengin kamu maafin, dari orang lain atau dirimu sendiri?',
  'Gimana badanmu hari ini? Cukup tidur? Cukup minum?',
  'Satu hal yang pengin kamu ubah dari rutinitasmu.',
  'Apa mimpi (yang pas tidur) terakhir yang kamu inget?',
  'Siapa yang udah lama gak kamu kabarin?',
  'Apa tujuan kecil buat minggu ini?',
  'Kalau hari ini dikasih nilai 1 sampai 10, berapa? Kenapa?',
  'Ceritain satu hal baik yang kamu lihat orang lain lakuin.',
  'Apa yang lagi kamu perjuangin sekarang?',
  'Barang apa yang paling sering kamu pakai hari ini?',
  'Kalimat penyemangat buat dirimu besok pagi.',
  'Apa yang bikin rumah (atau kamarmu) terasa nyaman?',
  'Kalau bisa ngobrol sama siapa pun hari ini, mau sama siapa?',
  'Apa yang kamu tunda-tunda, dan langkah kecil pertamanya apa?',
  'Tulis tentang seseorang yang kamu sayang tanpa nyebut namanya.',
  'Apa yang hari ini terasa lebih gampang dari yang kamu kira?',
];

const EN = [
  'What is one small thing that made you smile today?',
  'Who did you think about most today, and why?',
  'If today were a film, what would it be called?',
  'What would you like to tell the you of this morning?',
  'Three things you are grateful for today.',
  'What wore you out today? Is there something you can let go of?',
  'What was the funniest moment today?',
  'What did you eat today, and how was it?',
  'What are you looking forward to this week?',
  'Is there a conversation you are still thinking about?',
  'What did you do better today than yesterday?',
  'If you could replay one moment from today, which would it be?',
  'Which song would be the soundtrack of today?',
  'What did you learn today, however small?',
  'What is worrying you right now? Write it down and let it out.',
  'Who would you like to thank, and what for?',
  'What was the weather like today, and what is the weather like inside you?',
  'Which habit would you like to start?',
  'What did you do today just for yourself?',
  'Tell me about one place you went today.',
  'If you read this in 10 years, what would you want to say to yourself?',
  'What was the best decision you made today?',
  'Did a plan fall through today? How did it feel?',
  'What have you been proud of yourself for lately?',
  'Write down one sentence you heard today that stuck with you.',
  'If today were a colour, which colour would it be?',
  'Who made your day feel lighter?',
  'What would you like to do tomorrow?',
  'Did something annoy you today? Tell it from your side.',
  'When did you last laugh until your stomach hurt?',
  'What simple thing did you once take for granted that you miss now?',
  'Write about a childhood memory that suddenly came back to you.',
  'What have you been reading, watching or listening to lately?',
  'If you had one extra hour today, what would you use it for?',
  'What would you like to forgive, in someone else or in yourself?',
  'How is your body today? Enough sleep? Enough water?',
  'One thing you would like to change in your routine.',
  'What is the last dream (the sleeping kind) you remember?',
  'Who have you not checked in with for a long time?',
  'What is a small goal for this week?',
  'If you scored today from 1 to 10, what would it get? Why?',
  'Describe one kind thing you saw someone else do.',
  'What are you fighting for right now?',
  'Which thing did you use most today?',
  'A sentence to cheer yourself on tomorrow morning.',
  'What makes your home (or your room) feel cosy?',
  'If you could talk to anyone today, who would it be?',
  'What have you been putting off, and what is the first small step?',
  'Write about someone you love without saying their name.',
  'What turned out easier today than you expected?',
];

// Questions for a dream book's empty page.
const DREAM_ID = [
  'Kamu lagi di mana di mimpi itu?',
  'Siapa aja yang muncul? Kamu kenal mereka?',
  'Perasaan apa yang paling kuat di mimpi itu?',
  'Apa yang paling aneh atau nggak masuk akal?',
  'Gimana mimpinya berakhir, atau kamu kebangun pas bagian apa?',
  'Ada warna, suara, atau bau yang masih kamu ingat?',
  'Mimpi ini mirip sama kejadian atau pikiran kemarin?',
  'Kalau mimpi ini film, judulnya apa?',
  'Ada benda atau tempat yang muncul berulang?',
  'Kamu sadar lagi mimpi nggak? Bisa ngatur jalannya?',
  'Apa yang pengin kamu lakuin kalau bisa balik ke mimpi itu?',
  'Tulis aja potongan-potongan yang masih nyangkut, nggak usah urut.',
];
const DREAM_EN = [
  'Where were you in the dream?',
  'Who showed up? Did you know them?',
  'What was the strongest feeling in the dream?',
  'What was the strangest or least logical part?',
  'How did it end, or where did you wake up?',
  'Any colours, sounds or smells you still remember?',
  'Is it like something that happened or that you thought about yesterday?',
  'If this dream were a film, what would it be called?',
  'Was there a thing or a place that kept coming back?',
  'Did you know you were dreaming? Could you steer it?',
  'What would you do if you could go back into that dream?',
  'Just write the bits that stuck, in any order.',
];
const SETS = { day: [ID, EN], dream: [DREAM_ID, DREAM_EN] };
const listOf = (set) => SETS[set] || SETS.day;

export const PROMPT_COUNT = ID.length;

// set: 'day' (default) or 'dream'
export function promptText(i, set) {
  const [id, en] = listOf(set);
  const list = getLang() === 'en' ? en : id;
  return list[i] ?? list[0];
}

// The question shown on an empty page: stable for a date (optionally skipping recent ones).
export function pickPrompt(dateStr, recent = [], set) {
  const [list] = listOf(set);
  let n = 0;
  for (const c of dateStr) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const used = new Set(recent);
  for (let k = 0; k < list.length; k++) {
    const i = (n + k) % list.length;
    if (!used.has(i)) return i;
  }
  return n % list.length;
}

// Another question, never the same one twice in a row.
export function randomPrompt(except = -1, set) {
  const [list] = listOf(set);
  let i = Math.floor(Math.random() * list.length);
  if (i === except) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  return i;
}

// for tests: both languages must line up one to one
export const _lists = { ID, EN, DREAM_ID, DREAM_EN };
