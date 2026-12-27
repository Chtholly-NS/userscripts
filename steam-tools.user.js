// ==UserScript==
// @name         Steam 工具箱
// @namespace    https://github.com/Chtholly-NS/userscripts
// @version      2.0.16
// @description  市场页挂刀计算器（到手价/比例/欧元档）、库存页市场跳转按钮、市场页变体自动切换
// @author       Chtholly-NS
// @match        https://steamcommunity.com/market/listings/*
// @match        https://steamcommunity.com/profiles/*/inventory*
// @match        https://steamcommunity.com/id/*/inventory*
// @updateURL    https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/steam-tools.user.js
// @downloadURL  https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/steam-tools.user.js
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
  'use strict';

  const WEARS_EN = ['Factory New', 'Minimal Wear', 'Field-Tested', 'Well-Worn', 'Battle-Scarred'];
  const WEARS_CN = ['崭新出厂', '略有磨损', '久经沙场', '破损不堪', '战痕累累'];
  const CALIBRATION_ITEMS = [
    '★ Karambit | Doppler (Factory New)',
    'AK-47 | Fire Serpent (Field-Tested)',
    'Desert Eagle | Blaze (Factory New)',
  ];
  const FX_CACHE_KEY = 'steam-tools:fx:v2';
  const FX_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
  const isMarketPage = /^\/market\/listings\//.test(location.pathname);
  const isInventoryPage = /^\/(?:profiles|id)\/[^/]+\/inventory/.test(location.pathname);

  /* ---------- 通用小工具 ---------- */

  const normalizeText = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

  function formatMoney(cents, symbol) {
    const sign = cents < 0 ? '-' : '';
    const value = (Math.abs(cents) / 100).toLocaleString('zh-CN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${sign}${symbol}${value}`;
  }
  const formatYuan = (cents) => formatMoney(cents, '¥');
  const formatEuro = (cents) => formatMoney(cents, '€');

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function ensureStyle() {
    if (document.getElementById('steam-tools-style')) return;
    const style = document.createElement('style');
    style.id = 'steam-tools-style';
    style.textContent = `
      #steam-tools-panel {
        position: fixed; top: 80px; right: 12px; z-index: 9999;
        width: min(252px, calc(100vw - 24px)); box-sizing: border-box;
        padding: 12px 14px; border-radius: 8px;
        background: #141A21; color: #c7d5e0;
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
        font-family: Arial, "Microsoft YaHei", sans-serif;
        font-size: 13px; line-height: 1.5;
      }
      #steam-tools-panel .st-head {
        display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;
      }
      #steam-tools-panel .st-title { font-size: 15px; font-weight: 600; color: #fff; }
      #steam-tools-panel .st-hide {
        background: none; border: none; color: #8f98a3; cursor: pointer;
        font: inherit; font-size: 12px; padding: 2px 4px;
      }
      #steam-tools-panel .st-hide:hover { color: #fff; }
      #steam-tools-panel .st-inputs { display: flex; gap: 8px; }
      #steam-tools-panel .st-field { flex: 1; min-width: 0; }
      #steam-tools-panel .st-field label {
        display: block; font-size: 12px; color: #8f98a3; margin-bottom: 3px;
      }
      #steam-tools-panel .st-hero {
        display: flex; justify-content: space-between; align-items: flex-start; margin-top: 12px;
      }
      #steam-tools-panel .st-hero .st-lab { font-size: 12px; color: #8f98a3; }
      #steam-tools-panel .st-big {
        margin-top: 6px;
        font-size: 26px; font-weight: 700; line-height: 1.15; color: #fff;
        font-variant-numeric: tabular-nums;
      }
      #steam-tools-panel .st-ratio { text-align: right; }
      #steam-tools-panel .st-ratio .st-big { color: #8f98a3; }
      #steam-tools-panel .st-ratio.good .st-big { color: #a4d007; }
      #steam-tools-panel .st-ratio.normal .st-big { color: #66c0f4; }
      #steam-tools-panel .st-ratio.poor .st-big { color: #e8a33d; }
      #steam-tools-panel .st-ratio.loss .st-big { color: #e35b5b; font-size: 22px; }
      #steam-tools-panel .st-divider { border-top: 1px solid rgba(255,255,255,0.12); margin: 10px 0 8px; }
      #steam-tools-panel .st-small { font-size: 12px; color: #8f98a3; min-height: 18px; }
      #steam-tools-panel input {
        width: 100%; box-sizing: border-box; padding: 6px 8px;
        background: #101216; color: #fff; color-scheme: dark;
        border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 4px;
        font: inherit; outline: none;
      }
      #steam-tools-panel input:focus { border-color: #66c0f4; }
      #steam-tools-panel .st-row { display: flex; justify-content: space-between; gap: 12px; margin-top: 6px; }
      #steam-tools-panel .st-row > span:first-child { flex: none; color: #8f98a3; }
      #steam-tools-panel .st-row > span:last-child {
        text-align: right; color: #fff; font-variant-numeric: tabular-nums;
      }
      #steam-tools-panel .st-status { margin-top: 9px; font-size: 12px; color: #8f98a3; min-height: 18px; }
      a.steam-tools-market-btn {
        display: inline-block !important; width: fit-content !important; margin: 4px 0 8px; padding: 2px 14px;
        border-radius: 2px; text-decoration: none; font-size: 12px; line-height: 1.8;
        color: #67c1f5; background: rgba(103, 193, 245, 0.2);
      }
      a.steam-tools-market-btn:hover {
        color: #fff; background: linear-gradient(60deg, #417a9b, #67c1f5);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---------- 价格解析与计算（金额一律用「分」的整数算） ---------- */

  // 解析 Steam 返回的价格字符串，兼容人民币 10,029.50 与欧元 1.396,83 两种写法。
  function parseSteamPrice(text) {
    if (typeof text !== 'string') return null;
    const matched = text.replace(/[\s  ]/g, '').match(/-?\d[\d.,]*/);
    if (!matched) return null;
    const raw = matched[0].replace(/[.,]+$/, '');
    const lastDot = raw.lastIndexOf('.');
    const lastComma = raw.lastIndexOf(',');
    const lastSep = Math.max(lastDot, lastComma);
    let normalized;
    if (lastSep === -1) {
      normalized = raw;
    } else if (raw.length - lastSep - 1 === 1 || raw.length - lastSep - 1 === 2) {
      // 最后一位分隔符后跟 1~2 位数字：它是小数点，另一种分隔符是千分位。
      const sep = raw[lastSep];
      const other = sep === '.' ? ',' : '.';
      const withoutThousands = raw.split(other).join('');
      const cut = withoutThousands.lastIndexOf(sep);
      normalized = withoutThousands.slice(0, cut).split(sep).join('')
        + '.' + withoutThousands.slice(cut + 1);
    } else {
      // 分隔符后跟 3 位数字：全是千分位，没有小数部分。
      normalized = raw.split('.').join('').split(',').join('');
    }
    const value = Number(normalized);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  // 解析用户输入的人民币挂价，返回分；输入不合法返回 null。
  function parseInputCents(text) {
    let raw = String(text ?? '').trim().replace(/[¥￥\s]/g, '');
    if (/^\d+,\d{1,2}$/.test(raw)) raw = raw.replace(',', '.');
    else raw = raw.replace(/,/g, '');
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
    const cents = Math.round(Number(raw) * 100);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
  }

  // 欧元档：人民币分 ÷ (¥/€) 四舍五入到欧分；
  // 本档人民币范围 = 换算后恰好落入该欧分的区间，两端都含。
  function computeTier(priceCents, rateEur) {
    const euroCents = Math.round(priceCents / rateEur);
    const lowCents = Math.max(0, Math.ceil((euroCents - 0.5) * rateEur - 1e-9));
    const highCents = Math.max(lowCents, Math.ceil((euroCents + 0.5) * rateEur - 1e-9) - 1);
    return { euroCents, lowCents, highCents };
  }

  // 到手价：两笔手续费都按到手价算（Steam 5%、CS2 10%），各自向下取整到分，
  // 每笔保底 0.01 美元（按校准的 ¥/$ 换算成人民币分，拿不到汇率时保底 7 分）。
  // 到手价是满足「到手 + 两笔费 ≤ 挂价」的最大值，二分查找。
  function computeNet(priceCents, rateUsd) {
    const minFee = rateUsd ? Math.max(1, Math.round(rateUsd)) : 7;
    const feesAt = (net) => [
      Math.max(minFee, Math.floor((net * 5) / 100)),
      Math.max(minFee, Math.floor((net * 10) / 100)),
    ];
    if (priceCents < 1 + minFee * 2) {
      return { netCents: 0, steamFee: minFee, csFee: minFee, feasible: false };
    }
    let lo = 1;
    let hi = priceCents;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const [steamFee, csFee] = feesAt(mid);
      if (mid + steamFee + csFee <= priceCents) lo = mid;
      else hi = mid - 1;
    }
    const [steamFee, csFee] = feesAt(lo);
    return { netCents: lo, steamFee, csFee, feasible: true };
  }

  /* ---------- 功能一：市场页欧元档位计算器 ---------- */

  function readFxCache() {
    try {
      const cached = JSON.parse(localStorage.getItem(FX_CACHE_KEY) || 'null');
      const age = cached ? Date.now() - cached.ts : NaN;
      if (!(age >= 0 && age <= FX_CACHE_TTL_MS)) return null;
      if (!(cached.eur > 3 && cached.eur < 15 && cached.usd > 3 && cached.usd < 15)) return null;
      return { eur: cached.eur, usd: cached.usd };
    } catch {
      return null;
    }
  }

  async function fetchPriceOverview(marketHashName, currency) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = 'https://steamcommunity.com/market/priceoverview/'
        + `?appid=730&currency=${currency}&market_hash_name=${encodeURIComponent(marketHashName)}`;
      const response = await fetch(url, { credentials: 'same-origin', signal: controller.signal });
      // 明确被限流/拦截就标记出来，校准循环立刻停，不再打后面两件物品。
      if (response.status === 429 || response.status === 403) return { blocked: true };
      if (!response.ok) return null;
      const data = await response.json();
      if (!data || !data.success) return null;
      return {
        median: parseSteamPrice(data.median_price),
        lowest: parseSteamPrice(data.lowest_price),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // 用高价物品的三种货币价反推 Steam 自己的换算汇率；备选物品依次试，
  // 欧元、美元汇率都拿到就停。只拿到欧元汇率也能用（美元保底按 7 分），
  // 但不写缓存，下次打开页面再试着补齐。
  async function calibrateFx() {
    const cached = readFxCache();
    if (cached) return cached;
    const rates = { eur: null, usd: null };
    for (const item of CALIBRATION_ITEMS) {
      const [cny, eur, usd] = await Promise.all([
        fetchPriceOverview(item, 23),
        fetchPriceOverview(item, 3),
        fetchPriceOverview(item, 1),
      ]);
      if (cny?.blocked || eur?.blocked || usd?.blocked) break;
      // 同一物品只用同一种价格算比值（优先最低价：同一批挂单的货币换算），
      // 不拿一种货币的最低价去除另一种货币的中位价，那算出的不是汇率。
      const rateOf = (a, b) => {
        for (const key of ['lowest', 'median']) {
          if (a?.[key] && b?.[key]) return a[key] / b[key];
        }
        return null;
      };
      const eurRate = rateOf(cny, eur);
      if (eurRate && eurRate > 3 && eurRate < 15 && !rates.eur) rates.eur = eurRate;
      const usdRate = rateOf(cny, usd);
      if (usdRate && usdRate > 3 && usdRate < 15 && !rates.usd) rates.usd = usdRate;
      if (rates.eur && rates.usd) break;
    }
    if (rates.eur && rates.usd) {
      try {
        localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ ts: Date.now(), ...rates }));
      } catch { /* 存不进缓存不影响本次使用 */ }
    }
    return rates;
  }

  function initCalculator() {
    if (!document.body || document.getElementById('steam-tools-panel')) return;
    ensureStyle();
    const panel = document.createElement('div');
    panel.id = 'steam-tools-panel';
    panel.innerHTML = `
      <div class="st-head">
        <span class="st-title">挂刀计算器</span>
        <button type="button" class="st-hide" title="隐藏面板，刷新页面恢复">隐藏</button>
      </div>
      <div class="st-inputs">
        <div class="st-field">
          <label>挂价 ¥</label>
          <input type="text" class="st-price" inputmode="decimal" autocomplete="off" spellcheck="false">
        </div>
        <div class="st-field">
          <label>买入价 ¥</label>
          <input type="text" class="st-buy" inputmode="decimal" autocomplete="off" spellcheck="false">
        </div>
      </div>
      <div class="st-hero">
        <div>
          <div class="st-lab">到手价</div>
          <div class="st-big" data-field="net">—</div>
          <div class="st-small" data-field="fees"></div>
        </div>
        <div class="st-ratio" data-field="ratioBox">
          <div class="st-lab">比例</div>
          <div class="st-big" data-field="ratio">—</div>
        </div>
      </div>
      <div class="st-divider"></div>
      <div class="st-row"><span>欧元档</span><span data-field="tier">—</span></div>
      <div class="st-status" data-field="status">汇率校准中…</div>
    `;
    document.body.appendChild(panel);
    panel.querySelector('.st-hide').addEventListener('click', () => {
      panel.style.display = 'none';
    });

    const input = panel.querySelector('.st-price');
    const buyInput = panel.querySelector('.st-buy');
    const fields = {};
    for (const el of panel.querySelectorAll('[data-field]')) fields[el.dataset.field] = el;
    const setField = (name, text) => {
      if (fields[name].textContent !== text) fields[name].textContent = text;
    };

    let fx = { eur: null, usd: null };

    // 比例颜色：<0.75 好、<0.85 一般、≤1 差、>1 显示「亏麻了！」。
    function ratioClass(ratio) {
      if (ratio < 0.75) return 'good';
      if (ratio < 0.85) return 'normal';
      if (ratio <= 1) return 'poor';
      return 'loss';
    }

    function update() {
      const priceCents = parseInputCents(input.value);
      const buyCents = parseInputCents(buyInput.value);
      if (priceCents === null) {
        setField('net', '—');
        setField('ratio', '—');
        fields.ratioBox.className = 'st-ratio';
        setField('tier', '—');
        setField('fees', '');
        return;
      }
      const net = computeNet(priceCents, fx.usd);
      setField('net', formatYuan(net.netCents));
      if (buyCents === null || net.netCents <= 0) {
        setField('ratio', '—');
        fields.ratioBox.className = 'st-ratio';
      } else {
        const ratio = buyCents / net.netCents;
        setField('ratio', ratio > 1 ? '亏麻了！' : ratio.toFixed(2));
        fields.ratioBox.className = `st-ratio ${ratioClass(ratio)}`;
      }
      setField('fees', net.feasible
        ? `手续费 ${formatYuan(net.steamFee + net.csFee)}`
        : `保底手续费 ${formatYuan(net.steamFee + net.csFee)}（超过挂价）`);
      if (!fx.eur) {
        setField('tier', '—');
        return;
      }
      const tier = computeTier(priceCents, fx.eur);
      setField('tier', `${formatEuro(tier.euroCents)}（${formatYuan(tier.lowCents)}–${formatYuan(tier.highCents)}）`);
    }

    input.addEventListener('input', update);
    buyInput.addEventListener('input', update);
    calibrateFx().then((rates) => {
      fx = rates;
      if (fx.eur && fx.usd) {
        setField('status', '');
      } else if (fx.eur) {
        setField('status', '美元汇率未取到，手续费保底按 ¥0.07');
      } else if (fx.usd) {
        setField('status', '欧元汇率未取到，欧元档暂不可用');
      } else {
        setField('status', '汇率校准失败，请稍后刷新页面重试');
      }
      update();
    }).catch(() => {
      setField('status', '汇率校准失败，请稍后刷新页面重试');
      update();
    });
  }

  /* ---------- 功能二：库存页市场跳转按钮 ---------- */

  // 按规格拼市场链接：枪皮（英文名以成色结尾）带成色/品质参数；
  // 非枪皮且中文名以括号变体结尾的，带 #variant/#type 标记供功能三自动切换。
  function buildMarketUrl(appid, description) {
    const hashName = description.market_hash_name.trim();
    const name = normalizeText(description.name);
    const base = `https://steamcommunity.com/market/listings/${appid}/${encodeURIComponent(hashName)}`;
    const wearIndex = WEARS_EN.findIndex((wear) => hashName.endsWith(`(${wear})`));
    if (wearIndex >= 0) {
      const quality = hashName.includes('StatTrak')
        ? 'strange'
        : hashName.startsWith('Souvenir') ? 'tournament' : 'normal';
      return {
        url: `${base}?category_Exterior=WearCategory${wearIndex}&category_Quality=${quality}&appid=${appid}`,
        wearCn: WEARS_CN[wearIndex],
      };
    }
    const variantMatch = name.match(/[（(]([^（）()]+)[）)]\s*$/);
    const typeMatch = name.match(/^(.+?)\s*[|｜]/);
    if (variantMatch && typeMatch) {
      const variant = variantMatch[1].trim();
      const type = typeMatch[1].trim();
      if (variant && type) {
        return {
          url: `${base}#variant=${encodeURIComponent(variant)}&type=${encodeURIComponent(type)}`,
          wearCn: null,
        };
      }
    }
    return { url: base, wearCn: null };
  }

  function* inventoryContexts() {
    const contexts = window.g_ActiveUser?.rgContexts;
    if (!contexts || typeof contexts !== 'object') return;
    for (const [appid, byContext] of Object.entries(contexts)) {
      if (!byContext || typeof byContext !== 'object') continue;
      for (const [contextid, context] of Object.entries(byContext)) {
        const assets = context?.inventory?.m_rgAssets;
        if (assets && typeof assets === 'object') yield { appid, contextid, assets };
      }
    }
  }

  function initInventoryButton() {
    let linksByName = new Map();
    let lastSignature = null;
    let button = null;
    let syncScheduled = false;

    // 数据签名变了才重拼全部链接（进库存、切换游戏标签页加载新库存时）。
    // 签名带每件物品 ID 与名称的滚动哈希指纹：数量不变但物品换了（包括同款换一件）
    // 也能测出来，不会留着旧链接映射。
    function scanData() {
      const parts = [];
      for (const { appid, contextid, assets } of inventoryContexts()) {
        const entries = Object.entries(assets);
        let described = 0;
        let fingerprint = 0;
        for (const [assetKey, asset] of entries) {
          const description = asset?.description;
          if (description?.market_hash_name) described += 1;
          const identity = `${asset?.id || asset?.assetid || assetKey}|`
            + `${description?.market_hash_name || ''}|${description?.name || ''}`;
          for (let i = 0; i < identity.length; i += 1) {
            fingerprint = ((fingerprint * 31) + identity.charCodeAt(i)) >>> 0;
          }
        }
        parts.push(`${appid}:${contextid}:${entries.length}:${described}:${fingerprint.toString(36)}`);
      }
      const signature = parts.join('|');
      if (signature === lastSignature) return;

      const map = new Map();
      for (const { appid, assets } of inventoryContexts()) {
        for (const asset of Object.values(assets)) {
          const description = asset?.description;
          if (typeof description?.name !== 'string'
            || typeof description?.market_hash_name !== 'string'
            || !description.market_hash_name.trim()) continue;
          try {
            const { url, wearCn } = buildMarketUrl(appid, description);
            const key = normalizeText(description.name);
            const entries = map.get(key) || [];
            if (!entries.some((entry) => entry.url === url && entry.wearCn === wearCn)) {
              entries.push({ url, wearCn });
            }
            map.set(key, entries);
          } catch { /* 单件坏数据只跳过自己，不拖垮整表 */ }
        }
      }
      // 先提交新映射，再提交签名：建表中途出问题不会让旧映射被签名锁死。
      linksByName = map;
      lastSignature = signature;
      safeSyncButton();
    }

    function findDetailH1() {
      const candidates = [...document.querySelectorAll('h1')]
        .filter((h1) => normalizeText(h1.textContent) && isVisible(h1));
      const inItemInfo = candidates.find((h1) => h1.closest('[id^="iteminfo"]'));
      if (inItemInfo) return inItemInfo;
      // 页面上有详情容器却没有可见的容器内标题时不乱抓别的 h1，宁可暂时没按钮。
      return document.querySelector('[id^="iteminfo"]') ? null : (candidates[0] || null);
    }

    function detailWearCn(h1) {
      const wearPattern = new RegExp(`外观\\s*[:：]\\s*(${WEARS_CN.join('|')})`);
      const itemInfo = h1.closest('[id^="iteminfo"]');
      if (itemInfo) return itemInfo.textContent.match(wearPattern)?.[1] || null;
      let node = h1.parentElement;
      for (let depth = 0; depth < 4 && node && node !== document.body; depth += 1) {
        if (node.querySelectorAll('h1').length === 1) {
          const matched = node.textContent.match(wearPattern);
          if (matched) return matched[1];
        }
        node = node.parentElement;
      }
      return null;
    }

    // 精确匹配才给直达链接；同名多成色按详情「外观」对，实在对不上宁可落搜索页，
    // 不猜第一条（跳错物品比多搜一次更糟）。
    function resolveLink(h1, name) {
      const fallback = (title) => ({
        url: `https://steamcommunity.com/market/search?q=${encodeURIComponent(name)}`,
        title,
      });
      const entries = linksByName.get(name);
      if (!entries?.length) return fallback('未在库存数据中找到该物品，点击打开市场搜索');
      const uniqueUrls = [...new Set(entries.map((entry) => entry.url))];
      if (uniqueUrls.length === 1) return { url: uniqueUrls[0], title: '在新标签页打开市场页' };
      const wearCn = detailWearCn(h1);
      if (wearCn) {
        const matched = [...new Set(
          entries.filter((entry) => entry.wearCn === wearCn).map((entry) => entry.url))];
        if (matched.length === 1) return { url: matched[0], title: '在新标签页打开市场页' };
      }
      return fallback('同名物品有多个成色，未能确认当前成色，点击打开市场搜索');
    }

    function syncButton() {
      const h1 = findDetailH1();
      if (!h1 || !h1.parentElement) {
        button?.remove();
        return;
      }
      if (!button) {
        ensureStyle();
        button = document.createElement('a');
        button.className = 'steam-tools-market-btn';
        button.target = '_blank';
        button.rel = 'noopener noreferrer';
        button.textContent = '市场 ↗';
        button.addEventListener('click', (event) => event.stopPropagation());
      }
      const { url, title } = resolveLink(h1, normalizeText(h1.textContent));
      if (button.getAttribute('href') !== url) button.href = url;
      if (button.title !== title) button.title = title;
      if (button.parentElement !== h1.parentElement || button.previousElementSibling !== h1) {
        h1.after(button);
      }
    }

    let warnedSyncError = false;
    function safeSyncButton() {
      try {
        syncButton();
      } catch (error) {
        if (!warnedSyncError) {
          warnedSyncError = true;
          console.warn('[steam-tools] 库存按钮同步失败', error);
        }
      }
    }

    function scheduleSync() {
      if (syncScheduled) return;
      syncScheduled = true;
      queueMicrotask(() => {
        syncScheduled = false;
        safeSyncButton();
      });
    }

    // document-start 时库存数据和详情 DOM 都还没好：观察 DOM 变化即时跟随，
    // 再用低频轮询兜底数据加载（签名不变时只做计数，不重拼链接）。
    // 观察 document 而不是 documentElement：document-start 时后者可能还没建好。
    new MutationObserver(scheduleSync).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    const bootAt = Date.now();
    let warnedNoData = false;
    let warnedScanError = false;
    setInterval(() => {
      try {
        scanData();
      } catch (error) {
        if (!warnedScanError) {
          warnedScanError = true;
          console.warn('[steam-tools] 库存数据扫描失败', error);
        }
      }
      safeSyncButton();
      if (!warnedNoData && !linksByName.size && Date.now() - bootAt > 10000) {
        warnedNoData = true;
        console.warn('[steam-tools] 10 秒内未读到库存数据，可能是页面内部结构变了');
      }
    }, 500);
    scanData();
    safeSyncButton();
  }

  /* ---------- 功能三：市场页变体自动切换 ---------- */

  // 控件文字归一化：去掉勾选标记和下拉箭头，其余要求与目标文字完全相等。
  const normalizeControlText = (text) => normalizeText(text)
    .replace(/^[✓✔]\s*/, '')
    .replace(/\s*[▾▼⌄›»]+$/, '');

  function controlScore(el, kind) {
    const own = `${el.id} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute('role') || ''}`.toLowerCase();
    const parent = el.parentElement
      ? `${el.parentElement.id} ${typeof el.parentElement.className === 'string' ? el.parentElement.className : ''}`.toLowerCase()
      : '';
    let score = 0;
    if (/^(A|BUTTON|LI)$/.test(el.tagName)) score += 10;
    if (getComputedStyle(el).cursor === 'pointer') score += 10;
    if (/listing|price|seller/.test(own)) score -= 30;
    if (kind === 'tab') {
      if (el.getAttribute('role') === 'tab') score += 50;
      if (/tab/.test(own)) score += 40;
      if (/tab|type|categor|variant/.test(parent)) score += 25;
      if (/type|categor|variant/.test(own)) score += 20;
    } else if (kind === 'trigger') {
      if (el.getAttribute('role') === 'combobox') score += 50;
      if (el.hasAttribute('aria-haspopup')) score += 30;
      if (el.hasAttribute('aria-expanded')) score += 30;
      if (/dropdown|select|combobox|variant/.test(own)) score += 40;
      if (/dropdown|select|variant/.test(parent)) score += 25;
    } else {
      const role = el.getAttribute('role');
      if (role === 'option' || role === 'menuitem') score += 50;
      if (/option|menu|dropdown|select/.test(own)) score += 35;
      if (/option|menu|dropdown|select|list/.test(parent)) score += 30;
    }
    return score;
  }

  // 在页面上找文字恰好等于 target 的可点控件。普通 div/span 只看叶子节点，
  // 避免对大容器反复取 textContent 拖慢页面。
  function findControl(target, kind) {
    const selector = 'a, button, li, [role="tab"], [role="button"], [role="option"],'
      + ' [role="menuitem"], [role="combobox"], div, span';
    const candidates = [];
    for (const el of document.querySelectorAll(selector)) {
      if ((el.tagName === 'DIV' || el.tagName === 'SPAN') && el.children.length > 0) {
        const className = typeof el.className === 'string' ? el.className : '';
        if (!/tab|dropdown|select|variant|option|menu/i.test(className)) continue;
      }
      if (el.closest('#steam-tools-panel')) continue;
      if (normalizeControlText(el.textContent) !== target) continue;
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      candidates.push({ el, score: controlScore(el, kind), area: rect.width * rect.height });
    }
    candidates.sort((a, b) => b.score - a.score || a.area - b.area);
    return candidates[0]?.el || null;
  }

  function isActiveControl(el) {
    if (el.getAttribute('aria-selected') === 'true') return true;
    const current = el.getAttribute('aria-current');
    if (current && current !== 'false') return true;
    // 按分隔符和驼峰边界拆词再比对：activeTab/tabActive 认得出，
    // inactive 拆不出 active，不会被误判成已激活。
    const hasStateWord = (className) => className.split(/[\s_-]+/)
      .flatMap((part) => part.split(/(?<=[a-z0-9])(?=[A-Z])/))
      .some((word) => /^(active|selected|current)$/i.test(word));
    const own = typeof el.className === 'string' ? el.className : '';
    const parent = el.parentElement && typeof el.parentElement.className === 'string'
      ? el.parentElement.className : '';
    return hasStateWord(own) || hasStateWord(parent);
  }

  // 从页面所有 combobox 里挑变体下拉框，不拿第一个：Steam 以后在别处加下拉框
  // （语言、排序等）也不会读错。只有一个时直接用；多个时按文字与目标/标题变体
  // 是否对得上、控件特征打分，分不出高下就返回 null，退回读标题括号，不猜。
  function pickVariantCombobox(titleVariant, targetVariant) {
    const candidates = [...document.querySelectorAll('[role="combobox"]')]
      .filter((el) => !el.closest('#steam-tools-panel') && isVisible(el))
      .map((el) => ({ el, text: normalizeControlText(el.textContent) }))
      .filter(({ text }) => text && text.length < 40);
    if (!candidates.length) return null;
    if (candidates.length === 1) {
      // 只有一个也核对文字：对不上目标/标题变体就不用，免得把排序之类的下拉当变体。
      const { el, text } = candidates[0];
      return text === targetVariant || text === titleVariant ? el : null;
    }
    const scored = candidates.map(({ el, text }) => {
      const own = `${el.id} ${typeof el.className === 'string' ? el.className : ''}`.toLowerCase();
      const parent = el.parentElement
        ? `${el.parentElement.id} ${typeof el.parentElement.className === 'string' ? el.parentElement.className : ''}`.toLowerCase()
        : '';
      let score = 0;
      if (targetVariant && text === targetVariant) score += 100;
      if (titleVariant && text === titleVariant) score += 80;
      if (/variant|dropdown|select/.test(own)) score += 40;
      if (/variant|dropdown|select/.test(parent)) score += 25;
      if (el.hasAttribute('aria-haspopup')) score += 20;
      if (el.hasAttribute('aria-expanded')) score += 10;
      return { el, score };
    }).sort((a, b) => b.score - a.score);
    if (scored[0].score <= 0 || scored[0].score === scored[1].score) return null;
    return scored[0].el;
  }

  // 当前物品信息从详情标题读：竖线前是类型，最后一对括号里是当前变体。
  function currentItemInfo(targetVariant) {
    const looksLikeTitle = (el) => isVisible(el)
      && /[（(][^）)]+[）)]\s*$/.test(normalizeText(el.textContent))
      && /[|｜]/.test(el.textContent) && normalizeText(el.textContent).length < 80;
    // 先查 h1/h2，找不到再退到 div/span，避免每轮对全页大容器拼 textContent，
    // 也避免隐藏的旧标题元素抢先被采用。
    const titleEl = [...document.querySelectorAll('h1, h2')].find(looksLikeTitle)
      || [...document.querySelectorAll('div, span')].find(looksLikeTitle);
    const raw = normalizeText(titleEl?.textContent || document.title || '');
    const name = raw.includes('::') ? raw.slice(raw.lastIndexOf('::') + 2).trim() : raw;
    // 详情标题还没渲染、只能读标签页标题时，格式对不上（无竖线或不以括号结尾）
    // 就当没读到，让下一轮再试，不拿不可信的标题判断已切到目标变体。
    if (!titleEl && !(/[|｜]/.test(name) && /[（(][^）)]+[）)]\s*$/.test(name))) {
      return { type: null, variant: null, trusted: false };
    }
    const brackets = [...name.matchAll(/[（(]([^（）()]+)[）)]/g)];
    const titleVariant = brackets.length ? brackets[brackets.length - 1][1].trim() : null;
    const combobox = pickVariantCombobox(titleVariant, targetVariant);
    return {
      type: name.match(/^(.+?)\s*[|｜]/)?.[1].trim() || null,
      variant: (combobox && normalizeControlText(combobox.textContent)) || titleVariant,
      // 变体读自页面控件才算可信；只读到标题括号时可能下拉还没渲染、默认值不同。
      trusted: Boolean(combobox),
    };
  }

  function findVariantSelect(variant, currentVariant) {
    const matches = [];
    for (const select of document.querySelectorAll('select')) {
      if (select.closest('#steam-tools-panel') || !isVisible(select)) continue;
      const options = [...select.options];
      const target = options.find((option) => normalizeControlText(option.textContent) === variant);
      if (!target) continue;
      if (currentVariant
        && !options.some((option) => normalizeControlText(option.textContent) === currentVariant)) {
        continue;
      }
      matches.push({ select, target });
    }
    // 多个 select 都像变体控件时不猜，宁可走自定义下拉路径。
    return matches.length === 1 ? matches[0] : null;
  }

  let variantSwitchStarted = false;

  function initVariantSwitch() {
    if (variantSwitchStarted) return;
    variantSwitchStarted = true;
    const params = new URLSearchParams(location.hash.slice(1));
    const targetVariant = params.get('variant')?.trim() || null;
    const targetType = params.get('type')?.trim() || null;
    if (!targetVariant && !targetType) return;
    // 哈希是链接带进来的，不许驱动点击购买/取消之类的动作按钮。
    const actionWords = /购买|买入|取消|移除|出售|上架|确认|支付|结账|购物车|\b(?:buy|purchase|cancel|remove|sell|confirm|checkout|pay|cart)\b/i;
    if (actionWords.test([targetVariant, targetType].filter(Boolean).join(' '))) return;

    const startedAt = Date.now();
    let typeHandled = !targetType;
    let typeClickedAt = 0;
    let typeClicks = 0;
    let typeTabClicked = false;
    let dropdownTrigger = null;
    let dropdownOpenedAt = 0;
    let dropdownOpens = 0;
    let variantClicks = 0;
    let variantClickedAt = 0;
    let attemptTimer = null;
    let finished = false;

    const observer = new MutationObserver(scheduleAttempt);
    const interval = setInterval(safeAttempt, 200);
    let warnedAttemptError = false;
    function safeAttempt() {
      try {
        attempt();
      } catch (error) {
        if (!warnedAttemptError) {
          warnedAttemptError = true;
          console.warn('[steam-tools] 变体切换出错', error);
        }
      }
    }

    function cleanup() {
      if (finished) return;
      finished = true;
      observer.disconnect();
      clearInterval(interval);
      if (attemptTimer) clearTimeout(attemptTimer);
    }

    function scheduleAttempt() {
      if (finished || attemptTimer) return;
      attemptTimer = setTimeout(() => {
        attemptTimer = null;
        safeAttempt();
      }, 50);
    }

    function attempt() {
      if (finished) return;
      const now = Date.now();
      const info = currentItemInfo(targetVariant);
      if (now - startedAt > 12000) {
        const typeDone = !targetType || info.type === targetType;
        const variantDone = !targetVariant || info.variant === targetVariant;
        if (!(typeDone && variantDone)) {
          console.warn('[steam-tools] 变体切换超时放弃', { targetType, targetVariant, variantClicks, dropdownOpens });
        }
        cleanup();
        return;
      }

      // 第一步：类型标签。已是目标类型或标签已激活就不点；
      // 点了没切过去就隔一秒重试，最多三次，不一次点漏卡到超时。
      if (!typeHandled) {
        if (info.type === targetType) {
          typeHandled = true;
        } else {
          const tab = findControl(targetType, 'tab');
          if (tab) {
            if (isActiveControl(tab)) {
              typeHandled = true;
            } else if (typeClicks < 3 && (!typeClickedAt || now - typeClickedAt >= 1000)) {
              typeClickedAt = now;
              typeClicks += 1;
              typeTabClicked = true;
              tab.click();
              return;
            } else {
              return;
            }
          } else if (now - startedAt > 4000
            || (now - startedAt > 1000 && targetVariant
              && (findVariantSelect(targetVariant, info.variant)
                || (info.variant && findControl(info.variant, 'trigger'))))) {
            // 页面上没有类型标签（或变体控件已就绪而标签迟迟不出现），直接处理变体。
            typeHandled = true;
          } else {
            return;
          }
        }
      }
      // 类型刚点完，等页面把内容换过来再动下拉框。
      if (typeClickedAt && now - typeClickedAt < 300 && info.type !== targetType) return;

      // 点过类型标签就等标题类型真的对上再继续，标题暂时读不到也不放行；
      // 变体只读到标题括号时不收工，等下拉渲染出来读到可信值再说。
      const typeOk = !targetType || !typeTabClicked || info.type === targetType;
      if (!targetVariant) {
        if (typeOk) cleanup();
        return;
      }
      if (info.variant === targetVariant) {
        if (typeOk && info.trusted) cleanup();
        return;
      }
      if (!typeOk) return;

      // 刚点过变体选项，等标题更新确认；没切过去才重试，总共最多点三次。
      if (variantClickedAt) {
        if (now - variantClickedAt < 2000) return;
        if (variantClicks >= 3) {
          console.warn('[steam-tools] 变体切换点满三次仍未生效', { targetType, targetVariant });
          cleanup();
          return;
        }
        variantClickedAt = 0;
        dropdownTrigger = null;
      }

      const selectMatch = findVariantSelect(targetVariant, info.variant);
      if (selectMatch) {
        variantClicks += 1;
        variantClickedAt = now;
        selectMatch.select.value = selectMatch.target.value;
        selectMatch.select.dispatchEvent(new Event('input', { bubbles: true }));
        selectMatch.select.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }

      if (dropdownTrigger && !dropdownTrigger.isConnected) dropdownTrigger = null;
      if (!dropdownTrigger) {
        if (!info.variant || dropdownOpens >= 3) return;
        const trigger = findControl(info.variant, 'trigger');
        if (!trigger) return;
        dropdownTrigger = trigger;
        dropdownOpenedAt = now;
        dropdownOpens += 1;
        trigger.click();
        return;
      }

      const option = findControl(targetVariant, 'option');
      if (option && option !== dropdownTrigger) {
        variantClicks += 1;
        variantClickedAt = now;
        option.click();
        return;
      }
      // 下拉框被关掉却没选上时重新点开，最多三次；其余情况等到超时放弃。
      if (dropdownTrigger.getAttribute('aria-expanded') === 'false'
        && now - dropdownOpenedAt > 500 && dropdownOpens < 3) {
        dropdownOpenedAt = now;
        dropdownOpens += 1;
        dropdownTrigger.click();
      }
    }

    observer.observe(document, { childList: true, subtree: true });
    safeAttempt();
  }

  /* ---------- 按页面启用 ---------- */

  // 每个功能单独隔离：一个出错只停它自己，不连累其他功能，控制台留警告方便排查。
  function safeInit(name, init) {
    try {
      init();
    } catch (error) {
      console.warn(`[steam-tools] ${name} 初始化失败`, error);
    }
  }

  if (isMarketPage) {
    safeInit('变体自动切换', initVariantSwitch);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded',
        () => safeInit('挂刀计算器', initCalculator), { once: true });
    } else {
      safeInit('挂刀计算器', initCalculator);
    }
  } else if (isInventoryPage) {
    safeInit('库存市场按钮', initInventoryButton);
  }
})();
