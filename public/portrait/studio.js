const head = document.querySelector('.head');
const canvas = head.querySelector('canvas');
const image = head.querySelector('img');
const hint = document.querySelector('output');
const glassesButton = document.querySelector('.glasses');
const views = [...document.querySelectorAll('[data-angle]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wrap = (a) => ((a % 360) + 360) % 360;
let angle = 0,
  wearing = false,
  drag,
  draw,
  promise,
  raf,
  queued;
function render() {
  queued = 0;
  const degrees = wrap(Math.round(angle));
  head.setAttribute('aria-valuenow', degrees);
  head.setAttribute('aria-valuetext', degrees ? degrees + ' degrees' : 'Facing forward');
  hint.value = degrees + '°';
  for (const button of views) button.setAttribute('aria-pressed', degrees === Number(button.dataset.angle));
  if (draw) {
    const resolution = Math.min(1760, Math.round(head.clientWidth * Math.max(2, devicePixelRatio)));
    draw((angle * Math.PI) / 180, wearing, resolution);
    canvas.hidden = false;
    image.hidden = true;
  } else {
    const frame = degrees === 35 ? 35 : wrap(Math.round(angle / 10) * 10);
    const src = '/assets/portrait-v9/frames/' + (wearing ? 'glasses-' : 'face-') + frame + '.webp';
    if (image.getAttribute('src') !== src) image.src = src;
    image.alt = wearing ? 'Aidan in Rye Tortoise Percey glasses' : 'Aidan without glasses';
    canvas.hidden = true;
    image.hidden = false;
  }
}
function set(degrees) {
  angle = wrap(degrees);
  queued ||= requestAnimationFrame(render);
}
function start() {
  if (promise || !window.WebGL2RenderingContext || !window.DecompressionStream) return;
  promise = import('/turn.js?v=9')
    .then(({ renderer }) => renderer(canvas, '/assets/portrait-v9/model.bin', { closeUp: true }))
    .then((fn) => {
      draw = fn;
      set(angle);
    })
    .catch(() => {
      draw = null;
      set(angle);
    });
}
function jump(to) {
  cancelAnimationFrame(raf);
  if (!draw || reduced.matches) return set(to);
  const from = angle,
    distance = wrap(to - angle + 180) - 180;
  const start = performance.now();
  function step(now) {
    const t = Math.min(1, Math.max(0, (now - start) / 390));
    angle = wrap(from + distance * t * t * (3 - 2 * t));
    render();
    if (t < 1) raf = requestAnimationFrame(step);
  }
  raf = requestAnimationFrame(step);
}
head.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  start();
  cancelAnimationFrame(raf);
  head.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, angle };
});
head.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) set(drag.angle + ((e.clientX - drag.x) * 288) / head.clientWidth);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  head.addEventListener(type, (e) => {
    if (drag && drag.id === e.pointerId) drag = null;
  });
}
head.addEventListener('keydown', (e) => {
  const command = {
    ArrowLeft: -10,
    ArrowRight: 10,
    ArrowUp: 10,
    ArrowDown: -10,
    Home: -angle,
    End: 359 - angle,
  }[e.key];
  if (command === undefined) return;
  e.preventDefault();
  cancelAnimationFrame(raf);
  start();
  set(angle + command);
});
function showGlasses(on) {
  wearing = on;
  glassesButton.setAttribute('aria-pressed', String(on));
  render();
}
glassesButton.addEventListener('click', () => showGlasses(!wearing));
window.addEventListener('hashchange', () => showGlasses(location.hash === '#glasses'));
for (const button of views) button.addEventListener('click', () => jump(Number(button.dataset.angle)));
canvas.addEventListener('webglcontextlost', () => {
  draw = null;
  set(angle);
});
window.addEventListener('resize', () => set(angle));
reduced.addEventListener('change', () => cancelAnimationFrame(raf));
if (location.hash === '#glasses') showGlasses(true);
if (!navigator.connection?.saveData) start();
document.querySelector('#hint').hidden = false;
document.querySelector('section').hidden = false;
