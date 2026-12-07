// WARUNG SENJA — a point-and-click adventure in one canvas.
// You run a small coffee warung at dusk. Find the drawer key, brew coffee and serve
// three customers before the sun sets. Every hotspot is drawn and labelled; every
// object answers a click with a message, a dialogue line or a state change.
// Node-free in the browser: plain ES modules, no libraries, no network requests.

const W = 960;
const H = 540;
const START_SECONDS = 90;
const CUSTOMERS_TO_WIN = 3;
const COFFEE_PRICE = 15000;

// Deterministic little RNG so a shot always draws the same frame for a seed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
const SEED = Number(params.get('seed') || '1') || 1;
const rng = mulberry32(SEED);

// ---- state ---------------------------------------------------------------
const state = {
  screen: 'title', // title | play | win | lose
  timeLeft: START_SECONDS,
  served: 0,
  coins: 0,
  key: false,
  hasCup: false,
  cupFilled: false,
  drawerOpen: false,
  catMoved: false,
  radioOn: false,
  dialogue: null, // { who, text }
  message: '',
  messageAt: 0,
  hover: null,
  customerIndex: 0, // which of the three customers is at the counter
  customerGone: false,
  selected: null, // inventory slot selected by click: 'key' | 'coin' | null
};

const CUSTOMERS = [
  { name: 'Pak RT', shirt: '#3f7d5a', skin: '#e8b98a', line: 'Kopi tubruk satu!' },
  { name: 'Bu Sari', shirt: '#b0497a', skin: '#d99a6c', line: 'Kopi panas, ya!' },
  { name: 'Mas Joni', shirt: '#3a5a9e', skin: '#e8b98a', line: 'Kopi tanpa gula!' },
];

function say(who, text) {
  state.dialogue = { who, text };
}
function toast(text) {
  state.message = text;
  state.messageAt = performance.now();
}

// ---- canvas --------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
}
addEventListener('resize', fitCanvas);
fitCanvas();

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align = 'left', weight = '700') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function pillLabel(label, x, y) {
  ctx.font = '700 17px "Trebuchet MS", Verdana, sans-serif';
  const w = ctx.measureText(label).width + 18;
  ctx.fillStyle = 'rgba(20,12,20,0.85)';
  rr(x - w / 2, y - 13, w, 26, 13);
  ctx.fill();
  ctx.strokeStyle = '#ffd76b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(label, x, y + 1, 17, '#ffd76b', 'center');
}

// ---- the warung scene ----------------------------------------------------
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, 330);
  g.addColorStop(0, '#5b2a63');
  g.addColorStop(0.45, '#c65a4e');
  g.addColorStop(0.8, '#ff9a3c');
  g.addColorStop(1, '#ffc46b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 330);
  // stars fading in as dusk deepens
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 26; i += 1) {
    const x = (rng() * W) | 0;
    const y = (rng() * 130) | 0;
    ctx.fillRect(x, y, 2, 2);
  }
  // the sinking sun: lower as timeLeft falls
  const sink = 1 - state.timeLeft / START_SECONDS;
  const sunY = 96 + sink * 150;
  const sg = ctx.createRadialGradient(800, sunY, 8, 800, sunY, 74);
  sg.addColorStop(0, 'rgba(255,225,120,0.95)');
  sg.addColorStop(0.5, 'rgba(255,170,70,0.55)');
  sg.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(800, sunY, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd76b';
  ctx.beginPath();
  ctx.arc(800, sunY, 34, 0, Math.PI * 2);
  ctx.fill();
  // hills on the horizon
  ctx.fillStyle = '#6d3a52';
  ctx.beginPath();
  ctx.moveTo(0, 300);
  ctx.quadraticCurveTo(180, 238, 360, 296);
  ctx.quadraticCurveTo(560, 340, 760, 288);
  ctx.quadraticCurveTo(880, 262, 960, 296);
  ctx.lineTo(960, 330);
  ctx.lineTo(0, 330);
  ctx.closePath();
  ctx.fill();
}

