'use strict';
const store = (globalThis.browser ?? chrome).storage.session;
const mode = document.querySelector('select');
const status = document.querySelector('[role=status]');
function failed() {
  status.textContent = 'Session storage unavailable. Settings could not be loaded or saved.';
}
store.get('mode').then(data => {
  mode.value = data.mode ?? 'search';
  mode.disabled = false;
}).catch(failed);
mode.addEventListener('change', async () => {
  mode.disabled = true;
  try {
    await store.set({mode:mode.value});
    status.textContent = 'Saved for this session. Reload open InterPals tabs.';
    mode.disabled = false;
  } catch { failed(); }
});
