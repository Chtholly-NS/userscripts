// ==UserScript==
// @name         Steam 欧元档位计算器
// @namespace    https://github.com/Chtholly-NS/userscripts
// @version      0.6.0
// @description  Steam 市场物品页欧元档位计算器：输入打算挂的人民币价格，看它在欧元区是哪一档、档顶多少、扣手续费到手多少。汇率用 Steam 自身价格校准，12 小时缓存
// @author       Chtholly-NS
// @match        https://steamcommunity.com/market/listings/*
// @updateURL    https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/steam-eur-tier.user.js
// @downloadURL  https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/steam-eur-tier.user.js
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // 高价物品校准汇率，误差最小；第一个失败自动换下一个
  const CAL_ITEMS = [
    '★ Karambit | Doppler (Factory New)',
    'AK-47 | Fire Serpent (Field-Tested)',
    'Desert Eagle | Blaze (Factory New)',
  ];
  const CACHE_KEY = 'eurTierRate';
  const CACHE_MS = 12 * 3600 * 1000;

  function parsePrice(s) {
    if (!s) return null;
    const m = String(s).replace(/[\s  ]/g, '').match(/[\d.,]+/);
    if (!m) return null;
    let t = m[0];
    // 欧元格式 1.396,83 / 人民币格式 10,029.50
    if (t.includes(',') && t.includes('.')) {
      t = t.lastIndexOf(',') > t.lastIndexOf('.')
        ? t.replace(/\./g, '').replace(',', '.')
        : t.replace(/,/g, '');
    } else if (t.includes(',')) {
      t = t.replace(',', '.');
    }
    const v = parseFloat(t);
    return isNaN(v) ? null : v;
  }

  async function fetchRate() {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (cached && Date.now() - cached.t < CACHE_MS && cached.usdRate) return cached;
    } catch (e) { /* ignore */ }
    for (const item of CAL_ITEMS) {
      try {
        const url = (cur) =>
          `https://steamcommunity.com/market/priceoverview/?appid=730&currency=${cur}&market_hash_name=${encodeURIComponent(item)}`;
        const [cny, eur, usd] = await Promise.all([
          fetch(url(23)).then((r) => r.json()),
          fetch(url(3)).then((r) => r.json()),
          fetch(url(1)).then((r) => r.json()),
        ]);
        // 优先中位价（不受单件挂单被买走影响），没有再用最低价
        const c = parsePrice(cny.median_price) || parsePrice(cny.lowest_price);
        const e = parsePrice(eur.median_price) || parsePrice(eur.lowest_price);
        if (!c || !e) continue;
        const rate = c / e; // ¥ per €
        const u = parsePrice(usd.median_price) || parsePrice(usd.lowest_price);
        const usdRate = u ? c / u : null; // ¥ per $
        localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), rate, usdRate }));
        return { rate, usdRate };
      } catch (err) { /* 换下一件 */ }
    }
    throw new Error('calibration failed');
  }

  // 人民币价 -> 欧元档（欧分），Steam 换算后四舍五入到欧分
  const eurCents = (cny, rate) => Math.round((cny / rate) * 100);
  // 某欧元档对应的人民币范围 [lo, hi]
  function tierRange(cents, rate) {
    const lo = Math.ceil(((cents - 0.5) / 100) * rate * 100) / 100;
    const hi = Math.ceil(((cents + 0.5) / 100) * rate * 100) / 100 - 0.01;
    return [Math.max(lo, 0.01), hi];
  }

  function receiveCents(priceCents, minFeeCents) {
    const total = (r) => r + Math.max(minFeeCents, Math.floor(r * 0.05)) + Math.max(minFeeCents, Math.floor(r * 0.10));
    let r = Math.floor(priceCents / 1.15);
    while (r > 0 && total(r) > priceCents) r--;
    while (total(r + 1) <= priceCents) r++;
    return r;
  }

  function render(panel, rate, usdRate) {
    const minFeeCents = usdRate ? Math.round(usdRate) : 7; // $0.01 换算成人民币分
    panel.innerHTML = `<div style="font-weight:bold;margin-bottom:4px">欧元档位计算器</div>
      <div style="color:#8f98a0;font-size:11px;margin-bottom:6px">汇率 €1 = ¥${rate.toFixed(3)}（Steam 校准，12h 缓存）；保底手续费每笔 ¥${(minFeeCents / 100).toFixed(2)}</div>
      <div style="color:#c7d5e0;font-size:12px;margin-bottom:6px">输入你打算挂的 ¥ 价格，看它在欧元区是哪一档</div>
      <input id="eurTierInput" type="number" step="0.01" placeholder="输入 ¥ 价格"
        style="width:110px;background:#1b2838;color:#fff;border:1px solid #4c6b8a;padding:4px">
      <div id="eurTierOut" style="margin-top:8px;line-height:1.7"></div>`;
    panel.querySelector('#eurTierInput').oninput = (e) => {
      const v = parseFloat(e.target.value);
      const out = panel.querySelector('#eurTierOut');
      if (!v || v <= 0) { out.innerHTML = ''; return; }
      const cents = eurCents(v, rate);
      const [lo, hi] = tierRange(cents, rate);
      const [loDown, hiDown] = tierRange(cents - 1, rate);
      const [loUp, hiUp] = tierRange(cents + 1, rate);
      out.innerHTML =
        `¥${v.toFixed(2)} 属于 <b>€${(cents / 100).toFixed(2)}</b> 档<br>` +
        `这一档的 ¥ 范围：¥${lo.toFixed(2)} ~ ¥${hi.toFixed(2)}<br>` +
        (v < hi ? `挂到档顶 ¥${hi.toFixed(2)}，欧元区同价，多拿 ¥${(hi - v).toFixed(2)}<br>` : `已在档顶<br>`) +
        `挂 ¥${v.toFixed(2)} 到手 <b>¥${(receiveCents(Math.round(v * 100), minFeeCents) / 100).toFixed(2)}</b>（手续费 ¥${(v - receiveCents(Math.round(v * 100), minFeeCents) / 100).toFixed(2)}）<br>` +
        `降一档：挂 ≤ ¥${hiDown.toFixed(2)}（€${((cents - 1) / 100).toFixed(2)} 档）<br>` +
        `升一档：挂 ≥ ¥${loUp.toFixed(2)}（€${((cents + 1) / 100).toFixed(2)} 档）`;
    };
  }

  async function init() {
    const panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;right:12px;top:80px;z-index:99999;background:#171a21;color:#fff;' +
      'border:1px solid #4c6b8a;border-radius:6px;padding:10px 12px;font-size:13px;max-height:80vh;overflow:auto;' +
      'box-shadow:0 4px 16px rgba(0,0,0,.5);min-width:280px';
    panel.textContent = '欧元档位计算器：校准汇率中…';
    document.body.appendChild(panel);
    try {
      const { rate, usdRate } = await fetchRate();
      render(panel, rate, usdRate);
    } catch (e) {
      panel.textContent = '欧元档位计算器：汇率校准失败（可能被 Steam 限流），稍后刷新页面重试';
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
