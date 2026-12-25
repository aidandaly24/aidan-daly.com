const $ = selector => document.querySelector(selector);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

// Keep the clock on New York time, including daylight saving changes.
const ny = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true
});
let timer;
function tick() {
  clearTimeout(timer);
  if (document.hidden) return;
  const date = new Date();
  const { hour, minute, second, dayPeriod } = Object.fromEntries(
    ny.formatToParts(date).map(({ type, value }) => [type, value])
  );
  $('time').textContent = hour + ':' + minute + ' ' + dayPeriod;
  $('time').dateTime = date.toISOString();
  for (const [id, degrees] of [
    ['hour', hour * 30 + minute / 2],
    ['minute', minute * 6],
    ['seconds', second * 6]
  ]) {
    $('#' + id).setAttribute('transform', 'rotate(' + degrees + ' 16 16)');
  }
  timer = setTimeout(tick, 1000 - date.getMilliseconds());
}
tick();
$('.local-time').hidden = false;
document.addEventListener('visibilitychange', tick);

const swatches = document.querySelectorAll('.palette button');
function palette(color) {
  if (![...swatches].some(item => item.dataset.color === color)) return;
  document.documentElement.dataset.color = color;
  for (const item of swatches) item.setAttribute('aria-pressed', String(item.dataset.color === color));
}
for (const item of swatches) {
  item.addEventListener('click', () => {
    palette(item.dataset.color);
    try { localStorage.setItem('studio-color', item.dataset.color); } catch {}
  });
}
try { palette(localStorage.getItem('studio-color')); } catch {}
$('.palette').hidden = false;

const stage = $('.stage');
const poster = $('#portrait');
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const glasses = $('#glasses');
const spin = $('#spin');
const status = $('[role="status"]');
const marker = $('#marker');
const floor = $('.floor');
const wrap = degrees => ((degrees % 360) + 360) % 360;
const base = '/assets/portrait-v2/';
const images = new Map();
let variant = 'no-glasses';
let angle = 0;
let drag = null;
let raf = 0;
let revision = 0;
let hdTimer;
let loadingTimer;

// Load just the selected look. Discard failed promises so the next gesture retries.
function image(path) {
  if (!images.has(path)) {
    const img = new Image();
    img.src = base + path;
    images.set(path, img.decode().then(() => img).catch(error => {
      images.delete(path);
      throw error;
    }));
  }
  return images.get(path);
}

function tile(sheet, frame, columns, width, height, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.drawImage(sheet, frame % columns * width, Math.floor(frame / columns) * height,
    width, height, 0, 0, canvas.width, canvas.height);
}

