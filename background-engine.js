const $ = (id) => document.getElementById(id);

const PALETTES = {
  paper: ['#27734b', '#9a4439', '#6b7280'],
  ember: ['#b45309', '#9a3412', '#7c2d12'],
  tide: ['#2563eb', '#0f766e', '#155e75'],
  lilac: ['#7c3aed', '#be185d', '#4338ca'],
};

export function createBackgroundEngine(options) {
  const { getSettings, scheduleSave } = options;
  let frame = 0;
  let last = 0;
  let visible = true;

  function settings() {
    return getSettings().background || {};
  }

  function apply() {
    const root = $('visualBackground');
    if (!root) return;
    const current = settings();
    root.hidden = !current.enabled;
    root.dataset.palette = current.palette || 'paper';
    root.style.setProperty('--bg-opacity', String(Number(current.opacity ?? 0.16) / 100));
    root.style.setProperty('--bg-speed', `${Math.max(0.2, Number(current.speed ?? 1))}s`);
    document.body.classList.toggle('background-disabled', !current.enabled);
    if (!current.enabled) stop();
    else start();
  }

  function renderTelemetry() {
    const root = $('visualBackground');
    if (!root) return;
    const cells = root.querySelectorAll('.background-cell');
    const activity = Math.min(1, (Number(options.getActivity?.() || 0) % 24) / 24);
    cells.forEach((cell, index) => {
      const phase = ((index * 13) % 17) / 17;
      cell.style.setProperty('--telemetry', String(Math.max(activity, phase * 0.5)));
    });
  }

  function tick(time) {
    if (!visible || document.hidden || !settings().enabled) return;
    if (time - last > 700) {
      renderTelemetry();
      last = time;
    }
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (frame || document.hidden || !settings().enabled) return;
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function build() {
    const root = $('visualBackground');
    if (!root || root.childElementCount) return;
    for (let i = 0; i < 42; i += 1) {
      const cell = document.createElement('i');
      cell.className = 'background-cell';
      cell.style.setProperty('--index', String(i));
      root.append(cell);
    }
  }

  function bind() {
    build();
    document.addEventListener('visibilitychange', () => {
      visible = !document.hidden;
      if (visible) start(); else stop();
    });
    apply();
  }

  function update(patch) {
    Object.assign(getSettings().background, patch);
    apply();
    scheduleSave();
  }

  function paletteNames() { return Object.keys(PALETTES); }
  function paletteColors(name) { return PALETTES[name] || PALETTES.paper; }

  return { bind, apply, update, paletteNames, paletteColors, stop };
}
