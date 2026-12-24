import { expect, test, type Page } from '@playwright/test';

/** 버전 표시·맨 위로 버튼(ADR-153), 세션 헤더 버튼 통일(ADR-154) */
const MAIN = '[data-panel="main"]';

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** 버튼에서 가장 가까운 세로 스크롤 영역의 위치 (채팅·페이지 공용) */
const scrollTops = (page: Page) =>
  page.locator(MAIN).evaluate((el) =>
    Math.max(0, ...[...el.querySelectorAll('*')].filter((e) => e.clientHeight > 300).map((e) => e.scrollTop)),
  );

test('채팅: 내려가면 맨 위로 버튼이 보이고, 누르면 맨 위로 간다', async ({ page }, info) => {
  await page.goto('/#scenario=home');
  const main = page.locator(MAIN);
  await expect(main.locator('[data-header-actions]')).toBeVisible();
  await main.evaluate((el) => {
    const s = [...el.querySelectorAll<HTMLElement>('*')].find((e) => e.clientHeight > 300 && e.scrollHeight > e.clientHeight + 300);
    if (!s) throw new Error('스크롤 영역 없음');
    s.scrollTop = s.scrollHeight;
  });
  const btn = main.locator('[data-scroll-top]');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAccessibleName('맨 위로');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/chrome-chat-${info.project.name}.png` });

  const bar = main.getByRole('toolbar', { name: '질문 이동' });
  if (await bar.isVisible()) {
    expect(overlaps((await btn.boundingBox())!, (await bar.boundingBox())!)).toBe(false);
  }
  await btn.click();
  await expect.poll(() => scrollTops(page)).toBeLessThan(5);
  await expect(btn).toBeHidden();
});

test('페이지: 긴 글에서도 맨 위로 간다', async ({ page }, info) => {
  await page.goto('/?platform=desktop');
  await page.getByRole('dialog', { name: '시작하기' }).getByRole('button', { name: /^API 키/ }).click();
  const input = page.getByLabel('Anthropic API 키');
  await input.fill('sk-ant-e2e-ok');
  await input.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '빈 페이지' }).click();
  const main = page.locator(MAIN);
  await main.locator('[data-page-editor] .cm-content').evaluate((el) => {
    const v = (el as unknown as { cmTile: { root: { view: { dispatch(s: unknown): void } } } }).cmTile.root.view;
    v.dispatch({ changes: { from: 0, insert: Array.from({ length: 80 }, (_, i) => `문단 ${i + 1} ${'긴 줄 '.repeat(60)}`).join('\n\n') } });
  });
  await expect(main.locator('[data-scroll-top]')).toBeHidden();
  await main.evaluate((el) => {
    const s = [...el.querySelectorAll<HTMLElement>('*')].find((e) => e.clientHeight > 300 && e.scrollHeight > e.clientHeight + 300);
    if (!s) throw new Error('스크롤 영역 없음');
    s.scrollTop = s.scrollHeight;
  });
  const btn = main.locator('[data-scroll-top]');
  await expect(btn).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/chrome-page-${info.project.name}.png` });
  // 끝까지 내렸을 때 마지막 줄이 버튼에 가리지 않는다
  const lastLine = (await main.locator('[data-page-editor] .cm-line').last().boundingBox())!;
  expect(overlaps((await btn.boundingBox())!, lastLine)).toBe(false);
  await btn.click();
  await expect.poll(() => scrollTops(page)).toBeLessThan(5);
  await expect(btn).toBeHidden();
});

