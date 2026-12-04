import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const reference = (name: string) =>
  fileURLToPath(new URL('../public/inspection/' + name, import.meta.url))

test('the reference photographs have distinct, opt-in recorded inspections when the API is offline', async ({
  page,
}) => {
  const classifications: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/image/predict')) classifications.push(request.url())
  })
  await page.route('**/health', (route) => route.abort())
  await page.goto('/#image')
  await expect(page.getByRole('button', { name: 'Impeller A' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Edges', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Sobel edge map of Impeller A' })).toBeVisible()
  await page.getByRole('button', { name: 'View recorded result' }).click()
  await expect(page.getByText('Recorded inspection', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Visible defect indicated', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'View class evidence' }).click()
  await expect(page.getByRole('button', { name: 'Class evidence', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const alpha = await page.locator('.vi-overlay').evaluate((element: HTMLCanvasElement) => {
    const values = element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data
    return Array.from(values).some((value, index) => index % 4 === 3 && value > 0)
  })
  expect(alpha).toBe(true)

  await page.getByRole('button', { name: 'Impeller B' }).click()
  await expect(page.getByRole('button', { name: 'Original', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText('Recorded inspection', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'View recorded result' }).click()
  await expect(
    page.getByRole('heading', { name: 'No obvious surface defect', exact: true }),
  ).toBeVisible()

  await page.getByLabel('Casting photograph').setInputFiles(reference('casting-reference.jpeg'))
  await expect(page.getByText('Uploaded photograph', { exact: true })).toBeVisible()
  await expect(page.getByText('Recorded inspection', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'View recorded result' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Run image inspection' })).toBeDisabled()
  expect(classifications).toEqual([])
})

test('a late live prediction cannot update the replacement photo', async ({ page }) => {
  await page.route('**/health', (route) =>
    route.fulfill({ json: { vision_ready: true, tabular_ready: true } }),
  )
  const actual = JSON.parse(await readFile(reference('casting-sample.result.json'), 'utf8'))
  let release!: () => void
  const postponed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/image/predict', async (route) => {
    await postponed
    await route.fulfill({ json: { result: actual.result } })
  })
  await page.goto('/#image')
  const submitted = page.waitForRequest('**/api/image/predict')
  await page.getByRole('button', { name: 'Run image inspection' }).click()
  const pending = await submitted
  const requestClosed = pending.response().catch(() => null)
  await page.getByRole('button', { name: 'Impeller B' }).click()
  await expect(page.getByRole('img', { name: 'Original photograph of Impeller B' })).toBeVisible()
  release()
  await requestClosed
  await expect(page.getByText('Live inspection', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Run image inspection' })).toBeEnabled()

  await page.getByLabel('Casting photograph').setInputFiles({
    name: 'invalid.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('unreadable'),
  })
  await expect(page.getByRole('alert')).toContainText('JPEG, PNG or WebP')
  await expect(page.getByRole('img', { name: 'Original photograph of Impeller B' })).toBeVisible()
})

test('an offline reference rejects a recorded result from a different photograph', async ({
  page,
}) => {
  await page.route('**/health', (route) => route.abort())
  await page.route('**/inspection/casting-sample.result.json', (route) =>
    route.fulfill({
      path: reference('casting-reference.result.json'),
      contentType: 'application/json',
    }),
  )
  await page.goto('/#image')
  await page.getByRole('button', { name: 'View recorded result' }).click()
  await expect(page.getByRole('alert')).toContainText('belongs to a different photograph')
  await expect(page.getByText('Recorded inspection', { exact: true })).toHaveCount(0)
})

test('a failed live request offers a separately labeled recorded inspection for the reference', async ({
  page,
}) => {
  await page.route('**/health', (route) => route.fulfill({ json: { vision_ready: true } }))
  await page.route('**/api/image/predict', (route) =>
    route.fulfill({ status: 503, json: { detail: 'Vision service unavailable.' } }),
  )
  await page.goto('/#image')
  await page.getByRole('button', { name: 'Run image inspection' }).click()
  await expect(page.getByRole('alert')).toContainText('Vision service unavailable')
  await page.getByRole('button', { name: 'View recorded result' }).click()
  await expect(page.getByText('Recorded inspection', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Run live inspection' })).toBeEnabled()
})
