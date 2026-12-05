export async function registerOfflineSupport() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return false;
  try {
    const workerUrl = new URL('service-worker.js', import.meta.url);
    const scope = new URL('./', import.meta.url).pathname;
    await navigator.serviceWorker.register(workerUrl, { scope });
    return true;
  } catch {
    return false;
  }
}