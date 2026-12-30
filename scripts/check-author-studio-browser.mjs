import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function checkStudioBrowser({ origin, cookieName, session, fixtureId }) {
  const profile = resolve('out/author-studio/chrome-' + Date.now());
  await mkdir(profile, { recursive: true });
  const browser = spawn(process.env.STUDIO_TEST_CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let socket;
  try {
    let port;
    for (let i = 0; i < 100; i++) {
      try { port = (await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0].trim(); break; }
      catch { await delay(100); }
    }
    assert.ok(port, 'Chrome did not start');
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    socket = new WebSocket(targets.find(({ type }) => type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let sequence = 0;
    const pending = new Map();
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      const receive = pending.get(message.id);
      if (receive) {
        pending.delete(message.id);
        receive(message);
      }
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error('Browser command timed out: ' + method)); }, 12_000);
      pending.set(id, ({ error, result }) => {
        clearTimeout(timeout);
        if (error) reject(new Error(error.message));
        else resolve(result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    };
    async function waitFor(expression, message = expression) {
      for (let i = 0; i < 100; i++) {
        try { if (await evaluate(expression)) return; } catch { /* A navigation may replace the document. */ }
        await delay(80);
      }
      assert.fail(message);
    }
    const navigate = async (path, heading) => {
      await call('Page.navigate', { url: origin + path });
      await waitFor('document.querySelector("main h1")?.textContent === ' + JSON.stringify(heading));
    };
    const width = (value) => call('Emulation.setDeviceMetricsOverride', { width: value, height: 1000, deviceScaleFactor: 1, mobile: false });
    async function click(selector) {
      const point = await evaluate(`(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        element.scrollIntoView({ block: 'center' });
        const bounds = element.getBoundingClientRect();
        return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      })()`);
      await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
      await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
    }
    function decideDialog(accept) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          socket.removeEventListener('message', listener);
          reject(new Error('Expected a browser confirmation'));
        }, 10_000);
        function listener({ data }) {
          const { method, params } = JSON.parse(data);
          if (method !== 'Page.javascriptDialogOpening') return;
          socket.removeEventListener('message', listener);
          clearTimeout(timeout);
          call('Page.handleJavaScriptDialog', { accept }).then(() => resolve(params.type), reject);
        }
        socket.addEventListener('message', listener);
      });
    }
    await call('Page.enable');
    await call('Network.enable');
    await call('Network.setCookie', { name: cookieName, value: session, url: origin, httpOnly: true, sameSite: 'Lax' });
    const axe = process.env.STUDIO_TEST_AXE ? await readFile(process.env.STUDIO_TEST_AXE, 'utf8') : undefined;
    for (const viewport of [390, 768, 1280]) {
      await width(viewport);
      for (const [path, heading] of [
        ['/admin', 'The Writing Desk'], ['/admin/poems', 'My poems'], ['/admin/poems?view=trash', 'Trash'], ['/admin/poems/new', 'A new poem'],
        ['/admin/poems/' + fixtureId + '/edit', 'Edit poem'],
      ]) {
        await navigate(path, heading);
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), `Page overflows at ${viewport}px: ${path}`);
        if (axe) {
          await evaluate(axe);
          const findings = await evaluate('window.axe.run({ runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } }).then(result => result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })))');
          assert.deepEqual(findings, [], `Accessibility scan at ${viewport}px: ${path}`);
        }
      }
    }

    await width(390);
    await navigate('/admin/poems/new', 'A new poem');
    await waitFor('document.querySelector("#poem-text")?.matches(":enabled")');
    await click('#poem-text');
    const verse = '  A quiet line\n\n\tCafé below';
    await call('Input.insertText', { text: verse });
    await waitFor('document.querySelector("form[data-desk-unsaved=true]") !== null');
    await click('#studio-tab-preview');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".studio-preview .verse-line")].map(line => line.textContent)'),
      ['  A quiet line', '', '\tCafé below']);
    assert.ok(await evaluate('document.querySelector("#studio-pane-write").getClientRects().length === 0'));

    const rejected = decideDialog(false);
    await Promise.all([click('nav[aria-label="The Writing Desk"] a[href="/admin/poems"]'), rejected]);
    assert.equal(await rejected, 'beforeunload');
    assert.equal(await evaluate('location.pathname'), '/admin/poems/new');
    const accepted = decideDialog(true);
    await Promise.all([call('Page.reload'), accepted]);
    await waitFor('document.querySelector(".studio-notice")?.textContent.includes("Recovered writing")');
    assert.equal(await evaluate('document.querySelector("#poem-text").value'), verse);
    await click('input[required]:not([type])');
    await call('Input.insertText', { text: 'Browser Studio Fixture' });
    await click('.studio-subjects input[type=search]');
    await call('Input.insertText', { text: 'gardens' });
    const gardenChoice = '[...document.querySelectorAll(".studio-subject-tree label")].find(label => label.textContent.trim() === "gardens")';
    await waitFor('Boolean(' + gardenChoice + ')');
    await evaluate('(' + gardenChoice + ').querySelector("input").click()');
    await waitFor('document.querySelector("[aria-label=\\"Remove gardens\\"]") !== null');
    await evaluate('document.querySelector("form button[type=submit]").click()');
    await waitFor('document.querySelector("main h1")?.textContent === "Poem published"');
    const publicPath = await evaluate('document.querySelector("main a.button.primary").getAttribute("href")');
    await navigate(publicPath, 'Browser Studio Fixture');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".verse-line")].map(line => line.textContent)'),
      ['  A quiet line', '', '\tCafé below']);
    assert.ok(await evaluate('[...document.querySelectorAll(".poem-collections a")].some(link => link.pathname.endsWith("/gardens"))'));

    await navigate('/admin/poems/' + fixtureId + '/edit', 'Edit poem');
    await waitFor('document.querySelector("#poem-text")?.matches(":enabled")');
    await click('#poem-text');
    await evaluate('document.querySelector("#poem-text").select()');
    await call('Input.insertText', { text: 'A browser revision\n\n  stays on the same page.' });
    await evaluate('document.querySelector("form button[type=submit]").click()');
    await waitFor('document.querySelector(".studio-notice")?.textContent.includes("Changes saved.")');
    await navigate('/poems/' + fixtureId, 'Retitled Fixture');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".verse-line")].map(line => line.textContent)'),
      ['A browser revision', '', '  stays on the same page.']);

    const editPath = '/admin' + publicPath + '/edit';
    await navigate(editPath, 'Edit poem');
    const deleteControl = '[...document.querySelectorAll("button:enabled")].find(button => button.textContent === "Delete poem")';
    await waitFor('Boolean(' + deleteControl + ')');
    await evaluate('(' + deleteControl + ').setAttribute("data-trash-test", "true")');
    const deleteButton = 'button[data-trash-test]';
    const canceledDelete = decideDialog(false);
    await Promise.all([click(deleteButton), canceledDelete]);
    assert.equal(await canceledDelete, 'confirm');
    assert.equal(await evaluate('location.pathname'), editPath);
    const confirmedDelete = decideDialog(true);
    await Promise.all([click(deleteButton), confirmedDelete]);
    assert.equal(await confirmedDelete, 'confirm');
    await waitFor('document.querySelector("main h1")?.textContent === "Trash"');
    assert.equal(await evaluate('fetch(' + JSON.stringify(publicPath) + ').then(response => response.status)'), 404);
    await click('button[aria-label="Restore Browser Studio Fixture"]');
    await waitFor('document.querySelector("main h1")?.textContent === "Edit poem"');
    await navigate(publicPath, 'Browser Studio Fixture');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".verse-line")].map(line => line.textContent)'),
      ['  A quiet line', '', '\tCafé below']);
    console.log('PASS: desktop, tablet, and phone layouts; live preview, draft recovery, browser publication, revision, deletion, and restoration.' +
      (axe ? ' No axe WCAG A/AA violations in the scanned views.' : ''));
  } finally {
    socket?.close();
    browser.kill();
  }
}
