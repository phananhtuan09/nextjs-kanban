import { expect, test } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  await request.post('/api/seed');
});

test('lưu và áp dụng lại bộ lọc trạng thái', async ({ page }) => {
  const viewName = `Đang làm ${Date.now()}`;

  await page.goto('/tasks');
  await expect(page.getByText(/Tìm thấy \d+ công việc/)).toBeVisible();
  await page.getByLabel('Lọc trạng thái').selectOption('in_progress');
  await expect(page).toHaveURL(/status=in_progress/);

  await page.getByRole('button', { name: 'Khung nhìn' }).click();
  await page.getByPlaceholder('Tên khung nhìn...').fill(viewName);
  await page.getByRole('button', { name: 'Lưu bộ lọc' }).click();
  await expect(
    page.getByText(`Đã lưu khung nhìn "${viewName}"`)
  ).toBeVisible();

  await page.getByRole('button', { name: 'Đóng menu khung nhìn' }).click();
  await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click();
  await expect(page).toHaveURL(/\/tasks$/);

  await page.getByRole('button', { name: 'Khung nhìn' }).click();
  await page
    .getByRole('button', { name: `Áp dụng khung nhìn ${viewName}` })
    .click();
  await expect(page).toHaveURL(/status=in_progress/);
  await expect(page.getByText('Trạng thái: Đang làm')).toBeVisible();

  await page.getByRole('button', { name: 'Khung nhìn' }).click();
  await page.getByRole('button', { name: `Xóa khung nhìn ${viewName}` }).click();
  await expect(
    page.getByText(`Đã xóa khung nhìn "${viewName}"`)
  ).toBeVisible();
});
