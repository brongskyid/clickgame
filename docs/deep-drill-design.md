# DEEP DRILL — Dokumen Desain v0.2

> Setiap tap menurunkan bor. Semakin dalam, semakin kaya dan semakin asing dunianya. Runtuhkan poros kapan saja untuk mulai lagi dengan inti bor yang lebih ganas.

Keputusan dasar: idle game offline, desktop, 3D WebGL (Three.js vendored), standalone, target umur konten satu bulan.

---

## 1. Hook dan Prinsip

- **Satu kalimat tanpa kata 3D:** "Bor sedalam mungkin, dunianya berubah per lapisan, lalu korbankan semuanya demi bor yang lebih kuat."
- **3D adalah progress bar.** Poros tambang, lapisan batuan, dan rig yang terpasang di dinding menunjukkan progres tanpa perlu membaca angka.
- **Angka tetap di HTML.** Semua teks, tombol, tooltip di DOM overlay. 3D tidak pernah membawa informasi yang hanya bisa dibaca di 3D.
- **Semua kurva di `config.js`.** Kode tidak menyimpan angka balance.

## 2. Loop Inti

```
Tap / hold  ──► Drill Power (m/s) ──► Depth naik ──► Ore per meter (makin dalam makin kaya)
                     ▲                                        │
                     │                                        ▼
               Rig (auto m/s) ◄──────────── beli upgrade ◄── Ore
                     │
                     ▼
     Wall (~45-60 menit) ──► COLLAPSE ──► Cores ──► Core Tree (permanen) ──► run baru lebih cepat
```

Tiga stat utama:

| Stat | Sumber | Fungsi |
|---|---|---|
| Drill Power (m/s) | tap + rig | kecepatan turun, dibagi hardness lapisan |
| Depth (m) | akumulasi | menentukan lapisan, richness, dan Cores saat collapse |
| Ore | depth × richness lapisan | mata uang beli rig dan upgrade |

Depth bukan turunan dari ore. Keduanya saling dorong: makin dalam makin kaya per meter, tapi makin keras batunya.

## 3. Input Aktif (desktop)

- **Klik** = strike, Drill Power penuh × multiplier combo. Combo putus jika jeda > 450 ms, bonus bertahap sampai x2 di combo 100.
- **Hold mouse / Space** = auto-strike di 40% kekuatan. Anti lelah klik, tetap memberi alasan klik manual.
- **Crit** 5% dasar, x5 damage, kamera getar lebih besar, SFX berbeda.
- **Overdrive**: bar terisi oleh klik, penuh → tombol aktif → x2 semua produksi 30 detik. Alasan untuk hadir aktif di sesi 5-15 menit.
- Hotkey: `1-8` beli rig, `Shift` beli 10, `Ctrl` beli max, `B` beli max semua, `C` collapse (dengan konfirmasi).
- Tooltip hover wajib menampilkan **"balik modal dalam Xm Ys"**. Ini alat keputusan paling berguna di idle game dan hampir tidak ada yang melakukannya.

## 4. Lapisan (Strata)

Angka di bawah adalah hasil tuning simulator (`deepdrill/sim/`), bukan angka awal v0.1. Hardness naik x4 per lapisan, richness = hardness x rasio ringan (1 sampai 3.5), sehingga ore per detik hanya naik pelan dengan kedalaman sementara ore per meter naik tajam. Tanpa ini ekonomi meledak: pada angka v0.1 simulator mencapai Void dalam 8 menit.

| # | Lapisan | Depth (m) | Hardness | Richness | Visual | Mekanik baru |
|---|---|---|---|---|---|---|
| 1 | Topsoil | 0 - 100 | 1 | 1 | coklat | tutorial |
| 2 | Stone | 100 - 700 | 4 | 4.8 | abu | Overdrive terbuka |
| 3 | Iron | 700 - 4k | 16 | 24 | karat | Ore Vein |
| 4 | Gold | 4k - 25k | 64 | 115 | bintik emas | Gas Pocket |
| 5 | Crystal | 25k - 150k | 256 | 563 | sian menyala | Resonance (chain crit) |
| 6 | Magma | 150k - 900k | 1024 | 2662 | oranye, bara naik | — (Heat gauge ditunda) |
| 7 | Abyss | 900k - 5M | 4096 | 12288 | hitam ungu | — (Relic ditunda) |
| 8 | Void | 5M+ | 16384 x (depth/5M)^0.4 | mengikuti hardness | bintang | tanpa batas, makin keras |

Transisi lapisan = momen seremonial: flash layar, kamera tarik mundur sebentar, kartu nama "MEMASUKI: CRYSTAL", fanfare.

## 5. Rig (produksi pasif)

Delapan jenis. Cost multiplier **1.22** per unit (1.15 ala Cookie Clicker terbukti terlalu murah di simulator). Milestone kepemilikan 25 / 50 / 100 / 200 / 300 / 400 / 500 menggandakan output rig itu.

