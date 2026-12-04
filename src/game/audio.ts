import { AmbienceProfile, AmbienceZoneType, TileData, ToolId } from './types';

const MAX_CONCURRENT_SFX_VOICES = 5;
const SLIDER_TICK_THROTTLE_MS = 60;

export const AMBIENCE_ZONE_LABELS: Record<AmbienceZoneType, string> = {
  nature: 'Đất Quy Hoạch & Nông Nghiệp',
  waterfront: 'Bến Sông & Vùng Trũng Sinh Thái',
  residential: 'Khu Dân Cư Đô Thị',
  commercial: 'Phố Chợ & Trung Tâm Thương Mại',
  industrial: 'Khu Công Nghiệp & Nhà Máy FDI',
  traffic: 'Trục Giao Thông Huyết Mạch',
  showbiz: 'Tổ Hợp Sự Kiện & Showbiz',
};

/**
 * Tính toán hồ sơ âm thanh nền (AmbienceProfile) dựa trên tọa độ ô lưới trung tâm mà Camera đang hướng tới
 * (focusGridX, focusGridZ), loại công trình xung quanh bán kính 2 ô và mật độ dân số thực tế.
 */
export function computeCameraAmbienceProfile(
  grid: TileData[][],
  focusGridX: number,
  focusGridZ: number,
  totalPopulation: number,
  cameraDistance = 42
): AmbienceProfile {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const cx = Math.max(0, Math.min(cols - 1, Math.round(focusGridX)));
  const cz = Math.max(0, Math.min(rows - 1, Math.round(focusGridZ)));

  let resWeight = 0;
  let comWeight = 0;
  let indWeight = 0;
  let trafficWeight = 0;
  let waterWeight = 0;
  let natureWeight = 0;
  let showbizWeight = 0;
  let localOccupants = 0;
  let localWorkers = 0;

  const radius = 2;
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = cx + dx;
      const tz = cz + dz;
      if (tz < 0 || tz >= rows || tx < 0 || tx >= cols) continue;

      const tile = grid[tz][tx];
      const dist = Math.hypot(dx, dz);
      const w = 1 / (1 + dist * 0.65);

      localOccupants += (tile.currentOccupants || 0) * w;
      const assigned =
        (tile.assignedWorkers?.unskilled ?? 0) +
        (tile.assignedWorkers?.skilled ?? 0) +
        (tile.assignedWorkers?.educated ?? 0);
      localWorkers += assigned * w;

      switch (tile.type) {
        case 'res_low':
          resWeight += 1.2 * w;
          break;
        case 'res_mid':
          resWeight += 2.1 * w;
          break;
        case 'res_high':
          resWeight += 3.2 * w;
          break;
        case 'com_street':
        case 'com_market':
          comWeight += 2.4 * w;
          break;
        case 'com_mall':
        case 'priv_hospital':
        case 'priv_school':
          comWeight += 2.8 * w;
          break;
        case 'pub_admin':
        case 'pub_hospital':
        case 'pub_school':
        case 'pub_edu_med':
        case 'pub_security':
          resWeight += 1.1 * w;
          comWeight += 1.1 * w;
          break;
        case 'ind_factory':
        case 'ind_fdi':
        case 'util_power_water':
          indWeight += 3.0 * w;
          break;
        case 'showbiz_stadium':
          showbizWeight += 3.8 * w;
          comWeight += 1.5 * w;
          break;
        case 'road_alley':
          trafficWeight += 0.9 * w;
          break;
        case 'road_urban':
          trafficWeight += 1.8 * w;
          break;
        case 'road_highway':
        case 'gateway_port':
        case 'gateway_station':
          trafficWeight += 2.8 * w;
          break;
        case 'river_water':
          waterWeight += 2.6 * w;
          break;
        case 'lowland_marsh':
          waterWeight += 1.5 * w;
          natureWeight += 1.2 * w;
          break;
        case 'agr_farm':
          natureWeight += 2.2 * w;
          break;
        case 'empty_land':
        default:
          natureWeight += 1.0 * w;
          break;
      }
    }
  }

  // Hệ số thu phóng khoảng cách camera: càng zoom gần vào khu phố thì âm thanh đặc trưng càng rõ
  const zoomFactor = Math.max(
    0.4,
    Math.min(1.2, 1.22 - (cameraDistance - 16) / 115)
  );

  const cityPopFactor = Math.min(1, totalPopulation / 1200);
  const localPopFactor = Math.min(1, (localOccupants + localWorkers * 1.4) / 220);
  const resPresenceFactor = Math.min(1, resWeight / 5.5);

  const populationDensity = Number(
    Math.min(
      1,
      (localPopFactor * 0.62 + cityPopFactor * 0.23 + resPresenceFactor * 0.25) *
        zoomFactor
    ).toFixed(3)
  );

  const trafficIntensity = Number(
    Math.min(
      1,
      ((trafficWeight / 5.2) * 0.72 + populationDensity * 0.28) * zoomFactor
    ).toFixed(3)
  );

  const commercialIntensity = Number(
    Math.min(
      1,
      ((comWeight + showbizWeight * 0.9) / 5.0) * zoomFactor
    ).toFixed(3)
  );

  const industryIntensity = Number(
    Math.min(1, (indWeight / 4.5) * zoomFactor).toFixed(3)
  );

  const natureWaterIntensity = Number(
    Math.min(
      1,
      Math.max(
        0.08,
        ((waterWeight * 1.15 + natureWeight * 0.75) / 8.5) *
          (1 - Math.min(0.65, ( commercialIntensity + industryIntensity) * 0.5))
      )
    ).toFixed(3)
  );

  // Xác định vùng âm thanh chủ đạo tại vị trí camera đang quan sát
  // Ưu tiên công trình chức năng (Showbiz, Công nghiệp, Thương mại, Dân cư) hơn mặt đường giao thông phụ trợ kế bên
  let dominantZone: AmbienceZoneType = 'nature';
  const builtScores: { zone: AmbienceZoneType; score: number }[] = [
    { zone: 'showbiz', score: showbizWeight * 1.65 },
    { zone: 'industrial', score: indWeight * 1.55 },
    { zone: 'commercial', score: comWeight * 1.45 },
    {
      zone: 'residential',
      score: resWeight * 1.35 + localPopFactor * 2.6,
    },
    { zone: 'traffic', score: trafficWeight * 0.55 },
  ];
  builtScores.sort((a, b) => b.score - a.score);

  if (builtScores[0].score >= 1.15) {
    dominantZone = builtScores[0].zone;
  } else if (waterWeight >= 2.2) {
    dominantZone = 'waterfront';
  } else {
    dominantZone = 'nature';
  }

  const baseLabel = AMBIENCE_ZONE_LABELS[dominantZone];
  const densitySuffix =
    dominantZone === 'residential' || dominantZone === 'commercial'
      ? populationDensity >= 0.6
        ? ' (Mật độ cao)'
        : populationDensity >= 0.25
        ? ' (Nhộn nhịp)'
        : ' (Yên tĩnh)'
      : '';

  return {
    dominantZone,
    zoneLabel: `${baseLabel}${densitySuffix}`,
    focusGridX: cx,
    focusGridZ: cz,
    populationDensity,
    trafficIntensity,
    commercialIntensity,
    industryIntensity,
    natureWaterIntensity,
  };
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public currentAmbienceProfile: AmbienceProfile = {
    dominantZone: 'nature',
    zoneLabel: AMBIENCE_ZONE_LABELS.nature,
    focusGridX: 9,
    focusGridZ: 9,
    populationDensity: 0,
    trafficIntensity: 0,
    commercialIntensity: 0,
    industryIntensity: 0,
    natureWaterIntensity: 0.5,
  };

  // Các node âm thanh nền (Web Audio Ambience Graph)
  private ambienceStarted = false;
  private masterAmbienceGain: GainNode | null = null;
  private natureGain: GainNode | null = null;
  private natureFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private industryTrafficOsc: OscillatorNode | null = null;
  private industryTrafficGain: GainNode | null = null;
  private industryTrafficFilter: BiquadFilterNode | null = null;
  private lastAccentAt = 0;

  // AU-01: Polyphony guard (tối đa 5 giọng SFX đồng thời) & reusable noise buffers
  private activeSfxVoices = 0;
  private lastSliderTickMs = 0;
  private lastFloodWarnMs = 0;
  private lastOverloadBuzzMs = 0;
  private unlockListenerAttached = false;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  constructor() {
    this.attachAutoUnlockListener();
  }

  private attachAutoUnlockListener(): void {
    if (this.unlockListenerAttached || typeof window === 'undefined') return;
    this.unlockListenerAttached = true;

    const handleFirstInteraction = () => {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('pointerdown', handleFirstInteraction, true);
        window.removeEventListener('keydown', handleFirstInteraction, true);
      }
    };

    window.addEventListener('pointerdown', handleFirstInteraction, true);
    window.addEventListener('keydown', handleFirstInteraction, true);
  }

  public unlockAudioContext(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        const res = ctx.resume() as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore legacy Safari resume errors
      }
    }
  }

  public getActiveVoiceCount(): number {
    return this.activeSfxVoices;
  }

  private reserveSfxVoice(durationSec: number): boolean {
    if (this.activeSfxVoices >= MAX_CONCURRENT_SFX_VOICES) {
      return false;
    }
    this.activeSfxVoices += 1;
    const releaseMs = Math.max(70, Math.round(durationSec * 1000) + 35);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
      }, releaseMs);
    } else {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    }
    return true;
  }

  private getWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (
      this.whiteNoiseBuffer &&
      this.whiteNoiseBuffer.sampleRate === ctx.sampleRate
    ) {
      return this.whiteNoiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = buffer;
    return buffer;
  }

  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (
      this.pinkNoiseBuffer &&
      this.pinkNoiseBuffer.sampleRate === ctx.sampleRate
    ) {
      return this.pinkNoiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    this.pinkNoiseBuffer = buffer;
    return buffer;
  }

  private playFilteredNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    noiseType: 'white' | 'pink',
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    peakGain: number,
    attackSec = 0.008
  ): void {
    const src = ctx.createBufferSource();
    src.buffer =
      noiseType === 'pink'
        ? this.getPinkNoiseBuffer(ctx)
        : this.getWhiteNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd),
        startTime + durationSec
      );
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + durationSec + 0.02);
  }

  private playSubPunch(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
    type: OscillatorType = 'sine'
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(24, freqEnd),
      startTime + durationSec
    );

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        const res = this.ctx.resume() as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore legacy Safari resume errors
      }
    }
    return this.ctx;
  }

  private ensureAmbienceGraph(ctx: AudioContext): void {
    if (this.ambienceStarted && this.masterAmbienceGain) return;
    try {
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(this.muted ? 0 : 0.22, now);
      master.connect(ctx.destination);
      this.masterAmbienceGain = master;

      // Tạo bộ đệm nhiễu trắng/hồng 2 giây để tổng hợp tiếng gió sông & tiếng rì rầm đô thị
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.015) * 0.35;
      }

      // Layer 1: Âm thanh Gió sông & Sinh thái tự nhiên (Lowpass Noise)
      const natureSource = ctx.createBufferSource();
      natureSource.buffer = noiseBuffer;
      natureSource.loop = true;
      const natureFilter = ctx.createBiquadFilter();
      natureFilter.type = 'lowpass';
      natureFilter.frequency.setValueAtTime(320, now);
      const natureGain = ctx.createGain();
      natureGain.gain.setValueAtTime(0.03, now);
      natureSource.connect(natureFilter);
      natureFilter.connect(natureGain);
      natureGain.connect(master);
      natureSource.start(now);
      this.natureFilter = natureFilter;
      this.natureGain = natureGain;

      // Layer 2: Âm thanh Mật độ Dân cư & Phố chợ nhộn nhịp (Bandpass Formant Murmur)
      const crowdSource = ctx.createBufferSource();
      crowdSource.buffer = noiseBuffer;
      crowdSource.loop = true;
      const crowdFilter = ctx.createBiquadFilter();
      crowdFilter.type = 'bandpass';
      crowdFilter.frequency.setValueAtTime(580, now);
      crowdFilter.Q.setValueAtTime(2.2, now);
      const crowdGain = ctx.createGain();
      crowdGain.gain.setValueAtTime(0.001, now);
      crowdSource.connect(crowdFilter);
      crowdFilter.connect(crowdGain);
      crowdGain.connect(master);
      crowdSource.start(now);
      this.crowdFilter = crowdFilter;
      this.crowdGain = crowdGain;

      // Layer 3: Âm thanh Động cơ Giao thông & Nhà máy Công nghiệp (Low Drone)
      const indOsc = ctx.createOscillator();
      indOsc.type = 'triangle';
      indOsc.frequency.setValueAtTime(72, now);
      const indFilter = ctx.createBiquadFilter();
      indFilter.type = 'lowpass';
      indFilter.frequency.setValueAtTime(140, now);
      const indGain = ctx.createGain();
      indGain.gain.setValueAtTime(0.001, now);
      indOsc.connect(indFilter);
      indFilter.connect(indGain);
      indGain.connect(master);
      indOsc.start(now);
      this.industryTrafficOsc = indOsc;
      this.industryTrafficFilter = indFilter;
      this.industryTrafficGain = indGain;

      this.ambienceStarted = true;
    } catch {
      // Ignore Web Audio graph error in restricted headless environments
    }
  }

  /**
   * Cập nhật âm thanh nền (Ambience) theo vị trí Camera, loại công trình và mật độ dân số.
   */
  public updateAmbienceFromCamera(
    grid: TileData[][],
    focusGridX: number,
    focusGridZ: number,
    totalPopulation: number,
    cameraDistance = 42
  ): AmbienceProfile {
    const profile = computeCameraAmbienceProfile(
      grid,
      focusGridX,
      focusGridZ,
      totalPopulation,
      cameraDistance
    );
    this.currentAmbienceProfile = profile;

    if (this.muted) return profile;
    const ctx = this.ensureContext();
    if (!ctx) return profile;
    this.ensureAmbienceGraph(ctx);

    const now = ctx.currentTime;
    const smoothTime = 0.25;

    if (this.natureGain && this.natureFilter) {
      const targetNatureGain = 0.015 + profile.natureWaterIntensity * 0.075;
      const targetNatureFreq =
        profile.dominantZone === 'waterfront' ? 440 : 280;
      this.natureGain.gain.setTargetAtTime(targetNatureGain, now, smoothTime);
      this.natureFilter.frequency.setTargetAtTime(
        targetNatureFreq,
        now,
        smoothTime
      );
    }

    if (this.crowdGain && this.crowdFilter) {
      const bustle = Math.min(
        1,
        profile.populationDensity * 0.65 + profile.commercialIntensity * 0.55
      );
      const targetCrowdGain = 0.002 + bustle * 0.085;
      const targetCrowdFreq = 460 + bustle * 380;
      this.crowdGain.gain.setTargetAtTime(targetCrowdGain, now, smoothTime);
      this.crowdFilter.frequency.setTargetAtTime(
        targetCrowdFreq,
        now,
        smoothTime
      );
    }

    if (
      this.industryTrafficGain &&
      this.industryTrafficOsc &&
      this.industryTrafficFilter
    ) {
      const mechLevel = Math.min(
        1,
        profile.industryIntensity * 0.75 + profile.trafficIntensity * 0.45
      );
      const targetIndGain = 0.001 + mechLevel * 0.055;
      const targetOscFreq =
        profile.dominantZone === 'industrial'
          ? 64 + profile.industryIntensity * 28
          : 82 + profile.trafficIntensity * 32;
      this.industryTrafficGain.gain.setTargetAtTime(
        targetIndGain,
        now,
        smoothTime
      );
      this.industryTrafficOsc.frequency.setTargetAtTime(
        targetOscFreq,
        now,
        smoothTime
      );
      this.industryTrafficFilter.frequency.setTargetAtTime(
        120 + mechLevel * 110,
        now,
        smoothTime
      );
    }

    // Điểm xuyết âm thanh chi tiết (Acoustic Micro-Accents) khi di chuyển camera qua các vùng đặc trưng
    if (now - this.lastAccentAt > 2.4) {
      this.lastAccentAt = now;
      this.playZoneMicroAccent(ctx, profile);
    }

    return profile;
  }

  private playZoneMicroAccent(
    ctx: AudioContext,
    profile: AmbienceProfile
  ): void {
    const now = ctx.currentTime;
    if (
      profile.dominantZone === 'commercial' ||
      profile.dominantZone === 'showbiz'
    ) {
      // Tiếng chuông leng keng phố thị / chợ truyền thống
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1174.66, now + 0.06);
      gain.gain.setValueAtTime(0.018 * profile.commercialIntensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (
      profile.dominantZone === 'residential' &&
      profile.populationDensity > 0.25
    ) {
      // Tiếng còi xe máy / nhịp sống khu dân cư nhẹ nhàng
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(493.88, now + 0.05);
      gain.gain.setValueAtTime(0.015 * profile.populationDensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (
      profile.dominantZone === 'nature' ||
      profile.dominantZone === 'waterfront'
    ) {
      // Tiếng chim hót / giọt nước ven sông thanh bình
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1318.5, now);
      osc.frequency.exponentialRampToValueAtTime(1567.98, now + 0.09);
      gain.gain.setValueAtTime(0.012 * profile.natureWaterIntensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }
  }

  public stopAmbience(): void {
    if (this.masterAmbienceGain && this.ctx) {
      this.masterAmbienceGain.gain.setTargetAtTime(
        0.0001,
        this.ctx.currentTime,
        0.15
      );
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterAmbienceGain && this.ctx) {
      this.masterAmbienceGain.gain.setTargetAtTime(
        this.muted ? 0.0001 : 0.22,
        this.ctx.currentTime,
        0.12
      );
    }
    return this.muted;
  }

  public playAdvisorAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.32)) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.085, now + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.23);
    });
  }

  /**
   * AU-01: Tiếng thi công Foley đa tầng chân thực theo nhóm công trình:
   * - road_* : rải đá dăm + đầm rung mặt đường
   * - res_* / pub_* : búa đóng cọc bê tông nặng + dội nền
   * - agr_farm : xẻng xúc đất tơi + rào rào hạt đất
   * - ind_* : máy dập khí nén công nghiệp + tiếng xả hơi
   */
  public playBuildByCategory(toolId: ToolId): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.36)) return;

    const now = ctx.currentTime;
    const pitchVar = 0.95 + Math.random() * 0.1;

    if (toolId.startsWith('road_')) {
      this.playSubPunch(ctx, now, 0.22, 95 * pitchVar, 46, 0.17, 'triangle');
      this.playFilteredNoiseBurst(
        ctx,
        now,
        0.24,
        'white',
        'bandpass',
        1680 * pitchVar,
        620,
        1.4,
        0.13,
        0.012
      );
      this.playFilteredNoiseBurst(
        ctx,
        now + 0.07,
        0.15,
        'pink',
        'bandpass',
        2150,
        960,
        1.9,
        0.08,
        0.006
      );
      return;
    }

    if (toolId === 'agr_farm') {
      this.playFilteredNoiseBurst(
        ctx,
        now,
        0.19,
        'pink',
        'lowpass',
        690 * pitchVar,
        220,
        1.1,
        0.18,
        0.014
      );
      this.playFilteredNoiseBurst(
        ctx,
        now + 0.055,
        0.16,
        'white',
        'bandpass',
        1420,
        840,
        1.8,
        0.085,
        0.01
      );
      this.playSubPunch(ctx, now, 0.11, 112, 54, 0.09, 'sine');
      return;
    }

    if (toolId.startsWith('ind_')) {
      this.playSubPunch(ctx, now, 0.18, 138 * pitchVar, 42, 0.19, 'sawtooth');
      const clang = ctx.createOscillator();
      const clangGain = ctx.createGain();
      clang.type = 'square';
      clang.frequency.setValueAtTime(860 * pitchVar, now);
      clang.frequency.exponentialRampToValueAtTime(340, now + 0.09);
      clangGain.gain.setValueAtTime(0.06, now);
      clangGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      clang.connect(clangGain);
      clangGain.connect(ctx.destination);
      clang.start(now);
      clang.stop(now + 0.11);

      this.playFilteredNoiseBurst(
        ctx,
        now + 0.06,
        0.24,
        'white',
        'highpass',
        2600,
        1300,
        1.2,
        0.11,
        0.01
      );
      return;
    }

    // res_* / pub_* / com_* : Đóng cọc bê tông nặng + chốt công trình
    this.playSubPunch(ctx, now, 0.24, 148 * pitchVar, 38, 0.22, 'sine');
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.16,
      'pink',
      'bandpass',
      920 * pitchVar,
      340,
      1.3,
      0.15,
      0.005
    );
    this.playSubPunch(ctx, now + 0.09, 0.14, 215 * pitchVar, 86, 0.09, 'triangle');
  }

  /**
   * Tiếng đóng dấu "cộp" + giấy hồ sơ sột soạt khi Khoanh / Hủy Quỹ Đất Công
   */
  public playLandStamp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.26)) return;

    const now = ctx.currentTime;
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.11,
      'white',
      'bandpass',
      2400,
      1500,
      1.5,
      0.065,
      0.012
    );
    this.playSubPunch(ctx, now + 0.052, 0.14, 178, 50, 0.22, 'sine');
    this.playFilteredNoiseBurst(
      ctx,
      now + 0.052,
      0.09,
      'pink',
      'lowpass',
      780,
      260,
      1.2,
      0.14,
      0.004
    );
  }

  /**
   * Tiếng máy tính tiền / đồng xu ngân khố khi Vay, Gửi Tiết Kiệm, Thế Chấp hoặc Tất Toán
   */
  public playCashRegister(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.44)) return;

    const now = ctx.currentTime;
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.06,
      'white',
      'bandpass',
      2800,
      1200,
      2.2,
      0.075,
      0.003
    );
    const freqs = [1567.98, 2349.32, 3135.96];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + 0.035 + idx * 0.018;
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.085 / (idx + 1), start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /**
   * Âm thanh quyết toán cuối tháng:
   * - netCashflow >= 0: Chuông ngân khố êm dịu
   * - netCashflow < 0: Âm trầm cảnh báo thâm hụt ngắn
   */
  public playMonthlySettlement(netCashflow: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.54)) return;

    const now = ctx.currentTime;
    if (netCashflow >= 0) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + i * 0.075;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.068, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.34);
      });
    } else {
      const notes = [246.94, 196.0];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + i * 0.13;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t + 0.22);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.09, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }
  }

  /**
   * Hợp âm chuông / kèn đồng đi lên trang trọng khi tăng cấp Hạng Đô Thị (cityLevel)
   */
  public playLevelUp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.84)) return;

    const now = ctx.currentTime;
    const fanfare = [392.0, 493.88, 587.33, 783.99];
    fanfare.forEach((freq, idx) => {
      const t = now + idx * 0.09;
      const brass = ctx.createOscillator();
      const brassFilter = ctx.createBiquadFilter();
      const brassGain = ctx.createGain();
      brass.type = 'sawtooth';
      brass.frequency.setValueAtTime(freq * 0.5, t);
      brassFilter.type = 'lowpass';
      brassFilter.frequency.setValueAtTime(1400, t);
      brassGain.gain.setValueAtTime(0.0001, t);
      brassGain.gain.linearRampToValueAtTime(0.055, t + 0.025);
      brassGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      brass.connect(brassFilter);
      brassFilter.connect(brassGain);
      brassGain.connect(ctx.destination);
      brass.start(t);
      brass.stop(t + 0.5);

      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'triangle';
      bell.frequency.setValueAtTime(freq, t);
      bellGain.gain.setValueAtTime(0.0001, t);
      bellGain.gain.linearRampToValueAtTime(0.075, t + 0.01);
      bellGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
      bell.connect(bellGain);
      bellGain.connect(ctx.destination);
      bell.start(t);
      bell.stop(t + 0.54);
    });
  }

  /**
   * Tiếng tích cơ khí cực nhẹ (throttle >= 60ms) khi kéo thanh trượt Thuế CIT / PIT
   */
  public playSliderTick(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastSliderTickMs < SLIDER_TICK_THROTTLE_MS) return;
    this.lastSliderTickMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.05)) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.028);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /**
   * Tiếng mưa dâng nước ào + hồi còi cảnh báo ngập lụt / triều cường
   */
  public playFloodWarning(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastFloodWarnMs < 4000) return;
    this.lastFloodWarnMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.62)) return;

    const now = ctx.currentTime;
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.55,
      'pink',
      'bandpass',
      980,
      360,
      1.1,
      0.13,
      0.04
    );
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(330, now + 0.45);
    gain.gain.setValueAtTime(0.0001, now + 0.05);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + 0.05);
    osc.stop(now + 0.5);
  }

  /**
   * Tiếng rè điện áp thấp (50Hz + 100Hz buzz + tia lửa nhẹ) khi quá tải Điện/Nước
   */
  public playOverloadBuzz(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastOverloadBuzzMs < 4000) return;
    this.lastOverloadBuzzMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.45)) return;

    const now = ctx.currentTime;
    const buzz1 = ctx.createOscillator();
    const buzz2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    buzz1.type = 'sawtooth';
    buzz1.frequency.setValueAtTime(100, now);
    buzz2.type = 'square';
    buzz2.frequency.setValueAtTime(50, now);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.Q.setValueAtTime(1.8, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.02);
    gain.gain.setValueAtTime(0.075, now + 0.16);
    gain.gain.linearRampToValueAtTime(0.02, now + 0.22);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.27);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    buzz1.connect(filter);
    buzz2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    buzz1.start(now);
    buzz2.start(now);
    buzz1.stop(now + 0.44);
    buzz2.stop(now + 0.44);

    this.playFilteredNoiseBurst(
      ctx,
      now + 0.03,
      0.08,
      'white',
      'highpass',
      3200,
      2000,
      1.5,
      0.06,
      0.004
    );
  }

  public playBuild(): void {
    this.playBuildByCategory('res_low');
  }

  public playClearance(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.32)) return;
    const now = ctx.currentTime;

    this.playSubPunch(ctx, now, 0.24, 150, 40, 0.2, 'sawtooth');
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.26,
      'pink',
      'lowpass',
      1150,
      280,
      1.1,
      0.16,
      0.01
    );
  }

  public playDrainage(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.28)) return;
    const now = ctx.currentTime;

    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.24,
      'pink',
      'bandpass',
      1100,
      360,
      1.4,
      0.12,
      0.012
    );
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.18);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playConcert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.55)) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.11, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.36);
    });
  }

  public playClick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.06)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playError(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.22)) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.setValueAtTime(130, now + 0.08);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playUpgrade(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.42)) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = now + idx * 0.055;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}

export const soundEngine = new SoundEngine();
