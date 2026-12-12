# My Inner Space

*Every thought has a space.*

(Nama lama: Lembar. Folder, nama database di HP, dan kunci penyimpanan masih pakai "lembar" biar catatan
yang sudah ada tidak hilang. File cadangan lama tetap bisa dipulihkan.)

Diari harian mobile-first, tanpa iklan dan tanpa langganan. Catatan disimpan di HP (offline) dan
disinkron ke **folder tersembunyi di Google Drive milik sendiri** (tidak ada server/database sendiri).

## Fitur v0.12

- Kalender bulanan, emoji mood tampil di tiap tanggal; tanggal yang ditulis tanpa mood dapat tanda pena kecil
  (geser kiri/kanan, panah, atau ketuk nama bulan buat pemilih bulan & tahun)
- Satu catatan per hari per buku: judul, mood, isi WYSIWYG (tebal, miring, garis bawah, stabilo,
  subjudul, daftar, daftar centang, kutipan, undo/redo)
- Jenis & ukuran huruf di toolbar bawah (tombol Aa dan ukuran), bisa dicampur dalam satu catatan:
  6 huruf (Klasik, Modern, Tangan rapi, Tulisan tangan, Imut, Mesin ketik) × 4 ukuran. Teks tetap di garis kertas
- Bar atas halaman nulis: nama buku yang lagi dibuka (ketuk buat pindah buku, tanggalnya tetap) dengan
  "Menyimpan…" / "Tersimpan" di bawahnya, di sebelah tombol kembali; lalu bahasa dan tombol tempat sampah
- Toolbar satu baris yang bisa digeser; panah oranye di pinggir nunjukin masih ada tombol (bisa diketuk), dan
  3 kali pertama dibuka toolbar-nya geser sendiri sebentar. Baris pilihan huruf/ukuran dan kategori stiker
  juga punya panah yang sama
- Margin kiri sama 18 px di semua latar (kertas bergaris nggak pakai garis merah lagi)
- Foto: ditempel bebas kayak stiker, gaya foto cetak (pinggiran putih, bayangan). Geser, ubah ukuran
  (20–100% lebar halaman), putar, hapus. Dikecilkan ke 1080 px WebP; bisa juga tempel/drag. Halaman memanjang
  sendiri kalau foto/stiker ditaruh di bawah. Foto lama yang ada di dalam tulisan tetap tampil
- Stiker: 9 paket emoji (gaya stiker potong: hewan, ekspresi, sayang, alam, jajan, seru, jalan-jalan,
  sehari-hari, seni) + 12 stiker tulisan ("Hari ini", "Semangat!", dll., ikut bahasa aplikasi) + 12 selotip washi. Ditempel bebas di mana aja di halaman:
  ketuk buat milih, geser buat mindahin, tarik bulatan oranye buat ubah ukuran/putar, × buat copot.
  Maks 30 stiker + foto per halaman (foto selalu di bawah stiker); posisinya ikut lebar halaman jadi sama
  di HP dan laptop
- Audio: rekam pakai mikrofon (maks 5 menit, Opus 32 kbps) atau pilih file audio (maks 4 MB). Pas rekam,
  lingkaran di tombol membesar ikut kerasnya suara; rekaman yang sama sekali nggak ada suaranya ditolak
  dengan pesan. Muncul jadi kartu pemutar di dalam catatan (putar/jeda, geser posisi, hapus), diputar lewat
  blob URL. Disimpan di dalam catatan kayak foto
- Video: pilih video dari galeri/kamera (maks 100 MB). Muncul jadi kartu dengan gambar depan + durasi, diputar
  di tempat. File videonya disimpan terpisah dari catatan (IndexedDB `media`), jadi halaman tetap ringan; di
  Google Drive tiap video jadi file sendiri (`media_<id>`), diunggah sekali, dan di HP lain baru diunduh pas
  diputar. Video yang udah nggak dipakai halaman mana pun dibuang setelah 2 hari (di HP) / seminggu (di Drive).
  Ikut masuk file cadangan
