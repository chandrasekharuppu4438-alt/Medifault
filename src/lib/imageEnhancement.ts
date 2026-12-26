import type { EnhancementMetrics } from '../types';

export interface EnhancementOptions {
  noiseReduction: number; // 0 to 100
  contrast: number; // 0 to 100
  sharpen: number; // 0 to 100
  brightness: number; // -40 to 40
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Computes real grayscale Laplacian variance (standard OpenCV blur metric),
 * RMS contrast, and dynamic range coverage on ImageData.
 */
export function measureImageQuality(imageData: ImageData): {
  laplacianVariance: number;
  rmsContrast: number;
  dynamicRangePercent: number;
} {
  const { width, height, data } = imageData;
  const total = width * height;
  const gray = new Float32Array(total);

  let sum = 0;
  let minVal = 255;
  let maxVal = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = lum;
    sum += lum;
    if (lum < minVal) minVal = lum;
    if (lum > maxVal) maxVal = lum;
  }

  const mean = sum / Math.max(1, total);
  let varSum = 0;
  for (let i = 0; i < total; i++) {
    const d = gray[i] - mean;
    varSum += d * d;
  }
  const rmsContrast = Math.sqrt(varSum / Math.max(1, total));

  // 3x3 discrete Laplacian kernel [0, 1, 0; 1, -4, 1; 0, 1, 0]
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const c = row + x;
      const lap =
        gray[c - width] + gray[c + width] + gray[c - 1] + gray[c + 1] - 4 * gray[c];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / Math.max(1, lapCount);
  const lapVariance = lapSqSum / Math.max(1, lapCount) - lapMean * lapMean;

  return {
    laplacianVariance: Math.round(Math.max(0, lapVariance) * 10) / 10,
    rmsContrast: Math.round(rmsContrast * 10) / 10,
    dynamicRangePercent: Math.round(((maxVal - minVal) / 255) * 100),
  };
}

/**
 * Edge-preserving 3x3 bilateral-style noise reduction filter.
 * Smooths flat noisy regions without smearing anatomical edges or fabricating detail.
 */
function applyNoiseReduction(src: Uint8ClampedArray, width: number, height: number, strength: number): Uint8ClampedArray {
  if (strength <= 0) return new Uint8ClampedArray(src);
  const out = new Uint8ClampedArray(src.length);
  const mix = Math.min(1, strength / 100);
  const sigmaRange = 18 + mix * 38;
  const twoSigmaSq = 2 * sigmaRange * sigmaRange;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const centerIdx = (y * width + x) * 4;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[centerIdx] = src[centerIdx];
        out[centerIdx + 1] = src[centerIdx + 1];
        out[centerIdx + 2] = src[centerIdx + 2];
        out[centerIdx + 3] = src[centerIdx + 3];
        continue;
      }

      const cR = src[centerIdx];
      const cG = src[centerIdx + 1];
      const cB = src[centerIdx + 2];

      let wSum = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nIdx = ((y + dy) * width + (x + dx)) * 4;
          const nR = src[nIdx];
          const nG = src[nIdx + 1];
          const nB = src[nIdx + 2];
          const diff = (nR - cR) * 0.3 + (nG - cG) * 0.59 + (nB - cB) * 0.11;
          const spatial = dx === 0 && dy === 0 ? 1.0 : dx === 0 || dy === 0 ? 0.65 : 0.45;
          const rangeW = Math.exp(-(diff * diff) / twoSigmaSq);
          const w = spatial * rangeW;
          wSum += w;
          rSum += nR * w;
          gSum += nG * w;
          bSum += nB * w;
        }
      }

      out[centerIdx] = clampByte(cR * (1 - mix) + (rSum / wSum) * mix);
      out[centerIdx + 1] = clampByte(cG * (1 - mix) + (gSum / wSum) * mix);
      out[centerIdx + 2] = clampByte(cB * (1 - mix) + (bSum / wSum) * mix);
      out[centerIdx + 3] = src[centerIdx + 3];
    }
  }
  return out;
}

/**
 * Percentile contrast stretching (CLAHE-inspired gentle dynamic range expansion)
 * + brightness windowing. Never fabricates structure; purely remaps pixel intensity.
 */
