import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { chromium } from 'playwright';

const docs = fileURLToPath(new URL('../docs/', import.meta.url));
const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const calendarScenario = 'site.screening-day-papers';
const calendarOnly = process.argv[2] === calendarScenario;
const sides = process.argv[2] && !calendarOnly ? { before: resolve(process.argv[2]), after: docs } : { after: docs };
const pages = calendarOnly ? ['index'] : ['index', 'screened', 'papers'];
const chartIds = ['vz-year', 'vz-sun', 'vz-donut', 'vz-bar'];
const trials = calendarOnly ? 0 : Number(process.env.SITE_TRIALS ?? 0);
const shots = process.env.SITE_SHOTS;
const profiles = {
  loopback: { latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
  fast4g: { latency: 165, downloadThroughput: 1_012_500, uploadThroughput: 168_750 },
};
const mime = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const fonts = 'https://fonts.googleapis.com/css2';
const cdns = {
  'tailwind.js': 'https://cdn.tailwindcss.com/3.4.17',
  'echarts.js': 'https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js',
};
const fontUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36';
const downloads = fileURLToPath(new URL('./.cache/', import.meta.url));
const download = async (url) => {
  const file = resolve(downloads, createHash('sha256').update(url).digest('hex'));
  try { return await readFile(file); } catch {}
  const child = spawn('curl', ['-fsSL', '--max-time', '120', '-A', fontUA, url]);
  const chunks = [];
  child.stdout.on('data', (data) => chunks.push(data));
  assert.equal((await once(child, 'close'))[0], 0, url);
  const body = Buffer.concat(chunks);
  await mkdir(downloads, { recursive: true });
  await writeFile(file, body);
  return body;
};
const zip = promisify(gzip);
const cache = new Map();
const badge = '<svg xmlns="http://www.w3.org/2000/svg" width="42" height="20"><rect width="42" height="20" fill="#2563eb"/><text x="21" y="14" text-anchor="middle" fill="white" font-size="12">377</text></svg>';

async function content(side, path, search) {
  if (path.startsWith('/cdn/font/')) {
    return download(`https://fonts.gstatic.com/s/${path.slice('/cdn/font/'.length)}`);
  }
  if (path === '/cdn/fonts.css') {
    return (await download(fonts + search)).toString().replaceAll('https://fonts.gstatic.com/s/', './font/');
  }
  if (path === '/cdn/stars.svg') return badge;
  if (path === '/api/views.json') return '{"views":291}';
  if (path === '/api/votes.json') return '{"counts":{}}';
  if (path.startsWith('/cdn/')) {
    const name = path.slice('/cdn/'.length);
    return Object.hasOwn(cdns, name) ? download(cdns[name]) : readFile(resolve(assets, name));
  }
  const body = await readFile(resolve(sides[side], `.${path}`));
  if (!path.endsWith('.html') && !path.endsWith('.js')) return body;
  return body.toString()
    .replaceAll(fonts, `/${side}/cdn/fonts.css`)
    .replaceAll(/https:\/\/cdn\.tailwindcss\.com(?=["'])/g, `/${side}/cdn/tailwind.js`)
    .replaceAll(cdns['echarts.js'], `/${side}/cdn/echarts.js`)
    .replaceAll(/https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/assets\//g, `/${side}/cdn/`)
    .replaceAll(/https:\/\/img\.shields\.io\/[^"']+/g, `/${side}/cdn/stars.svg`)
    .replaceAll(/https:\/\/[^/"']+\.workers\.dev/g, `/${side}`)
    .replaceAll(/\/api\/(views|votes)(?=['"`])/g, '/api/$1.json');
}

const server = createServer(async (req, res) => {
  const { pathname, search } = new URL(req.url, 'http://127.0.0.1');
  const [, side, ...parts] = pathname.split('/');
  const path = `/${parts.join('/')}`;
  try {
    assert(Object.hasOwn(sides, side));
    const type = mime[extname(path)];
    assert(type);
    const compress = /^(text\/|application\/json)/.test(type);
    const key = pathname.replace(`/${side}/cdn/`, '/cdn/') + search;
    if (!cache.has(key)) {
      cache.set(key, content(side, path, search).then((body) => compress ? zip(body) : body));
    }
    const body = await cache.get(key);
    res.writeHead(200, {
      'content-type': type, 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store',
      ...(compress && { 'content-encoding': 'gzip' }),
    });
    res.end(body);
  } catch (error) {
    if (pathname.endsWith('/favicon.ico')) return res.writeHead(204).end();
    res.writeHead(404).end(String(error));
  }
});

async function checkScreeningCalendar(page, requests, snap) {
  const { daily } = JSON.parse(await readFile(resolve(docs, 'screening_stats.json'), 'utf8'));
  const papers = JSON.parse(await readFile(resolve(docs, 'screened.json'), 'utf8'));
  const byDate = Map.groupBy(papers, (paper) => paper.screened_date);
  const dates = daily.map((row) => row.date);
  const [date] = dates.filter((day) => byDate.has(day))
    .sort((a, b) => byDate.get(a).length - byDate.get(b).length);
  const emptyDate = dates.find((day) => !byDate.has(day));
  assert(date && emptyDate, 'Expected days with and without listed papers');

  const loads = () => requests.filter((url) => url.endsWith('/screened.json')).length;
  assert.equal(loads(), 0, 'Screened papers loaded before a calendar day was picked');
  const calendar = page.getByRole('group', { name: 'Screening calendar' });
  const button = (day) => calendar.getByRole('button', { name: new RegExp(`^${day}:`) });
  const history = page.locator('#screening .hist-block');
  const status = history.getByRole('status');
  const list = history.getByRole('list');
  const selected = calendar.getByRole('button', { pressed: true });
  const day = button(date);
  const emptyDay = button(emptyDate);
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important }' });
  const resume = Promise.withResolvers();
  await page.route('**/screened.json', async (route) => {
    await resume.promise;
    await route.continue();
  });
  try {
    await day.click({ timeout: 5000 });
    await status.getByText('Loading screened papers…', { exact: false }).waitFor();
    assert.equal(await day.getAttribute('aria-pressed'), 'true');
    await day.click();
    assert.equal(await status.textContent(), '');
    await day.press('Enter');
  } finally {
    resume.resolve();
  }
  const expected = byDate.get(date).map((paper) => [paper.title, paper.url, paper.layer]);
  const links = list.getByRole('link');
  await links.first().waitFor();
  assert.match(await status.textContent(), new RegExp(`^${date}:`));
  assert.deepEqual(await links.evaluateAll((nodes) => nodes.map((link) => [
    link.textContent, link.getAttribute('href'), link.nextElementSibling.textContent,
  ])), expected);
  assert.equal(await selected.count(), 1);
  await snap('screening-day', history);

  await emptyDay.click();
  await status.getByText('No papers listed for this day.', { exact: false }).waitFor();
  assert.equal(await links.count(), 0);
  assert.equal(await day.getAttribute('aria-pressed'), 'false');
  assert.equal(await emptyDay.getAttribute('aria-pressed'), 'true');
  await snap('screening-empty', history);

  await emptyDay.press('Space');
  assert.equal(await selected.count(), 0);
  assert.equal(await status.textContent(), '');
  assert.equal(loads(), 1, 'Expected to reuse the first calendar request');
}

async function visit(side, name, { profile, viewport = { width: 1440, height: 960 }, theme = 'dark', deviceScaleFactor = 1, run = 0 } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor, reducedMotion: 'reduce' });
  const errors = [];
  const requests = [];
  try {
    const page = await context.newPage();
    await context.route((url) => url.origin !== origin, (route) => route.abort());
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('request', (request) => requests.push(request.url()));
    page.on('requestfailed', (request) => errors.push(`${request.url()} ${request.failure()?.errorText}`));
    page.on('response', (response) => { if (!response.ok()) errors.push(`${response.status()} ${response.url()}`); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    if (profile) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...profiles[profile] });
    await cdp.send('Performance.enable');
    await page.addInitScript((theme) => {
      localStorage.setItem('aeas-theme', theme);
      window.paint = {};
      for (const [type, key] of [['paint', 'fcp'], ['largest-contentful-paint', 'lcp']]) {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (type !== 'paint' || entry.name === 'first-contentful-paint') {
              window.paint[key] = entry.startTime;
              if (key === 'lcp') window.paint.lcpElement = entry.element?.id || entry.element?.className;
            }
          }
        }).observe({ type, buffered: true });
      }
    }, theme);
    await page.goto(`${origin}/${side}/${name}.html`, { waitUntil: 'load', timeout: 45000 });
    if (name === 'index') {
      await page.waitForFunction(() => document.querySelector('.hero-banner').naturalWidth > 0);
      await page.waitForFunction(() => document.querySelector('#funnelCap').textContent.includes('latest full run'));
    } else {
      await page.locator('#cards .card-title').first().waitFor({ timeout: 45000 });
    }
    const snap = async (label, locator) => {
      if (!shots) return;
      const path = `${shots}/${side}-${name}-${viewport.width}-${theme}-${label}.png`;
      if (locator) {
        await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await locator.screenshot({ path, animations: 'disabled' });
      } else await page.screenshot({ path, animations: 'disabled' });
    };
    if (calendarOnly) {
      await checkScreeningCalendar(page, requests, snap);
      assert.deepEqual(errors, []);
      return { name, viewport, theme };
    }
    await page.waitForFunction(() => [...document.fonts].some((font) => font.family === 'Inter' && font.status === 'loaded'));
    await page.waitForLoadState('networkidle');
    const sample = await page.evaluate(() => {
      const [nav] = performance.getEntriesByType('navigation');
      const resources = [...performance.getEntriesByType('resource'), nav];
      const bytes = resources.reduce((sum, resource) => sum + resource.transferSize, 0);
      return { ...window.paint, bytes, load: nav.loadEventEnd, resources: resources.map((r) => [new URL(r.name).pathname, r.transferSize, Math.round(r.responseEnd)]) };
    });
    assert(sample.fcp > 0 && sample.lcp > 0 && sample.load > 0, JSON.stringify(sample));
    assert.equal(await page.locator('html').evaluate((el) => el.classList.contains('dark')), theme === 'dark');
    assert.deepEqual(errors, []);
    if (profile) {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return { side, name, profile, run, ...sample, main: Object.fromEntries(metrics.filter((m) => /^(Task|Script|Layout|RecalcStyle)Duration$/.test(m.name)).map((m) => [m.name, Math.round(m.value * 1000)])) };
    }
    await page.addStyleTag({ content: 'html { scroll-behavior: auto !important }' });
    await snap('top');
    if (name === 'index') {
      const chartLoads = () => requests.filter((url) => /\/cdn\/echarts\.js$|\/papers\.json$/.test(url)).length;
      const hidden = side === 'after' ? await page.addStyleTag({ content: '#vz-year { display: none }' }) : null;
      if (hidden) assert.equal(chartLoads(), 0, 'Charts loaded before they were near');
      await page.locator('#stats').scrollIntoViewIfNeeded();
      if (hidden) {
        await page.waitForFunction(() => window.echarts?.getInstanceByDom(document.querySelector('#vz-sun')));
        assert.equal(await page.locator('#vz-year').locator('canvas').count(), 0, 'Hidden chart initialized at zero size');
        await hidden.evaluate((node) => node.remove());
      }
      for (const id of chartIds) {
        const chart = page.locator(`#${id}`);
        await page.waitForFunction((id) => {
          const el = document.getElementById(id);
          const instance = window.echarts?.getInstanceByDom(el);
          const canvas = el.querySelector('canvas');
          if (!instance?.getOption()?.series[0].data.length || !canvas || !instance.getZr().animation.isFinished()) return false;
          if (instance.getWidth() !== el.clientWidth || instance.getHeight() !== el.clientHeight) return false;
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          return pixels.some((alpha, i) => i % 4 === 3 && alpha > 0);
        }, id, { timeout: 15000 });
        await snap(id, chart);
      }
      assert.equal(chartLoads(), 2, 'Expected one request each for ECharts and its data');
      if (hidden && !shots) {
        const year = page.locator('#vz-year');
        const style = () => year.evaluate((el) => window.echarts.getInstanceByDom(el).getOption().yAxis[0].axisLabel.color);
        const color = await style();
        await page.locator('#themeToggle').click();
        assert.notEqual(await style(), color);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => {
          const el = document.querySelector('#vz-year');
          return el.clientWidth > 0 && window.echarts.getInstanceByDom(el).getWidth() === el.clientWidth;
        });
      }
      for (const figure of await page.locator('.fig img').all()) {
        await figure.scrollIntoViewIfNeeded();
        await figure.evaluate((img) => img.decode());
        await snap(await figure.getAttribute('alt').then((alt) => alt.replaceAll(' ', '-')), figure);
      }
    }
    assert.deepEqual(errors, []);
    return { side, name, viewport, theme, charts: name === 'index' ? chartIds : [] };
  } finally {
    await context.close();
  }
}

await Promise.all(Object.values(cdns).map(download));
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  console.log(JSON.stringify({ chrome: browser.version(), profiles }));
  if (shots) await mkdir(shots, { recursive: true });
  for (const side of Object.keys(sides)) {
    for (const name of pages) {
      for (const theme of shots ? ['dark', 'light'] : ['dark']) {
        for (const width of shots ? [1440, 390] : [1440]) {
          console.log(JSON.stringify(await visit(side, name, { theme, viewport: { width, height: width < 500 ? 844 : 960 }, deviceScaleFactor: width < 500 ? 2 : 1 })));
        }
      }
    }
  }
  for (const profile of Object.keys(profiles)) {
    for (const name of pages) {
      for (let run = 1; run <= trials; run++) {
        const order = Object.keys(sides);
        for (const side of run % 2 ? order : order.reverse()) console.log(JSON.stringify(await visit(side, name, { profile, run })));
      }
    }
  }
  if (calendarOnly) console.log(`submit-scenario: ${calendarScenario}`);
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
