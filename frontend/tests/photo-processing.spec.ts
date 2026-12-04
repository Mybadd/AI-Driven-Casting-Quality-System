import { expect, test } from '@playwright/test'
import { measureExposure, measurePhotoPixels } from '../src/photoMeasurements'

function pixels(width: number, height: number, gray: (x: number, y: number) => number | null) {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const level = gray(x, y)
      rgba.set(
        [level ?? 255, level ?? 255, level ?? 255, level === null ? 0 : 255],
        (y * width + x) * 4,
      )
    }
  }
  return rgba
}

test('luma contrast measures the spread of visible samples', () => {
  const input = pixels(3, 1, (x) => [0, 255, null][x])
  expect(measureExposure(input)).toMatchObject({ samples: 2, mean: 127.5, contrast: 127.5 })
  expect(measurePhotoPixels(input, 3, 1)).toMatchObject({ edgeSamples: 0, edgeFraction: null })
  expect(
    measurePhotoPixels(
      pixels(3, 3, () => null),
      3,
      3,
    ),
  ).toBeNull()
})

test('a step produces two bright Sobel responses in either direction', () => {
  for (const orientation of ['vertical', 'horizontal']) {
    const input = pixels(5, 5, (x, y) => ((orientation === 'vertical' ? x : y) < 2 ? 0 : 255))
    const result = measurePhotoPixels(input, 5, 5)!
    expect(result.edgeSamples).toBe(9)
    expect(result.edgeFraction).toBeCloseTo(2 / 3)
    expect(result.edgePixels[(2 * 5 + 2) * 4]).toBe(255)
    expect(result.edgePixels[(3 * 5 + 3) * 4]).toBe(0)
    expect(result.edgePixels[3]).toBe(0) // Borders have no centered 3×3 neighborhood.
  }
})

test('the strong-edge threshold is 16 luma levels per sampled pixel', () => {
  for (const slope of [15, 16]) {
    const result = measurePhotoPixels(
      pixels(5, 5, (x) => slope * x),
      5,
      5,
    )!
    expect(result.edgeFraction).toBe(slope === 16 ? 1 : 0)
  }
})

test('a transparent gap contributes neither a false edge nor an eligible center', () => {
  const result = measurePhotoPixels(
    pixels(7, 5, (x) => (x === 3 ? null : 80)),
    7,
    5,
  )!
  expect(result.exposure.contrast).toBe(0)
  expect(result.edgeSamples).toBe(6)
  expect(result.edgeFraction).toBe(0)
  expect(result.edgePixels[(2 * 7 + 2) * 4 + 3]).toBe(0)
  expect(result.edgePixels[(2 * 7 + 1) * 4 + 3]).toBe(255)
})