function applyContrastAndBrightness(
  src: Uint8ClampedArray,
  contrastLevel: number,
  brightnessLevel: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const hist = new Uint32Array(256);
  const pixelCount = src.length / 4;

  for (let i = 0; i < src.length; i += 4) {
    const lum = clampByte(0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]);
    hist[lum]++;
  }

  // Find 1.5% and 98.5% clipping bounds for robust stretch without blowing out highlights
  const lowTarget = pixelCount * 0.015;
  const highTarget = pixelCount * 0.985;
  let acc = 0;
  let pLow = 0;
  let pHigh = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= lowTarget) {
      pLow = i;
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= highTarget) {
      pHigh = i;
      break;
    }
  }

  const range = Math.max(12, pHigh - pLow);
  const alpha = Math.max(0, Math.min(1, contrastLevel / 100));
  const linearContrast = 1 + alpha * 0.55;

  for (let i = 0; i < src.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const orig = src[i + c];
      const stretched = ((orig - pLow) / range) * 255;
      const blended = orig * (1 - alpha * 0.65) + stretched * (alpha * 0.65);
      const contrasted = (blended - 128) * linearContrast + 128 + brightnessLevel;
      out[i + c] = clampByte(contrasted);
    }
    out[i + 3] = src[i + 3];
  }

  return out;
}

/**
 * Unsharp masking sharpening kernel preserving existing edges cleanly.
 */
function applySharpening(src: Uint8ClampedArray, width: number, height: number, sharpenLevel: number): Uint8ClampedArray {
  if (sharpenLevel <= 0) return new Uint8ClampedArray(src);
  const out = new Uint8ClampedArray(src.length);
  const amount = (sharpenLevel / 100) * 1.15;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[idx] = src[idx];
        out[idx + 1] = src[idx + 1];
        out[idx + 2] = src[idx + 2];
        out[idx + 3] = src[idx + 3];
        continue;
      }

      const up = ((y - 1) * width + x) * 4;
      const down = ((y + 1) * width + x) * 4;
      const left = (y * width + (x - 1)) * 4;
      const right = (y * width + (x + 1)) * 4;

      for (let c = 0; c < 3; c++) {
        const blurred = (src[idx + c] * 4 + src[up + c] + src[down + c] + src[left + c] + src[right + c]) / 8;
        const detail = src[idx + c] - blurred;
        out[idx + c] = clampByte(src[idx + c] + detail * amount * 2.2);
      }
      out[idx + 3] = src[idx + 3];
    }
  }
  return out;
}

export function runMedicalImageEnhancement(
  sourceImg: HTMLImageElement,
  options: EnhancementOptions,
): {
  enhancedDataUrl: string;
  metrics: EnhancementMetrics;
} {
  // Cap processing resolution to 1280px longest side for responsive real-time DSP
  const maxDim = 1280;
  let w = sourceImg.naturalWidth || sourceImg.width;
  let h = sourceImg.naturalHeight || sourceImg.height;
  if (w > maxDim || h > maxDim) {
    const scale = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to initialize image enhancement canvas context.');
  }

  ctx.drawImage(sourceImg, 0, 0, w, h);
  const originalData = ctx.getImageData(0, 0, w, h);
  const origQuality = measureImageQuality(originalData);

  // Pipeline: 1. Noise Reduction -> 2. Contrast & Windowing -> 3. Unsharp Masking
  const denoised = applyNoiseReduction(originalData.data, w, h, options.noiseReduction);
  const contrasted = applyContrastAndBrightness(denoised, options.contrast, options.brightness);
  const sharpened = applySharpening(contrasted, w, h, options.sharpen);

  const enhancedImageData = new ImageData(new Uint8ClampedArray(sharpened), w, h);
  ctx.putImageData(enhancedImageData, 0, 0);
  const enhQuality = measureImageQuality(enhancedImageData);

  const blurAssessment: EnhancementMetrics['blurAssessment'] =
    origQuality.laplacianVariance >= 160
      ? 'Sharp'
      : origQuality.laplacianVariance >= 55
        ? 'Moderate Blur'
        : 'Blurry';

  const qualityVerdict =
    blurAssessment === 'Blurry'
      ? 'Original capture exhibits noticeable blur. Contrast and edge clarity improved for review; rescan recommended if clinical detail remains unclear.'
      : blurAssessment === 'Moderate Blur'
        ? 'Moderate softness detected in original image. Local contrast and unsharp masking improved readability without altering underlying pixels.'
        : 'Original image already shows crisp edge definition. Contrast windowing and subtle denoising optimize display legibility.';

  return {
    enhancedDataUrl: canvas.toDataURL('image/png'),
    metrics: {
      originalBlurScore: origQuality.laplacianVariance,
      enhancedBlurScore: enhQuality.laplacianVariance,
      blurAssessment,
      originalContrast: origQuality.rmsContrast,
      enhancedContrast: enhQuality.rmsContrast,
      noiseReductionLevel: options.noiseReduction,
      contrastLevel: options.contrast,
      sharpenLevel: options.sharpen,
      brightnessLevel: options.brightness,
      dynamicRangePercent: enhQuality.dynamicRangePercent,
      qualityVerdict,
    },
  };
}
