(() => {
  if (window.top !== window || window.__rockyCallBackgroundReady) return;
  window.__rockyCallBackgroundReady = true;

  const BTN_ID = 'rocky-call-bg-edit-btn';
  const STYLE_ID = 'rocky-call-bg-edit-style';
  const originals = new Map();

  let enabled = false;
  let manualDisabled = false;
  let scanQueued = false;
  let scanTimer = 0;

  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    #${BTN_ID} {
      position: fixed !important;
      right: 16px !important;
      bottom: 92px !important;
      z-index: 2147483647 !important;
      display: none;
      align-items: center !important;
      gap: 7px !important;
      padding: 9px 15px !important;
      border: 1.5px solid #32e875 !important;
      border-radius: 999px !important;
      background: rgba(7, 19, 12, 0.90) !important;
      backdrop-filter: blur(8px) !important;
      color: #ffffff !important;
      font: 700 12px/1 Arial, sans-serif !important;
      letter-spacing: 0.4px !important;
      box-shadow: 0 0 14px rgba(25, 212, 90, 0.65) !important;
      cursor: pointer !important;
      user-select: none !important;
      transition: all 0.2s ease !important;
    }
    #${BTN_ID}.rocky-off {
      border-color: #ff5c5c !important;
      box-shadow: 0 0 12px rgba(255, 92, 92, 0.45) !important;
    }
    #${BTN_ID} .rocky-dot {
      width: 8px !important;
      height: 8px !important;
      border-radius: 50% !important;
      background: #32e875 !important;
      box-shadow: 0 0 8px #32e875 !important;
      display: inline-block !important;
    }
    #${BTN_ID}.rocky-off .rocky-dot {
      background: #ff5c5c !important;
      box-shadow: 0 0 8px #ff5c5c !important;
    }
    .rocky-call-bg-active {
      background-size: cover !important;
      background-position: center !important;
      background-repeat: no-repeat !important;
      border-radius: 14px !important;
      box-shadow: 0 0 0 1.5px rgba(50, 232, 117, 0.45), 0 8px 24px rgba(0, 0, 0, 0.45) !important;
      overflow: hidden !important;
    }
    .rocky-call-bg-active video {
      opacity: 0 !important;
      pointer-events: none !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);

  const button = document.createElement('button');
  button.id = BTN_ID;
  button.type = 'button';
  button.innerHTML = '<span class="rocky-dot"></span><span class="rocky-label">BG: AUTO ON</span>';
  (document.body || document.documentElement).appendChild(button);

  function syncButton() {
    const label = button.querySelector('.rocky-label');
    if (enabled) {
      button.classList.remove('rocky-off');
      if (label) label.textContent = 'BG: ON';
    } else {
      button.classList.add('rocky-off');
      if (label) label.textContent = 'BG: OFF';
    }
  }

  function startLoop() {
    clearInterval(scanTimer);
    applyBackgrounds();
    scanTimer = setInterval(() => {
      if (!enabled || !callActive()) {
        clearInterval(scanTimer);
        scanTimer = 0;
        return;
      }
      applyBackgrounds();
    }, 700);
  }

  function stopLoop() {
    clearInterval(scanTimer);
    scanTimer = 0;
  }

  button.addEventListener('click', () => {
    if (enabled) {
      enabled = false;
      manualDisabled = true;
      stopLoop();
      restoreBackgrounds();
    } else {
      enabled = true;
      manualDisabled = false;
      startLoop();
    }
    syncButton();
  });

  const visible = el => {
    const r = el.getBoundingClientRect();
    return r.width >= 22 && r.height >= 22 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };

  const tileSize = el => {
    const r = el.getBoundingClientRect();
    return r.width >= 24 && r.height >= 24;
  };

  function participantTile(media) {
    let node = media && media.parentElement;
    for (let i = 0; i < 14 && node && node !== document.body && node !== document.documentElement; i++, node = node.parentElement) {
      if (!tileSize(node)) continue;
      const r = node.getBoundingClientRect();
      const ratio = r.width / Math.max(1, r.height);
      if (ratio > 0.30 && ratio < 3.5) return node;
    }
    return null;
  }

  function mediaURL(el) {
    const srcsetFirst = (el.getAttribute('srcset') || '').split(',')[0].trim().split(/\s+/)[0];
    const candidates = [
      el.currentSrc,
      el.src,
      el.getAttribute('src'),
      srcsetFirst,
      el.getAttribute('data-src'),
      el.getAttribute('data-original'),
      el.getAttribute('poster')
    ];
    for (const raw of candidates) {
      const src = (raw || '').trim();
      if (!src || /^(data:image\/svg|blob:)/i.test(src)) continue;
      if (/emoji|blank|placeholder|messenger_logo|favicon|static\.xx/i.test(src)) continue;
      if (/^(https?:|\/)/i.test(src)) return src;
    }
    return '';
  }

  function callActive() {
    const href = (location.href || '').toLowerCase();
    if (/\/(groupcall|videocall|call)\b/.test(href)) return true;

    const videos = [...document.querySelectorAll('video')].some(v => visible(v));
    if (videos) return true;

    const ariaText = [...document.querySelectorAll('[aria-label]')]
      .map(el => (el.getAttribute('aria-label') || '').toLowerCase())
      .join(' | ');
    if (/(leave call|end call|people in call|participants|mute microphone|unmute microphone|turn off camera|turn on camera|call controls|কলের সদস্য|কল শেষ|কল ত্যাগ)/.test(ariaText)) {
      return true;
    }
    return false;
  }

  function saveOriginal(tile) {
    if (originals.has(tile)) return;
    originals.set(tile, {
      backgroundImage: tile.style.backgroundImage,
      backgroundSize: tile.style.backgroundSize,
      backgroundPosition: tile.style.backgroundPosition,
      backgroundRepeat: tile.style.backgroundRepeat,
      classHad: tile.classList.contains('rocky-call-bg-active')
    });
  }

  function applyBackgrounds() {
    const bestByTile = new Map();
    for (const el of document.querySelectorAll('img, video[poster]')) {
      const url = mediaURL(el);
      if (!url) continue;
      const tile = participantTile(el);
      if (!tile) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 18 || r.height < 18) continue;
      const area = r.width * r.height;
      const prev = bestByTile.get(tile);
      if (!prev || area > prev.area) {
        bestByTile.set(tile, { url, area });
      }
    }

    for (const el of document.querySelectorAll('[style*="background-image"]')) {
      if (!tileSize(el) || bestByTile.has(el)) continue;
      const bg = getComputedStyle(el).backgroundImage;
      const m = bg.match(/url\(["']?(.*?)["']?\)/);
      if (m && m[1]) bestByTile.set(el, { url: m[1], area: 1 });
    }

    for (const [tile, item] of bestByTile) {
      if (!tile.isConnected || !item.url) continue;
      saveOriginal(tile);
      tile.classList.add('rocky-call-bg-active');
      tile.style.backgroundImage = `url("${item.url.replace(/"/g, '%22')}")`;
      tile.style.backgroundSize = 'cover';
      tile.style.backgroundPosition = 'center';
      tile.style.backgroundRepeat = 'no-repeat';
    }
  }

  function restoreBackgrounds() {
    for (const [tile, old] of originals) {
      if (!tile || !tile.isConnected) continue;
      tile.style.backgroundImage = old.backgroundImage;
      tile.style.backgroundSize = old.backgroundSize;
      tile.style.backgroundPosition = old.backgroundPosition;
      tile.style.backgroundRepeat = old.backgroundRepeat;
      if (!old.classHad) tile.classList.remove('rocky-call-bg-active');
    }
    originals.clear();
  }

  function update() {
    if (!button.isConnected && document.body) {
      document.body.appendChild(button);
    }
    const active = callActive();
    button.style.display = active ? 'flex' : 'none';

    if (active) {
      if (!enabled && !manualDisabled) {
        enabled = true;
        startLoop();
      } else if (enabled) {
        applyBackgrounds();
      }
    } else {
      manualDisabled = false;
      if (enabled) {
        enabled = false;
        stopLoop();
        restoreBackgrounds();
      }
    }
    syncButton();
  }

  function queueUpdate() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      update();
    });
  }

  const observer = new MutationObserver(queueUpdate);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'poster', 'class', 'style', 'aria-label']
  });

  window.addEventListener('resize', queueUpdate, { passive: true });
  update();
})();