- Cuaca & lokasi: catatan **hari ini** otomatis dapat cuaca + nama tempat begitu mulai ditulis (bisa dimatikan
  di Atur → Catatan). Tombol awan di toolbar buat ambil ulang ("Pakai lokasi sekarang"), ganti nama tempat,
  pilih cuaca/suhu sendiri, atau hapus. Ikon cuaca + suhu tampil besar di sebelah tanggal, nama tempat di bawahnya. Untuk tanggal lain cuacanya cuaca hari itu (Open-Meteo, arsip untuk
  yang lama). Gratis tanpa API key: Open-Meteo (cuaca) + BigDataCloud (nama tempat). Yang dikirim ke sana cuma
  koordinat yang dibulatkan (±1 km); yang disimpan cuma nama tempat + koordinat ±1 km. Tampil juga di kartu Kenangan
- Latar kertas: 26 pilihan + foto sendiri, untuk satu catatan atau seluruh buku. Termasuk 8 tema gambar
  (SVG di CSS, tanpa file): Senja, Laut, Pantai, Gunung, Bukit hijau, Pelangi, Konfeti, Warna-warni, dan
  kertas sehari-hari: Buku tulis (garis + pinggir merah), Lavender, Piknik, Bintang, Tapak kucing, Awan, Kopi, Hujan
- Banyak buku diari, dipajang di **rak buku kayu**: ketuk buku → keluar dari rak & muter nunjukin
  sampulnya → "Buka buku" → sampul kebuka dan masuk ke kalender buku itu
  Kalau lemarinya muat satu layar, halamannya ga bisa di-scroll; di layar pendek buku & raknya dikecilin
  secukupnya (paling kecil 70%) biar muat, kalau tetap ga muat ukurannya normal dan bisa di-scroll
- Menu nama buku di kiri atas ("Buku & bab"): semua buku plus Bab hidup, masing-masing dengan tanda jenisnya
  (Diari / Buku mimpi / Buku gambar / Bab); pilih buku → ganti buku, pilih bab → buka halaman bab (selama halaman bab kebuka,
  nama di kiri atas jadi nama bab itu)
- Sampul bisa diatur: 14 warna + warna bebas, 15 motif (linen, polos, kulit, polkadot, garis miring,
  kotak-kotak, bunga, bintang, marmer, hati, daun, ombak, zigzag, awan, tartan) atau foto sendiri, plus stiker emoji; tiap buku juga punya
  latar halaman bawaan sendiri
- Bisa pilih layar pertama pas dibuka: Kalender atau Rak buku (menu Atur → Tampilan)
- Kolom tag sendiri di bawah judul (kayak tag di blog/forum): ketik kata lalu Enter, koma, atau spasi;
  muncul saran dari tag yang pernah dipakai; maksimal 10 tag per catatan. Semua tag ada di tab Cari
  (ketuk buat lihat catatannya), atau cari `#liburan`
- **Orang**: kolom sendiri di bawah tag ("Sama siapa?"). Ketik nama lalu Enter atau koma (nama boleh pakai spasi,
  misal "Tante Ani"); muncul saran dari orang yang pernah ditulis, dan ejaan yang udah dipakai ikut ("ayu" jadi "Ayu").
  Tiap orang dapat bulatan inisial dengan warnanya sendiri. Maks 20 orang per catatan. Satu orang = satu nama
  tanpa beda huruf besar/kecil/aksen (`Zoë` = `zoe`)
- **Favorit**: bintang di sebelah judul. Catatan favorit dapat bintang kecil di pojok tanggal kalender, di kartu
  catatan, kartu Kenangan, dan hasil cari
- Cari kata di semua buku, `#tag`, atau `@orang` (`@tanteani` atau `@tante` juga ketemu); nama orang juga
  ikut dicari pas ngetik kata biasa. Di bawah kotak cari ada baris yang bisa digeser: **★ Favorit** lalu semua
  orang (paling sering ditulis duluan). Ketuk orang → kartu orang itu: berapa catatan, sejak kapan, mood yang
  paling sering pas bareng dia, dan tombol pensil buat ganti nama (sekaligus di semua catatan; kalau namanya
  sama dengan orang lain, dua-duanya digabung). Tombol kembali di HP balik ke pencarian yang sama
