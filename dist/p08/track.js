(() => {
  try {
    const cleanHost = (raw) => {
      if (!raw) return 'direct';
      try {
        const h = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
        if (!h) return 'direct';
        const cur = location.hostname.toLowerCase().replace(/^www\./, '');
        return h === cur ? 'internal' : h.slice(0, 64);
      } catch {
        return 'direct';
      }
    };
    const getSid = () => {
      try {
        let s = sessionStorage.getItem('dp_sid');
        if (!s || !/^[0-9a-f]{8}$/.test(s)) {
          s = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
          sessionStorage.setItem('dp_sid', s);
        }
        return s;
      } catch {
        return Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
      }
    };
    const params = new URLSearchParams(location.search);
    const utm = (params.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || '-';
    const ref = cleanHost(document.referrer);
    const dev = (window.innerWidth <= 768 || navigator.maxTouchPoints > 0) ? 'mobile' : 'desktop';
    const wd = navigator.webdriver ? 1 : 0;
    const sid = getSid();
    const p = (location.pathname || '/').slice(0, 80);
    const sent = new Set();

    const send = (ev) => {
      if (sent.has(ev)) return;
      sent.add(ev);
      const body = JSON.stringify({ e: ev, p, r: ref, u: utm, d: dev, w: wd, s: sid });
      if (navigator.sendBeacon) {
        const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon('/_e', blob)) return;
      }
      fetch('/_e', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
    };

    send('view');

    window.addEventListener('dp:calc', () => send('calc'));

    // Fire 'engage' once after 10 seconds of active visible time
    let visibleMs = 0;
    let lastTick = document.visibilityState === 'visible' ? Date.now() : null;
    const checkEngage = () => {
      if (sent.has('engage')) return;
      if (lastTick !== null && document.visibilityState === 'visible') {
        visibleMs += Date.now() - lastTick;
        lastTick = Date.now();
      }
      if (visibleMs >= 10000) {
        send('engage');
        clearInterval(timer);
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        lastTick = Date.now();
      } else if (lastTick !== null) {
        visibleMs += Date.now() - lastTick;
        lastTick = null;
      }
    });
    const timer = setInterval(checkEngage, 2000);
  } catch {}
})();
