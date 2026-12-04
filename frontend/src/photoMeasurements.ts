export interface Exposure {
  bins: number[]
  samples: number
  mean: number
  contrast: number
  darkFraction: number
  brightFraction: number
}

export interface PhotoMeasurements {
  exposure: Exposure
  sampleWidth: number
  sampleHeight: number
  edgeSamples: number
  edgeFraction: number | null
  edgeUrl: string | null
}

function luminance(rgba: Uint8ClampedArray) {
  const luma = new Int16Array(rgba.length / 4)
  for (let pixel = 0; pixel < luma.length; pixel++) {
    const i = pixel * 4
    luma[pixel] =
      rgba[i + 3] === 0
        ? -1
        : Math.round(0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2])
  }
  return luma
}

function exposureOf(luma: Int16Array): Exposure | null {
  const bins = Array<number>(16).fill(0)
  let samples = 0
  let total = 0
  let sumOfSquares = 0
  let dark = 0
  let bright = 0
  for (const value of luma) {
    if (value < 0) continue
    bins[Math.floor(value / 16)]++
    samples++
    total += value
    sumOfSquares += value * value
    if (value <= 8) dark++
    if (value >= 247) bright++
  }
  if (!samples) return null
  const mean = total / samples
  return {
    bins,
    samples,
    mean,
    contrast: Math.sqrt(Math.max(0, sumOfSquares / samples - mean * mean)),
    darkFraction: dark / samples,
    brightFraction: bright / samples,
  }
}

/** Measure encoded luma on the visible (nontransparent) samples of a decoded image. */
export function measureExposure(rgba: Uint8ClampedArray): Exposure | null {
  return exposureOf(luminance(rgba))
}

export function measurePhotoPixels(rgba: Uint8ClampedArray, width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    rgba.length !== width * height * 4
  ) {
    throw new RangeError('Image dimensions must match the RGBA buffer.')
  }
  const luma = luminance(rgba)
  const exposure = exposureOf(luma)
  if (!exposure) return null

  const edgePixels = new Uint8ClampedArray(rgba.length)
  let strongEdges = 0
  let edgeSamples = 0
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const center = y * width + x
      const top = center - width
      const bottom = center + width
      const topLeft = luma[top - 1]
      const topRight = luma[top + 1]
      const left = luma[center - 1]
      const right = luma[center + 1]
      const bottomLeft = luma[bottom - 1]
      const bottomRight = luma[bottom + 1]
      if (
        Math.min(
          topLeft,
          luma[top],
          topRight,
          left,
          luma[center],
          right,
          bottomLeft,
          luma[bottom],
          bottomRight,
        ) < 0
      )
        continue

      const gx = topRight + 2 * right + bottomRight - topLeft - 2 * left - bottomLeft
      const gy = bottomLeft + 2 * luma[bottom] + bottomRight - topLeft - 2 * luma[top] - topRight
      // Dividing by eight makes a uniform ramp of one luma level per pixel measure one.
      const magnitude = Math.sqrt(gx * gx + gy * gy) / 8
      if (magnitude >= 16) strongEdges++
      edgeSamples++
      const i = center * 4
      const shade = Math.min(255, Math.round(2 * magnitude))
      edgePixels[i] = shade
      edgePixels[i + 1] = shade
      edgePixels[i + 2] = shade
      edgePixels[i + 3] = rgba[i + 3]
    }
  }
  return {
    exposure,
    edgePixels,
    edgeSamples,
    edgeFraction: edgeSamples ? strongEdges / edgeSamples : null,
  }
}

function samplePhoto(image: HTMLImageElement, longEdge: number) {
  const scale = Math.min(1, longEdge / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) return null
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return context
}

export function inspectExposure(image: HTMLImageElement) {
  const ctx = samplePhoto(image, 256)
  return ctx
    ? measureExposure(ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data)
    : null
}

export function inspectPhoto(image: HTMLImageElement): PhotoMeasurements | null {
  const ctx = samplePhoto(image, 512)
  if (!ctx) return null
  const { width, height } = ctx.canvas
  const data = ctx.getImageData(0, 0, width, height)
  const result = measurePhotoPixels(data.data, width, height)
  if (!result) return null
  const { exposure, edgePixels, edgeSamples, edgeFraction } = result
  let edgeUrl = null
  if (edgeSamples) {
    data.data.set(edgePixels)
    ctx.putImageData(data, 0, 0)
    edgeUrl = ctx.canvas.toDataURL('image/png')
  }
  return { exposure, sampleWidth: width, sampleHeight: height, edgeSamples, edgeFraction, edgeUrl }
}
