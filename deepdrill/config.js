/* DEEP DRILL — semua angka balance ada di sini.
 * Dimuat sebagai script klasik (bukan module) supaya jalan dari file://.
 * Simulator Node (sim/sim.js) memuat file yang sama. */
var CONFIG = {
  version: '0.2.0',
  tickHz: 10,

  tap: {
    basePower: 1,          // meter per strike sebelum pengali
    bitMult: 1.75,            // tiap level Drill Bit menggandakan tap
    rigShareBase: 0.0,     // porsi rig power yang ikut ke tap (naik lewat upgrade)
    holdFactor: 0.4,       // kekuatan auto-strike saat hold
    holdInterval: 0.12,    // detik antar auto-strike saat hold
    comboWindow: 0.45,     // jeda maksimum antar klik untuk mempertahankan combo
    comboMax: 100,
    comboBonusMax: 1.0,    // +100% pada combo penuh (x2)
    critChance: 0.05,
    critMult: 5,
    resonanceChance: 0.3,  // Crystal ke bawah: crit memicu crit lanjutan
    resonanceDecay: 0.6
  },

  overdrive: {
    unlockStratum: 1,      // index strata (Stone)
    chargePerTap: 1,
    chargeMax: 60,
    duration: 30,
    mult: 2
  },

  // from = kedalaman mulai (m). Hardness membagi kecepatan turun, richness mengali ore per meter.
  // deepScale (lapisan terakhir): hardness dan richness terus naik mengikuti (depth/from)^deepScale.
  strata: [
    { id: 'topsoil', name: 'TOPSOIL',  from: 0       , hardness: 1,   richness: 1,     wall: 0x5a4030, accent: 0x7a5a3a, fog: 0x1a1410, emissive: 0x000000, desc: 'Tanah lunak. Akar dan kerikil.' },
    { id: 'stone',   name: 'STONE',    from: 100     , hardness: 4,   richness: 4.8,     wall: 0x4a4a50, accent: 0x6a6a72, fog: 0x121216, emissive: 0x000000, desc: 'Batu abu. Retakan mulai terlihat.' },
    { id: 'iron',    name: 'IRON',     from: 700     , hardness: 16,   richness: 24,    wall: 0x5a3a2a, accent: 0x8a5030, fog: 0x160f0a, emissive: 0x000000, desc: 'Urat besi. Ore Vein mulai muncul.' },
    { id: 'gold',    name: 'GOLD',     from: 4000    , hardness: 64,   richness: 115.2,    wall: 0x4a4028, accent: 0xd4a020, fog: 0x14120a, emissive: 0x201800, desc: 'Bintik emas. Kantong gas mulai berbahaya.' },
    { id: 'crystal', name: 'CRYSTAL',  from: 25000   , hardness: 256,  richness: 563.2,   wall: 0x203a48, accent: 0x40e0f0, fog: 0x081418, emissive: 0x104050, desc: 'Kristal menyala. Crit bisa beresonansi.' },
    { id: 'magma',   name: 'MAGMA',    from: 150000   , hardness: 1024,  richness: 2662.4,   wall: 0x3a1a10, accent: 0xff6020, fog: 0x180804, emissive: 0x401000, desc: 'Panas. Bara berhamburan.' },
    { id: 'abyss',   name: 'ABYSS',    from: 900000  , hardness: 4096,  richness: 12288,  wall: 0x140c20, accent: 0x8040c0, fog: 0x06040a, emissive: 0x200a40, desc: 'Gelap total. Relic lebih sering.' },
    { id: 'void',    name: 'VOID',     from: 5000000 , hardness: 16384, richness: 57344, wall: 0x05050a, accent: 0xc0c0ff, fog: 0x000004, emissive: 0x101030, desc: 'Bintang di bawah kaki. Runtuhkan dan mulai lagi.', deepScale: 0.4 }
  ],

  // Rig: produksi pasif (m/s). cost naik costMult per unit. Milestone kepemilikan menggandakan output.
  rigCostMult: 1.22,
  rigMilestones: [25,50,100,200,300,400,500],
  rigMilestoneMult: 2,
  rigs: [
    { id: 'pick',      name: 'Pick Crew',    cost: 15,        power: 0.1,   unlockDepth: 0,      desc: 'Beberapa orang dengan beliung.' },
    { id: 'steam',     name: 'Steam Drill',  cost: 100,       power: 1,     unlockDepth: 40,     desc: 'Bor uap tua, berisik tapi jujur.' },
    { id: 'conveyor',  name: 'Conveyor',     cost: 1100,      power: 8,     unlockDepth: 100,    desc: 'Sabuk pengangkut. Ore tidak lagi dipanggul.' },
    { id: 'blast',     name: 'Blast Team',   cost: 12000,     power: 47,    unlockDepth: 500,    desc: 'Dinamit, dihitung dengan cermat. Biasanya.' },
    { id: 'laser',     name: 'Laser Bore',   cost: 130000,    power: 260,   unlockDepth: 2000,   desc: 'Memotong batu seperti mentega.' },
    { id: 'pump',      name: 'Magma Pump',   cost: 1400000,   power: 1400,  unlockDepth: 10000,  desc: 'Memompa lelehan ke permukaan.' },
    { id: 'resonator', name: 'Resonator',    cost: 20000000,  power: 7800,  unlockDepth: 50000,  desc: 'Menggetarkan batu sampai hancur sendiri.' },
    { id: 'siphon',    name: 'Void Siphon',  cost: 330000000, power: 44000, unlockDepth: 250000, desc: 'Menyedot sesuatu yang bukan materi.' }
  ],

  // Upgrade run (hilang saat collapse). cost = baseCost * costMult^level.
  upgrades: [
    { id: 'bit',   name: 'Drill Bit',   baseCost: 50,   costMult: 12,  maxLevel: 12, desc: 'Tap power x2 per level.' },
    { id: 'share', name: 'Linked Rig',  baseCost: 2000, costMult: 12,  maxLevel: 8,  desc: 'Tap mendapat +2% dari total rig power per level.', shareStep: 0.02 },
    { id: 'hard',  name: 'Carbide Tip', baseCost: 500,  costMult: 12, maxLevel: 5,  desc: 'Hardness efektif -8% per level.', hardStep: 0.08 }
  ],

  events: {
    vein: {
      unlockStratum: 2,          // Iron
      minInterval: 120, maxInterval: 300,
      lifetime: 6,
      rewardSecondsMin: 60, rewardSecondsMax: 120,
      minReward: 50
    },
    gas: {
      unlockStratum: 3,          // Gold
      minInterval: 480, maxInterval: 900,
      autoVentAfter: 20,
      igniteWinChance: 0.5,
      winSeconds: 600,
      loseFraction: 0.15,
      ventStallSeconds: 10
    }
  },

  collapse: {
    minDepth: 1000,
    divisor: 1000,
    exponent: 0.45,            // cores = floor((maxDepth/divisor)^exponent)
    corePowerBonus: 0.08,      // bonus power permanen = corePowerBonus * totalCores^corePowerExp
    corePowerExp: 0.75
  },

  // Core Tree. effect: tipe dan nilai per level.
  coreTree: [
    { id: 'p_power',  branch: 'POWER', name: 'Hardened Core',  cost: 1, costMult: 1.6, maxLevel: 10, effect: { type: 'powerMult', value: 0.25 }, desc: '+25% drill power per level.' },
    { id: 'p_crit',   branch: 'POWER', name: 'Fracture Sense', cost: 2, costMult: 1.8, maxLevel: 5,  effect: { type: 'critChance', value: 0.02 }, desc: '+2% peluang crit per level.' },
    { id: 'p_critm',  branch: 'POWER', name: 'Shatter',        cost: 3, costMult: 2.0, maxLevel: 4,  effect: { type: 'critMult', value: 2 }, desc: '+2x pengali crit per level.' },
    { id: 'y_ore',    branch: 'YIELD', name: 'Rich Seam',      cost: 1, costMult: 1.6, maxLevel: 10, effect: { type: 'oreMult', value: 0.25 }, desc: '+25% ore per level.' },
    { id: 'y_vein',   branch: 'YIELD', name: 'Vein Finder',    cost: 2, costMult: 1.8, maxLevel: 3,  effect: { type: 'veinFreq', value: 0.25 }, desc: 'Ore Vein 25% lebih sering per level.' },
    { id: 'y_veinr',  branch: 'YIELD', name: 'Motherlode',     cost: 3, costMult: 2.0, maxLevel: 3,  effect: { type: 'veinReward', value: 0.5 }, desc: 'Hadiah Vein +50% per level.' },
    { id: 't_cap',    branch: 'TIME',  name: 'Night Shift',    cost: 2, costMult: 1.7, maxLevel: 4,  effect: { type: 'offlineCapHours', value: 4 }, desc: 'Offline cap +4 jam per level.' },
    { id: 't_rate',   branch: 'TIME',  name: 'Skeleton Crew',  cost: 2, costMult: 1.7, maxLevel: 5,  effect: { type: 'offlineRate', value: 0.1 }, desc: 'Offline rate +10% per level.' },
    { id: 't_start',  branch: 'TIME',  name: 'Old Shaft',      cost: 4, costMult: 2.2, maxLevel: 3,  effect: { type: 'startDepthFrac', value: 0.1 }, desc: 'Run baru mulai di 10% dari depth maksimum per level.' },
    { id: 'a_vein',   branch: 'AUTO',  name: 'Vein Sensor',    cost: 4, costMult: 1,   maxLevel: 1,  effect: { type: 'autoVein', value: 1 }, desc: 'Ore Vein diklik otomatis.' },
    { id: 'a_buy',    branch: 'AUTO',  name: 'Foreman',        cost: 8, costMult: 1,   maxLevel: 1,  effect: { type: 'autoBuy', value: 1 }, desc: 'Membeli rig dengan balik modal tercepat secara otomatis.' },
    { id: 'a_kit',    branch: 'AUTO',  name: 'Starter Kit',    cost: 6, costMult: 2.5, maxLevel: 3,  effect: { type: 'startRigs', value: 5 }, desc: 'Run baru mulai dengan 5 unit tiap rig yang sudah terbuka, per level.' }
  ],

  offline: {
    baseRate: 0.5,
    baseCapHours: 8,
    minSeconds: 60             // di bawah ini tidak dianggap offline
  },

  save: {
    key: 'deepdrill_save_v1',
    autosaveSeconds: 10
  },

  visual: {
    ringsPerStratum: 30,       // tiap lapisan ditampilkan sebagai 30 ring, apa pun ketebalan nyatanya
    ringHeight: 2,
    shaftRadius: 6,
    maxVisibleRigsPerType: 12
  }
};
if (typeof module !== 'undefined') module.exports = CONFIG;
