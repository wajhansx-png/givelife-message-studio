(() => {
  const raw = window.fetch.bind(window),
    base = window.GIVELIFE_API || '';
  let key = localStorage.getItem('givelife-cloud-key') || '',
    pending = null,
    connected = false,
    expires = 0,
    statusPending = null;
  const css = document.createElement('style');
  css.textContent = `
 .connect-dialog{border:1px solid #dce6dc;border-radius:22px;padding:24px;width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;color:#20362f;background:#fff;box-shadow:0 24px 90px #153e3429;font:15px/1.5 'Segoe UI',Arial,sans-serif}.connect-dialog::backdrop{background:#20362f66;backdrop-filter:blur(3px)}.connect-dialog h2{font-size:23px;line-height:1.2;margin:0 0 10px;letter-spacing:-.5px}.connect-dialog p{margin:8px 0 16px}.connect-muted{color:#62796e;font-size:13px}.connect-dialog button{min-height:44px;font-size:14px;padding:10px 15px}.connect-dialog input{width:100%;padding:13px;border:1px solid #bacdbf;border-radius:10px;font:16px 'Segoe UI',Arial}.connect-dialog input:focus{outline:3px solid #b3d4a4}.connect-dialog label{display:block;font-size:13px;font-weight:600;margin-bottom:6px}.connect-actions{display:flex;gap:8px;flex-wrap:wrap}.connect-actions .primary{flex:1}.connect-state{display:flex;gap:12px;align-items:center;padding:14px;background:#f2f6ef;border-radius:13px;margin:18px 0}.connect-symbol{font-size:24px}.connect-state strong{display:block;font-size:16px}.connect-state span{font-size:13px;color:#62796e}.connect-close{float:right;background:transparent;min-width:40px}.connect-steps{padding-left:21px;color:#405e4f;font-size:14px}.connect-steps li{margin:8px 0}.connect-qr{background:white;border:1px solid #dce6dc;border-radius:14px;padding:10px;text-align:center}.connect-qr img{display:block;width:100%;max-width:260px;margin:auto}.connect-note{min-height:24px;font-size:13px;color:#62796e}.connect-error{color:#a1392c}.connect-badge{font-size:12px!important;min-height:34px!important;padding:6px 10px!important;white-space:nowrap}.connect-badge[data-state=online]{color:#0c6248;background:#deefdf}.connect-badge[data-state=offline]{color:#865418;background:#fff0d9}.connect-code-box{margin:14px 0 4px;padding-top:12px;border-top:1px solid rgba(128,128,128,.3)}.connect-code-box button{margin-top:8px;width:100%}.connect-code{display:block;font-size:30px;font-weight:700;letter-spacing:4px;text-align:center;margin:10px 0}.connect-dialog [hidden]{display:none!important}@media(max-width:480px){.connect-dialog{padding:20px}.connect-dialog h2{font-size:22px}.checking{display:none}.actions{grid-template-columns:repeat(2,minmax(0,1fr))}.actions button{min-height:38px;font-size:11px}.actions .test-button{grid-column:auto}.actions .all-groups{grid-column:1/-1}.connect-dialog button{min-height:46px}}
 `;
  document.head.append(css);
  const modal = document.createElement('dialog');
  modal.className = 'connect-dialog';
  modal.setAttribute('aria-label', 'Unlock GiveLife studio');
  modal.innerHTML =
    '<form id="cloudLogin"><div class="brandmark" style="margin-bottom:16px">♡</div><h2>Welcome to your studio</h2><label for="cloudKey">Private access key</label><input id="cloudKey" name="access_key" type="password" autocomplete="current-password" placeholder="Paste your access key…" required><p id="cloudError" class="connect-note" role="status" aria-live="polite"></p><button id="cloudUnlock" class="primary" style="width:100%">Unlock studio</button></form>';
  document.body.append(modal);
  const el = (id) => document.getElementById(id);
  const reads = (options) => /^(GET|HEAD)$/i.test(options.method || 'GET');
  async function request(path, options = {}, token = key, timeout = 90000) {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), timeout),
      headers = new Headers(options.headers || {});
    if (token) headers.set('Authorization', 'Bearer ' + token);
    const cancel = () => controller.abort();
    if (options.signal?.aborted) cancel();
    else options.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const response = await raw(base + path, {
        ...options,
        headers,
        credentials: path === '/notes' ? 'same-origin' : 'omit',
        signal: controller.signal,
      });
      const type = response.headers.get('content-type') || '';
      if (
        type.includes('text/html') ||
        (/^50[24]$/.test(response.status) && !type.includes('json'))
      ) {
        // A host error/wake-up page is not an API response. Never retry a send here.
        throw Error(
          reads(options)
            ? 'The server is restarting. Try again in a moment.'
            : 'The cloud is restarting or unavailable. Sending was not confirmed; check WhatsApp before retrying.',
        );
      }
      return response;
    } catch (e) {
      throw Error(
        /^The (cloud|server) is restarting/.test(e.message)
          ? e.message
          : e.name === 'AbortError'
            ? 'The cloud is taking too long. Tap Try again.'
            : 'Could not reach the cloud. Check your internet and try again.',
      );
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', cancel);
    }
  }
  function unlock() {
    if (pending) return pending;
    pending = new Promise((resolve) => {
      modal.showModal();
      el('cloudKey').focus();
      el('cloudLogin').onsubmit = async (e) => {
        e.preventDefault();
        const input = el('cloudKey'),
          note = el('cloudError'),
          button = el('cloudUnlock');
        button.disabled = true;
        button.textContent = 'Opening studio…';
        note.classList.remove('connect-error');
        note.textContent = 'Connecting to your cloud…';
        const wake = setTimeout(() => {
          note.textContent =
            'Waking your free cloud. This can take about a minute. Keep this page open.';
        }, 7000);
        try {
          const r = await request('/drafts', {}, input.value.trim());
          if (!r.ok)
            throw Error(
              r.status === 401
                ? 'That key was not accepted. Check it and try again.'
                : r.status === 429
                  ? 'Too many wrong keys. Wait 10 minutes, then try again.'
                  : 'Cloud service is unavailable. Please try again shortly.',
            );
          key = input.value.trim();
          localStorage.setItem('givelife-cloud-key', key);
          input.value = '';
          modal.close();
          pending = null;
          resolve(key);
          dispatchEvent(new Event('studio-unlocked'));
          checkStatus();
        } catch (err) {
          note.classList.add('connect-error');
          note.textContent = err.message;
          button.textContent = 'Try again';
        } finally {
          clearTimeout(wake);
          button.disabled = false;
          if (key) button.textContent = 'Unlock studio';
        }
      };
    });
    return pending;
  }
  modal.addEventListener('cancel', (e) => e.preventDefault());
  const badge = document.createElement('button');
  badge.className = 'connect-badge';
  badge.id = 'whatsappConnection';
  badge.textContent = '◌ WhatsApp · Check';
  badge.title = 'Check or reconnect WhatsApp';
  document.querySelector('.brandbar').append(badge);
  const wa = document.createElement('dialog');
  wa.className = 'connect-dialog';
  wa.id = 'whatsappDialog';
  wa.setAttribute('aria-label', 'WhatsApp connection');
  wa.innerHTML =
    '<button id="waCloudClose" class="connect-close" aria-label="Close connection screen">✕</button><h2>WhatsApp connection</h2><div class="connect-state"><div class="connect-symbol" id="waSymbol">◌</div><div><strong id="waHeading">Checking connection</strong><span id="waDetail">Contacting your cloud service…</span></div></div><div id="waInstructions"><ol class="connect-steps"><li>Tap <b>Show QR code</b> below.</li><li>On your WhatsApp phone, open <b>Settings → Linked devices → Link a device</b>.</li><li>Scan the QR on another screen. Keep this page open until it says connected.</li></ol><p class="connect-muted">Using only one phone? Open this screen on another device to scan its QR, or get a code below.</p></div><div id="waQRBox" class="connect-qr" hidden><img width="260" height="260" id="waCloudQR" alt="Scan this QR with WhatsApp Linked devices"><p id="waQRTime" class="connect-muted"></p></div><div id="waCodeBox" class="connect-code-box"><label for="waPhone">Or link with a code (one phone is enough)</label><input id="waPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="WhatsApp number, e.g. 0300 1234567"><button id="waCodeBtn" type="button">Get code instead</button><div id="waCodeShow" hidden><strong id="waCodeValue" class="connect-code" aria-live="polite"></strong><p class="connect-muted">In WhatsApp open <b>Settings → Linked devices → Link a device → Link with phone number instead</b>, then type this code.</p></div></div><p id="waCloudStatus" class="connect-note" role="status" aria-live="polite"></p><div class="connect-actions"><button id="waReconnect" class="primary" hidden>Reconnect WhatsApp</button><button id="waCloudLogin" class="primary">Show QR code</button><button id="waCloudRefresh">Check again</button></div>';
  document.body.append(wa);
  function paint(state, detail) {
    connected = state === 'online';
    document.body.dataset.wa = state; // send buttons wait while WhatsApp is off (new-ui.js)
    badge.dataset.state = state;
    badge.textContent = connected
      ? '● WhatsApp · Connected'
      : state === 'offline'
        ? '○ WhatsApp · Reconnect'
        : '◌ WhatsApp · Check';
    el('waHeading').textContent = connected
      ? 'WhatsApp is connected'
      : state === 'offline'
        ? 'Connect your WhatsApp'
        : 'Cloud is unavailable';
    el('waDetail').textContent = detail;
    el('waSymbol').textContent = connected ? '✓' : state === 'offline' ? '↗' : '!';
    el('waInstructions').hidden = connected;
    el('waCloudLogin').hidden = connected;
    el('waReconnect').hidden = connected;
    el('waCodeBox').hidden = connected;
    if (connected) {
      expires = 0;
      el('waQRBox').hidden = true;
      el('waCodeShow').hidden = true;
      el('waCloudStatus').textContent = '';
    }
  }
  function checkStatus() {
    if (statusPending) return statusPending;
    if (!key) return Promise.resolve();
    statusPending = (async () => {
      el('waCloudRefresh').disabled = true;
      try {
        const r = await request('/wa-status', {}, key, 25000);
        if (r.status === 401) {
          paint('error', 'Unlock the studio again to continue.');
          return;
        }
        if (!r.ok) throw Error('Please try again in a moment.');
        const d = await r.json(),
          s = d.results || {};
        paint(
          s.is_connected && s.is_logged_in ? 'online' : 'offline',
          s.is_connected && s.is_logged_in
            ? 'Ready to send from any device.'
            : s.is_logged_in
              ? 'Your saved session can be reconnected.'
              : 'Your cloud WhatsApp needs linking.',
        );
        el('waReconnect').hidden = connected || !s.is_logged_in;
        el('waCloudLogin').classList.toggle('primary', !s.is_logged_in);
      } catch (e) {
        paint('error', 'Check your internet, then tap Check again.');
        el('waCloudStatus').textContent = e.message;
      } finally {
        el('waCloudRefresh').disabled = false;
      }
    })().finally(() => {
      statusPending = null;
    });
    return statusPending;
  }
  badge.onclick = async () => {
    if (!wa.open) wa.showModal();
    if (typeof Nav !== 'undefined') Nav.go('whatsapp');
    if (!key) await unlock();
    checkStatus();
  };
  wa.addEventListener('close', () => {
    if (typeof Nav !== 'undefined') Nav.leave('whatsapp');
  });
  function closeConnection() {
    wa.close();
    if (typeof Nav !== 'undefined') Nav.leave('whatsapp');
  }
  el('waCloudClose').onclick = closeConnection;
  wa.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeConnection();
  });
  el('waCloudRefresh').onclick = checkStatus;
  el('waReconnect').onclick = async () => {
    const b = el('waReconnect');
    b.disabled = true;
    el('waCloudStatus').textContent = 'Restoring your saved WhatsApp connection…';
    try {
      const r = await request(
        '/wa-reconnect',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
        key,
        30000,
      );
      if (!r.ok) throw Error('Could not reconnect. Try Show QR code to link again.');
      await checkStatus();
    } catch (e) {
      el('waCloudStatus').textContent = e.message;
    } finally {
      b.disabled = false;
    }
  };
  el('waCloudLogin').onclick = async () => {
    const button = el('waCloudLogin');
    button.disabled = true;
    el('waCloudStatus').textContent = 'Preparing your QR code…';
    try {
      const r = await request(
          '/wa-login',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
          key,
          30000,
        ),
        d = await r.json();
      if (!r.ok || !d.qr)
        throw Error(d.error || 'Could not prepare QR. Tap Check again, then retry.');
      el('waCloudQR').src = d.qr;
      el('waQRBox').hidden = false;
      expires = Date.now() + Math.max(1, Number(d.duration) || 30) * 1000;
      button.textContent = 'Refresh QR code';
      el('waCloudStatus').textContent =
        'Waiting for you to scan. Connection checks happen automatically.';
    } catch (e) {
      el('waCloudStatus').textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
  el('waCodeBtn').onclick = async () => {
    const button = el('waCodeBtn'),
      phone = el('waPhone').value.trim();
    if (!phone) {
      el('waCloudStatus').textContent = 'Type the WhatsApp number you want to link first.';
      el('waPhone').focus();
      return;
    }
    button.disabled = true;
    el('waCloudStatus').textContent = 'Asking WhatsApp for a code…';
    try {
      const r = await request(
          '/wa-login-code',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone }),
          },
          key,
          40000,
        ),
        d = await r.json();
      if (!r.ok || !d.code) throw Error(d.error || 'Could not get a code. Try again in a minute.');
      el('waCodeValue').textContent = d.code;
      el('waCodeShow').hidden = false;
      el('waCloudStatus').textContent =
        'Type this code in WhatsApp. Connection checks happen automatically.';
    } catch (e) {
      el('waCloudStatus').textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
  setInterval(() => {
    if (!wa.open || !expires) return;
    const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
    el('waQRTime').textContent = seconds
      ? 'QR refresh needed in ' + seconds + ' seconds'
      : 'QR expired. Tap Refresh QR code.';
    if (!seconds) {
      expires = 0;
      el('waQRBox').hidden = true;
      el('waCloudStatus').textContent = 'QR expired. Tap Refresh QR code.';
    }
  }, 1000);
  setInterval(() => {
    if (wa.open && key) checkStatus();
  }, 5000);
  window.addEventListener('focus', () => {
    if (key) checkStatus();
  });
  function pollConnection() {
    if (key && !document.hidden) checkStatus();
  }
  setInterval(pollConnection, 15000);
  /* Every same-origin API call carries the key; only the page's own static files go out bare. */
  const isStatic = (u) =>
    u === '/' ||
    u === '/health' ||
    /^\/[^?]*\.(?:js|css|html|png|jpe?g|svg|ico|webp|json|webmanifest|woff2?)(?:\?|$)/i.test(u);
  /* The server is away for some seconds at every update, and a phone loses its internet for a moment: a screen that
     only reads waits and asks again (up to 25 s), so no page stays empty. Anything that changes or sends goes once. */
  const patient = async (url, options) => {
    for (const pause of reads(options) ? [700, 1300, 2000, 3000, 4000, 4000, 5000, 5000] : [])
      try {
        return await request(url, options);
      } catch (e) {
        if (options.signal?.aborted || !navigator.onLine || /too long/.test(e.message)) throw e;
        await new Promise((r) => setTimeout(r, pause));
      }
    return request(url, options);
  };
  window.fetch = async (url, options = {}) => {
    if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') || isStatic(url))
      return raw(url, options);
    if (!navigator.onLine)
      throw Error(
        'No internet. Auto keeps running on the server. Try again when you are back online.',
      );
    if (!key) await unlock();
    if (url === '/send-group' || url === '/schedule-group' || url === '/test') {
      await checkStatus();
      if (!connected) {
        if (!wa.open) wa.showModal();
        throw Error('WhatsApp is disconnected. Reconnect before sending.');
      }
    }
    let r = await patient(url, options);
    if (r.status === 401) {
      key = '';
      connected = false;
      localStorage.removeItem('givelife-cloud-key');
      await unlock();
      r = await request(url, options);
    }
    return r;
  };
  /* Ask the app for data (or change something, with a body) and get its answer, or an Error in plain words. */
  window.GLAsk = async (path, body, { wait = 60000, late } = {}) => {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), wait);
    try {
      const r = await fetch(path, {
        ...(body == null
          ? {}
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }),
        signal: controller.signal,
      });
      // while the app is being updated a web page answers, not data
      const d = await r.json().catch(() => {
        throw Error('The app is restarting after an update. Wait a minute, then tap again.');
      });
      if (!r.ok) throw Error(d.error || 'The request could not complete.');
      return d;
    } catch (e) {
      if (e.name === 'AbortError')
        throw Error(late || 'No answer. Check your connection and try again.');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };
  if (key) checkStatus();
})();