function drawBuilding() {
  // back wall: warm planks
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(0, 120, W, 260);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  for (let y = 140; y < 380; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // roof
  ctx.fillStyle = '#4a2c14';
  ctx.beginPath();
  ctx.moveTo(0, 120);
  ctx.lineTo(90, 52);
  ctx.lineTo(870, 52);
  ctx.lineTo(960, 120);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(80, 44, 800, 14);
  // sign board: hidden during play so the toast pill has clear space
  if (state.screen !== 'play') {
    ctx.fillStyle = '#2c1a0e';
    rr(300, 62, 360, 44, 8);
    ctx.fill();
    ctx.strokeStyle = '#ffd76b';
    ctx.lineWidth = 2;
    ctx.stroke();
    text('WARUNG SENJA', 480, 85, 26, '#ffd76b', 'center', '800');
  }
  // window with the sunset outside
  ctx.fillStyle = '#2c1a0e';
  ctx.fillRect(84, 148, 184, 150);
  const wg = ctx.createLinearGradient(0, 156, 0, 290);
  wg.addColorStop(0, '#ff9a3c');
  wg.addColorStop(1, '#c65a4e');
  ctx.fillStyle = wg;
  ctx.fillRect(92, 156, 168, 134);
  ctx.fillStyle = '#ffd76b';
  ctx.beginPath();
  ctx.arc(140, 196, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5b2a63';
  ctx.beginPath();
  ctx.moveTo(92, 290);
  ctx.quadraticCurveTo(150, 252, 210, 282);
  ctx.quadraticCurveTo(240, 272, 260, 290);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2c1a0e';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(176, 156);
  ctx.lineTo(176, 290);
  ctx.moveTo(92, 223);
  ctx.lineTo(260, 223);
  ctx.stroke();
  // shelf with jars, right side
  ctx.fillStyle = '#5a3a1c';
  ctx.fillRect(700, 236, 190, 10);
  const jarColors = ['#d9a441', '#7fb069', '#c65a4e'];
  for (let i = 0; i < 3; i += 1) {
    const jx = 716 + i * 58;
    ctx.fillStyle = jarColors[i];
    rr(jx, 196, 40, 40, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(jx + 6, 202, 8, 28);
    ctx.fillStyle = '#2c1a0e';
    ctx.fillRect(jx + 4, 190, 32, 8);
  }
  // hanging lamp
  ctx.strokeStyle = '#2c1a0e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(480, 108);
  ctx.lineTo(480, 138);
  ctx.stroke();
  const lg = ctx.createRadialGradient(480, 152, 4, 480, 152, 60);
  lg.addColorStop(0, 'rgba(255,233,168,0.9)');
  lg.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(480, 152, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd76b';
  ctx.beginPath();
  ctx.arc(480, 148, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c1a0e';
  ctx.beginPath();
  ctx.moveTo(462, 148);
  ctx.lineTo(498, 148);
  ctx.lineTo(490, 128);
  ctx.lineTo(470, 128);
  ctx.closePath();
  ctx.fill();
  // floor
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(0, 380, W, 160);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 2;
  for (let x = 0; x < W; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 380);
    ctx.lineTo(x - 24, 540);
    ctx.stroke();
  }
  // counter
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(60, 380, 840, 26);
  ctx.fillStyle = '#7d5230';
  ctx.fillRect(60, 406, 840, 74);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let x = 140; x < 900; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 406);
    ctx.lineTo(x, 480);
    ctx.stroke();
  }
}

function drawTeapot() {
  // stove + kettle on the left end of the counter
  ctx.fillStyle = '#3a3a3a';
  rr(140, 352, 120, 30, 6);
  ctx.fill();
  ctx.fillStyle = '#c65a4e';
  ctx.beginPath();
  ctx.arc(200, 352, 10, 0, Math.PI * 2);
  ctx.fill();
  // steam
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const sx = 186 + i * 14;
    ctx.beginPath();
    ctx.moveTo(sx, 322);
    ctx.quadraticCurveTo(sx + 6, 306, sx - 2, 292);
    ctx.stroke();
  }
  // teapot body: dark green, brass spout and lid
  ctx.fillStyle = '#2f6b4f';
  ctx.beginPath();
  ctx.ellipse(200, 322, 42, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d9a441';
  ctx.beginPath();
  ctx.moveTo(238, 312);
  ctx.lineTo(264, 296);
  ctx.lineTo(268, 306);
  ctx.lineTo(242, 324);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2f6b4f';
  ctx.beginPath();
  ctx.arc(200, 292, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d9a441';
  ctx.beginPath();
  ctx.arc(200, 288, 5, 0, Math.PI * 2);
  ctx.fill();
  // handle
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(160, 318, 14, Math.PI * 0.6, Math.PI * 1.5);
  ctx.stroke();
}

function drawDrawer() {
  const x = 420;
  const y = 412;
  ctx.fillStyle = state.drawerOpen ? '#8a5a33' : '#5a3a1c';
  rr(x, y, 120, 56, 6);
  ctx.fill();
  ctx.strokeStyle = '#2c1a0e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#d9a441';
  ctx.beginPath();
  ctx.arc(x + 60, y + 28, 7, 0, Math.PI * 2);
  ctx.fill();
  if (state.drawerOpen) {
    ctx.fillStyle = '#3a3a3a';
    rr(x + 10, y - 26, 100, 26, 4);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    rr(x + 26, y - 22, 34, 18, 4);
    ctx.fill();
    text('CANGKIR', x + 60, y - 32, 12, '#ffd76b', 'center');
  }
}

function drawCat() {
  // the warung cat sleeps curled on the counter, in plain sight
  const cx = 320;
  const cy = 352;
  // curled sleeping cat, orange
  ctx.fillStyle = '#e8954a';
  ctx.beginPath();
  ctx.ellipse(cx, cy, 34, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx - 26, cy - 10, 13, 0, Math.PI * 2);
  ctx.fill();
  // ears
  ctx.beginPath();
  ctx.moveTo(cx - 36, cy - 18);
  ctx.lineTo(cx - 32, cy - 30);
  ctx.lineTo(cx - 26, cy - 20);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 22, cy - 20);
  ctx.lineTo(cx - 18, cy - 32);
  ctx.lineTo(cx - 12, cy - 20);
  ctx.closePath();
  ctx.fill();
  // tail curled around
  ctx.strokeStyle = '#e8954a';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx + 18, cy + 6, 16, 0.4, 2.4);
  ctx.stroke();
  // closed eye + stripes
  ctx.strokeStyle = '#8a5a33';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 32, cy - 10);
  ctx.lineTo(cx - 24, cy - 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 8, cy - 16);
  ctx.lineTo(cx - 4, cy - 4);
  ctx.moveTo(cx + 4, cy - 16);
  ctx.lineTo(cx + 8, cy - 4);
  ctx.stroke();
  if (!state.catMoved) {
    // the key glints under the cat until it moves
    ctx.fillStyle = '#ffd76b';
    ctx.beginPath();
    ctx.arc(cx + 8, cy + 18, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRadio() {
  const x = 780;
  const y = 330;
  ctx.fillStyle = '#7a4a21';
  rr(x, y, 96, 52, 8);
  ctx.fill();
  ctx.strokeStyle = '#2c1a0e';
  ctx.lineWidth = 2;
  ctx.stroke();
  // speaker grille
  ctx.fillStyle = '#2c1a0e';
  ctx.beginPath();
  ctx.arc(x + 24, y + 26, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5a3a1c';
  ctx.beginPath();
  ctx.arc(x + 24, y + 26, 11, 0, Math.PI * 2);
  ctx.fill();
  // dial
  ctx.fillStyle = '#fff3d6';
  ctx.fillRect(x + 48, y + 10, 38, 12);
  ctx.fillStyle = '#c65a4e';
  ctx.fillRect(x + 48 + (state.radioOn ? 24 : 6), y + 10, 4, 12);
  // antenna
  ctx.strokeStyle = '#d9d9d9';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 80, y + 4);
  ctx.lineTo(x + 104, y - 26);
  ctx.stroke();
  if (state.radioOn) {
    ctx.fillStyle = '#ffd76b';
    text('♪', x + 108, y - 30, 22, '#ffd76b', 'center');
    text('♪', x + 118, y - 8, 16, '#ffd76b', 'center');
  }
}

function drawOwner() {
  const x = 400;
  const y = 300;
  // body behind the counter: apron + shirt
  ctx.fillStyle = '#3f7d5a';
  rr(x - 34, y + 30, 68, 62, 12);
  ctx.fill();
  ctx.fillStyle = '#fff3d6';
  rr(x - 26, y + 38, 52, 48, 8);
  ctx.fill();
  // head + cap
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(x, y + 8, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2f6b4f';
  ctx.beginPath();
  ctx.arc(x, y + 2, 26, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(x - 26, y - 2, 52, 8);
  // face
  ctx.fillStyle = '#1d1420';
  ctx.beginPath();
  ctx.arc(x - 9, y + 6, 3, 0, Math.PI * 2);
  ctx.arc(x + 9, y + 6, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d1420';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + 14, 9, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // moustache
  ctx.strokeStyle = '#2c1a0e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 12, y + 14);
  ctx.quadraticCurveTo(x, y + 18, x + 12, y + 14);
  ctx.stroke();
}

function drawCustomer() {
  if (state.screen !== 'play' || state.customerIndex >= CUSTOMERS.length) return;
  const c = CUSTOMERS[state.customerIndex];
  const x = 700;
  const y = 330;
  // body
  ctx.fillStyle = c.shirt;
  rr(x - 30, y + 40, 60, 74, 12);
  ctx.fill();
  // head
  ctx.fillStyle = c.skin;
  ctx.beginPath();
  ctx.arc(x, y + 16, 24, 0, Math.PI * 2);
  ctx.fill();
  // hair / hijab for Bu Sari
  if (state.customerIndex === 1) {
    ctx.fillStyle = '#b0497a';
    ctx.beginPath();
    ctx.arc(x, y + 10, 26, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(x - 26, y + 8, 10, 34);
    ctx.fillRect(x + 16, y + 8, 10, 34);
  } else {
    ctx.fillStyle = '#1d1420';
    ctx.beginPath();
    ctx.arc(x, y + 10, 24, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
  }
  // face
  ctx.fillStyle = '#1d1420';
  ctx.beginPath();
  ctx.arc(x - 8, y + 14, 3, 0, Math.PI * 2);
  ctx.arc(x + 8, y + 14, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d1420';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y + 22, 8, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // order bubble (shifted left so it clears the RADIO label)
  ctx.fillStyle = '#fff3d6';
  rr(x - 116, y - 66, 200, 44, 12);
  ctx.fill();
  ctx.strokeStyle = '#2c1a0e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 10, y - 22);
  ctx.lineTo(x + 4, y - 22);
  ctx.lineTo(x - 2, y - 8);
  ctx.closePath();
  ctx.fillStyle = '#fff3d6';
  ctx.fill();
  text(c.line, x - 16, y - 44, 18, '#2c1a0e', 'center');
  // name tag only when no dialogue box is covering the lower scene
  if (!state.dialogue) text(c.name, x, y + 128, 15, '#ffd76b', 'center');
}

// ---- HUD, hotspots, dialogue, inventory ----------------------------------
function drawHUD() {
  ctx.fillStyle = '#1d1420';
  ctx.fillRect(0, 0, W, 44);
  text('WARUNG SENJA', 16, 23, 22, '#ffd76b', 'left', '800');
  // dusk timer: sun + bar + seconds
  text('☀', 300, 23, 20, '#ffd76b', 'left');
  const tw = 220;
  ctx.fillStyle = '#3a2a3a';
  rr(326, 13, tw, 18, 9);
  ctx.fill();
  const frac = Math.max(0, state.timeLeft / START_SECONDS);
  const tg = ctx.createLinearGradient(326, 0, 326 + tw, 0);
  tg.addColorStop(0, '#ffd76b');
  tg.addColorStop(1, '#ff7a3c');
  ctx.fillStyle = tg;
  if (frac > 0) {
    rr(326, 13, Math.max(18, tw * frac), 18, 9);
    ctx.fill();
  }
  text(`${Math.ceil(state.timeLeft)} dtk`, 556, 23, 18, '#fff3d6', 'left');
  text(`KOPI ${state.served}/${CUSTOMERS_TO_WIN}`, 660, 23, 20, '#fff3d6', 'left', '800');
  text(`Rp${state.coins.toLocaleString('id-ID')}`, 800, 23, 20, '#ffd76b', 'left', '800');
}

const HOTSPOTS = [
  { id: 'teapot', x: 150, y: 282, w: 130, h: 100, label: 'TEKO' },
  { id: 'cat', x: 272, y: 316, w: 96, h: 66, label: 'KUCING' },
  { id: 'drawer', x: 420, y: 386, w: 120, h: 96, label: 'LACI' },
  { id: 'radio', x: 776, y: 296, w: 116, h: 92, label: 'RADIO' },
  { id: 'customer', x: 652, y: 256, w: 104, h: 220, label: 'PELANGGAN' },
];

function drawHotspots(t) {
  if (state.screen !== 'play') return;
  for (const h of HOTSPOTS) {
    if (h.id === 'customer' && state.customerIndex >= CUSTOMERS.length) continue;
    const cx = h.x + h.w / 2;
    const cy = h.y + h.h / 2;
    const pulse = 1 + 0.06 * Math.sin(t / 300);
    ctx.strokeStyle = state.hover === h.id ? '#ffd76b' : 'rgba(255,215,107,0.75)';
    ctx.lineWidth = state.hover === h.id ? 3.5 : 2.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, (h.w / 2 + 8) * pulse, (h.h / 2 + 8) * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    pillLabel(h.label, cx, h.y - 14);
  }
}

function drawDialogue() {
  if (!state.dialogue) return;
  ctx.fillStyle = 'rgba(20,12,20,0.92)';
  rr(60, 436, 840, 56, 10);
  ctx.fill();
  ctx.strokeStyle = '#ffd76b';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(state.dialogue.who, 82, 456, 16, '#ffd76b', 'left', '800');
  text(state.dialogue.text, 82, 478, 21, '#fff3d6', 'left', '400');
  text('klik di mana saja untuk lanjut', 878, 456, 13, 'rgba(255,243,214,0.7)', 'right', '400');
}

function drawInventory() {
  ctx.fillStyle = '#1d1420';
  ctx.fillRect(0, 500, W, 40);
  text('TAS:', 16, 521, 18, '#ffd76b', 'left', '800');
  const slots = [
    { id: 'key', label: 'KUNCI', got: state.key },
    { id: 'coin', label: 'KOIN', got: state.coins > 0 },
  ];
  slots.forEach((s, i) => {
    const x = 76 + i * 150;
    ctx.fillStyle = s.got ? '#3f7d5a' : '#3a2a3a';
    rr(x, 506, 136, 28, 8);
    ctx.fill();
    ctx.strokeStyle = state.selected === s.id ? '#ffd76b' : 'rgba(255,215,107,0.4)';
    ctx.lineWidth = state.selected === s.id ? 2.5 : 1.5;
    ctx.stroke();
    if (s.id === 'key') {
      ctx.strokeStyle = '#ffd76b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x + 18, 520, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 23, 520);
      ctx.lineTo(x + 34, 520);
      ctx.moveTo(x + 30, 520);
      ctx.lineTo(x + 30, 526);
      ctx.moveTo(x + 34, 520);
      ctx.lineTo(x + 34, 526);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffd76b';
      ctx.beginPath();
      ctx.arc(x + 18, 520, 8, 0, Math.PI * 2);
      ctx.fill();
      text('Rp', x + 18, 521, 11, '#1d1420', 'center', '800');
    }
    text(s.got ? s.label : `${s.label} —`, x + 44, 521, 16, s.got ? '#fff3d6' : 'rgba(255,243,214,0.45)', 'left', '700');
  });
  // cup status: a badge, not an inventory slot
  const cx = 392;
  ctx.fillStyle = state.cupFilled ? '#2f6b4f' : '#3a2a3a';
  rr(cx, 506, 190, 28, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,107,0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(state.cupFilled ? '☕ CANGKIR PENUH' : state.hasCup ? '☕ CANGKIR KOSONG' : '☕ BELUM PUNYA CANGKIR', cx + 95, 521, 15, '#fff3d6', 'center', '700');
  text('TUJUAN: layani 3 pelanggan sebelum senja habis', 600, 521, 15, 'rgba(255,243,214,0.75)', 'left', '400');
}

function drawToast(t) {
  if (!state.message) return;
  if (t - state.messageAt > 3600 && state.screen === 'play' && !SHOT) state.message = '';
  ctx.font = '700 19px "Trebuchet MS", Verdana, sans-serif';
  const w = ctx.measureText(state.message).width + 32;
  ctx.fillStyle = 'rgba(20,12,20,0.9)';
  rr((W - w) / 2, 54, w, 34, 17);
  ctx.fill();
  ctx.strokeStyle = '#ffd76b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(state.message, W / 2, 72, 19, '#ffd76b', 'center');
}

function drawTitle(t) {
  drawSky();
  drawBuilding();
  drawTeapot();
  drawDrawer();
  drawCat();
  drawRadio();
  // no owner on the title screen: the big title text covers his face
  // warm title card over the scene
  ctx.fillStyle = 'rgba(20,12,20,0.55)';
  ctx.fillRect(0, 0, W, H);
  const bob = Math.sin(t / 500) * 4;
  text('WARUNG', 480, 168 + bob, 64, '#ffd76b', 'center', '800');
  text('SENJA', 480, 232 + bob, 64, '#ffd76b', 'center', '800');
  text('Point & Click — warung kopi di ujung senja', 480, 282, 21, '#fff3d6', 'center', '400');
  text('Temukan kunci laci. Seduh kopi. Layani 3 pelanggan sebelum senja habis.', 480, 312, 19, '#fff3d6', 'center', '400');
  // start button
  const bw = 300;
  const bh = 56;
  const bx = (W - bw) / 2;
  const by = 348;
  ctx.fillStyle = '#c65a4e';
  rr(bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd76b';
  ctx.lineWidth = 3;
  ctx.stroke();
  text('▶  MULAI BERJUALAN', 480, by + 29, 24, '#fff3d6', 'center', '800');
  text('Klik teko, kucing, radio, laci, dan pelanggan — semua menjawab.', 480, 436, 16, 'rgba(255,243,214,0.8)', 'center', '400');
}

function drawEnd(win) {
  drawSky();
  drawBuilding();
  ctx.fillStyle = 'rgba(20,12,20,0.62)';
  ctx.fillRect(0, 0, W, H);
  if (win) {
    text('WARUNG TUTUP', 480, 190, 58, '#ffd76b', 'center', '800');
    text('3 PELANGGAN DILAYANI — MENANG!', 480, 252, 26, '#fff3d6', 'center', '800');
    text(`Kamu mengumpulkan Rp${state.coins.toLocaleString('id-ID')} malam ini.`, 480, 292, 20, '#fff3d6', 'center', '400');
  } else {
    text('SENJA HABIS', 480, 190, 58, '#ff7a5c', 'center', '800');
    text(`Hanya ${state.served} dari 3 pelanggan terlayani — KALAH.`, 480, 252, 26, '#fff3d6', 'center', '800');
    text('Besok buka lagi lebih cepat.', 480, 292, 20, '#fff3d6', 'center', '400');
  }
  const bw = 300;
  const bh = 56;
  ctx.fillStyle = '#c65a4e';
  rr((W - bw) / 2, 340, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd76b';
  ctx.lineWidth = 3;
  ctx.stroke();
  text('↻  MAIN LAGI', 480, 369, 24, '#fff3d6', 'center', '800');
}

function drawPlay(t) {
  drawSky();
  drawBuilding();
  drawTeapot();
  drawDrawer();
  drawCat();
  drawRadio();
  drawOwner();
  drawCustomer();
  drawHUD();
  drawHotspots(t);
  drawDialogue();
  drawToast(t);
  drawInventory();
}

function render(t) {
  ctx.clearRect(0, 0, W, H);
  if (state.screen === 'title') drawTitle(t);
  else if (state.screen === 'play') drawPlay(t);
  else drawEnd(state.screen === 'win');
  statusEl.textContent =
    state.screen === 'play'
      ? `Warung Senja: ${state.served} dari 3 pelanggan dilayani, ${Math.ceil(state.timeLeft)} detik tersisa, Rp${state.coins}.`
      : state.screen === 'win'
        ? 'Menang: tiga pelanggan dilayani sebelum senja habis.'
        : state.screen === 'lose'
          ? 'Kalah: senja habis sebelum semua pelanggan terlayani.'
          : 'Warung Senja: klik untuk mulai berjualan.';
}

// ---- input -----------------------------------------------------------------
function toGame(e) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(canvas.width / W, canvas.height / H);
  const ox = (canvas.width - W * scale) / 2;
  const oy = (canvas.height - H * scale) / 2;
  return {
    x: ((e.clientX - rect.left) * (canvas.width / rect.width) - ox) / scale,
    y: ((e.clientY - rect.top) * (canvas.height / rect.height) - oy) / scale,
  };
}
function hit(h, p) {
  return p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h;
}

function reset() {
  state.screen = 'play';
  state.timeLeft = START_SECONDS;
  state.served = 0;
  state.coins = 0;
  state.key = false;
  state.hasCup = false;
  state.cupFilled = false;
  state.drawerOpen = false;
  state.catMoved = false;
  state.radioOn = false;
  state.dialogue = null;
  state.message = '';
  state.customerIndex = 0;
  state.customerGone = false;
  state.selected = null;
}

function onClick(e) {
  const p = toGame(e);
  if (state.screen === 'title') {
    if (p.x >= 330 && p.x <= 630 && p.y >= 348 && p.y <= 404) reset();
    return;
  }
  if (state.screen === 'win' || state.screen === 'lose') {
    if (p.x >= 330 && p.x <= 630 && p.y >= 340 && p.y <= 396) reset();
    return;
  }
  // play screen
  if (state.dialogue) {
    state.dialogue = null;
    return;
  }
  // inventory slot select
  if (p.y >= 506 && p.y <= 534) {
    if (p.x >= 76 && p.x <= 212) {
      state.selected = state.key ? 'key' : null;
      if (state.key) toast('Kunci laci — klik LACI untuk membukanya.');
      return;
    }
    if (p.x >= 226 && p.x <= 362) {
      state.selected = state.coins > 0 ? 'coin' : null;
      if (state.coins > 0) toast(`Koin Rp${state.coins.toLocaleString('id-ID')} — hasil jualan malam ini.`);
      return;
    }
  }
  for (const h of HOTSPOTS) {
    if (h.id === 'customer' && state.customerIndex >= CUSTOMERS.length) continue;
    if (!hit(h, p)) continue;
    if (h.id === 'teapot') {
      if (!state.hasCup) toast('Butuh cangkir dulu — buka laci di bawah meja.');
      else if (state.cupFilled) toast('Cangkir sudah penuh — sajikan ke pelanggan!');
      else {
        state.cupFilled = true;
        say('Budi', 'Kopi tubruk dituang… panas, hati-hati!');
      }
    } else if (h.id === 'cat') {
      if (!state.catMoved) {
        state.catMoved = true;
        state.key = true;
        say('Budi', 'Kucing itu bergeser… ada KUNCI di bawahnya!');
      } else {
        say('Budi', 'Kucing itu mendengkur pelan. Biarkan dia tidur.');
      }
    } else if (h.id === 'drawer') {
      if (!state.key) toast('Laci terkunci. Cari kuncinya!');
      else if (!state.drawerOpen) {
        state.drawerOpen = true;
        state.hasCup = true;
        say('Budi', 'Laci terbuka! Kamu dapat CANGKIR.');
      } else {
        toast('Laci sudah terbuka — cangkir sudah di tangan.');
      }
    } else if (h.id === 'radio') {
      state.radioOn = !state.radioOn;
      if (state.radioOn) say('Radio tua', '♪ …kunci sering hilang di dekat kucing… ♪');
      else toast('Radio dimatikan.');
    } else if (h.id === 'customer') {
      const c = CUSTOMERS[state.customerIndex];
      if (state.cupFilled) {
        state.cupFilled = false;
        state.served += 1;
        state.coins += COFFEE_PRICE;
        say('Budi', 'Terima kasih, Mas! Kopinya mantap.');
        state.customerIndex += 1;
        if (state.served >= CUSTOMERS_TO_WIN) state.screen = 'win';
      } else {
        say(c.name, c.line);
      }
    }
    return;
  }
}

canvas.addEventListener('click', onClick);
canvas.addEventListener('mousemove', (e) => {
  if (state.screen !== 'play') {
    state.hover = null;
    return;
  }
  const p = toGame(e);
  state.hover = null;
  for (const h of HOTSPOTS) {
    if (h.id === 'customer' && state.customerIndex >= CUSTOMERS.length) continue;
    if (hit(h, p)) {
      state.hover = h.id;
      break;
    }
  }
});

// ---- loop, timer, screenshot staging ---------------------------------------
let last = performance.now();
function loop(t) {
  if (state.screen === 'play' && !SHOT) {
    const dt = Math.min(0.1, (t - last) / 1000);
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.screen = 'lose';
      state.dialogue = null;
    }
  }
  last = t;
  render(t);
  requestAnimationFrame(loop);
}

// Stage a deterministic frame for a screenshot query (?shot=start|play|dialogue|win).
// The play and dialogue shots show the real mid-game rules state, staged by hand.
function stageShot(name) {
  if (name === 'play' || name === 'dialogue') {
    state.screen = 'play';
    state.key = true;
    state.catMoved = true;
    state.drawerOpen = true;
    state.hasCup = true;
    state.cupFilled = true;
    state.served = 1;
    state.coins = COFFEE_PRICE;
    state.customerIndex = 1;
    state.timeLeft = 62;
    state.radioOn = true;
    if (name === 'play') {
      say('Bu Sari', 'Kopi panas, ya!');
    } else {
      say('Budi', 'Kopi tubruk dituang… panas, hati-hati!');
    }
    state.message = 'Cangkir penuh — sajikan ke pelanggan!';
    state.messageAt = performance.now();
    return;
  }
  if (name === 'win') {
    state.screen = 'win';
    state.served = CUSTOMERS_TO_WIN;
    state.coins = COFFEE_PRICE * CUSTOMERS_TO_WIN;
    state.key = true;
    state.hasCup = true;
    return;
  }
  // any other name (including 'start') is the title screen
  state.screen = 'title';
}

if (SHOT) stageShot(SHOT);
render(0);
requestAnimationFrame(loop);


