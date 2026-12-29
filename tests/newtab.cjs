// 使用已安装 Playwright 和 Chromium 的 Node 环境运行 node tests/newtab.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function run() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    viewport: { width: 1366, height: 768 },
    args: ['--disable-extensions-except=' + root, '--load-extension=' + root, '--disable-background-networking']
  });
  try {
    context.setDefaultTimeout(5000);
    const errors = [];
    context.on('weberror', error => {
      console.error(error.error());
      errors.push(error.error().message);
    });
    const requests = [];
    // 拦截联想与实际导航，204 保留测试页
    await context.route(/^https?:/, async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.isNavigationRequest()) return route.fulfill({ status: 204 });
      const q = url.searchParams.get('q') ?? url.searchParams.get('wd') ?? url.searchParams.get('query');
      requests.push([url.hostname, q]);
      if (q === 'slow' || q === 'dismiss') await pause(400);
      const words = Array.from({ length: 6 }, (_, i) => q + ' ' + i);
      await route.fulfill({ json: [q, words] }).catch(() => {});
    });

    async function newTab() {
      const tab = await context.newPage();
      await tab.goto('chrome://newtab/');
      await tab.waitForSelector('#engineChipName:not(:text-is("Default"))');
      assert.match(tab.url(), /^chrome-extension:\/\//);
      return tab;
    }

    async function submit(tab, text) {
      await tab.fill('#mainInput', text);
      const target = tab.waitForRequest(r => r.isNavigationRequest());
      await tab.press('#mainInput', 'Enter');
      return (await target).url();
    }

    async function checkPanel(panel, selected) {
      await page.locator(panel).evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      const box = await page.locator(panel).boundingBox();
      const { width, height } = page.viewportSize();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
        panel + ' overflow ' + JSON.stringify(box));
      const corner = await page.locator('#themeToggleBtn').boundingBox();
      assert.ok(box.x + box.width <= corner.x || box.y + box.height <= corner.y || box.y >= corner.y + corner.height,
        panel + ' overlaps settings');
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), height);
      if (selected) {
        const card = await page.locator('#omnibarCard').boundingBox();
        assert.ok(Math.abs(box.x - card.x) < 1 && Math.abs(box.width - card.width) < 1,
          panel + ' not aligned with search box');
        const row = await page.locator(selected).boundingBox();
        assert.ok(row.y >= box.y && row.y + row.height <= box.y + box.height);
      }
    }

    async function resizeWithSelection(width, height, panel, selected) {
      await page.setViewportSize({ width, height });
      // 等待网格和快捷栏的 ResizeObserver 完成布局
      await page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await checkPanel(panel, selected);
    }

    const page = await newTab();
    const input = page.locator('#mainInput');
    const popover = page.locator('#searchSuggestionsPopover');
    const store = () => page.evaluate(() => chrome.storage.local.get(null));
    const select = async key => {
      await page.click('#engineSelectorChip');
      await page.click('[data-engine="' + key + '"]');
    };
    for (const text of ['slow', 'dismiss']) {
      const sent = page.waitForRequest(r => r.url().endsWith('q=' + text));
      await input.fill(text);
      await sent;
      if (text === 'slow') await input.fill('fast');
      else await input.press('Escape');
      await pause(500);
      if (text === 'slow') assert.equal(await page.locator('.suggestion-text').first().innerText(), 'fast 0');
      else assert.equal(await popover.isVisible(), false);
    }
    await input.fill('中文');
    await input.dispatchEvent('compositionstart');
    const consumed = await input.evaluate(el => !el.dispatchEvent(new KeyboardEvent('keydown',
      { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })));
    assert.equal(consumed, false);
    await input.dispatchEvent('compositionend');
    await input.fill('/bili 旅行');
    assert.equal(await page.locator('.palette-cmd-tag').innerText(), '/bili');
    assert.equal(new URL(await submit(page, '/bili 旅行 攻略')).searchParams.get('keyword'), '旅行 攻略');
    console.log('通过 联想乱序、Esc、输入法事件、带参数指令');

    const layouts = [
      [1366, 768, 720], [800, 600, 600], [390, 700, 351], [640, 360, 592], [420, 260],
      [1024, 768, 617], [1536, 864, 771], [1920, 1080, 880], [2560, 1440, 880]
    ];
    for (const [width, height, expectedWidth] of layouts) {
      await page.setViewportSize({ width, height });
      const card = await page.locator('#omnibarCard').boundingBox();
      if (expectedWidth) {
        assert.ok(Math.abs(card.width - expectedWidth) < 1, width + 'px: ' + card.width);
        assert.ok(Math.abs(card.x * 2 + card.width - width) < 1);
      }
      const fontSize = await input.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      assert.ok(fontSize >= 16 && fontSize <= 18);
      const beforeOpen = await input.boundingBox();
      await input.fill('/');
      await input.press('ArrowUp');
      await checkPanel('#slashPalette', '#paletteList .selected');
      assert.ok(Math.abs((await input.boundingBox()).y - beforeOpen.y) <= 2.1);
      await input.press('Escape');
      await page.click('#bentoBtn');
      await checkPanel('#bentoMenu');
      await page.click('#bentoAddToggleBtn');
      await checkPanel('#bentoMenu');
      await page.click('#bentoCancelBtn');
      await page.click('#engineSelectorChip');
      await checkPanel('#engineMenu');
      await page.click('#themeToggleBtn');
      await checkPanel('#themeSettings');
      await page.keyboard.press('Escape');
    }
    await input.fill('/');
    await input.press('ArrowUp');
    const command = '#paletteList .selected';
    await resizeWithSelection(800, 521, '#slashPalette', command);
    const y = (await input.boundingBox()).y;
    await resizeWithSelection(800, 520, '#slashPalette', command);
    assert.ok(Math.abs((await input.boundingBox()).y - y) < 2);
    await resizeWithSelection(420, 260, '#slashPalette', command);
    await input.press('Escape');
    await page.setViewportSize({ width: 1366, height: 768 });
    await input.fill('results');
    await popover.waitFor();
    await input.press('ArrowUp');
    await checkPanel('#searchSuggestionsPopover', '#suggestionsList .selected');
    await resizeWithSelection(640, 360, '#searchSuggestionsPopover', '#suggestionsList .selected');
    assert.equal(await input.inputValue(), 'results 5');
    await page.setViewportSize({ width: 1366, height: 768 });
    console.log('通过 自适应比例、弹层边界与缩放时的键盘选择');

    const count = requests.length;
    for (const [text, url] of [
      ['http://localhost:5173/', 'http://localhost:5173/'], ['localhost:8080', 'http://localhost:8080/'],
      ['192.168.1.1:80', 'http://192.168.1.1/'], ['[::1]:9000', 'http://[::1]:9000/'],
      ['example.com:8443?q=abc', 'https://example.com:8443/?q=abc']
    ]) {
      await input.fill(text);
      await pause(100);
      assert.equal(await submit(page, text), url);
    }
    await select('github');
    await input.fill('repo test');
    await pause(150);
    assert.equal(requests.length, count);
    assert.equal(await submit(page, 'repo test'), 'https://github.com/search?q=repo%20test');
    await input.fill('');
    await page.click('#engineSelectorChip');
    await page.click('#customEngineAddBtn');
    await page.fill('#customEngineNameInput', '本地引擎');
    await page.fill('#customEngineUrlInput', 'https://test.invalid/search?q=%s');
    await page.click('#customEngineSaveBtn');
    await page.waitForSelector('#customEngineForm', { state: 'hidden' });
    assert.equal(await page.locator('#engineChipName').innerText(), '本地引擎');
    await input.fill('custom test');
    await pause(120);
    assert.equal(requests.length, count);
    assert.equal(await submit(page, 'custom test'), 'https://test.invalid/search?q=custom%20test');
    console.log('通过 网址、GitHub 与自定义引擎路由和联想隔离');

    await page.evaluate(() => chrome.storage.local.set({ enable_search_suggestions: false }));
    await page.reload();
    await page.waitForSelector('#engineChipName:text-is("本地引擎")');
    const other = await newTab();
    assert.equal(await page.isChecked('#searchSuggestionsSwitch'), false);
    assert.equal(await other.isChecked('#searchHistorySwitch'), false);
    await select('google');
    await other.waitForSelector('#engineChipName:text-is("Google")');
    await submit(page, 'off');
    assert.ok(!(await store()).search_history.includes('off'));
    await page.click('#themeToggleBtn');
    await page.check('#searchHistorySwitch');
    await page.check('#darkModeSwitch');
    await other.waitForFunction(() => document.querySelector('#searchHistorySwitch').checked &&
      document.documentElement.dataset.themeMode === 'dark');
    await page.keyboard.press('Escape');
    await Promise.all([submit(page, 'first'), submit(other, 'second')]);
    assert.deepEqual((await store()).search_history.slice(0, 2).sort(), ['first', 'second']);
    await input.fill('fir');
    await page.waitForSelector('.suggestion-text:text-is("first")');
    await pause(120);
    assert.equal(requests.length, count);
    await page.click('.suggestion-delete-btn');
    await other.waitForFunction(async () => !(await chrome.storage.local.get('search_history')).search_history.includes('first'));
    await other.fill('#mainInput', 'fir');
    assert.equal(await other.locator('#searchSuggestionsPopover').isVisible(), false);

    await Promise.all([page, other].map(async (tab, index) => {
      await tab.click('#bentoBtn');
      await tab.click('#bentoAddToggleBtn');
      await tab.fill('#shortcutNameInput', '<b>Tab' + index + '</b>');
      await tab.fill('#shortcutUrlInput', 'https://example.com/' + index);
      await tab.fill('#shortcutIconInput', '⭐');
      await tab.click('#bentoSaveBtn');
    }));
    for (const tab of [page, other]) {
      await tab.waitForFunction(() => document.querySelectorAll('.bento-app-name').length === 2);
      assert.deepEqual((await tab.locator('.bento-app-name').allTextContents()).sort(), ['<b>Tab0</b>', '<b>Tab1</b>']);
    }
    console.log('通过 旧版隐私偏好、跨页同步、并发历史和捷径写入、名称原文显示');
    await page.keyboard.press('Escape');
    await page.click('#themeToggleBtn');
    await page.check('#searchSuggestionsSwitch');
    await other.waitForFunction(() => document.querySelector('#searchSuggestionsSwitch').checked);
    await page.keyboard.press('Escape');
    await input.fill('sync');
    await page.waitForSelector('.suggestion-text:text-is("sync 0")');
    const before = requests.length;
    await submit(other, 'sync history');
    await page.waitForSelector('.is-history .suggestion-text:text-is("sync history")');
    await pause(120);
    assert.equal(requests.length, before);
    await input.fill('<i>text</i>');
    await page.waitForSelector('.suggestion-text:text-is("<i>text</i> 0")');
    assert.equal(await page.locator('.suggestion-text i').count(), 0);
    await input.fill('');
    for (const [key, host] of [['bing', 'api.bing.com'], ['baidu', 'suggestion.baidu.com']]) {
      await select(key);
      await input.fill('check-' + key);
      await page.waitForSelector('.suggestion-text:text-is("check-' + key + ' 0")');
      assert.deepEqual(requests.at(-1), [host, 'check-' + key]);
      await input.fill('');
    }
    console.log('通过 历史同步不触发联想、联想原文显示、必应与百度请求路由');
    await input.fill('old');
    await page.waitForSelector('.suggestion-text:text-is("old 0")');
    await input.fill('slow');
    assert.equal(await page.locator('#suggestionsList').evaluate(el => el.inert), true);
    await input.press('ArrowDown');
    assert.equal(await input.inputValue(), 'slow');
    await input.press('Escape');
    await input.fill('');
    await input.press('Escape');
    for (const [cmd, url] of [['/bm', 'chrome://bookmarks/'], ['/hist', 'chrome://history/']]) {
      const opened = context.waitForEvent('page');
      await input.fill(cmd);
      await input.press('Enter');
      const tab = await opened;
      await tab.waitForURL(url);
      await tab.close();
    }
    console.log('通过 精简权限后的书签和历史页面跳转');

    await other.close();
    const data = Array.from({ length: 12 }, (_, index) => ({
      id: 'site' + index, url: 'https://example.invalid/' + index, name: '站点' + index,
      icon: index === 0 ? '' : index === 11 ? 'https://icon.invalid/explicit.png' : '🌿'
    }));
    await page.evaluate(items => chrome.storage.local.set({
      custom_shortcuts: items, enable_online_suggestions: false, search_history: ['local one', 'local two']
    }), data);
    const initialRequests = requests.length;
    await page.reload();
    await page.waitForSelector('#engineChipName:not(:text-is("Default"))');
    const strip = page.locator('#shortcutStrip');
    assert.equal(await strip.isVisible(), false);
    assert.equal(await page.locator('#bentoGrid > *').count(), 0);
    const synced = await newTab();
    async function mode(name) {
      await page.click('#themeToggleBtn');
      await page.check('[name=shortcutMode][value=' + name + ']');
      await page.keyboard.press('Escape');
      await synced.waitForFunction(value =>
        document.querySelector('input[name=shortcutMode]:checked').value === value, name);
    }
    await mode('quick');
    await strip.waitFor();
    assert.equal(await strip.locator('a').count(), 7);
    await input.fill('local');
    const first = await page.locator('.suggestion-item').first().elementHandle();
    await input.fill('local o');
    assert.ok(await first.evaluate(row => row === document.querySelector('.suggestion-item')));
    assert.ok(await strip.isVisible());
    await mode('auto');
    assert.equal(await strip.isVisible(), false);
    await input.fill('');
    await strip.waitFor();
    await page.reload();
    await strip.waitFor();
    await page.setViewportSize({ width: 390, height: 700 });
    await page.waitForFunction(() => document.querySelectorAll('#shortcutStrip a').length === 3);
    await pause(350);
    assert.equal(await strip.evaluate(el => el.getAnimations().length), 0);
    assert.equal(requests.length, initialRequests);
    await page.click('.shortcut-more');
    await checkPanel('#bentoMenu');
    assert.equal(await page.locator('#bentoGrid a').count(), 12);
    await page.locator('#bentoGrid a').last().scrollIntoViewIfNeeded();
    await pause(250);
    assert.deepEqual(requests.slice(initialRequests), [['icon.invalid', null]]);
    await page.keyboard.press('Escape');
    await mode('minimal');
    assert.equal(await strip.isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await input.fill('local');
    await page.waitForSelector('.suggestion-text:text-is("local one")');
    assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    assert.deepEqual(errors, []);
    console.log('通过 三种展示模式、跨页与重载、行复用、图标按需加载及减少动态效果');
  } finally {
    await context.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
