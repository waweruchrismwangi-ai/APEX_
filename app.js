/* =====================================================================
   APEX TRADING PLATFORM — CUSTOMER CLIENT (ZERO ADMIN CODE / API-BACKED)
   ===================================================================== */
const ONE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

const SUPPORT_CONTACT = Object.freeze({
  LOCAL: '0714921189',
  E164: '+254714921189',
  WHATSAPP_URL: 'https://wa.me/254714921189?text=Hello%20APEX%20Trading%20Platform%20Support%2C%20I%20need%20assistance.'
});

const LEGAL_DOCS = {
  privacy: {
    title: 'Privacy Policy (Kenya DPA & GDPR Aligned)',
    html: `<p><b>Data Controller:</b> APEX Trading Technologies Ltd., Nairobi, Kenya.</p>
      <p><b>Data Collected:</b> We collect only essential account identifiers (full name, username, verified email address) and encrypted transaction records. We never sell personal data or expose credentials.</p>
      <p><b>Your Rights:</b> You may permanently erase your account and associated records anytime via <b>Settings → Delete Account</b>.</p>`
  },
  terms: {
    title: 'Terms of Service',
    html: `<p><b>Eligibility:</b> You must be at least <b>18 years of age</b> to open an APEX account.</p>
      <p><b>Bots &amp; Harvesters:</b> All automated Trading Bots and Yield Harvesters operate on a fixed <b>1-Month (30-Day) maturity cycle</b> before returns become claimable.</p>
      <p><b>Withdrawals:</b> Withdrawals undergo a mandatory 72-hour security hold and administrator trade reconciliation before disbursement.</p>`
  },
  refund: {
    title: 'Refund & Settlement Policy',
    html: `<p><b>Unconfirmed Deposits:</b> Mobile money deposits (M-Pesa / Airtel Money) not matched by backend settlement within 24 hours are automatically reversed.</p>
      <p><b>Closed Positions:</b> Executed market trades reflect live market gains or losses and cannot be reversed once settled.</p>`
  },
  cookies: {
    title: 'Cookie & Local Storage Policy',
    html: `<p><b>Strictly Necessary Storage:</b> Used for HttpOnly session authentication cookies and display currency preferences.</p>
      <p><b>Zero Ad Trackers:</b> APEX does not deploy third-party behavioral advertising cookies.</p>`
  }
};

const CURRENCIES = {
  USD: { code: 'USD', symbol: '$', rate: 1, decimals: 2 },
  EUR: { code: 'EUR', symbol: '€', rate: 0.92, decimals: 2 },
  KSH: { code: 'KSH', symbol: 'KSH ', rate: 130.15, decimals: 2 }
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const kshToUsd = ksh => +(ksh / CURRENCIES.KSH.rate).toFixed(2);

const TRADING_BOTS = [
  { id: 'beginner', name: 'Beginner', price: kshToUsd(1000), ret: kshToUsd(1800), duration: '1 Month (30 Days)', desc: 'Automated entry-level bot focused on low-volatility currency pairs and spot gold scalping over a 1-month cycle.' },
  { id: 'pro', name: 'Pro', price: kshToUsd(1500), ret: kshToUsd(2200), duration: '1 Month (30 Days)', featured: true, desc: 'Multi-pair momentum strategy trading major forex pairs and energy commodities over 30 days.' },
  { id: 'master', name: 'Master', price: kshToUsd(3000), ret: kshToUsd(4500), duration: '1 Month (30 Days)', desc: 'High-frequency algorithmic engine across commodities, currency pairs, and top digital assets for 1 full month.' }
];

const HARVESTERS = [
  { id: 'mini_harvester', name: 'Mini Harvester', price: kshToUsd(3000), ret: kshToUsd(4000), cycle: '1 Month (30 Days)', desc: 'Entry-level yield harvester capturing automated spreads across spot commodities and major forex pairs over 1 month.' },
  { id: 'pro_harvester', name: 'Pro Harvester', price: kshToUsd(5000), ret: kshToUsd(7000), cycle: '1 Month (30 Days)', featured: true, desc: 'Mid-tier institutional harvester compounding daily momentum on Gold, Crude Oil, and GBP/USD over 30 days.' },
  { id: 'master_harvester', name: 'Master Harvester', price: kshToUsd(7000), ret: kshToUsd(10000), cycle: '1 Month (30 Days)', desc: 'Maximum-output harvester executing multi-market arbitrage across commodities, forex, and crypto for 1 full month.' }
];

const INITIAL_ASSETS = [
  { id: 'xauusd', category: 'commodity', symbol: 'XAU/USD', name: 'Gold Spot', price: 2742.50, chg24: 1.42 },
  { id: 'xagusd', category: 'commodity', symbol: 'XAG/USD', name: 'Silver Spot', price: 33.85, chg24: 2.10 },
  { id: 'wtiusd', category: 'commodity', symbol: 'WTI/USD', name: 'Crude Oil WTI', price: 71.40, chg24: -0.65 },
  { id: 'brent', category: 'commodity', symbol: 'BRENT', name: 'Brent Crude Oil', price: 75.10, chg24: -0.48 },
  { id: 'eurusd', category: 'forex', symbol: 'EUR/USD', name: 'Euro / US Dollar', price: 1.0865, chg24: 0.34 },
  { id: 'gbpusd', category: 'forex', symbol: 'GBP/USD', name: 'British Pound / US Dollar', price: 1.2940, chg24: 0.51 },
  { id: 'usdjpy', category: 'forex', symbol: 'USD/JPY', name: 'US Dollar / Japanese Yen', price: 152.30, chg24: -0.42 },
  { id: 'usdkes', category: 'forex', symbol: 'USD/KES', name: 'US Dollar / Kenyan Shilling', price: 130.15, chg24: 0.15 }
];

/* ============================ UI PREFERENCES (DISPLAY ONLY) ============================ */
const PREFS = { currency: 'USD', defaultStakeUsd: 10, oneClickTrade: false, hideBalances: false, autoLockMins: 15 };
try { Object.assign(PREFS, JSON.parse(localStorage.getItem('apex_ui_prefs') || '{}')); } catch {}
function savePrefs(patch) {
  Object.assign(PREFS, patch);
  try { localStorage.setItem('apex_ui_prefs', JSON.stringify(PREFS)); } catch {}
  if (patch.currency && CURRENCIES[patch.currency]) ACTIVE_CUR = patch.currency;
  applyPrefsUI();
  render();
}
let ACTIVE_CUR = CURRENCIES[PREFS.currency] ? PREFS.currency : 'USD';
function setCurrency(code) { if (CURRENCIES[code]) savePrefs({ currency: code }); }
function applyPrefsUI() {
  if ($('#curSide')) $('#curSide').value = ACTIVE_CUR;
  if ($('#curTop')) $('#curTop').value = ACTIVE_CUR;
  if ($('#curSideLabel')) $('#curSideLabel').textContent = `Display Currency (1 USD = ${CURRENCIES.KSH.rate.toFixed(2)} KSH)`;
}

const toCur = usd => Number(usd) * CURRENCIES[ACTIVE_CUR].rate;
const fromCur = val => Number(val) / CURRENCIES[ACTIVE_CUR].rate;
const fmt = (usd, allowMask = false) => {
  if (allowMask && PREFS.hideBalances) return '••••••';
  const c = CURRENCIES[ACTIVE_CUR];
  return c.symbol + (Number(usd) * c.rate).toLocaleString('en-US', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });
};
const mktPrice = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: n < 10 ? 4 : 2, maximumFractionDigits: n < 10 ? 4 : 2 });