| # | Rig | Base cost (ore) | Base output (m/s) | Unlock (m) |
|---|---|---|---|---|
| 1 | Pick Crew | 15 | 0.1 | 0 |
| 2 | Steam Drill | 100 | 1 | 40 |
| 3 | Conveyor | 1.1k | 8 | 100 |
| 4 | Blast Team | 12k | 47 | 500 |
| 5 | Laser Bore | 130k | 260 | 2k |
| 6 | Magma Pump | 1.4M | 1.4k | 10k |
| 7 | Resonator | 20M | 7.8k | 50k |
| 8 | Void Siphon | 330M | 44k | 250k |

Upgrade run (hilang saat collapse): Drill Bit (tap x2/level, 12 level), Linked Rig (tap +2% rig power/level), Carbide Tip (hardness -8%/level).

## 6. Event (variable reward)

| Event | Frekuensi | Bentuk |
|---|---|---|
| Ore Vein | 1 per 2-5 menit | kantong menyala di dinding, klik dalam 6 detik → ore = 60-120 detik produksi |
| Gas Pocket | 1 per 8-15 menit, mulai Gold | pilihan: **Vent** (aman, produksi berhenti 10 detik) atau **Ignite** (50%: ore = 10 menit produksi, 50%: kehilangan 15% ore di tangan). DNA judi dari Click Upgrade |
| Relic | langka, naik per lapisan | koleksi permanen, tiap relic +1-3% bonus kecil, buku koleksi 40 slot = long tail |
| Resonance | lapisan Crystal+ | crit memicu crit beruntun, probabilitas menurun per rantai |

Tidak ada event negatif murni. Kerugian hanya datang dari pilihan pemain (Ignite). Idle game offline tidak butuh frustrasi acak.

## 7. Collapse (prestige lapis 1)

- Kapan saja, pemain meruntuhkan poros. Animasi: dinding runtuh dari bawah ke atas, debu, kamera naik ke permukaan.
- **Cores** = `floor( (maxDepth / 1000) ^ 0.45 )`. Bonus power permanen = `8% x totalCores^0.75` (sublinear; versi linear meledak di simulator menjadi jutaan Cores dalam 3 hari).
- Reset: ore, rig, upgrade run, depth. Dipertahankan: Cores, Core Tree, Relic, statistik, jejak permukaan.
- **Jejak permukaan permanen.** Tiap collapse menambah bangunan di markas permukaan (headframe lebih tinggi, gudang, menara). Pemain menahan collapse bukan karena multiplier, tapi karena mau melihat markas bertambah.

### Core Tree (permanen)

Pohon kecil 20-25 node, 4 cabang:

| Cabang | Contoh node |
|---|---|
| Power | +10% drill power per Core, crit chance, crit damage |
| Yield | +% ore, richness lapisan, vein lebih sering |
| Time | offline cap 8h → 12h → 24h, offline rate 50% → 75%, start depth |
| Automation | auto-buy rig, auto-collapse pada depth target, auto-klik vein |

Automation sengaja ditaruh di prestige: minggu pertama pemain main manual, minggu kedua game mulai bermain sendiri dan pemain naik ke level keputusan strategis.

## 8. Layer Konten Satu Bulan

| Waktu | Layer | Durasi siklus |
|---|---|---|
| Hari 1 | Rig + upgrade + strata 1-5, collapse pertama | menit - 1 jam |
| Hari 2-5 | Core Tree, Magma, Relic mulai, offline cap | jam - hari |
| Minggu 2 | **Challenges** terbuka setelah 5 collapse: run dengan modifier (tanpa klik, hardness x10, satu jenis rig saja, timer 20 menit). Hadiah: bonus permanen unik yang tidak ada di Core Tree | hari |
| Minggu 3-4 | **Site 2**: pindah lokasi bor. Urutan lapisan berbeda, palet berbeda, modifier global. Cores Site 1 dikonversi sebagian | minggu |
| Akhir | **Core of the World**: ending sungguhan di depth tertentu, credit, lalu endless mode | — |

Ending sungguhan itu penting. Idle game tanpa akhir terasa sia-sia saat ditinggalkan; dengan akhir, pemain menutupnya dengan puas dan merekomendasikan.

## 9. Offline dan Kembali

- Offline rate 50%, cap 8 jam, keduanya naik lewat Core Tree.
- Layar "Selamat datang kembali": kamera menampilkan **timelapse poros turun** sesuai depth yang dicapai saat absen, baru kemudian angka ore muncul dengan count-up easing. Dunia yang berubah lebih kuat daripada angka yang naik.
- Waktu offline dari jam lokal. Bisa dicurangi dengan mengubah jam sistem; diterima, karena single-player offline.

## 10. Juice (semua prosedural, tanpa aset)

