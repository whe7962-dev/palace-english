export type RecordingQualityIssue = 'too-quiet' | 'too-short' | 'clipping';

export interface RecordingQuality {
  ok: boolean;
  issue?: RecordingQualityIssue;
  message?: string;
  rms: number;
  peak: number;
  durationSeconds: number;
}

export interface QualityThresholds {
  minDurationSeconds: number;
  minRms: number;
  clippingPeak: number;
}

export const DEFAULT_QUALITY_THRESHOLDS: QualityThresholds = {
  minDurationSeconds: 0.4,
  minRms: 0.01,
  clippingPeak: 0.99,
};

/** 本地音量检查，只用于提示重录，不作为发音分数。 */
export function analyzeRecordingQuality(
  samples: ArrayLike<number>,
  sampleRate: number,
  thresholds: QualityThresholds = DEFAULT_QUALITY_THRESHOLDS,
): RecordingQuality {
  const durationSeconds = samples.length / sampleRate;
  if (durationSeconds < thresholds.minDurationSeconds) {
    return {
      ok: false,
      issue: 'too-short',
      message: '录音太短了，请再录一次。这不算发音不好。',
      rms: 0,
      peak: 0,
      durationSeconds,
    };
  }

  let sumSquares = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.abs(samples[i] ?? 0);
    sumSquares += value * value;
    if (value > peak) {
      peak = value;
    }
  }
  const rms = Math.sqrt(sumSquares / samples.length);

  if (rms < thresholds.minRms) {
    return {
      ok: false,
      issue: 'too-quiet',
      message: '录音太轻了，请靠近麦克风后再试。这不算分数低。',
      rms,
      peak,
      durationSeconds,
    };
  }
  if (peak >= thresholds.clippingPeak) {
    return {
      ok: false,
      issue: 'clipping',
      message: '录音可能不清楚，请声音小一点再录。这不算分数低。',
      rms,
      peak,
      durationSeconds,
    };
  }
  return { ok: true, rms, peak, durationSeconds };
}