function formatRemainingMaturity(maturesAtStr) {
  const diff = new Date(maturesAtStr).getTime() - Date.now();
  if (diff <= 0) return 'Matured — Ready';
  const days = Math.floor(diff / 864e5);
  const hours = Math.floor((diff % 864e5) / 36e5);
  return `${days}d ${hours}h left`;
}

/* ============================ SERVER-HYDRATED PORTFOLIO STATE ============================ */
let DB = {
  user: null,
  transactions: [],
  trades: [],
  yieldPositions: [],
  config: { auto_confirm_trades: false, min_deposit_usd: 1, max_deposit_usd: 2500, min_withdraw_usd: 2, withdraw_hold_hours: 72, maintenance_mode: false }
};

async function syncServerState() {
  const data = await api('/api/v1/me/state');
  if (data.user.role === 'admin' && data.redirectTo) {
    location.href = data.redirectTo;
    return false;
  }
  DB = data;
  $('#who').textContent = `${DB.user.name} (@${DB.user.username})`;
  const vb = $('#vbadge');
  if (vb) {
    vb.innerHTML = `<span class="badge">✓ Email Verified (${esc(DB.user.email.replace(/^(.).*(@.*)$/, '$1••••$2'))})</span>`;
  }
  return true;
}

function walletStats() {
  const balance = Number(DB.user?.balance || 0);
  const unconfirmedDeposits = DB.transactions.filter(x => x.type === 'deposit' && x.status === 'Pending Backend Confirmation').reduce((s, x) => s + Number(x.amt), 0);
  const pendingWithdraw = DB.transactions.filter(x => x.type === 'withdraw' && x.status === 'Pending Admin Review').reduce((s, x) => s + Number(x.amt), 0);
  const activeBots = DB.yieldPositions.filter(y => y.category === 'bot' && y.status === 'Active').length;
  const botReturns = DB.yieldPositions.filter(y => y.category === 'bot' && y.status === 'Completed').reduce((s, y) => s + Number(y.ret), 0);
  const activeHarvs = DB.yieldPositions.filter(y => y.category === 'harvester' && y.status === 'Active').length;
  const harvReturns = DB.yieldPositions.filter(y => y.category === 'harvester' && y.status === 'Completed').reduce((s, y) => s + Number(y.ret), 0);
  const openTradesCount = DB.trades.filter(t => t.status === 'Open').length;
  const pendingAuthCount = DB.trades.filter(t => t.status === 'Pending Authorization').length;
  return { balance, unconfirmedDeposits, pendingWithdraw, activeBots, botReturns, activeHarvs, harvReturns, openTradesCount, pendingAuthCount };
}

/* ============================ AUTHENTICATION & EMAIL OTP FLOW ============================ */
let pending = null, flow = '', timer, lastActivity = Date.now();
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const validUser = u => /^[a-z0-9._]{3,30}$/.test(u) && !/^\.|\.$|\.\./.test(u);
const maskEmail = e => e.replace(/^(.).*(@.*)$/, '$1••••$2');

const FORMS = ['fLogin', 'fIdent', 'fSignup', 'fVerify', 'fNew'];
function show(id) {
  FORMS.forEach(f => $('#' + f).hidden = f !== id);
  document.querySelectorAll('#login .err').forEach(e => e.textContent = '');
  const alt = id === 'fLogin'
    ? ['Don’t have an account?', 'Sign up', 'fSignup']
    : id === 'fSignup'
      ? ['Have an account?', 'Log in', 'fLogin']
      : ['Remembered it?', 'Back to log in', 'fLogin'];
  $('#altTxt').textContent = alt[0];
  $('#altLink').textContent = alt[1];
  $('#altLink').onclick = () => show(alt[2]);
}

function cooldown() {
  let n = 30;
  const b = $('#resend');
  clearInterval(timer);
  const t = () => { b.disabled = n > 0; b.textContent = n > 0 ? `Resend in ${n--}s` : 'Resend'; };
  t();
  timer = setInterval(t, 1000);
}

async function sendCode() {
  await api('/api/v1/otp/send', { method: 'POST', body: JSON.stringify({ email: pending.email, purpose: flow }) });
  $('#vt').textContent = flow === 'signup' ? 'Verify your email' : flow === 'reset' ? 'Enter password reset code' : 'Enter login code';
  $('#to').textContent = `A 6-digit verification code was sent to ${maskEmail(pending.email)}`;
  show('fVerify');
  $('#code').value = '';
  $('#code').focus();
  cooldown();
}

async function guard(form, fn) {
  const e = form.querySelector('.err'), b = form.querySelector('.primary');
  e.textContent = '';
  b.disabled = true;
  try { await fn(); } catch (x) { e.textContent = x.message; }
  b.disabled = false;
}

function openIdent(f) {
  flow = f;
  $('#idTitle').textContent = f === 'reset' ? 'Reset your password' : 'Log in with an email code';
  $('#idSub').textContent = f === 'reset'
    ? 'Enter your registered email address to receive a password reset OTP.'
    : 'Enter your registered email address to receive a one-time login OTP.';
  show('fIdent');
  $('#iid').value = '';
}

async function enterApp(redirectTo) {
  if (redirectTo && redirectTo !== '/') {
    location.href = redirectTo;
    return;
  }
  const ok = await syncServerState();
  if (!ok) return;
  lastActivity = Date.now();
  $('#login').hidden = true;
  $('#app').hidden = false;
  applyPrefsUI();
  setStatus();
  render();
}

/* ============================ NAVIGATION & ICONS ============================ */
const ICON = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  markets: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  bots: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 2v6"/><circle cx="12" cy="2" r="1.5"/><circle cx="9" cy="14" r="1.2"/><circle cx="15" cy="14" r="1.2"/>',
  harvesters: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  profile: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  support: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>'
};

const PAGES = { dashboard: 'Dashboard', markets: 'Markets', bots: 'Trading Bots', harvesters: 'Harvesters', wallet: 'Wallet', profile: 'Profile', settings: 'Settings', support: 'Support' };
const TAB_PAGES = { dashboard: 'Dashboard', markets: 'Markets', bots: 'Bots', harvesters: 'Harvesters', wallet: 'Wallet', support: 'Support' };

