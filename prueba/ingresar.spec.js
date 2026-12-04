const { test, expect } = require('@playwright/test');

/* Abre la app como un teléfono nuevo: sin datos guardados y sin hablarle
   a la base. Tiene que llegar a Ingresar, con mail y contraseña. */
test('un teléfono nuevo abre en Ingresar', async ({ page }) => {
  const errores = [];
  const escrituras = [];
  page.on('pageerror', e => errores.push(String(e)));
  await page.route('**/*supabase.co/**', route => {
    if (route.request().method() !== 'GET') escrituras.push(route.request().method() + ' ' + route.request().url());
    return route.abort();
  });

  await page.goto('/');
  await expect(page.locator('#le')).toBeVisible();
  await expect(page.locator('#lp')).toHaveAttribute('type', 'password');
  await expect(page.locator('[data-act="donubelogin"]')).toHaveText(/ingresar/i);
  await expect(page.locator('.wordsub')).toHaveText(/finanzas de la familia/i);

  expect(errores, errores.join('\n')).toEqual([]);
  expect(escrituras, 'no hay que escribir en la base').toEqual([]);
});
