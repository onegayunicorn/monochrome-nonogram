export function createScreensaver(options) {
  const { getSettings, onPause, onResume } = options;
  let timer = 0;
  let active = false;
  let lastActivity = 0;
  const overlay = () => document.getElementById('screensaver');

  function enabled() { return getSettings().screensaver?.enabled !== false; }
  function delay() { return Math.max(15, Number(getSettings().screensaver?.timeoutSeconds || 60)) * 1000; }

  function dismiss(event) {
    if (!active) return;
    event?.preventDefault();
    event?.stopPropagation();
    active = false;
    const node = overlay();
    if (node) node.hidden = true;
    onResume();
    schedule();
  }

  function show() {
    if (!enabled() || active) return;
    active = true;
    const node = overlay();
    if (node) node.hidden = false;
    onPause();
  }

  function schedule() {
    window.clearTimeout(timer);
    if (!enabled() || active) return;
    timer = window.setTimeout(show, delay());
  }

  function activity(event) {
    const now = Date.now();
    if (now - lastActivity < 250) return;
    lastActivity = now;
    if (active) { dismiss(event); return; }
    schedule();
  }

  function bind() {
    ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'].forEach((type) => {
      document.addEventListener(type, activity, { capture: true, passive: type === 'scroll' || type === 'wheel' });
    });
    overlay()?.addEventListener('click', dismiss);
    schedule();
  }

  function refresh() { schedule(); }
  return { bind, refresh, show, dismiss, isActive: () => active };
}
