// Tells Bing (and the other IndexNow engines: Yandex, Naver, Seznam, Yep)
// that the site changed, so they recrawl it within hours instead of weeks.
// Google does not take part in IndexNow; for it we rely on the sitemap.
//
// Runs from GitHub Actions after a push to main. Cloudflare needs a minute or
// two to deploy, so we first wait until the key file is live on the site.
import { readdirSync, readFileSync } from 'node:fs';

const HOST = 'hethereau-ledger.pages.dev';
const SITE = `https://${HOST}`;

const keyFile = readdirSync('public').find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error('No IndexNow key file in public/');
const key = readFileSync(`public/${keyFile}`, 'utf8').trim();
const keyLocation = `${SITE}/${keyFile}`;

const sitemap = readFileSync('public/sitemap.xml', 'utf8');
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function keyIsLive() {
  try {
    const res = await fetch(keyLocation, { cache: 'no-store' });
    return res.ok && (await res.text()).trim() === key;
  } catch {
    return false;
  }
}

let live = false;
for (let i = 0; i < 20 && !(live = await keyIsLive()); i++) await sleep(30_000);
if (!live) {
  console.log(`Key file not reachable at ${keyLocation}; skipping this time.`);
  process.exit(0);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation, urlList }),
});
console.log(`IndexNow: HTTP ${res.status} for ${urlList.join(', ')}`);
// 200 = accepted, 202 = accepted, key check pending. Anything else is worth a look,
// but never worth failing a deploy over.
if (res.status >= 400) console.log(await res.text());
