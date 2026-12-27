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
    pulse(1);
    try { localStorage.setItem('studio-color', item.dataset.color); } catch {}
  });
}
try { palette(localStorage.getItem('studio-color')); } catch {}
$('.palette').hidden = false;

const stage = $('.stage');
const poster = $('#portrait');
let canvas = $('.stage canvas');
const glasses = $('#glasses');
const bareDescription = poster.alt;
const glassesDescription = 'A smiling 3D portrait of Aidan wearing Rye Tortoise Percey glasses, a dark AD jacket, jeans and sneakers.';
const spin = $('#spin');
const status = $('[role="status"]');
const floor = $('.floor');
const wrap = degrees => ((degrees % 360) + 360) % 360;
const base = '/assets/portrait-v9/';
let variant = 'portrait';
let angle = 0;
let drag = null;
let raf = 0;
let revision = 0;
let loadingTimer;
let active;
let engine;
let fallback;
let pixels = 1024;

function measure() {
  pixels = stage.clientHeight * devicePixelRatio;
  if (active && !canvas.hidden) draw(active, angle);
}
if (window.ResizeObserver) new ResizeObserver(measure).observe(stage);
window.addEventListener('resize', measure);
measure();

async function bitmap(url, responsive = false) {
  const image = new Image();
  if (responsive) image.srcset = base + url + '.webp 1x, ' + base + url + '@2x.webp 2x';
  image.src = base + url + '.webp';
  await image.decode();
  return image;
}

// A single sharp frame per angle, even when WebGL or gzip streams are unavailable.
async function sheetFor(look) {
  if (fallback?.look === look) return fallback.render;
  const sheet = await bitmap(look + '-turn');
  const ctx = canvas.getContext('2d');
  const render = rad => {
    const tile = Math.round(rad * 18 / Math.PI) % 36;
    if (canvas.width !== 432) {
      canvas.width = 432;
      canvas.height = 1044;
    }
    ctx.clearRect(0, 0, 432, 1044);
    ctx.drawImage(sheet, tile % 6 * 432, Math.floor(tile / 6) * 1044, 432, 1044, 0, 0, 432, 1044);
  };
  fallback = { look, render };
  return render;
}

function replaceCanvas() {
  const clean = canvas.cloneNode();
  clean.hidden = true;
  canvas.replaceWith(clean);
  canvas = clean;
}

async function start() {
  if (!window.WebGL2RenderingContext || !window.DecompressionStream) return null;
  try {
    const { renderer } = await import('./turn.js?v=9');
    const render = await renderer(canvas, base + 'model.bin');
    canvas.addEventListener('webglcontextlost', () => {
      engine = Promise.resolve(null);
      replaceCanvas();
      reset();
    }, { once: true });
    return render;
  } catch {
    replaceCanvas();
    return null;
  }
}
async function view(look) {
  engine ??= start();
  return (await engine) || sheetFor(look);
}

// Start on intent. A visit without a turn only downloads the responsive still.
let hover;
stage.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse' && !navigator.connection?.saveData) {
    hover = setTimeout(() => { engine ??= start(); }, 100);
  }
});
stage.addEventListener('pointerleave', () => clearTimeout(hover));

function draw(render, degrees) {
  angle = wrap(degrees);
  const rad = angle * Math.PI / 180;
  floor.style.transform = 'scaleX(' + (.58 + .42 * Math.abs(Math.cos(rad))) + ')';
  const facing = angle < .01 || angle > 359.99;
  const value = Math.round(angle) % 360;
  stage.setAttribute('aria-valuenow', value);
  stage.setAttribute('aria-valuetext', value === 0 ? 'Facing forward' : value + ' degrees');
  if (!facing) {
    active = render;
    render(rad, variant === 'glasses', pixels);
  }
  canvas.hidden = facing;
  poster.hidden = !facing;
}

