import { test, expect } from '@playwright/test'
import { measureExposure } from '../src/photoMeasurements'

test('exposure measurements ignore transparent pixels and preserve luminance endpoints', () => {
  const exposure = measureExposure(
    new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0]),
  )
  expect(exposure).toMatchObject({
    samples: 2,
    mean: 127.5,
    darkFraction: 0.5,
    brightFraction: 0.5,
  })
  expect(exposure?.bins[0]).toBe(1)
  expect(exposure?.bins[15]).toBe(1)
  expect(measureExposure(new Uint8ClampedArray([0, 0, 0, 0]))).toBeNull()
})

test('a casting can be analyzed, explained, compared, optimized and reopened', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Analyze a batch' }).click()
  await page.getByRole('button', { name: 'Analyze casting' }).click()
  await expect(page.getByRole('heading', { name: 'Quality estimates' })).toBeVisible()
  const scores = await page.locator('.pw-prob').allTextContents()
  expect(scores).toHaveLength(3)
  await page.getByRole('button', { name: 'Inspect model factors' }).click()
  await page.getByRole('button', { name: 'Scrap', exact: true }).click()
  await expect(page.locator('.pw-factor')).toHaveCount(5)
  await expect(page.locator('main')).toContainText(/balanced logistic/i)
  await page.getByRole('link', { name: 'What-if explorer' }).click()
  await page.getByRole('button', { name: 'Compare scenarios' }).click()
  await expect(page.getByRole('heading', { name: 'Ranked scenarios' })).toBeVisible()
  await page.getByRole('link', { name: 'Defect optimizer' }).click()
  await page.getByRole('button', { name: 'Find alternatives' }).click()
  await expect(page.getByRole('heading', { name: 'Candidate settings' })).toBeVisible()
  await page.getByRole('link', { name: 'Analysis history' }).click()
  await page.getByRole('button', { name: 'Open run' }).first().click()
  await expect(page.locator('.pw-prob')).toHaveText(scores)
})

test('workspace search opens measured policy results and mobile navigation opens the explorer', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Foundry overview' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('searchbox').fill('methodology')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Dashboard states' }).click()
  await expect(page.getByRole('table')).toContainText('97.8%')
  await page.getByRole('button', { name: 'Photo CNN', exact: true }).click()
  await expect(page.getByRole('row', { name: 'Defective 138 18' })).toBeVisible()
  await expect(page.locator('main')).toContainText('239 of 261')
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Batch explorer' }).click()
  await expect(page.getByRole('heading', { name: 'Batch explorer', exact: true })).toBeVisible()
  const yieldControl = page.getByRole('radio', { name: 'Yield', exact: true })
  await yieldControl.focus()
  await page.keyboard.press('Space')
  await expect(yieldControl).toBeChecked()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})

test('the photo viewer measures an image locally before any classifier request', async ({
  page,
}) => {
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/image/predict')) sent.push(request.url())
  })
  await page.goto('/#image')
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 1
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = 'white'
    ctx.fillRect(1, 0, 1, 1)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page
    .getByLabel('Casting photograph')
    .setInputFiles({
      name: 'exposure.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    })
  await expect(page.getByRole('heading', { name: 'Exposure profile' })).toBeVisible()
  await expect(page.locator('.exposure-values')).toContainText('50.0%')
  await page.getByRole('button', { name: 'Grayscale' }).click()
  await expect(page.getByRole('button', { name: 'Grayscale' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(sent).toEqual([])
})
