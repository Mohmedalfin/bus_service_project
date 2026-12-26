import { SNAP_CLIENT_KEY } from '../config/env.js';

let loading;
function loadSnap() {
  if (window.snap) {
    return Promise.resolve(window.snap);
  }
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://app.sandbox.midtrans.com/snap/snap.js';
      script.dataset.clientKey = SNAP_CLIENT_KEY;
      const timer = setTimeout(() => fail(), 10000);
      function fail() {
        clearTimeout(timer);
        script.remove();
        loading = null;
        reject(new Error('Checkout tidak dapat dimuat.'));
      }
      script.onerror = fail;
      script.onload = () => {
        if (!window.snap) {
          fail();
          return;
        }
        clearTimeout(timer);
        resolve(window.snap);
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

export const snapCheckout = {
  get enabled() { return Boolean(SNAP_CLIENT_KEY); },
  async open(token, onUpdate) {
    const snap = await loadSnap();
    snap.pay(token, {
      language: 'id', onSuccess: onUpdate, onPending: onUpdate, onError: onUpdate, onClose: onUpdate
    });
  },
  close() { window.snap?.hide(); }
};