function interrupt() {
  revision++;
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
    const [look, render] = await Promise.all([
      next === variant ? null : bitmap(next, true),
      needsFrames ? view(next) : null
    ]);
    if (ticket !== revision) return;
    if (look) {
      variant = next;
      poster.srcset = look.srcset;
      poster.src = look.src;
      const on = variant === 'glasses';
      glasses.setAttribute('aria-pressed', String(on));
      glasses.title = on ? 'Remove glasses' : 'Add glasses';
      poster.alt = on ? glassesDescription : bareDescription;
      glasses.setAttribute('aria-label', glasses.title);
    }
    clearTimeout(loadingTimer);
    spin.textContent = 'Drag to spin';
    ready(render);
  } catch {
    if (ticket !== revision) return;
    interrupt();
    spin.textContent = 'Try again';
    status.textContent = 'Could not load that view. Please try the control again.';
  }
}

function coast(render, distance, duration) {
  const from = angle;
  const start = performance.now();
  function step(time) {
    const t = Math.max(0, Math.min(1, (time - start) / duration));
    draw(render, from + distance * (1 - (1 - t) ** 3));
    if (t < 1) raf = requestAnimationFrame(step);
    else raf = 0;
  }
  raf = requestAnimationFrame(step);
}

function turn(render) {
  pulse();
  if (reduce.matches) {
    draw(render, angle + 45);
  } else coast(render, 360, 1450);
}

function tap() {
  const wasMoving = raf;
  interrupt();
  if (!wasMoving) prepare(variant, true, turn);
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
    from: angle, scale: 360 / Math.min(520, innerWidth * .77, stage.clientHeight * .75), velocity: 0,
    moved: false, ended: false, stop
  };
  drag = action;
  prepare(variant, true, render => {
    action.render = render;
    if (action.moved) draw(render, action.from + (action.x - action.start) * action.scale);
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
  if (drag.moved && drag.render) draw(drag.render, drag.from + (drag.x - drag.start) * drag.scale);
});

function finish(action) {
  if (!action.moved) {
    if (!action.stop) turn(action.render);
    return;
  }
  if (reduce.matches || Math.abs(action.velocity) < .05) return;
  const speed = Math.min(2.5, Math.max(-2.5, action.velocity));
  const duration = 300 + 310 * Math.abs(speed);
  pulse();
  coast(action.render, speed * duration / 3, duration);
}
function release(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const action = drag;
  drag = null;
  if (event.type !== 'pointerup') {
    interrupt();
    return;
  }
  if (event.timeStamp - action.time > 90) action.velocity = 0;
  action.ended = true;
  if (action.render) finish(action);
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, release);

stage.addEventListener('keydown', event => {
  const step = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10 }[event.key];
  if (!step && !['Home', 'End', ' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Home') return reset();
  if (!step && event.key !== 'End') return tap();
  interrupt();
  prepare(variant, true, render => {
    draw(render, step ? angle + step : 359);
  });
});
glasses.addEventListener('click', () => {
  interrupt();
  prepare(variant === 'portrait' ? 'glasses' : 'portrait', !canvas.hidden, render => {
    draw(render, angle);
    pulse();
  });
});
spin.addEventListener('click', tap);
$('#reset').addEventListener('click', reset);
reduce.addEventListener('change', interrupt);

stage.tabIndex = 0;
stage.setAttribute('role', 'slider');
stage.setAttribute('aria-label', 'Rotate Aidan');
stage.setAttribute('aria-describedby', 'spin-help');
stage.setAttribute('aria-valuemin', '0');
stage.setAttribute('aria-valuemax', '359');
draw(null, 0);
$('.tools').hidden = false;