/* ============================ LIVE MARKET FEEDS ============================ */
const S = { page: location.hash.slice(1) || 'dashboard', q: '', markets: null, chart: {}, asset: 'xauusd', range: 30, loading: false, modalOrder: null };
function seeded(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function sampleSeries(base, n, seed, days = n, vol = .015) { const r = seeded(seed); let v = base; return Array.from({ length: n }, (_, i) => [Date.now() - (n - 1 - i) * days * 864e5 / n, v *= 1 + (r() - .5) * vol]); }

const FRONT_ASSETS = INITIAL_ASSETS.map((a, i) => ({
  ...a,
  spark: sampleSeries(a.price, 36, i + 11, 7, a.category === 'forex' ? .006 : .02).map(x => x[1]),
  history: sampleSeries(a.price, 90, i + 41, 90, a.category === 'forex' ? .005 : .016)
}));
const FEATURED_CHART_ASSETS = {
  xauusd: { label: 'Gold Spot (XAU/USD)', symbol: 'XAU/USD' },
  eurusd: { label: 'EUR/USD', symbol: 'EUR/USD' },
  wtiusd: { label: 'Crude Oil (WTI/USD)', symbol: 'WTI/USD' },
  bitcoin: { label: 'Bitcoin (BTC/USD)', symbol: 'BTC/USD', coinId: 'bitcoin' }
};

function getAssetById(id) {
  const f = FRONT_ASSETS.find(x => x.id === id);
  if (f) return { id: f.id, symbol: f.symbol, name: f.name, price: f.price, chg24: f.chg24 };
  const c = (S.markets || []).find(x => x.id === id);
  if (c) return { id: c.id, symbol: c.symbol.toUpperCase() + '/USD', name: c.name, price: c.current_price, chg24: c.price_change_percentage_24h || 0 };
  return null;
}

async function getJSON(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

async function loadLiveForexRates() {
  try {
    const fx = await getJSON('https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY');
    if (fx && fx.rates) {
      if (fx.rates.EUR) { CURRENCIES.EUR.rate = +fx.rates.EUR.toFixed(4); const eur = FRONT_ASSETS.find(x => x.id === 'eurusd'); if (eur) eur.price = +(1 / fx.rates.EUR).toFixed(4); }
      if (fx.rates.GBP) { const gbp = FRONT_ASSETS.find(x => x.id === 'gbpusd'); if (gbp) gbp.price = +(1 / fx.rates.GBP).toFixed(4); }
      if (fx.rates.JPY) { const jpy = FRONT_ASSETS.find(x => x.id === 'usdjpy'); if (jpy) jpy.price = +fx.rates.JPY.toFixed(2); }
    }
  } catch {}
}

async function loadMarkets() {
  try {
    const d = await getJSON('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=8&page=1&sparkline=true&price_change_percentage=24h,7d');
    if (Array.isArray(d) && d.length) S.markets = d;
  } catch {}
}

async function loadChart() {
  const key = S.asset + ':' + S.range, meta = FEATURED_CHART_ASSETS[S.asset];
  if (meta && meta.coinId) {
    try {
      const d = await getJSON(`https://api.coingecko.com/api/v3/coins/${meta.coinId}/market_chart?vs_currency=usd&days=${S.range}`);
      if (Array.isArray(d.prices) && d.prices.length > 1) { S.chart[key] = { pts: d.prices }; return; }
    } catch {}
  }
  const front = FRONT_ASSETS.find(x => x.id === S.asset);
  S.chart[key] = { pts: front ? front.history.slice(-Math.max(24, S.range)) : sampleSeries(100, 48, 12, S.range, .02) };
}

function tickFrontMarkets() {
  FRONT_ASSETS.forEach(a => {
    const pct = (Math.random() - .495) * (a.category === 'forex' ? .0008 : .0025);
    a.price = +(a.price * (1 + pct)).toFixed(a.price < 10 ? 4 : 2);
    a.chg24 = +(a.chg24 + pct * 100).toFixed(2);
    a.spark.push(a.price); if (a.spark.length > 36) a.spark.shift();
    a.history.push([Date.now(), a.price]); if (a.history.length > 120) a.history.shift();
  });
}

function setStatus() {
  $('#status').innerHTML = '<span class="up">●</span> Live Market Feeds (ECB FX &amp; CoinGecko)';
  const d = $('#dot'); if (d) d.className = 'up';
  $('#upd').textContent = `1 USD = ${CURRENCIES.KSH.rate.toFixed(2)} KSH`;
}

async function loadAll(force) {
  if (S.loading) return; S.loading = true;
  const jobs = [loadLiveForexRates()];
  if (force || !S.markets) jobs.push(loadMarkets());
  if (route() === 'dashboard' && (force || !S.chart[S.asset + ':' + S.range])) jobs.push(loadChart());
  await Promise.allSettled(jobs);
  S.loading = false; setStatus();
  if (['dashboard', 'markets'].includes(route())) render();
}

const pc = x => x == null || isNaN(x) ? '–' : `<span class="badge ${x < 0 ? 'down' : ''}">${x < 0 ? '▼' : '▲'} ${Math.abs(x).toFixed(2)}%</span>`;
const pt = x => x == null || isNaN(x) ? '–' : `<span class="${x < 0 ? 'down' : 'up'}">${x < 0 ? '▼' : '▲'} ${Math.abs(x).toFixed(2)}%</span>`;
const spark = (a, w = 110, h = 32, col = '#8b83ff') => {
  if (!a || a.length < 2) return '';
  const lo = Math.min(...a), hi = Math.max(...a);
  return `<svg width="${w}" height="${h}" aria-hidden="true"><path d="${a.map((v, i) => (i ? 'L' : 'M') + (i / (a.length - 1) * w).toFixed(1) + ',' + (h - 2 - (v - lo) / (hi - lo || 1) * (h - 4)).toFixed(1)).join('')}" fill="none" stroke="${col}" stroke-width="1.5"/></svg>`;
};

function drawChart(el, pts, opt = {}) {
  const W = Math.max(280, el.clientWidth), H = 230, L = 54, R = 10, T = 12, B = 30;
  const vs = pts.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), N = pts.length;
  const x = i => L + i / (N - 1) * (W - L - R), y = v => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p[1]).toFixed(1)).join('');
  el.innerHTML = `<div class="cw" style="height:${H}px">
    <svg width="${W}" height="${H}" role="img" aria-label="${esc(opt.label || 'Price chart')}">
      <line x1="${L}" y1="${T}" x2="${W - R}" y2="${T}" class="gl"/>
      <line x1="${L}" y1="${(H - B + T) / 2}" x2="${W - R}" y2="${(H - B + T) / 2}" class="gl"/>
      <line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" class="gl"/>
      <text x="4" y="${T + 8}" class="ax">${mktPrice(hi)}</text>
      <text x="4" y="${H - B}" class="ax">${mktPrice(lo)}</text>
      <path d="${d}" fill="none" stroke="#8b83ff" stroke-width="2"/>
    </svg>
  </div>`;
}