- Halaman Mood: kartu "Orang di bulan ini" (siapa aja yang ditulis bulan itu + mood yang paling sering bareng
  dia); ketuk buat buka catatan-catatannya
- Kenangan (seminggu / sebulan / 6 bulan / N tahun lalu, plus kenangan acak) dan streak menulis
- Halaman Mood: jumlah tiap mood, grafik naik-turun, "setahun dalam warna"; bulan dipilih pakai panah
  atau ketuk nama bulan buat buka pemilih bulan & tahun
- Pertanyaan pemantik (50, ID + EN): muncul di halaman kosong dengan tombol "Pakai" dan ganti pertanyaan,
  plus tombol lampu di toolbar ("Butuh ide nulis?")
- Bahasa Indonesia / English: tombol ID/EN di header semua tab, di halaman catatan, dan di layar pembuka.
  Isi diari tidak diterjemahkan; nama buku bawaan ("Diari Harian" / "Daily Diary") ikut bahasa selama belum diganti
- Ngetik pakai suara (ikut bahasa app, Chrome/Edge/Safari)
- Kunci PIN 4 angka (cuma di HP itu; mengunci layar, **bukan** enkripsi)
- Tema terang/gelap, Animasi nyala/mati (per perangkat; kalau mati semua gerakan berhenti dan blur di bar atas
  dihilangin biar HP lama tetap lancar; ikut juga setelan "kurangi gerakan" di HP), unduh/pulihkan cadangan `.json`
- Bisa di-install ke layar utama (PWA) dan dibuka offline. Di browser yang bisa install (Chrome, Edge, Samsung Internet)
  muncul bar "Pasang" di semua layar kecuali halaman nulis & rekap (× buat sembunyiin selamanya) dan kartu Aplikasi di Atur, yang buka prompt install
  bawaan browser; di iPhone/iPad tombolnya nunjukin langkah Bagikan → Tambah ke Layar Utama. Kalau di-install,
  tarik-ke-bawah buat refresh dimatikan
- Tombol back HP kayak app biasa: dari tab mana pun balik ke layar pertama (Kalender atau Rak, sesuai Atur →
  Tampilan), back di layar pertama keluar dari app. Halaman catatan balik ke layar asalnya; lembar pilihan dan
  sampul buku di rak ketutup dulu. Riwayat browser dijaga pendek: layar pertama → tab lain → halaman
- Tutorial singkat sekali per halaman (Kalender, Rak, Cari, Mood, Atur, halaman nulis) pas pertama dibuka:
  sorotan ke tombol utama, 1–4 langkah, bisa dilewati. Atur → "Lihat tutorial lagi" buat munculin ulang
- **Buku mimpi**: "Buku baru" itu satu lembar: jenis (Diari/Mimpi/Gambar), nama, dan semua pilihan sampul + latar kertas,
  tombol Bikin nempel di bawah; bukunya baru dibuat pas Bikin ditekan. Buku mimpi langsung bersampul malam (biru tua,
  bintang, 🌙, kertas langit), pertanyaannya soal mimpi, tag siap pakai (mimpi-buruk, lucid, berulang, terbang,
  jatuh, dikejar, aneh), mood-nya "Pas bangun", tombol suara & audio di depan toolbar, tombolnya "Catat mimpi".
  Tahan ikon app (setelah di-install) → shortcut **Catat mimpi** (buka halaman hari ini di buku mimpi, dibikin
  kalau belum ada) dan **Tulis hari ini**
- **Buku gambar** (jenis buku ketiga, sampul kuning polkadot 🎨, kertas krem): tiap halaman punya kertas gambar di atas
  dan tulisan singkat di bawahnya; tanggal, mood, judul, tag, orang, stiker, foto tetap sama kayak diari. Ketuk
  kertasnya / tombol **Gambar** → mode gambar: toolbar ganti jadi alat gambar (pena, kuas — tebal-tipis ikut tekanan
  stylus, kalau pakai jari ikut kecepatan —, stabilo transparan, penghapus, ember cat, garis, kotak, lingkaran),
  12 warna + warna lain, 3 ukuran, undo/redo (Ctrl+Z / Ctrl+Shift+Z), hapus semua, latar kertas gambar per halaman
  (polos / garis / titik / kotak); kertasnya satu lembar (4:5). Satu jari gambar,
  dua jari geser halaman; **Selesai**, Esc, atau tombol back HP keluar dari mode gambar. Gambarnya disimpan sebagai
  satu gambar (webp, 1200 px lebar, latar tembus pandang) di halaman itu dan ikut sync/backup; muncul juga di foto
  Bab hidup dan rekap tahunan. Hari yang ada gambarnya ditandai kuas di kalender