// Pressed ink. Each word clips a field of paper dots to its actual letter outlines.
// Coordinates stay in screen pixels so the dots stay round even on stretched lettering.
const main = $('main');
const svgNode = name => document.createElementNS('http://www.w3.org/2000/svg', name);
const words = [...document.querySelectorAll('h1 svg')].map((svg, i) => {
  const clip = svgNode('clipPath');
  clip.id = 'word-' + i;
  const letters = [...svg.children].map(path => {
    const copy = path.cloneNode();
    clip.append(copy);
    const home = path.getAttribute('transform');
    const center = path.getBBox().width / 2 + path.transform.baseVal.getItem(0).matrix.e;
    return { path, copy, home, center };
  });
  const dots = svgNode('path');
  dots.setAttribute('clip-path', 'url(#' + clip.id + ')');
  dots.setAttribute('fill', 'var(--paper)');
  dots.classList.add('halftone');
  svg.append(clip, dots);
  return { svg, letters, dots, width: svg.viewBox.baseVal.width };
});
const portraitLayout = matchMedia('(max-aspect-ratio: 1/1)');
let pointer = null, wave = null, effectFrame = 0;
const requestInk = () => { effectFrame ||= requestAnimationFrame(ink); };
function pulse(origin = .5) {
  if (reduce.matches) return;
  wave = { origin, time: performance.now() };
  requestInk();
}
function trace(event) {
  if (reduce.matches || !event.isPrimary) return;
  const touch = event.pointerType !== 'mouse';
  pointer = { x: event.clientX, y: event.clientY - (touch ? 24 : 0),
    time: performance.now() };
  requestInk();
}
function fadeInk() {
  if (!pointer) return;
  pointer.time = Math.min(pointer.time, performance.now() - 180);
  requestInk();
}
main.addEventListener('pointerdown', trace);
main.addEventListener('pointermove', trace);
main.addEventListener('pointerleave', fadeInk);
main.addEventListener('pointercancel', fadeInk);
reduce.addEventListener('change', () => { pointer = wave = null; requestInk(); });
function ink(now) {
  effectFrame = 0;
  const age = pointer ? Math.max(0, now - pointer.time) : Infinity;
  const progress = wave ? Math.max(0, (now - wave.time) / 870) : Infinity;
  if (age >= 710) pointer = null;
  if (progress >= 1) wave = null;
  const strength = pointer ? Math.min(1, (710 - age) / 530) ** 2 : 0;
  const stacked = portraitLayout.matches;
  const radius = Math.max(80, Math.min(155, innerWidth * .16));
  const rect = $('h1').getBoundingClientRect();
  const boxes = words.map(word => word.svg.getBoundingClientRect());
  for (const [i, word] of words.entries()) {
    const box = boxes[i];
    const sx = word.width / box.width, sy = 260 / box.height;
    const x = pointer && pointer.x - box.left, y = pointer && pointer.y - box.top;
    for (const letter of word.letters) {
      const mid = letter.center / sx;
      const distance = Math.hypot(mid - x, box.height / 2 - y);
      let lift = strength * Math.max(0, 1 - distance / (radius * 1.75)) ** 2;
      if (wave) {
        const dx = Math.abs((box.left + mid - rect.left) / rect.width - wave.origin);
        const phase = (progress - dx * .56 - (stacked ? i * .095 : 0)) / .32;
        if (phase > 0 && phase < 1) lift += Math.sin(phase * Math.PI) ** 2;
      }
      const offset = Math.min(1, lift) * (stacked ? (i ? 12 : -12) : -19);
      const transform = Math.abs(offset) < .05 ? letter.home :
        letter.home + ' translate(0 ' + offset.toFixed(2) + ')';
      if (letter.path.getAttribute('transform') !== transform) {
        letter.path.setAttribute('transform', transform);
        letter.copy.setAttribute('transform', transform);
      }
    }
    let path = '';
    if (strength && x > -radius && x < box.width + radius &&
        y > -radius && y < box.height + radius) {
      const gap = stacked ? 8 : 11;
      const snap = n => Math.ceil(n / gap) * gap;
      for (let v = snap(Math.max(-28, y - radius)); v < Math.min(box.height + 28, y + radius); v += gap) {
        for (let u = snap(Math.max(0, x - radius)); u < Math.min(box.width, x + radius); u += gap) {
          const d = Math.hypot(u - x, v - y) / radius;
          const r = gap * .485 * strength * (1 - d ** 1.55);
          if (r < .5) continue;
          const a = (r * sx).toFixed(2), b = (r * sy).toFixed(2);
          path += 'M' + ((u-r)*sx).toFixed(1) + ' ' + (v*sy).toFixed(1)
            + 'a' + a + ' ' + b + ' 0 1 0 ' + (2*a) + ' 0a' + a + ' ' + b + ' 0 1 0 -' + (2*a) + ' 0';
        }
      }
    }
    if (word.dots.getAttribute('d') !== path) word.dots.setAttribute('d', path);
  }
  if (pointer || wave) requestInk();
}