- **SFX WebAudio**: dengung bor dengan pitch mengikuti Drill Power, thud strike, chime vein, rumble collapse, fanfare lapisan. Nol file audio.
- **Partikel**: debris saat strike (instanced points), debu konstan, bara di Magma, bintang di Void.
- **Kamera**: getar berskala crit, tarik mundur saat transisi lapisan, turun kontinu mengikuti depth.
- **Angka**: popup damage dengan easing, count-up pada angka besar, notasi K/M/B/T lalu aa/ab. Cukup `Number` sampai 1e308, tanpa library.
- **Cahaya**: satu directional + headlamp point light di bor. Emissive di Crystal ke bawah. Bloom dipalsukan dengan sprite additive, bukan post-processing (lihat 12).

## 11. Simulator Balance (alat yang paling menentukan "nagih")

Skrip Node headless yang memuat `config.js` yang sama, menjalankan bot greedy (beli rig dengan payoff tercepat, collapse saat Cores/jam maksimal), dan mencetak: waktu capai tiap lapisan, waktu collapse pertama/kedua/kelima, Cores per jam. Setiap perubahan angka dilihat dampaknya dalam detik, bukan main manual satu jam. Dibangun bersamaan dengan game, bukan setelahnya.

## 12. Teknis

**Struktur folder**

```
deepdrill/
  index.html     seluruh logika game dan render, inline
  style.css      overlay HTML
  config.js      window.CONFIG = { ... } semua kurva
  three.min.js   Three.js vendored, build UMD
```

**Jebakan file:// yang sudah diketahui**
- `fetch()` ke JSON lokal diblokir → `config.js` sebagai script klasik.
- `<script type="module" src>` lokal diblokir CORS di Chrome → semua script harus klasik (non-module). Karena itu Three.js harus **build UMD (r159 atau lebih lama)**, bukan ESM r160+. Addons ESM seperti `EffectComposer`/`UnrealBloomPass` tidak bisa dipakai → bloom dipalsukan dengan sprite additive dan emissive.
- Alternatif jika ingin Three.js terbaru: bundle satu kali menjadi satu file klasik. Keputusan: pakai UMD r159 dulu, upgrade kalau perlu.

**Render**
- Poros: ring dinding instanced, dipool dan didaur ulang saat kamera turun. Warna dan pola per lapisan lewat vertex color + noise di shader, bukan tekstur.
- Bor: kerucut low-poly, kecepatan putar = Drill Power, glow emissive.
- Target 60 fps di GPU terintegrasi. Setting kualitas partikel 3 tingkat, pembatas fps.
- `requestAnimationFrame` untuk render; logika game di tick tetap 10 Hz dan tidak bergantung frame.

**Save**
- `localStorage`, autosave 10 detik dan saat `beforeunload`.
- Export/import file JSON save dari menu. Desktop offline, pemain akan ingin backup.

## 12b. Hasil Simulator v0.2

Run pertama, 3 klik/detik selama 5 menit lalu idle: Stone 17 detik, Iron 2 menit, Gold 8 menit, Crystal 22 menit, Magma 48 menit, Abyss 1 jam 47 menit, Void 5,5 jam. Proyeksi 30 hari (3 sesi x 20 menit/hari): Void hari ke-4, lalu melambat ke ~700M m pada hari ke-30 dengan ~50 collapse. Kesimpulan jujur: v0.2 menopang 1 minggu pertama dengan baik; minggu 2-4 butuh Challenges dan Site 2 (bab 8), bukan tuning angka lagi.

## 13. Urutan Build

1. ~~**v0.1 Vertical slice**~~ dilewati, langsung v0.2.
2. **v0.2 Loop penuh** (SELESAI, `deepdrill/`): 8 rig, 8 lapisan, Vein, Gas Pocket, Collapse, Core Tree 12 node, offline + welcome-back timelapse, jejak permukaan, Overdrive, tooltip payoff, hotkey, export/import save, simulator run dan 30 hari.
3. **v0.3 Retensi**: Relic, Heat gauge Magma, polish visual rig dan permukaan, uji rasa 10 menit pertama oleh manusia.
4. **v0.4 Umur panjang**: Challenges, Site 2, ending.

Site 2 dan Challenges tidak dibangun sebelum loop collapse terbukti enak di v0.2. Kalau collapse tidak enak, konten tambahan hanya memperpanjang sesuatu yang tidak diinginkan.

## 14. Risiko yang Jujur

- Scope satu bulan konten = empat sistem terpisah (Core Tree, Relic, Challenges, Site 2). Masing-masing butuh balance. Disiplin pada urutan build adalah satu-satunya pelindung.
- 3D memakan waktu dev di depan dan tidak menyumbang retensi secara langsung. Alokasi: 30% render, 70% loop dan balance.
- Click Upgrade sudah idle clicker. Pembeda Deep Drill harus terasa dalam 2 menit pertama: turunnya kamera dan pergantian lapisan. Kalau 2 menit pertama terasa seperti Click Upgrade dengan latar 3D, berhenti dan perbaiki, jangan tambah fitur.

---

Dibuat oleh ANDI BINTORO