function calcTradePnL(tr) {
  const stake = Number(tr.stake), entry = Number(tr.entryPrice);
  if (tr.status === 'Pending Authorization' || tr.status === 'Rejected') return { curPrice: entry, pnl: 0 };
  if (tr.status === 'Closed') return { curPrice: Number(tr.closePrice), pnl: Number(tr.pnl) };
  const live = getAssetById(tr.assetId);
  const curPrice = live ? live.price : entry;
  const rawPct = (curPrice - entry) / entry;
  const pnl = stake * rawPct * (tr.side === 'BUY' ? 1 : -1) * 10;
  return { curPrice, pnl };
}

/* ============================ CONSUMER PAGES ============================ */
function renderPositionsCard() {
  if (!DB.trades.length) return '';
  return `<div class="card">
    <div class="row" style="margin-bottom:8px">
      <b>Live Market Positions &amp; Authorization Status</b>
      <span class="mut" style="font-size:12.5px">Pending trades activate once confirmed by backend</span>
    </div>
    <div class="scroll"><table>
      <tr><th>Asset</th><th>Side</th><th>Stake</th><th>Entry Price</th><th>Current / Close</th><th>Live P&amp;L</th><th>Status / Action</th></tr>
      ${DB.trades.map(tr => {
        const { curPrice, pnl } = calcTradePnL(tr);
        const cls = pnl >= 0 ? 'up' : 'down';
        const stCls = tr.status === 'Open' || tr.status === 'Closed' ? 'c' : tr.status === 'Rejected' ? 'r' : '';
        return `<tr>
          <td><b>${esc(tr.symbol)}</b></td>
          <td><span class="badge ${tr.side === 'SELL' ? 'down' : ''}">${esc(tr.side)}</span></td>
          <td>${fmt(tr.stake)}</td>
          <td>${mktPrice(tr.entryPrice)}</td>
          <td><b>${mktPrice(curPrice)}</b></td>
          <td class="${cls}"><b>${pnl >= 0 ? '+' : ''}${fmt(pnl)}</b></td>
          <td>${tr.status === 'Open'
            ? `<button type="button" class="primary" style="padding:5px 10px;min-height:34px;font-size:12.5px" data-closetrade="${tr.id}" data-curprice="${curPrice}">Close Trade</button>`
            : `<span class="st ${stCls}">${esc(tr.status)}</span>`}</td>
        </tr>`;
      }).join('')}
    </table></div>
  </div>`;
}

function bindCloseTrades() {
  document.querySelectorAll('[data-closetrade]').forEach(btn => btn.onclick = async () => {
    btn.disabled = true;
    try {
      await api(`/api/v1/trades/${btn.dataset.closetrade}/close`, {
        method: 'POST',
        body: JSON.stringify({ closePrice: Number(btn.dataset.curprice) })
      });
      await syncServerState();
      render();
    } catch (err) {
      alert(err.message);
      btn.disabled = false;
    }
  });
}

