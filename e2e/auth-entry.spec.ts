import { expect, test, type Page } from '@playwright/test'

const PASSWORD = 'Password123!'
const REP = '09125555555'

async function login(page: Page, mobile: string, password = PASSWORD) {
  await page.goto('/login')
  await page.getByTestId('login-mobile').fill(mobile)
  await page.getByTestId('login-password').fill(password)
  await page.getByTestId('login-submit').click()
}

/** Real referral code of the seeded representative, read from their referrals page. */
async function referralCode(page: Page) {
  await login(page, REP)
  await expect(page).not.toHaveURL(/\/login$/, { timeout: 20_000 })
  await page.goto('/dashboard/representative/referrals')
  const link = page.locator('a[href*="/register?ref="]').first()
  await expect(link).toBeVisible({ timeout: 20_000 })
  const code = new URL((await link.getAttribute('href'))!).searchParams.get('ref')!
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.context().clearCookies()
  return code
}

function uniqueMobile() {
  return `0935${String(Date.now()).slice(-7)}`
}

async function fillRegisterForm(page: Page, name: string, mobile: string) {
  const inputs = page.locator('form input')
  await inputs.nth(0).fill(name)
  await inputs.nth(1).fill(mobile)
  await inputs.nth(2).fill(PASSWORD)
  await inputs.nth(3).fill(PASSWORD)
}

test.describe('ورود اول، ثبت‌نام از داخل صفحهٔ ورود', () => {
  test('مسیر کامل کاربر جدید: لندینگ → ورود → ثبت‌نام → کد معرف → داشبورد → ورود دوباره', async ({ page }) => {
    const code = await referralCode(page)
    const mobile = uniqueMobile()

    await page.goto('/')
    await page.getByTestId('hero-login').click()
    await expect(page).toHaveURL(/\/login$/)

    await page.getByTestId('login-register').click()
    await expect(page).toHaveURL(/\/register$/)
    await page.getByTestId('register-ref-code').fill(code)
    await page.getByTestId('register-ref-continue').click()
    await expect(page).toHaveURL(new RegExp(`/register\\?ref=${code}$`))

    await fillRegisterForm(page, 'کاربر تست ورود', mobile)
    await page.locator('form button[type=submit]').click()
    await expect(page).toHaveURL(/\/dashboard\/representative/, { timeout: 20_000 })

    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
    await page.context().clearCookies()
    await login(page, mobile)
    await expect(page).toHaveURL(/\/dashboard\/representative/, { timeout: 20_000 })
  })

  test('کاربر قبلی از لندینگ وارد می‌شود و بعد دکمهٔ ورود او را به داشبورد می‌برد', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('nav-login').click()
    await page.getByTestId('login-mobile').fill(REP)
    await page.getByTestId('login-password').fill(PASSWORD)
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard\//, { timeout: 20_000 })

    await page.goto('/')
    await page.getByTestId('nav-login').click()
    await expect(page).toHaveURL(/\/dashboard\//, { timeout: 20_000 })
  })

  test('رمز اشتباه خطا می‌دهد و دکمهٔ ثبت‌نام در دسترس می‌ماند', async ({ page }) => {
    await login(page, REP, 'wrong-password')
    await expect(page.getByText('ورود ناموفق بود')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
    await page.getByTestId('login-register').click()
    await expect(page.getByTestId('register-ref-gate')).toBeVisible()
  })

  test('دکمهٔ ثبت‌نام فرم ورود را ارسال نمی‌کند', async ({ page }) => {
    let loginCalls = 0
    page.on('request', (r) => { if (r.url().includes('/api/auth/login')) loginCalls++ })
    await page.goto('/login')
    await page.getByTestId('login-mobile').fill(REP)
    await page.getByTestId('login-register').click()
    await expect(page).toHaveURL(/\/register$/)
    expect(loginCalls).toBe(0)
  })

  test('از ثبت‌نام به ورود برمی‌گردد و دکمهٔ Back مرورگر درست کار می‌کند', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('hero-login').click()
    await page.getByTestId('login-register').click()
    await page.getByRole('link', { name: 'بازگشت به ورود' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/register$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/login$/)
    await page.goBack()
    await expect(page.getByTestId('lab-landing')).toBeVisible()
  })

  test('لینک معرف مثل قبل مستقیم فرم ثبت‌نام را باز می‌کند', async ({ page }) => {
    const code = await referralCode(page)
    await page.goto(`/register?ref=${code}`)
    await expect(page.getByTestId('register-ref-gate')).toHaveCount(0)
    await expect(page.getByText('ثبت‌نام با لینک معرف')).toContainText(code)
  })

  test('کد معرف نامعتبر و موبایل تکراری حساب نمی‌سازند', async ({ page }) => {
    await page.goto('/register?ref=NO-SUCH-CODE')
    await fillRegisterForm(page, 'کاربر نامعتبر', uniqueMobile())
    await page.locator('form button[type=submit]').click()
    await expect(page.locator('form .text-bad')).toBeVisible()
    await expect(page).toHaveURL(/\/register/)

    const code = await referralCode(page)
    await page.goto(`/register?ref=${code}`)
    await fillRegisterForm(page, 'کاربر تکراری', REP)
    await page.locator('form button[type=submit]').click()
    await expect(page.locator('form .text-bad')).toBeVisible()
    await expect(page).toHaveURL(/\/register/)
  })

  test('لینک‌هایی که متنشان ثبت‌نام است همچنان به ثبت‌نام می‌روند', async ({ page }) => {
    await page.goto('/')
    await page.getByTestId('landing-footer').getByRole('link', { name: 'ثبت‌نام' }).click()
    await expect(page.getByTestId('register-ref-gate')).toBeVisible()
    await page.goto('/')
    await page.getByTestId('landing-footer').getByRole('link', { name: 'ورود' }).click()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('نمای موبایل و زبان انگلیسی', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto('/')
    await expect(page.getByTestId('nav-login')).toBeVisible()
    await page.getByTestId('nav-login').click()
    await expect(page.getByTestId('login-register')).toBeInViewport()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    await page.getByTestId('lang-toggle').click()
    await expect(page.getByTestId('login-register')).toHaveText('Register')
    await page.getByTestId('login-register').click()
    await expect(page.getByTestId('register-ref-gate')).toBeVisible()
  })
})