- **Bab hidup** (rak sendiri di lemari, berdiri kayak buku dengan stiker tahun mulainya; diketuk keluar dari rak dan dibuka kayak buku; kalau penuh nyambung ke rak berikutnya): babak hidup dengan nama, bulan mulai–selesai (atau "masih berjalan"),
  sampul dengan pilihan yang sama persis kayak sampul buku (warna + warna lain, motif atau foto, stiker). Tiap bab punya tag sendiri dari namanya (Bab "Kuliah" → #kuliah, bentrok → #kuliah-2);
  halaman bertag itu (dari buku mana pun) yang masuk. Tag-nya ditambah dari kolom tag di tiap halaman: tag bab pakai warna sampul
  bab-nya + ikon bab, dan tag bab yang periodenya pas muncul paling atas di saran. Bab dari sebelum v0.12.4 otomatis dapat tag-nya dan halaman di
  periodenya ikut dikasih tag, jadi isinya nggak berubah. Isi bab: jumlah halaman &
  kata, mood paling sering, foto-fotonya, daftar halamannya. Plus cerita bab dan momen penting (garis waktu).
  Bab boleh tumpang tindih
- **Surat ke masa depan** (rak paling bawah di lemari: tumpukan amplop bersegel + catatan kecil; diketuk, amplop paling atas
  terbang ke tengah, segelnya lepas, tutupnya kebuka, suratnya keluar, lalu masuk ke halaman Surat — ketuk buat lewatin): tulis surat, pilih dibuka 1 bulan / 6 bulan / 1 tahun / 5 tahun /
  tanggal sendiri, lalu disegel: isinya nggak bisa dibaca sebelum harinya. Ada tombol pengingat Google Calendar
  (cuma tanggal + judul umum, isi surat nggak ikut). Pas harinya, surat muncul di atas kalender dan dibuka
  dengan animasi amplop. Draf surat yang belum disegel disimpan di HP
- **Rekap tahunan** (tab Mood): tahun ini mulai 1 Desember, tahun-tahun lalu kapan aja. Kartu-kartu yang bisa
  digeser (atau ketuk kanan/kiri): jumlah halaman & hari, kata + halaman terpanjang, ritme per bulan + rekor
  beruntun, mood, orang, tag, tempat & cuaca, foto (foto yang ditempel di halaman), favorit, mimpi, bab & surat. Semua dihitung di HP, tanpa AI.
  "Bagikan gambar" bikin satu gambar ringkasan (angka + mood, tanpa nama orang/tag)
- Atur → **Traktir kopi** (Ko-fi) di bawah versi
- **Tampilan lebar** (tablet landscape & PC, mulai 900 px lebar dan 560 px tinggi; HP yang dimiringin tetap tampilan HP):
  tab bar jadi menu samping di kiri (Atur di bawah), Kalender jadi dua kolom (kalender + streak | kenangan +
  halaman bulan ini), Mood & Atur kartunya dua kolom, hasil Cari dua kolom,
  halaman bab & surat selebar bacaan (760 px). Halaman nulis: menu samping tetap ada, kertas di tengah (maks 680 px)
  dengan toolbar nempel di bawahnya, dan di sebelah kirinya ada kalender kecil + daftar halaman bulan itu
  (klik hari lain = pindah halaman di tempat, tombol back tetap balik ke beranda). Di 900–1100 px menu samping
  jadi ikon aja. Lembar pilihan jadi jendela di tengah (surat 640 px, sampul 560 px)
- **Pintasan keyboard**: `/` atau Ctrl/⌘+K cari, `N` tulis hari ini, ← → ganti bulan, Ctrl/⌘+S simpan sekarang,
  `?` daftar pintasan (juga ada di Atur, cuma di layar lebar). Gak jalan selagi ngetik atau ada jendela kebuka

## Jalanin di laptop

```powershell
npm install
npm run dev
```

Buka http://localhost:5180 (port-nya sengaja tetap, karena Google cuma menerima alamat yang didaftarkan).

`npm test` menjalankan tes sinkron (dua "HP" + Drive palsu), tes helper login (Google palsu), tes cuaca, tes tanggal/streak, dan tes sampul.

## Setel login Google (sekali aja)

Tanpa ini aplikasinya tetap jalan, tapi catatan cuma ada di HP itu.

1. Buka https://console.cloud.google.com, bikin project baru (misal "My Inner Space").
2. **APIs & Services → Library** → cari **Google Drive API** → Enable.
3. **Google Auth Platform → Branding**: isi nama aplikasi ("My Inner Space") dan email kamu.
4. **Audience**: pilih *External*, lalu tekan **Publish app** (status *In production*). Scope yang dipakai
   tergolong non-sensitive, jadi biasanya tidak perlu review Google. Kalau dibiarkan *Testing*, cuma email di
   *Test users* yang bisa login **dan** login otomatisnya putus tiap 7 hari.
5. **Data Access → Add or remove scopes**: centang
   `.../auth/drive.appdata`, `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`.
6. **Clients → Create client** → tipe *Web application*. Di *Authorized JavaScript origins* isi:
   - `http://localhost:5180`
   - `https://myinnerspace.netlify.app`

   Di *Authorized redirect URIs* isi (persis, termasuk `/auth.html`):
   - `https://myinnerspace.netlify.app/auth.html`
   - `http://localhost:5180/auth.html` (cuma kalau mau nyoba helper dari laptop)
7. Salin **Client ID** (yang berakhiran `.apps.googleusercontent.com`). Client ID boleh publik.
   Bikin file `.env.local` di folder ini:

   ```
   VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
   ```

   lalu jalankan ulang `npm run dev`.
8. Di Netlify (project **myinnerspace**): **Project configuration → Environment variables**, tambah:
   - `VITE_GOOGLE_CLIENT_ID` = Client ID tadi
   - `GOOGLE_CLIENT_SECRET` = **Client secret** dari client yang sama. Centang *Contains secret values*.
     Ini cuma dibaca helper login di server, nggak pernah masuk ke app. Jangan ditaruh di `.env.local`,
     jangan di-commit, jangan dikirim lewat chat.

   lalu deploy ulang (Deploys → Trigger deploy).

### Cara kerja sinkron

- Semua tulisan disimpan dulu di HP (IndexedDB), jadi tetap jalan tanpa internet.
- Selama login Google masih aktif, perubahan dikirim otomatis beberapa detik setelah berhenti mengetik.
- Login lewat **helper** `/api/google-token` (Netlify Function, `netlify/functions/google-token.mjs`):
  tombol "Masuk dengan Google" langsung membuka **halaman login Google sendiri** di jendela baru (tanpa memuat
  script Google ~110 KB, jadi tetap bisa di koneksi 10 KB/s; kalau jendela baru diblokir, pakai jendela yang
  sama). Google mengirim *kode* ke `/auth.html` (halaman kecil di `public/`), yang menyerahkannya ke app
  (BroadcastChannel + localStorage, dicek `state`-nya) lalu menutup diri. Helper menukar kode itu pakai client secret jadi token akses (1 jam) + refresh token.
  Refresh token **tidak disimpan di server**: dikunci (AES-256-GCM, kuncinya diturunkan dari client secret)
  lalu disimpan di HP. Kalau token akses habis, HP kirim balik gembok itu dan dapat token baru, jadi sinkron
  jalan terus tanpa ketuk. Logout mencabut refresh token di Google. Tanpa database.
- Kalau helper belum disetel (misal `npm run dev` di laptop, atau `GOOGLE_CLIENT_SECRET` kosong), app pakai
  cara lama: token cuma 1 jam, lalu chip di pojok kanan atas jadi **"Ketuk untuk sinkron"** (satu ketukan,
  jendela Google muncul sebentar lalu menutup sendiri). Buat nyoba helper di laptop: isi
  `VITE_AUTH_URL=https://myinnerspace.netlify.app/api/google-token` di `.env.local`.
- Isi Drive: `books.json`, `chapters.json` (bab hidup), `letters.json` (surat) + satu file `entry_<buku>_<tanggal>.json` per catatan + `media_<id>` per video, di *appDataFolder*
  (tidak kelihatan di Drive biasa; ukurannya bisa dilihat di Drive → Setelan → Kelola aplikasi).
- Kalau dua HP mengubah catatan yang sama sebelum sempat sinkron, yang **terakhir diubah** yang dipakai.
- Koneksi lemah (misal 4G ~10 KB/s): tiap request ke Drive yang putus/macet dicoba lagi (3x, jeda 2/5/12 detik;
  dianggap macet setelah 60 detik + waktu kirim di 2 KB/s). Catatan yang gagal nggak membatalkan yang lain: yang
  sudah lewat tetap tersimpan, sisanya ikut sinkron berikutnya. Setelah sinkron gagal, app mencoba lagi sendiri
  (20 dtk, 1 mnt, 3 mnt, lalu tiap 10 mnt); chip-nya bilang **"Mencoba lagi…"**. Kalau browser bilang koneksinya
  lambat (`navigator.connection`, Android/Chrome), catatan dikirim satu per satu dan **video ditunda** sampai
  koneksi bagus. HP baru menerima catatan yang terakhir ditulis dulu.

## Deploy ke Netlify

Live di **https://myinnerspace.netlify.app** (project Netlify `myinnerspace`). `netlify.toml` sudah ada
(build `npm run build`, folder `dist`, function di `netlify/functions`). Biar tiap push ke `main` otomatis
deploy: dashboard Netlify → project → **Project configuration → Build & deploy → Link repository** →
GitHub → `yosephsunarli/My-Inner-Space`, branch `main`.

## Struktur

```
src/main.js          kerangka app, router (#/, #/rak, #/tulis/YYYY-MM-DD, #/cari?q=&p=orang&fav=1, #/mood, #/atur,
                     #/bab/<id>, #/surat, #/rekap/<tahun>, shortcut #/mimpi & #/hari-ini) + riwayat buat tombol back, kunci, sinkron
src/install.js       tombol "Pasang" (prompt install browser, atau langkah iPhone)
src/tour.js          tutorial sekali per halaman (sorotan + kartu, isinya di strings.js tour.*)
src/store.js         IndexedDB + indeks di memori
src/sync.js          algoritma sinkron (murni, dites di tests/sync.test.mjs) + pengatur status
src/drive.js         klien Google Drive v3 (appDataFolder, multipart/resumable upload)
src/google.js        login Google Identity Services (kode + helper, atau token 1 jam kalau helper belum ada)
src/weather.js       cuaca (Open-Meteo) + nama tempat (BigDataCloud)
src/video.js         kartu video di editor; file videonya di IndexedDB "media"
netlify/functions/   google-token.mjs: helper login (tukar kode, perpanjang token, cabut)
src/editor.js        TipTap (ProseMirror)
src/views/*.js       halaman: rak buku (+ editor sampul), kalender, catatan, cari, mood, atur,
                     chapter.js (bab hidup), letters.js (surat), recap.js (rekap tahunan),
                     sidecal.js (kalender di samping halaman nulis, layar lebar)
src/cover.js         warna, motif, stiker & foto sampul buku
src/textstyle.js     daftar huruf & ukuran (tanda "font"/"size" di editor.js)
src/stickers.js      stiker & foto di halaman (pilih, tempel, geser, ubah ukuran/putar)
src/audio.js         klip audio: rekam / pilih file, dan kartu pemutar di editor
src/i18n.js          t(kunci) + ganti bahasa; src/strings.js semua teks app [Indonesia, English]
src/prompts.js       50 pertanyaan pemantik (ID + EN, urutannya sama)
tools/               cdp.mjs (Chrome headless), icons.mjs (bikin ikon PNG), shot-lock.mjs
```