function pageDashboard() {
  const w = walletStats(), ch = S.chart[S.asset + ':' + S.range], last = ch && ch.pts.at(-1)[1];
  const chartMeta = FEATURED_CHART_ASSETS[S.asset] || FEATURED_CHART_ASSETS.xauusd;
  return `
  <div class="row">
    <div><h2>APEX Trading Platform</h2><p class="mut">Welcome back, ${esc(DB.user ? DB.user.name : 'Trader')} · Currency: <b>${ACTIVE_CUR}</b></p></div>
    <div class="chips">
      <button type="button" class="primary" data-go="wallet">+ Deposit</button>
      <button type="button" data-go="bots">Trading Bots</button>
      <button type="button" data-go="harvesters">Harvesters</button>
      <button type="button" data-go="settings">Settings</button>
    </div>
  </div>

  <div class="card">
    <div class="row" style="margin-bottom:12px"><b>Commodities &amp; Currency Pairs</b><button type="button" class="lnk" data-go="markets">View all markets →</button></div>
    <div class="g4">
      ${FRONT_ASSETS.slice(0, 4).map(a => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;background:#141418;display:grid;gap:8px">
        <div class="row"><small class="mut">${a.category === 'commodity' ? 'COMMODITY' : 'FOREX PAIR'}</small>${pc(a.chg24)}</div>
        <div><b>${esc(a.symbol)}</b> <span class="mut" style="font-size:12px">${esc(a.name)}</span></div>
        <div class="row"><span style="font-size:19px;font-weight:700">${mktPrice(a.price)}</span>${spark(a.spark, 74, 24, a.chg24 < 0 ? '#f87171' : '#34d399')}</div>
        <div class="sw">
          <button type="button" class="btn-buy" data-trade="${a.id}" data-side="BUY">Buy</button>
          <button type="button" class="btn-sell" data-trade="${a.id}" data-side="SELL">Sell</button>
        </div>
      </div>`).join('')}
    </div>
  </div>

  ${renderPositionsCard()}

  <div class="g4">
   <div class="card kpi"><small>Confirmed Wallet Balance (${ACTIVE_CUR})</small><span class="big">${fmt(w.balance, true)}</span><small>${w.pendingAuthCount ? `${w.pendingAuthCount} trade(s) awaiting confirmation` : 'Email verified'}</small></div>
   <div class="card kpi"><small>Open / Pending Trades</small><span class="big">${w.openTradesCount} / ${w.pendingAuthCount}</span><small>Open vs Pending</small></div>
   <div class="card kpi"><small>Active Trading Bots (30d)</small><span class="big">${w.activeBots}</span><small>Returns: ${fmt(w.botReturns, true)}</small></div>
   <div class="card kpi"><small>Active Harvesters (30d)</small><span class="big">${w.activeHarvs}</span><small>Returns: ${fmt(w.harvReturns, true)}</small></div>
  </div>

  <div class="card">
   <div class="row">
    <div>
      <div class="mut">${esc(chartMeta.label)} live chart</div>
      <div class="row" style="margin-top:4px">
        <div class="big">${last ? mktPrice(last) : '…'}</div>
        <button type="button" class="btn-buy" data-trade="${S.asset}" data-side="BUY">Buy</button>
        <button type="button" class="btn-sell" data-trade="${S.asset}" data-side="SELL">Sell</button>
      </div>
    </div>
    <div class="tabs">${Object.entries(FEATURED_CHART_ASSETS).map(([id, m]) => `<button type="button" data-c="${id}" class="${id === S.asset ? 'on' : ''}">${m.label.split(' ')[0]}</button>`).join('')}</div>
   </div>
   <div id="ch">${ch ? '' : '<p class="mut" style="padding:40px 0;text-align:center">Loading chart…</p>'}</div>
  </div>`;
}
function afterDashboard() {
  const ch = S.chart[S.asset + ':' + S.range];
  if (ch) drawChart($('#ch'), ch.pts, { label: S.asset + ' market chart' });
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { S.asset = b.dataset.c; render(); loadAll(); });
  bindCloseTrades();
}

function pageMarkets() {
  const q = S.q.toLowerCase().trim();
  const list = FRONT_ASSETS.filter(a => (a.name + ' ' + a.symbol).toLowerCase().includes(q));
  return `
  <h2>APEX Markets</h2>
  <input id="mq" type="search" placeholder="Search Gold, Oil, EUR/USD, USD/KES…" aria-label="Search markets" value="${esc(S.q)}">
  ${renderPositionsCard()}
  <div class="card"><div class="scroll"><table>
    <tr><th>Instrument</th><th>Name</th><th>Live Price</th><th>24h</th><th class="hm">Trend</th><th>Execute</th></tr>
    ${list.map(a => `<tr>
      <td><b>${esc(a.symbol)}</b></td><td>${esc(a.name)}</td><td><b>${mktPrice(a.price)}</b></td><td>${pt(a.chg24)}</td>
      <td class="hm">${spark(a.spark, 90, 26, a.chg24 < 0 ? '#f87171' : '#34d399')}</td>
      <td><div class="chips"><button type="button" class="btn-buy" data-trade="${a.id}" data-side="BUY">Buy</button><button type="button" class="btn-sell" data-trade="${a.id}" data-side="SELL">Sell</button></div></td>
    </tr>`).join('')}
  </table></div></div>`;
}
function afterMarkets() { const mq = $('#mq'); if (mq) mq.oninput = e => { S.q = e.target.value; render(); }; bindCloseTrades(); }

function pageBots() {
  const w = walletStats(), myBots = DB.yieldPositions.filter(y => y.category === 'bot');
  return `<h2>APEX Trading Bots</h2><p class="mut">Confirmed Balance: <b>${fmt(w.balance, true)}</b> · Fixed Maturity Cycle: <b>1 Month (30 Days)</b></p>
  <div class="g3">${TRADING_BOTS.map(b => `<div class="botcard ${b.featured ? 'featured' : ''}">
    <div class="row"><b>${esc(b.name)} Bot</b><span class="badge">${esc(b.duration)}</span></div>
    <p class="mut" style="font-size:13px">${esc(b.desc)}</p>
    <div class="sw"><div><small class="mut">Cost</small><div class="big">${fmt(b.price)}</div></div><div><small class="mut">1-Month Return</small><div class="big up">${fmt(b.ret)}</div></div></div>
    <button type="button" class="${b.featured ? 'accent' : 'primary'}" data-buybot="${b.id}">Activate ${esc(b.name)}</button>
  </div>`).join('')}</div>
  <p class="err" id="boterr" role="alert"></p>
  <div class="card"><b>Your Bots</b><div class="scroll">${myBots.length ? `<table><tr><th>Bot</th><th>1-Month Return</th><th>Maturity Date</th><th>Status</th><th>Action</th></tr>${myBots.map(b => {
    const matured = Date.now() >= new Date(b.maturesAt).getTime();
    return `<tr>
      <td>${esc(b.name)}</td>
      <td class="up">${fmt(b.ret)}</td>
      <td class="mut">${new Date(b.maturesAt).toLocaleDateString()} (${formatRemainingMaturity(b.maturesAt)})</td>
      <td>${esc(b.status)}</td>
      <td>${b.status === 'Active'
        ? (matured ? `<button type="button" class="primary" data-claimyield="${b.id}">Claim Payout</button>` : `<button type="button" disabled>Locked (30d)</button>`)
        : 'Credited'}</td>
    </tr>`;
  }).join('')}</table>` : '<p class="mut">No active bots.</p>'}</div></div>`;
}
function afterBots() {
  document.querySelectorAll('[data-buybot]').forEach(btn => btn.onclick = async () => {
    $('#boterr').textContent = '';
    btn.disabled = true;
    try {
      await api('/api/v1/yield/activate', { method: 'POST', body: JSON.stringify({ category: 'bot', planId: btn.dataset.buybot }) });
      await syncServerState();
      render();
    } catch (err) { $('#boterr').textContent = err.message; btn.disabled = false; }
  });
  document.querySelectorAll('[data-claimyield]').forEach(btn => btn.onclick = async () => {
    btn.disabled = true;
    try {
      await api(`/api/v1/yield/${btn.dataset.claimyield}/claim`, { method: 'POST' });
      await syncServerState();
      render();
    } catch (err) { $('#boterr').textContent = err.message; btn.disabled = false; }
  });
}

function pageHarvesters() {
  const w = walletStats(), myHarvs = DB.yieldPositions.filter(y => y.category === 'harvester');
  return `<h2>APEX Harvesters</h2><p class="mut">Confirmed Balance: <b>${fmt(w.balance, true)}</b> · Fixed Maturity Cycle: <b>1 Month (30 Days)</b></p>
  <div class="g3">${HARVESTERS.map(h => `<div class="botcard ${h.featured ? 'featured' : ''}">
    <div class="row"><b>${esc(h.name)}</b><span class="badge">${esc(h.cycle)}</span></div>
    <p class="mut" style="font-size:13px">${esc(h.desc)}</p>
    <div class="sw"><div><small class="mut">Deposit</small><div class="big">${fmt(h.price)}</div></div><div><small class="mut">1-Month Payout</small><div class="big up">${fmt(h.ret)}</div></div></div>
    <button type="button" class="${h.featured ? 'accent' : 'primary'}" data-buyharv="${h.id}">Activate ${esc(h.name)}</button>
  </div>`).join('')}</div>
  <p class="err" id="harverr" role="alert"></p>
  <div class="card"><b>Your Harvesters</b><div class="scroll">${myHarvs.length ? `<table><tr><th>Harvester</th><th>1-Month Payout</th><th>Maturity Date</th><th>Status</th><th>Action</th></tr>${myHarvs.map(h => {
    const matured = Date.now() >= new Date(h.maturesAt).getTime();
    return `<tr>
      <td>${esc(h.name)}</td>
      <td class="up">${fmt(h.ret)}</td>
      <td class="mut">${new Date(h.maturesAt).toLocaleDateString()} (${formatRemainingMaturity(h.maturesAt)})</td>
      <td>${esc(h.status)}</td>
      <td>${h.status === 'Active'
        ? (matured ? `<button type="button" class="primary" data-claimyield="${h.id}">Harvest Payout</button>` : `<button type="button" disabled>Locked (30d)</button>`)
        : 'Credited'}</td>
    </tr>`;
  }).join('')}</table>` : '<p class="mut">No active harvesters.</p>'}</div></div>`;
}
function afterHarvesters() {
  document.querySelectorAll('[data-buyharv]').forEach(btn => btn.onclick = async () => {
    $('#harverr').textContent = '';
    btn.disabled = true;
    try {
      await api('/api/v1/yield/activate', { method: 'POST', body: JSON.stringify({ category: 'harvester', planId: btn.dataset.buyharv }) });
      await syncServerState();
      render();
    } catch (err) { $('#harverr').textContent = err.message; btn.disabled = false; }
  });
  document.querySelectorAll('[data-claimyield]').forEach(btn => btn.onclick = async () => {
    btn.disabled = true;
    try {
      await api(`/api/v1/yield/${btn.dataset.claimyield}/claim`, { method: 'POST' });
      await syncServerState();
      render();
    } catch (err) { $('#harverr').textContent = err.message; btn.disabled = false; }
  });
}

function pageWallet() {
  const w = walletStats(), cfg = DB.config;
  return `<h2>Deposit &amp; Withdraw (${ACTIVE_CUR})</h2>
  <div class="g3">
    <div class="card kpi"><small>Confirmed Spendable Balance</small><span class="big">${fmt(w.balance, true)}</span></div>
    <div class="card kpi"><small>Pending Deposit Confirmation</small><span class="big warn">${fmt(w.unconfirmedDeposits, true)}</span></div>
    <div class="card kpi"><small>Withdrawals Under Review (${cfg.withdraw_hold_hours}h)</small><span class="big">${fmt(w.pendingWithdraw, true)}</span></div>
  </div>
  <div class="g2">
    <form class="card steps" id="depForm" novalidate>
      <b>Mobile Money Deposit (M-Pesa / Airtel Money)</b>
      <div class="fld"><label for="damt">Amount (${ACTIVE_CUR})</label><input id="damt" type="number" step="any" min="1" placeholder="10"></div>
      <button type="submit" class="primary">Submit Deposit Request</button>
      <p class="err" id="derr"></p><p class="ok" id="dok"></p>
    </form>
    <form class="card steps" id="wdForm" novalidate>
      <b>Withdraw Funds (${cfg.withdraw_hold_hours}h Security Review)</b>
      <div class="fld"><label for="wamt">Amount (${ACTIVE_CUR})</label><input id="wamt" type="number" step="any" min="2" placeholder="10"></div>
      <button type="submit" class="primary">Request Withdrawal</button>
      <p class="err" id="werr"></p><p class="ok" id="wok"></p>
    </form>
  </div>
  <div class="card"><b>Transaction Ledger</b><div class="scroll">${DB.transactions.length ? `<table><tr><th>Type</th><th>Amount</th><th>Details</th><th>Status</th></tr>${DB.transactions.map(t => `<tr><td>${esc(t.type)}</td><td>${fmt(t.amt)}</td><td>${esc(t.note)}</td><td>${esc(t.status)}</td></tr>`).join('')}</table>` : '<p class="mut">No transactions yet.</p>'}</div></div>`;
}
function afterWallet() {
  $('#depForm').onsubmit = async e => {
    e.preventDefault();
    $('#derr').textContent = '';
    try {
      const amountUsd = fromCur(Number($('#damt').value));
      await api('/api/v1/wallet/deposit', { method: 'POST', body: JSON.stringify({ amountUsd }) });
      await syncServerState();
      render();
      $('#dok').textContent = 'Deposit request submitted.';
    } catch (err) { $('#derr').textContent = err.message; }
  };
  $('#wdForm').onsubmit = async e => {
    e.preventDefault();
    $('#werr').textContent = '';
    try {
      const amountUsd = fromCur(Number($('#wamt').value));
      await api('/api/v1/wallet/withdraw', { method: 'POST', body: JSON.stringify({ amountUsd }) });
      await syncServerState();
      render();
      $('#wok').textContent = 'Withdrawal submitted for verification.';
    } catch (err) { $('#werr').textContent = err.message; }
  };
}

function pageProfile() {
  return `<h2>Account Profile</h2>
  <form class="card steps" id="profForm" style="max-width:560px" novalidate>
    <div class="fld"><label for="pname">Full Name</label><input id="pname" value="${esc(DB.user.name)}" required></div>
    <div class="fld"><label for="puser">Username</label><input id="puser" value="${esc(DB.user.username)}" required></div>
    <div class="fld"><label for="pemail">Verified Email Address</label><input id="pemail" type="email" value="${esc(DB.user.email || '')}" required></div>
    <button type="submit" class="primary">Save Profile</button>
    <p class="err" id="perr"></p><p class="ok" id="pok"></p>
  </form>`;
}
function afterProfile() {
  $('#profForm').onsubmit = async e => {
    e.preventDefault();
    $('#perr').textContent = '';
    try {
      const name = $('#pname').value.trim(), username = $('#puser').value.trim().toLowerCase(), email = $('#pemail').value.trim().toLowerCase();
      if (name.length < 2 || !validUser(username) || !validEmail(email)) throw Error('Enter a valid name, username, and email.');
      await api('/api/v1/me/profile', { method: 'PATCH', body: JSON.stringify({ name, username, email }) });
      await syncServerState();
      render();
      $('#pok').textContent = 'Profile saved!';
    } catch (err) { $('#perr').textContent = err.message; }
  };
}

function pageSettings() {
  return `
  <h2>Settings &amp; Account Privacy</h2>
  <p class="mut">Manage trading defaults, privacy masking, session auto-lock, and permanent account erasure.</p>
  <div class="g2">
    <div class="card">
      <b>Trading &amp; Display Preferences</b>
      <div class="setrow">
        <div><div><b>Display Currency</b></div><small class="mut">Default is USD (1 USD = ${CURRENCIES.KSH.rate.toFixed(2)} KSH)</small></div>
        <select id="setCur" aria-label="Display currency" style="width:auto">
          <option value="USD" ${PREFS.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
          <option value="EUR" ${PREFS.currency === 'EUR' ? 'selected' : ''}>EUR (€)</option>
          <option value="KSH" ${PREFS.currency === 'KSH' ? 'selected' : ''}>KSH</option>
        </select>
      </div>
      <div class="setrow">
        <div><div><b>Default Order Stake (${ACTIVE_CUR})</b></div><small class="mut">Pre-filled amount when opening trades</small></div>
        <input id="setStake" aria-label="Default order stake" type="number" step="any" min="1" style="width:120px" value="${+(toCur(PREFS.defaultStakeUsd)).toFixed(2)}">
      </div>
      <div class="setrow">
        <div><div><b>1-Click Market Execution</b></div><small class="mut">Submit Buy/Sell immediately using default stake</small></div>
        <input type="checkbox" class="switch" id="setOneClick" aria-label="1-click market execution" ${PREFS.oneClickTrade ? 'checked' : ''}>
      </div>
      <div class="setrow">
        <div><div><b>Privacy Balance Masking</b></div><small class="mut">Hide wallet balances as •••••• on screen</small></div>
        <input type="checkbox" class="switch" id="setHideBal" aria-label="Privacy balance masking" ${PREFS.hideBalances ? 'checked' : ''}>
      </div>
      <div class="setrow">
        <div><div><b>Auto-Lock Idle Session</b></div><small class="mut">Automatically sign out after inactivity</small></div>
        <select id="setLock" aria-label="Auto-lock idle session" style="width:auto">
          <option value="5" ${PREFS.autoLockMins === 5 ? 'selected' : ''}>5 Minutes</option>
          <option value="15" ${PREFS.autoLockMins === 15 ? 'selected' : ''}>15 Minutes</option>
          <option value="30" ${PREFS.autoLockMins === 30 ? 'selected' : ''}>30 Minutes</option>
          <option value="0" ${PREFS.autoLockMins === 0 ? 'selected' : ''}>Never</option>
        </select>
      </div>
    </div>

    <div class="card steps" style="border-color:#5c2228">
      <div class="row">
        <b class="down">Delete Account &amp; Personal Data</b>
        <span class="badge down">Permanent Erasure</span>
      </div>
      <p class="mut" style="font-size:13px">Permanently delete your APEX account, personal profile, trade logs, and wallet history.</p>
      <form id="delAccForm" class="stack" novalidate>
        <div class="fld">
          <label for="delPw">Confirm Current Password</label>
          <input id="delPw" type="password" autocomplete="current-password" placeholder="Enter your password" required>
        </div>
        <label class="chkline">
          <input type="checkbox" id="delConfirmChk" required>
          <span>I understand that deleting my account permanently erases my profile and cannot be undone.</span>
        </label>
        <button type="submit" class="danger">Permanently Delete My Account</button>
        <p class="err" id="delErr" role="alert"></p>
      </form>
    </div>
  </div>`;
}
function afterSettings() {
  $('#setCur').onchange = e => setCurrency(e.target.value);
  $('#setStake').onchange = e => { const v = Number(e.target.value); if (v > 0) savePrefs({ defaultStakeUsd: Math.max(1, fromCur(v)) }); };
  $('#setOneClick').onchange = e => savePrefs({ oneClickTrade: e.target.checked });
  $('#setHideBal').onchange = e => savePrefs({ hideBalances: e.target.checked });
  $('#setLock').onchange = e => savePrefs({ autoLockMins: Number(e.target.value) });

  $('#delAccForm').onsubmit = async e => {
    e.preventDefault();
    const er = $('#delErr'); er.textContent = '';
    try {
      const password = $('#delPw').value;
      if (!password) throw Error('Enter your current password.');
      if (!$('#delConfirmChk').checked) throw Error('Check the confirmation box first.');
      await api('/api/v1/account', { method: 'DELETE', body: JSON.stringify({ password }) });
      logout();
    } catch (err) { er.textContent = err.message; }
  };
}

function pageSupport() {
  return `<h2>APEX Customer Support</h2>
  <div class="card stack" style="max-width:520px">
    <small class="mut">OFFICIAL SUPPORT &amp; WHATSAPP DESK</small>
    <div class="num">${SUPPORT_CONTACT.LOCAL}</div>
    <div class="chips">
      <a href="${SUPPORT_CONTACT.WHATSAPP_URL}" target="_blank" rel="noopener noreferrer" style="text-decoration:none"><button type="button" class="btn-wa">Chat on WhatsApp</button></a>
      <a href="tel:${SUPPORT_CONTACT.LOCAL}" style="text-decoration:none"><button type="button">Call Support</button></a>
    </div>
  </div>`;
}

/* ============================ ROUTER, MODAL & INITIALIZATION ============================ */
const route = () => PAGES[S.page] ? S.page : 'dashboard';
function go(p) { if (!PAGES[p]) return; S.page = p; try { history.replaceState(null, '', '#' + p); } catch {} scrollTo(0, 0); render(); }

function syncModalSideUI() {
  if (!S.modalOrder) return;
  const { side, symbol, name } = S.modalOrder;
  $('#tmTitle').textContent = `${side} ${symbol} (${name})`;
  document.querySelectorAll('#tmSideTabs button').forEach(btn => btn.classList.toggle('on', btn.dataset.tside === side));
}

async function submitMarketOrder(assetId, side, stakeUsd) {
  const a = getAssetById(assetId);
  if (!a) throw Error('Asset unavailable.');
  await api('/api/v1/trades', {
    method: 'POST',
    body: JSON.stringify({ assetId: a.id, symbol: a.symbol, side, stakeUsd, entryPrice: a.price })
  });
  await syncServerState();
  render();
}

function openTradeModal(assetId, side = 'BUY') {
  const a = getAssetById(assetId); if (!a) return;
  if (PREFS.oneClickTrade) {
    submitMarketOrder(a.id, side, PREFS.defaultStakeUsd || 10).catch(err => alert(err.message));
    return;
  }
  S.modalOrder = { assetId: a.id, symbol: a.symbol, name: a.name, side, stakeUsd: PREFS.defaultStakeUsd || 10 };
  syncModalSideUI();
  $('#tmSub').innerHTML = `Live Price: <b class="up">${mktPrice(a.price)}</b> · Confirmed Balance: <b>${fmt(walletStats().balance, true)}</b>`;
  $('#tmStakeLabel').textContent = `Investment Amount (${ACTIVE_CUR})`;
  $('#tmStake').value = +(toCur(S.modalOrder.stakeUsd)).toFixed(2);
  $('#tmQuick').innerHTML = [10, 25, 50, 100].map(usd => `<button type="button" data-qstake="${usd}">${fmt(usd)}</button>`).join('');
  document.querySelectorAll('[data-qstake]').forEach(btn => btn.onclick = () => {
    $('#tmStake').value = +(toCur(Number(btn.dataset.qstake))).toFixed(2);
  });
  $('#tmInfo').textContent = DB.config.auto_confirm_trades
    ? 'Instant execution is active: your trade opens immediately.'
    : 'Orders undergo rapid backend liquidity confirmation.';
  $('#tmErr').textContent = '';
  $('#tradeModal').hidden = false;
}
const closeTradeModal = () => { S.modalOrder = null; $('#tradeModal').hidden = true; };

function openLegalModal(key) {
  const doc = LEGAL_DOCS[key];
  if (!doc) return;
  $('#lmTitle').textContent = doc.title;
  $('#lmBody').innerHTML = doc.html;
  $('#legalModal').hidden = false;
}

const AFTER = { dashboard: afterDashboard, markets: afterMarkets, bots: afterBots, harvesters: afterHarvesters, wallet: afterWallet, profile: afterProfile, settings: afterSettings, support: () => {} };
function render() {
  if ($('#app').hidden) return;
  const p = route();
  $('#nav').innerHTML = Object.entries(PAGES).map(([k, t]) => `<button type="button" class="nv ${k === p ? 'on' : ''}" data-go="${k}"${k === p ? ' aria-current="page"' : ''}><svg class="i" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${t}</button>`).join('');
  $('#tabbar').innerHTML = Object.entries(TAB_PAGES).map(([k, t]) => `<button type="button" class="nv ${k === p ? 'on' : ''}" data-go="${k}"${k === p ? ' aria-current="page"' : ''}><svg class="i" width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${t}</button>`).join('');
  $('#view').innerHTML = p === 'dashboard' ? pageDashboard() : p === 'markets' ? pageMarkets() : p === 'bots' ? pageBots() : p === 'harvesters' ? pageHarvesters() : p === 'wallet' ? pageWallet() : p === 'profile' ? pageProfile() : p === 'settings' ? pageSettings() : pageSupport();
  AFTER[p]();
  document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  document.querySelectorAll('[data-trade]').forEach(b => b.onclick = () => openTradeModal(b.dataset.trade, b.dataset.side || 'BUY'));
  document.querySelectorAll('[data-legal]').forEach(b => b.onclick = () => openLegalModal(b.dataset.legal));
  if (!S.loading && (!S.markets || (p === 'dashboard' && !S.chart[S.asset + ':' + S.range]))) loadAll();
}

function logout() {
  api('/api/v1/auth/logout', { method: 'POST' }).catch(() => {});
  DB.user = null;
  $('#app').hidden = true;
  $('#login').hidden = false;
  S.page = 'dashboard';
  show('fLogin');
  scrollTo(0, 0);
}

async function init() {
  show('fLogin');

  if (!localStorage.getItem('apex_cookie_consent')) $('#cookieBanner').hidden = false;
  $('#cookieAccept').onclick = () => { localStorage.setItem('apex_cookie_consent', 'all'); $('#cookieBanner').hidden = true; };
  $('#cookieEssential').onclick = () => { localStorage.setItem('apex_cookie_consent', 'essential'); $('#cookieBanner').hidden = true; };

  $('#lmClose').onclick = () => $('#legalModal').hidden = true;
  $('#legalModal').onclick = e => { if (e.target === $('#legalModal')) $('#legalModal').hidden = true; };
  document.querySelectorAll('[data-legal]').forEach(b => b.onclick = () => openLegalModal(b.dataset.legal));

  document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => {
    const i = $('#' + b.dataset.show);
    const s = i.type === 'password';
    i.type = s ? 'text' : 'password';
    b.textContent = s ? 'Hide' : 'Show';
  });

  const globalSearch = $('#q');
  if (globalSearch) {
    globalSearch.oninput = e => { S.q = e.target.value; if (route() !== 'markets') go('markets'); else render(); };
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); globalSearch.focus(); }
    });
  }

  $('#curSide').onchange = e => setCurrency(e.target.value);
  $('#curTop').onchange = e => setCurrency(e.target.value);
  $('#topProf').onclick = () => go('profile');
  $('#topSett').onclick = () => go('settings');

  document.querySelectorAll('#tmSideTabs button').forEach(btn => btn.onclick = () => {
    if (!S.modalOrder) return;
    S.modalOrder.side = btn.dataset.tside;
    syncModalSideUI();
  });
  $('#tmClose').onclick = closeTradeModal;
  $('#tradeModal').onclick = e => { if (e.target === $('#tradeModal')) closeTradeModal(); };
  $('#tmConfirm').onclick = async () => {
    const m = S.modalOrder; if (!m) return;
    $('#tmConfirm').disabled = true;
    try {
      const stakeUsd = fromCur(Number($('#tmStake').value));
      await submitMarketOrder(m.assetId, m.side, stakeUsd);
      closeTradeModal();
    } catch (e) { $('#tmErr').textContent = e.message; }
    $('#tmConfirm').disabled = false;
  };

  $('#fLogin').onsubmit = e => {
    e.preventDefault();
    guard($('#fLogin'), async () => {
      const identifier = $('#lid').value.trim();
      const password = $('#lpw').value;
      if (!identifier || !password) throw Error('Enter your email/username and password.');
      const data = await api('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) });
      await enterApp(data.redirectTo);
    });
  };

  $('#goCode').onclick = () => openIdent('code');
  $('#goForgot').onclick = () => openIdent('reset');

  $('#fIdent').onsubmit = e => {
    e.preventDefault();
    guard($('#fIdent'), async () => {
      const email = $('#iid').value.trim().toLowerCase();
      if (!validEmail(email)) throw Error('Enter a valid registered email address.');
      pending = { email };
      await sendCode();
    });
  };

  $('#fSignup').onsubmit = e => {
    e.preventDefault();
    guard($('#fSignup'), async () => {
      if (!$('#chkAge').checked) throw Error('You must confirm you are 18 years or older.');
      const email = $('#email').value.trim().toLowerCase();
      const fullName = $('#sname').value.trim();
      const username = $('#suser').value.trim().toLowerCase();
      const password = $('#spw').value;

      if (!validEmail(email)) throw Error('Enter a valid email address.');
      if (fullName.length < 2 || !validUser(username)) throw Error('Enter your full name and a valid username (3–30 chars).');
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
        throw Error('Password must be at least 8 characters with uppercase, lowercase, and a number.');
      }

      flow = 'signup';
      pending = {
        email,
        signup: { fullName, username, email, password, isAdultConfirmed: true, marketingOptIn: $('#chkMkt').checked }
      };
      await sendCode();
    });
  };

  $('#fVerify').onsubmit = e => {
    e.preventDefault();
    guard($('#fVerify'), async () => {
      const res = await api('/api/v1/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ email: pending.email, purpose: flow, code: $('#code').value.trim() })
      });
      pending.verifiedToken = res.verifiedToken;

      if (flow === 'signup') {
        await api('/api/v1/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ ...pending.signup, verifiedToken: pending.verifiedToken })
        });
        await enterApp('/');
      } else if (flow === 'code') {
        const data = await api('/api/v1/auth/otp-login', {
          method: 'POST',
          body: JSON.stringify({ email: pending.email, verifiedToken: pending.verifiedToken })
        });
        await enterApp(data.redirectTo);
      } else {
        show('fNew');
      }
    });
  };

  $('#resend').onclick = () => guard($('#fVerify'), async () => sendCode());
  $('#back').onclick = () => show(flow === 'signup' ? 'fSignup' : 'fLogin');

  $('#fNew').onsubmit = e => {
    e.preventDefault();
    guard($('#fNew'), async () => {
      const newPassword = $('#npw').value;
      if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        throw Error('Password must be at least 8 characters with uppercase, lowercase, and a number.');
      }
      const data = await api('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: pending.email, verifiedToken: pending.verifiedToken, newPassword })
      });
      await enterApp(data.redirectTo);
    });
  };

  $('#out').onclick = logout;

  ['mousemove', 'keydown', 'click', 'touchstart'].forEach(ev =>
    window.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true })
  );

  setInterval(() => {
    if (!$('#app').hidden) {
      if (PREFS.autoLockMins > 0 && Date.now() - lastActivity > PREFS.autoLockMins * 60000) {
        logout();
        return;
      }
      if (document.visibilityState === 'visible') {
        tickFrontMarkets();
        if (['dashboard', 'markets'].includes(route())) render();
      }
    }
  }, 5000);

  // Restore active HttpOnly session if already signed in
  try {
    await enterApp('/');
  } catch {
    $('#login').hidden = false;
  }
}
init();
