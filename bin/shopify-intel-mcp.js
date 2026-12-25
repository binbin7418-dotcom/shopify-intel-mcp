#!/usr/bin/env node
'use strict';
// shopify-intel-mcp: local MCP server. Inspects public Shopify storefronts
// directly (products.json, collections.json, homepage HTML); no API key
// and no hosted proxy are involved.
const readline = require('node:readline');

const VERSION = '1.0.1';
const HEADERS = {
  'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  accept: 'application/json,text/html;q=0.9,*/*;q=0.8'
};

function normalizeDomain(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('A store URL or domain is required.');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  const u = new URL(s);
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || /^\d+\.\d+\.\d+\.\d+$/.test(host) || !host.includes('.')) {
    throw new Error('Refusing to inspect non-public host: ' + host);
  }
  return host;
}

async function fetchMaybe(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
    const text = await res.text();
    return { ok: res.ok, status: res.status, finalUrl: res.url, text };
  } catch (e) {
    return { ok: false, status: 0, finalUrl: url, text: '', error: String(e && e.message || e) };
  }
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
}

function metaContent(html, key) {
  const re = new RegExp('<meta[^>]+(?:property|name)=["\\']' + key + '["\\'][^>]*>', 'i');
  const tag = (html.match(re) || [])[0] || '';
  const m = tag.match(/content=["']([^"']*)["']/i);
  return m ? decodeEntities(m[1]) : null;
}

const APP_SIGNATURES = [
  ['Klaviyo', /klaviyo/i], ['Judge.me', /judge\.me|judgeme/i], ['Yotpo', /yotpo/i],
  ['Loox', /loox/i], ['Gorgias', /gorgias/i], ['Recharge', /recharge/i],
  ['Stamped', /stamped/i], ['Okendo', /okendo/i], ['Privy', /privy/i],
  ['Attentive', /attentive/i], ['Postscript', /postscript/i], ['Smile.io', /smile\.io|sweettooth/i],
  ['Sezzle', /sezzle/i], ['Afterpay', /afterpay/i], ['Klarna', /klarna/i],
  ['Shop Pay', /shop-pay|shoppay/i], ['Meta Pixel', /connect\.facebook\.net|fbq\(/i],
  ['Google Analytics', /googletagmanager|google-analytics|gtag\(/i],
  ['TikTok Pixel', /analytics\.tiktok\.com/i], ['Pinterest Tag', /s\.pinimg\.com|pintrk/i],
  ['Hotjar', /hotjar/i], ['Microsoft Clarity', /clarity\.ms/i], ['Intercom', /intercom/i],
  ['Zendesk', /zdassets|zendesk/i], ['Crisp', /crisp\.chat/i], ['Tidio', /tidio/i],
  ['PageFly', /pagefly/i], ['Shogun', /shogun/i], ['GemPages', /gempages/i],
  ['Bold', /boldcommerce|boldapps/i], ['Wishlist King', /wishlistking|swym/i],
  ['Algolia', /algolia/i], ['Searchanise', /searchanise/i], ['Trustpilot', /trustpilot/i]
];

function parseHomepage(html, domain) {
  const title = decodeEntities(((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/<[^>]+>/g, '')) || null;
  let theme = null;
  const themeMatch = html.match(/Shopify\.theme\s*=\s*(\{[^}]*\})/);
  if (themeMatch) { try { theme = JSON.parse(themeMatch[1]); } catch { theme = null; } }
  if (!theme) {
    const nameMatch = html.match(/"theme_name"\s*:\s*"([^"]+)"/) || html.match(/theme-name["']?\s*[:=]\s*["']([^"']+)["']/i);
    if (nameMatch) theme = { name: nameMatch[1] };
  }
  let currency = null;
  const curMatch = html.match(/Shopify\.currency\s*=\s*(\{[^}]*\})/);
  if (curMatch) { try { currency = JSON.parse(curMatch[1]).active || null; } catch { currency = null; } }
  if (!currency) {
    const m = html.match(/"currency"\s*:\s*"([A-Z]{3})"/);
    if (m) currency = m[1];
  }
  const shopMatch = html.match(/Shopify\.shop\s*=\s*"([^"]+)"/);
  const scriptHosts = new Set();
  const scriptRe = /<script[^>]+src=["']([^"']+)["']/gi;
  let sm;
  while ((sm = scriptRe.exec(html)) !== null) {
    try {
      const src = sm[1].startsWith('//') ? 'https:' + sm[1] : sm[1];
      const host = new URL(src, 'https://' + domain).hostname;
      if (host && host !== domain) scriptHosts.add(host);
    } catch { /* ignore malformed src */ }
  }
  const apps = APP_SIGNATURES.filter(([, re]) => re.test(html)).map(([name]) => name);
  return {
    title,
    site_name: metaContent(html, 'og:site_name'),
    description: metaContent(html, 'og:description') || metaContent(html, 'description'),
    theme,
    currency,
    myshopify_domain: shopMatch ? shopMatch[1] : null,
    locale: ((html.match(/<html[^>]+lang=["']([^"']+)["']/i) || [])[1]) || null,
    detected_apps_and_trackers: apps,
    external_script_hosts: Array.from(scriptHosts).slice(0, 50)
  };
}

