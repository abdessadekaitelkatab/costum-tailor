// Checks an installed copy of the app started with --remote-debugging-port=9222:
// the window must show the platform (not an error page). Saves a screenshot.
// Usage: node smoke-test.mjs <screenshot.png>
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { siteUrl } = createRequire(import.meta.url)('./config.json');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

let page;
for (let i = 0; i < 60 && !page; i++) {
  await sleep(1000);
  const list = await fetch('http://127.0.0.1:9222/json').then((r) => r.json()).catch(() => []);
  page = list.find((t) => t.type === 'page' && t.url.startsWith(siteUrl));
}
if (!page) throw new Error('The app window did not open the platform');
await sleep(8000);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
let id = 0;
const send = (method, params = {}) => new Promise((ok, ko) => {
  const n = ++id;
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id === n) d.error ? ko(new Error(d.error.message)) : ok(d.result);
  });
  ws.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
const url = await evaluate('location.href');
const title = await evaluate('document.title');
const inputs = await evaluate('document.querySelectorAll("input").length');
const { data } = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(process.argv[2], Buffer.from(data, 'base64'));
console.log({ url, title, inputs });
ws.close();
if (!url.startsWith(siteUrl) || !/costum tailor/i.test(title)) throw new Error('Unexpected page in the app window');