test('세션 헤더 버튼은 높이가 같고 한 줄에 있다', async ({ page }) => {
  await page.goto('/#scenario=home');
  const actions = page.locator(`${MAIN} [data-header-actions]`);
  await expect(actions).toBeVisible();
  const boxes = await actions.locator('button:visible').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { h: Math.round(r.height), y: Math.round(r.y), right: r.right };
    }),
  );
  expect(boxes.length).toBeGreaterThan(1);
  expect(new Set(boxes.map((b) => b.h))).toEqual(new Set([32]));
  expect(new Set(boxes.map((b) => b.y)).size).toBe(1);
  for (const b of boxes) expect(b.right).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('사이드바: 베타 뱃지 없이 버전만 보인다', async ({ page }, info) => {
  await page.goto('/#scenario=home');
  if (info.project.name === 'mobile') await page.getByRole('button', { name: '세션 목록', exact: true }).click();
  await expect(page.locator('[data-app-version]').first()).toHaveText(/^v\d+\.\d+\.\d+/);
  await expect(page.getByText(/preview|beta/i)).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/chrome-sidebar-${info.project.name}.png` });
});

for (const scenario of ['split', 'popup']) {
  test(`좁은 헤더(${scenario}): 제목이 보이고 버튼이 헤더 밖으로 잘리지 않는다`, async ({ page }, info) => {
    await page.goto(`/#scenario=${scenario}`);
    await expect(page.locator('[data-header-actions]').last()).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/chrome-${scenario}-${info.project.name}.png` });
    const headers = await page.locator('header:has([data-header-actions])').evaluateAll((els) =>
      els.map((el) => {
        const h = el.getBoundingClientRect();
        return {
          title: el.querySelector('h1')!.getBoundingClientRect().width,
          outside: [...el.querySelectorAll('[data-header-actions] button')].filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && (r.right > h.right || r.left < h.left);
          }).length,
        };
      }),
    );
    expect(headers.length).toBeGreaterThan(0);
    for (const h of headers) {
      expect(h.title).toBeGreaterThanOrEqual(80);
      expect(h.outside).toBe(0);
    }
  });
}

test('질문 이동 직후 맨 위로를 눌러도 현재 질문 번호가 고정되지 않는다', async ({ page }) => {
  await page.goto('/#scenario=home');
  const main = page.locator(MAIN);
  const bar = main.getByRole('toolbar', { name: '질문 이동' });
  await expect(bar).toBeVisible();
  const active = () => bar.evaluate((el) => /(\d+|–)\/\d+/.exec(el.textContent ?? '')?.[0]);
  // 맨 위에서의 번호
  await main.locator('[data-scroll]').evaluate((el) => { el.scrollTop = 0; });
  await page.waitForTimeout(200);
  const atTop = await active();
  await main.locator('[data-scroll]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(main.locator('[data-scroll-top]')).toBeVisible();
  await expect.poll(active).not.toBe(atTop);
  // 이동의 고정 시간(0.7초) 안에 바로 누른다
  await main.evaluate((el) => {
    el.querySelector<HTMLElement>('[role="toolbar"] button[aria-label*="이전"]')!.click();
    el.querySelector<HTMLElement>('[data-scroll-top]')!.click();
  });
  await page.waitForTimeout(1200);
  expect(await scrollTops(page)).toBeLessThan(5);
  expect(await active()).toBe(atTop);
});

/** 응답이 끝나지 않고 이어지는 가짜 provider를 넣는다 */
async function holdProvider(page: Page) {
  await page.routeWebSocket('**/*', (socket) => socket.close());
  await page.addInitScript(() => {
    localStorage.setItem('branch.profile', 'local');
    localStorage.setItem('octobooks.locale', 'ko');
  });
  await page.goto('/?platform=desktop');
  await expect(page.locator('main')).toBeVisible();
  await page.evaluate(async () => {
    const path = performance.getEntriesByType('resource').map((e) => e.name).find((n) => new URL(n).pathname === '/src/app/store.ts')!;
    const { actions, registry } = await import(path);
    actions().updateSettings({ setupDone: true, defaultProviderId: 'anthropic-api' });
    actions().setConnection('anthropic-api', { enabled: true, status: 'ready' });
    registry.register({
      id: 'anthropic-api', label: 'Hold test', available: async () => ({ status: 'ready' }),
      async *stream() {
        yield { type: 'delta', text: Array.from({ length: 80 }, (_, i) => `${i + 1}번째 문단입니다.`).join('\n\n') };
        await new Promise<void>(() => {});
      },
    });
  });
}

test('응답 중에도 맨 위로 버튼은 좁은 폭에서 응답 중 표시·툴바와 겹치지 않는다', async ({ page }) => {
  await holdProvider(page);
  await page.evaluate(async () => {
    const path = performance.getEntriesByType('resource').map((e) => e.name).find((n) => new URL(n).pathname === '/src/app/store.ts')!;
    const { actions } = await import(path);
    actions().newRootSession('hold');
    actions().sendMessage('hold', '길게 설명해줘');
  });
  const main = page.locator(MAIN);
  const btn = main.locator('[data-scroll-top]');
  const indicator = main.getByRole('button', { name: '응답 중… 클릭하면 맨 아래로' });
  const bar = main.getByRole('toolbar', { name: '질문 이동' });
  await expect(main.getByText('80번째 문단입니다.')).toBeAttached();
  for (const width of [240, 300, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await main.locator('[data-scroll]').evaluate((el) => { el.scrollTop = 900; });
    await expect(btn).toBeVisible();
    await expect(indicator).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/chrome-responding-${width}.png` });
    const b = (await btn.boundingBox())!;
    expect(overlaps(b, (await indicator.boundingBox())!), `${width}px 응답 중 표시`).toBe(false);
    expect(overlaps(b, (await bar.boundingBox())!), `${width}px 툴바`).toBe(false);
  }
  await btn.click();
  await expect.poll(() => scrollTops(page)).toBeLessThan(5);
  await page.waitForTimeout(300);
  expect(await scrollTops(page)).toBeLessThan(5);
});

test('페이지 정리 중에도 좁은 헤더에서 버튼이 잘리지 않는다', async ({ page }) => {
  await holdProvider(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '빈 페이지' }).click();
  const main = page.locator(MAIN);
  await main.getByLabel('페이지 본문 (마크다운)').fill('# 제목\n\n본문입니다.');
  await page.keyboard.press('Escape');
  await main.getByRole('button', { name: /AI.*정리/ }).click();
  const busy = main.getByRole('button', { name: /정리 중/ });
  await expect(busy).toBeVisible();
  await page.screenshot({ path: 'test-results/chrome-organizing-390.png' });
  for (const b of await main.locator('header [data-header-actions] button:visible').all()) {
    const r = (await b.boundingBox())!;
    expect(r.height).toBe(32);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(390);
  }
});
