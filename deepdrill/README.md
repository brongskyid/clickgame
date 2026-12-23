# DEEP DRILL

Idle game 3D offline untuk desktop. Bor sedalam mungkin, dunianya berubah tiap lapisan, runtuhkan poros demi bor yang lebih ganas.

## Main

Buka `index.html` langsung di browser desktop (Chrome, Edge, Firefox). Tidak butuh server, tidak butuh internet.

## Isi folder

| File | Keterangan |
|---|---|
| `index.html` | Layout dan overlay UI |
| `style.css` | Tampilan |
| `config.js` | Semua angka balance: lapisan, rig, upgrade, event, collapse, core tree, offline |
| `game.js` | Core logika (dipakai juga simulator) dan UI DOM |
| `render.js` | Scene Three.js: poros, bor, rig, partikel, permukaan |
| `audio.js` | SFX sintesis WebAudio, tanpa file audio |
| `three.min.js` | Three.js r159 build UMD (vendored; build ESM tidak bisa dimuat dari file://) |
| `sim/sim.js` | Simulator satu run: `node sim/sim.js [jam] [cps] [menitAktif]` |
| `sim/month.js` | Proyeksi 30 hari: `node sim/month.js [hari]` |

## Kontrol

Klik atau tahan di poros, atau `Space`. `1`-`8` beli rig (`Shift` x10, `Ctrl` max), `B` beli max semua, `O` overdrive, `C` collapse, `M` suara, `H` bantuan, `Esc` tutup.

## Save

Otomatis ke localStorage browser tiap 10 detik dan saat tab ditutup. Export/Import file JSON dari menu kanan bawah.

---

Dibuat oleh ANDI BINTORO
