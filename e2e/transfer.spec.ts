import { expect, test } from '@playwright/test';

/** 내보내기 · 가져오기 (ADR-152): 학습을 골라 zip 저장 → 같은 zip에서 골라 가져오기 */
test('내보내기·가져오기: 학습 고르기 → zip 저장 → 가져오기', async ({ page }, info) => {
  // 데스크톱(로컬 저장) 화면: 웹은 PC 미러라 PC 연결이 필요하다
  await page.goto('/?platform=desktop#scenario=home');
  await page.getByRole('banner').getByRole('button', { name: '내보내기 · 가져오기' }).click();
  const dialog = page.getByRole('dialog');
  const tree = dialog.getByTestId('transfer-tree');
  const exportBtn = dialog.getByRole('button', { name: '내보내기', exact: true });
  await expect(exportBtn).toBeDisabled();

  // 모두 선택 → 모두 해제 → 첫 학습만 고르기
  await dialog.getByRole('button', { name: '모두 선택' }).click();
  await expect(exportBtn).toBeEnabled();
  await dialog.getByRole('button', { name: '모두 해제' }).click();
  await expect(exportBtn).toBeDisabled();
  await tree.getByRole('checkbox').first().check();
  await expect(dialog).toContainText(/학습 1개 · 세션 \d+개/);

  // 펼치면 하위 세션도 체크되어 있다
  await tree.getByRole('button', { name: '펼치기' }).first().click();
  const boxes = tree.getByRole('checkbox');
  expect(await boxes.count()).toBeGreaterThan(1);
  await expect(boxes.nth(1)).toBeChecked();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  await page.screenshot({ path: `test-results/transfer-${info.project.name}.png` });

  const [zip] = await Promise.all([page.waitForEvent('download'), exportBtn.click()]);
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);
  await expect(dialog.getByRole('status')).toContainText('zip으로 저장했어요');

  // 가져오기 탭: 파일을 고르면 담긴 학습이 모두 체크된 채 보인다
  await dialog.getByRole('radio', { name: '가져오기' }).click();
  await dialog.locator('input[type=file]').setInputFiles((await zip.path())!);
  await expect(dialog).toContainText('학습 1개');
  await expect(dialog.getByTestId('transfer-tree').getByRole('checkbox').first()).toBeChecked();
  await dialog.getByRole('button', { name: '가져오기', exact: true }).click();
  await expect(dialog.getByTestId('transfer-result')).toContainText(/추가 0 · 갱신 0 · 유지 \d+/);
  await expect(dialog.getByRole('status')).toContainText('학습 1/1개를 가져왔어요');

  await dialog.getByRole('button', { name: '열기' }).click();
  await expect(dialog).toBeHidden();
});
