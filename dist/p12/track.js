(() => {
  try {
    const AI_HOSTS = new Set([
      'chatgpt.com', 'chat.openai.com', 'openai.com', 'perplexity.ai',
      'gemini.google.com', 'copilot.microsoft.com', 'claude.ai',
      'meta.ai', 'grok.com', 'chat.mistral.ai', 'duck.ai',
    ]);
    const SEARCH_HOSTS = [
      'google.', 'bing.com', 'duckduckgo.com', 'search.brave.com',
      'yahoo.com', 'ecosia.org', 'yandex.com', 'qwant.com',
    ];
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
    const classifySource = (r, u) => {
      if (AI_HOSTS.has(u) || AI_HOSTS.has(r)) return 'ai_referrer';
      if (r === 'internal') return 'internal';
      if (r === 'direct') return 'direct';
      if (SEARCH_HOSTS.some((s) => r === s || r.endsWith('.' + s) || (s.endsWith('.') && r.startsWith(s)))) return 'search';
      return 'other';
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
    const sourceKind = classifySource(ref, utm);
    const dev = (window.innerWidth <= 768 || navigator.maxTouchPoints > 0) ? 'mobile' : 'desktop';
    const wd = navigator.webdriver ? 1 : 0;
    const sid = getSid();
    const p = (location.pathname || '/').slice(0, 80);
    const rootEl = document.documentElement;
    const domain = location.hostname.toLowerCase().replace(/^www\./, '');
    const siteId = rootEl.getAttribute('data-pilot-site') || '';
    const arm = rootEl.getAttribute('data-pilot-arm') || '';
    const pair = rootEl.getAttribute('data-pilot-pair') || '';
    const sent = new Set();

    const LT_EVENT = {
      view: 'pilot_page_view',
      calc: 'calculator_used',
      engage: 'pilot_engaged_10s',
    };

    const sendLudoitte = (ev) => {
      if (wd === 1) return;
      if (typeof window.ludoitteTrack !== 'function') return;
      try {
        window.ludoitteTrack(LT_EVENT[ev] || ev, {
          domain,
          site_id: siteId,
          arm,
          pair,
          path: p,
          referrer_host: ref,
          source_kind: sourceKind,
          utm_source: utm === '-' ? '' : utm,
          device_class: dev,
        });
      } catch {}
    };

    const send = (ev) => {
      if (sent.has(ev)) return;
      sent.add(ev);
      sendLudoitte(ev);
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