// The poster and both atlases use the same crop, so there is no layout shift.
function draw(sheet, degrees) {
  angle = wrap(degrees);
  const rad = angle * Math.PI / 180;
  marker.setAttribute('cx', 180 + 177 * Math.sin(rad));
  marker.setAttribute('cy', 30 + 26 * Math.cos(rad));
  floor.style.transform = 'scaleX(' + (.58 + .42 * Math.abs(Math.cos(rad))) + ')';
  const facing = angle < .01 || angle > 359.99;
  const value = Math.round(angle) % 360;
  stage.setAttribute('aria-valuenow', value);
  stage.setAttribute('aria-valuetext', value === 0 ? 'Facing forward' : value + ' degrees');
  if (!facing) {
    const frame = wrap(-angle) / 5;
    const first = Math.floor(frame);
    const mix = frame - first;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    tile(sheet, first, 12, 192, 464, 1 - mix);
    if (mix) {
      ctx.globalCompositeOperation = 'lighter';
      tile(sheet, (first + 1) % 72, 12, 192, 464, mix);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalAlpha = 1;
  }
  canvas.hidden = facing;
  poster.hidden = !facing;
}

// Sharpen a settled view with a single sheet, never stream HD frames during motion.
function settle() {
  if (canvas.hidden || navigator.connection?.saveData) return;
  const ticket = revision;
  const frame = Math.round(wrap(-angle) / 2.5) % 144;
  hdTimer = setTimeout(async () => {
    const hd = new Image();
    hd.src = base + variant + '/hd-' + String(Math.floor(frame / 12)).padStart(2, '0') + '.webp';
    try { await hd.decode(); } catch { return; }
    if (ticket !== revision) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    tile(hd, frame % 12, 4, 384, 928);
  }, 280);
}

function interrupt() {
  revision++;
  clearTimeout(hdTimer);
  clearTimeout(loadingTimer);
  cancelAnimationFrame(raf);
  raf = 0;
  drag = null;
  spin.textContent = 'Drag to spin';
  status.textContent = '';
}

async function prepare(next, needsFrames, ready) {
  const ticket = revision;
  loadingTimer = setTimeout(() => { spin.textContent = 'Loading…'; }, 180);
  try {
    const [look, sheet] = await Promise.all([
      next === variant ? null : image(next + '/poster.webp'),
      needsFrames ? image(next + '/spin.webp') : null
    ]);
    if (ticket !== revision) return;
    if (look) {
      variant = next;
      poster.src = look.src;
      const on = variant === 'glasses-hd';
      glasses.setAttribute('aria-pressed', String(on));
      glasses.title = on ? 'Remove glasses' : 'Add glasses';
      glasses.setAttribute('aria-label', glasses.title);
    }
    clearTimeout(loadingTimer);
    spin.textContent = 'Drag to spin';
    ready(sheet);
  } catch {
    if (ticket !== revision) return;
    interrupt();
    spin.textContent = 'Try again';
    status.textContent = 'Could not load that view. Please try the control again.';
  }
}

function coast(sheet, distance, duration) {
  const from = angle;
  const start = performance.now();
  function step(time) {
    const t = Math.max(0, Math.min(1, (time - start) / duration));
    draw(sheet, from + distance * (1 - (1 - t) ** 3));
    if (t < 1) raf = requestAnimationFrame(step);
    else {
      raf = 0;
      settle();
    }
  }
  raf = requestAnimationFrame(step);
}

function turn(sheet) {
  if (reduce.matches) {
    draw(sheet, angle + 45);
    settle();
  } else coast(sheet, 360, 1450);
}

function tap() {
  const wasMoving = raf;
  interrupt();
  if (wasMoving) settle();
  else prepare(variant, true, turn);
}

function reset() {
  interrupt();
  draw(null, 0);
}

stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  const stop = Boolean(raf);
  interrupt();
  stage.setPointerCapture(event.pointerId);
  const action = {
    id: event.pointerId, start: event.clientX, x: event.clientX, time: event.timeStamp,
    from: angle, scale: 360 / Math.min(520, stage.clientWidth * .75), velocity: 0,
    moved: false, ended: false, stop
  };
  drag = action;
  prepare(variant, true, sheet => {
    action.sheet = sheet;
    if (action.moved) draw(sheet, action.from + (action.x - action.start) * action.scale);
    if (action.ended) finish(action);
  });
});
stage.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  const elapsed = Math.max(1, event.timeStamp - drag.time);
  const speed = (event.clientX - drag.x) * drag.scale / elapsed;
  drag.velocity = .55 * drag.velocity + .45 * speed;
  drag.x = event.clientX;
  drag.time = event.timeStamp;
  drag.moved ||= Math.abs(drag.x - drag.start) > 3;
  if (drag.moved && drag.sheet) draw(drag.sheet, drag.from + (drag.x - drag.start) * drag.scale);
});

function finish(action) {
  if (!action.moved) return action.stop ? settle() : turn(action.sheet);
  if (reduce.matches || Math.abs(action.velocity) < .05) return settle();
  const speed = Math.min(2.5, Math.max(-2.5, action.velocity));
  const duration = 300 + 310 * Math.abs(speed);
  coast(action.sheet, speed * duration / 3, duration);
}
function release(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const action = drag;
  drag = null;
  if (event.type !== 'pointerup') {
    interrupt();
    settle();
    return;
  }
  if (event.timeStamp - action.time > 90) action.velocity = 0;
  action.ended = true;
  if (action.sheet) finish(action);
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, release);

stage.addEventListener('keydown', event => {
  const step = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10 }[event.key];
  if (!step && !['Home', 'End', ' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Home') return reset();
  if (!step && event.key !== 'End') return tap();
  interrupt();
  prepare(variant, true, sheet => {
    draw(sheet, step ? angle + step : 359);
    settle();
  });
});
glasses.addEventListener('click', () => {
  interrupt();
  prepare(variant === 'no-glasses' ? 'glasses-hd' : 'no-glasses', !canvas.hidden, sheet => {
    draw(sheet, angle);
    settle();
  });
});
spin.addEventListener('click', tap);
$('#reset').addEventListener('click', reset);
reduce.addEventListener('change', interrupt);

if (ctx) {
  stage.tabIndex = 0;
  stage.setAttribute('role', 'slider');
  stage.setAttribute('aria-label', 'Rotate Aidan');
  stage.setAttribute('aria-describedby', 'spin-help');
  stage.setAttribute('aria-valuemin', '0');
  stage.setAttribute('aria-valuemax', '359');
  draw(null, 0);
  $('.tools').hidden = false;
}