function summarizeProducts(products, sampleLimit) {
  const prices = [];
  const vendors = new Map(), types = new Map(), tags = new Map();
  let available = 0, variantCount = 0;
  for (const p of products) {
    if (p.vendor) vendors.set(p.vendor, (vendors.get(p.vendor) || 0) + 1);
    if (p.product_type) types.set(p.product_type, (types.get(p.product_type) || 0) + 1);
    for (const t of (Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(','))) {
      const tag = String(t).trim();
      if (tag) tags.set(tag, (tags.get(tag) || 0) + 1);
    }
    let productAvailable = false;
    for (const v of p.variants || []) {
      variantCount++;
      const price = parseFloat(v.price);
      if (Number.isFinite(price)) prices.push(price);
      if (v.available) productAvailable = true;
    }
    if (productAvailable) available++;
  }
  prices.sort((a, b) => a - b);
  const top = map => Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, count]) => ({ name, count }));
  return {
    product_count_returned: products.length,
    products_with_available_variant: available,
    variant_count: variantCount,
    price_stats: prices.length ? {
      min: prices[0],
      max: prices[prices.length - 1],
      median: prices[Math.floor(prices.length / 2)],
      average: Math.round((prices.reduce((a, b) => a + b, 0) / prices.length) * 100) / 100
    } : null,
    top_vendors: top(vendors),
    top_product_types: top(types),
    top_tags: top(tags),
    sample_products: products.slice(0, sampleLimit).map(p => ({
      title: p.title,
      handle: p.handle,
      vendor: p.vendor || null,
      product_type: p.product_type || null,
      created_at: p.created_at || null,
      published_at: p.published_at || null,
      variant_count: (p.variants || []).length,
      prices: (p.variants || []).slice(0, 5).map(v => v.price),
      compare_at_prices: (p.variants || []).slice(0, 5).map(v => v.compare_at_price),
      available: (p.variants || []).some(v => v.available)
    }))
  };
}

async function inspectStore(args) {
  const domain = normalizeDomain(args.url || args.domain || args.store_url);
  const sampleLimit = Math.min(Math.max(parseInt(args.limit, 10) || 10, 1), 50);
  const base = 'https://' + domain;
  const [home, productsRes, collectionsRes] = await Promise.all([
    fetchMaybe(base + '/'),
    fetchMaybe(base + '/products.json?limit=250'),
    fetchMaybe(base + '/collections.json?limit=250')
  ]);
  const html = home.text || '';
  let products = [];
  try { products = JSON.parse(productsRes.text).products || []; } catch { products = []; }
  let collections = [];
  try { collections = JSON.parse(collectionsRes.text).collections || []; } catch { collections = []; }
  const signals = [];
  if (/cdn\.shopify\.com|\/cdn\/shop\//i.test(html)) signals.push('shopify-cdn-assets');
  if (/Shopify\.(theme|shop|currency)/.test(html)) signals.push('window.Shopify-object');
  if (/myshopify\.com/i.test(html)) signals.push('myshopify-domain-reference');
  if (products.length) signals.push('public-products.json');
  if (collections.length) signals.push('public-collections.json');
  const isShopify = signals.length > 0;
  if (!home.ok && !products.length) {
    throw new Error('Could not fetch ' + base + ' (HTTP ' + home.status + (home.error ? ', ' + home.error : '') + '). Check the domain is a public storefront.');
  }
  return {
    domain,
    final_url: home.finalUrl || base + '/',
    http_status: home.status,
    is_shopify: isShopify,
    shopify_signals: signals,
    store: parseHomepage(html, domain),
    catalog: summarizeProducts(products, sampleLimit),
    collections: {
      collection_count_returned: collections.length,
      sample: collections.slice(0, 20).map(c => ({ title: c.title, handle: c.handle, products_count: c.products_count }))
    },
    notes: isShopify
      ? 'Data comes from the public storefront endpoints products.json / collections.json (first 250 items) and homepage HTML.'
      : 'No Shopify signals found; the site may not be a Shopify store or may block public JSON endpoints.'
  };
}

const TOOLS = [
  {
    name: 'inspect_shopify_store',
    description: 'Inspect a public Shopify store by URL or domain: whether it is Shopify, store name, theme, currency, detected apps/trackers, product count, price range/median, top vendors/types/tags, sample products with prices and availability, and collections. No API key required.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Store URL or domain, e.g. https://www.gymshark.com or gymshark.com.' },
        limit: { type: 'integer', description: 'Number of sample products to include (1-50, default 10).', minimum: 1, maximum: 50 }
      },
      required: ['url']
    }
  }
];

async function handle(msg) {
  if (!msg || msg.id === undefined || msg.id === null) return null;
  const reply = result => ({ jsonrpc: '2.0', id: msg.id, result });
  try {
    switch (msg.method) {
      case 'initialize':
        return reply({
          protocolVersion: (msg.params && msg.params.protocolVersion) || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'shopify-intel-mcp', version: VERSION }
        });
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: TOOLS });
      case 'tools/call': {
        const params = msg.params || {};
        try {
          if (params.name !== 'inspect_shopify_store') throw new Error('Unknown tool: ' + params.name);
          const data = await inspectStore(params.arguments || {});
          return reply({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
        } catch (e) {
          return reply({ content: [{ type: 'text', text: 'Error: ' + String(e && e.message || e) }], isError: true });
        }
      }
      default:
        return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found: ' + msg.method } };
    }
  } catch (e) {
    return { jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String(e && e.message || e) } };
  }
}

const rl = readline.createInterface({ input: process.stdin });
let chain = Promise.resolve();
rl.on('line', line => {
  if (!line.trim()) return;
  chain = chain.then(async () => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    const messages = Array.isArray(msg) ? msg : [msg];
    for (const m of messages) {
      const out = await handle(m);
      if (out) process.stdout.write(JSON.stringify(out) + '\n');
    }
  });
});
