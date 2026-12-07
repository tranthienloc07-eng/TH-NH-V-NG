import {
  AUDIO_SETTINGS_STORAGE_KEY,
  DEFAULT_AUDIO_SETTINGS,
} from './constants';
import {
  AmbienceProfile,
  AmbienceZoneType,
  AudioSettings,
  SeasonType,
  TileData,
  ToolId,
} from './types';

const MAX_CONCURRENT_SFX_VOICES = 6;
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

export interface DynamicAmbienceOptions {
  season?: SeasonType;
  activeVehicleCount?: number;
  activePedestrianCount?: number;
}

function clamp01(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function readStoredAudioSettings(): AudioSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      muted: Boolean(parsed.muted),
      sfxVolume: clamp01(
        Number(parsed.sfxVolume),
        DEFAULT_AUDIO_SETTINGS.sfxVolume
      ),
      ambientVolume: clamp01(
        Number(parsed.ambientVolume),
        DEFAULT_AUDIO_SETTINGS.ambientVolume
      ),
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

function persistAudioSettings(settings: AudioSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      AUDIO_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings)
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
}

/**
 * Tính toán hồ sơ âm thanh nền (AmbienceProfile) dựa trên tọa độ ô lưới trung tâm mà Camera đang hướng tới
 * (focusGridX, focusGridZ), loại công trình xung quanh bán kính 2 ô, sông (elevation === -1) và mật độ dân số.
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

      if (tile.elevation === -1 && tile.type !== 'river_water') {
        waterWeight += 1.6 * w;
      }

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
        case 'com_office':
        case 'priv_hospital':
        case 'priv_school':
          comWeight += 2.8 * w;
          break;
        case 'pub_admin':
        case 'pub_hospital':
        case 'pub_school':
        case 'pub_edu_med':
        case 'pub_security':
        case 'national_university':
        case 'research_institute':
          resWeight += 1.1 * w;
          comWeight += 1.1 * w;
          break;
        case 'ind_factory':
        case 'ind_food':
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
        case 'road_ring':
          trafficWeight += 1.8 * w;
          break;
        case 'road_highway':
        case 'gateway_port':
        case 'gateway_station':
        case 'infra_train_station':
          trafficWeight += 2.8 * w;
          break;
        case 'river_water':
          waterWeight += 2.8 * w;
          break;
        case 'lowland_marsh':
          waterWeight += 1.5 * w;
          natureWeight += 1.2 * w;
          break;
        case 'agr_farm':
        case 'park':
          natureWeight += 2.2 * w;
          break;
        case 'empty_land':
        default:
          natureWeight += 1.0 * w;
          break;
      }
    }
  }

  const zoomFactor = Math.max(
    0.4,
    Math.min(1.2, 1.22 - (cameraDistance - 16) / 115)
  );

  const cityPopFactor = Math.min(1, totalPopulation / 1200);
  const localPopFactor = Math.min(
    1,
    (localOccupants + localWorkers * 1.4) / 220
  );
  const resPresenceFactor = Math.min(1, resWeight / 5.5);

  const populationDensity = Number(
    Math.min(
      1,
      (localPopFactor * 0.62 +
        cityPopFactor * 0.23 +
        resPresenceFactor * 0.25) *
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
    Math.min(1, ((comWeight + showbizWeight * 0.9) / 5.0) * zoomFactor).toFixed(
      3
    )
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
          (1 - Math.min(0.65, (commercialIntensity + industryIntensity) * 0.5))
      )
    ).toFixed(3)
  );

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

/**
 * [SFX-AUDIO-2026.15] Hệ thống âm thanh tương tác & đô thị Pure Web Audio API (0ms latency).
 * Không tải file âm thanh ngoài. Hỗ trợ riêng biệt âm lượng SFX / Ambient, Mute/Unmute,
 * sóng nước gần sông, mật độ xe/người đi bộ theo dân số, mưa rơi (pink noise) & sấm rền xa.
 */
class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings = readStoredAudioSettings();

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

  // Buses
  private sfxMasterGain: GainNode | null = null;
  private masterAmbienceGain: GainNode | null = null;

  // Ambient Graph Nodes
  private ambienceStarted = false;
  private natureGain: GainNode | null = null;
  private natureFilter: BiquadFilterNode | null = null;
  private waterWaveGain: GainNode | null = null;
  private waterWaveFilter: BiquadFilterNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private industryTrafficOsc: OscillatorNode | null = null;
  private industryTrafficGain: GainNode | null = null;
  private industryTrafficFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;

  private lastAccentAt = 0;
  private lastThunderAt = 0;
  private nextThunderDelaySec = 11;

  // Polyphony guard & throttles
  private activeSfxVoices = 0;
  private lastSliderTickMs = 0;
  private lastFloodWarnMs = 0;
  private lastOverloadBuzzMs = 0;
  private lastAlertSignalMs = 0;
  private lastBudgetBeepMs = 0;
  private listenersAttached = false;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  constructor() {
    this.attachLifecycleListeners();
  }

  public get muted(): boolean {
    return this.settings.muted;
  }

  public set muted(val: boolean) {
    this.setMuted(Boolean(val));
  }

  public getAudioSettings(): AudioSettings {
    return { ...this.settings };
  }

  public setAudioSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = {
      muted:
        partial.muted !== undefined
          ? Boolean(partial.muted)
          : this.settings.muted,
      sfxVolume:
        partial.sfxVolume !== undefined
          ? clamp01(partial.sfxVolume, this.settings.sfxVolume)
          : this.settings.sfxVolume,
      ambientVolume:
        partial.ambientVolume !== undefined
          ? clamp01(partial.ambientVolume, this.settings.ambientVolume)
          : this.settings.ambientVolume,
    };
    persistAudioSettings(this.settings);
    this.syncMasterBusGains();
    return this.getAudioSettings();
  }

  public setSfxVolume(volume: number): AudioSettings {
    return this.setAudioSettings({ sfxVolume: volume });
  }

  public setAmbientVolume(volume: number): AudioSettings {
    return this.setAudioSettings({ ambientVolume: volume });
  }

  public setMuted(nextMuted: boolean): boolean {
    this.settings = { ...this.settings, muted: Boolean(nextMuted) };
    persistAudioSettings(this.settings);
    this.syncMasterBusGains();
    if (!this.settings.muted) {
      this.unlockAudioContext();
    }
    return this.settings.muted;
  }

  public toggleMute(): boolean {
    return this.setMuted(!this.settings.muted);
  }

  private syncMasterBusGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const isMuted = this.settings.muted;
    if (this.sfxMasterGain) {
      const targetSfx = isMuted ? 0.0001 : Math.max(0.0001, this.settings.sfxVolume);
      this.sfxMasterGain.gain.setTargetAtTime(targetSfx, now, 0.04);
    }
    if (this.masterAmbienceGain) {
      const targetAmb = isMuted
        ? 0.0001
        : Math.max(0.0001, this.settings.ambientVolume * 0.34);
      this.masterAmbienceGain.gain.setTargetAtTime(targetAmb, now, 0.12);
    }
  }

  private attachLifecycleListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') return;
    this.listenersAttached = true;

    const handleFirstInteraction = () => {
      if (this.settings.muted) return;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('pointerdown', handleFirstInteraction, true);
        window.removeEventListener('touchstart', handleFirstInteraction, true);
        window.removeEventListener('keydown', handleFirstInteraction, true);
      }
    };

    window.addEventListener('pointerdown', handleFirstInteraction, true);
    window.addEventListener('touchstart', handleFirstInteraction, true);
    window.addEventListener('keydown', handleFirstInteraction, true);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          this.masterAmbienceGain?.gain.setTargetAtTime(
            0.0001,
            this.ctx.currentTime,
            0.12
          );
        } else if (!this.settings.muted) {
          if (this.ctx.state === 'suspended') {
            try {
              const res = this.ctx.resume() as Promise<void> | undefined;
              if (res && typeof res.catch === 'function') res.catch(() => {});
            } catch {
              // Ignore restricted resume errors
            }
          }
          this.syncMasterBusGains();
        }
      });
    }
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
    const releaseMs = Math.max(65, Math.round(durationSec * 1000) + 30);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
      }, releaseMs);
    } else {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    }
    return true;
  }

  private getSfxOutput(ctx: AudioContext): AudioNode {
    if (!this.sfxMasterGain) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(
        this.settings.muted ? 0.0001 : Math.max(0.0001, this.settings.sfxVolume),
        ctx.currentTime
      );
      g.connect(ctx.destination);
      this.sfxMasterGain = g;
    }
    return this.sfxMasterGain;
  }

  private getWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (
      this.whiteNoiseBuffer &&
      this.whiteNoiseBuffer.sampleRate === ctx.sampleRate
    ) {
      return this.whiteNoiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.0);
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
    const len = Math.floor(ctx.sampleRate * 2.5);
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
    attackSec = 0.008,
    dest?: AudioNode
  ): void {
    const src = ctx.createBufferSource();
    src.buffer =
      noiseType === 'pink'
        ? this.getPinkNoiseBuffer(ctx)
        : this.getWhiteNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(Math.max(30, freqStart), startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(30, freqEnd),
        startTime + durationSec
      );
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest ?? this.getSfxOutput(ctx));
    src.start(startTime);
    src.stop(startTime + durationSec + 0.03);
  }

  private playSubPunch(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
    type: OscillatorType = 'sine',
    dest?: AudioNode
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
    gain.connect(dest ?? this.getSfxOutput(ctx));
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.02);
  }

  private ensureContext(): AudioContext | null {
    if (this.settings.muted) return null;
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

  private ensureSfxContext(): AudioContext | null {
    if (this.settings.muted || this.settings.sfxVolume <= 0.001) return null;
    return this.ensureContext();
  }

  private ensureAmbienceGraph(ctx: AudioContext): void {
    if (this.ambienceStarted && this.masterAmbienceGain) return;
    try {
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(
        this.settings.muted ? 0.0001 : this.settings.ambientVolume * 0.34,
        now
      );
      master.connect(ctx.destination);
      this.masterAmbienceGain = master;

      const pinkBuf = this.getPinkNoiseBuffer(ctx);

      // Layer 1: Gió & sinh thái nền (lowpass pink noise)
      const natureSource = ctx.createBufferSource();
      natureSource.buffer = pinkBuf;
      natureSource.loop = true;
      const natureFilter = ctx.createBiquadFilter();
      natureFilter.type = 'lowpass';
      natureFilter.frequency.setValueAtTime(300, now);
      const natureGain = ctx.createGain();
      natureGain.gain.setValueAtTime(0.04, now);
      natureSource.connect(natureFilter);
      natureFilter.connect(natureGain);
      natureGain.connect(master);
      natureSource.start(now);
      this.natureFilter = natureFilter;
      this.natureGain = natureGain;

      // Layer 1B: Sóng nước êm dịu khi lia camera gần sông (elevation === -1), điều biến LFO chậm
      const waveSource = ctx.createBufferSource();
      waveSource.buffer = pinkBuf;
      waveSource.loop = true;
      const waveFilter = ctx.createBiquadFilter();
      waveFilter.type = 'bandpass';
      waveFilter.frequency.setValueAtTime(420, now);
      waveFilter.Q.setValueAtTime(0.9, now);
      const waveLfo = ctx.createOscillator();
      waveLfo.type = 'sine';
      waveLfo.frequency.setValueAtTime(0.18, now);
      const waveLfoGain = ctx.createGain();
      waveLfoGain.gain.setValueAtTime(160, now);
      waveLfo.connect(waveLfoGain);
      waveLfoGain.connect(waveFilter.frequency);
      waveLfo.start(now);
      const waveGain = ctx.createGain();
      waveGain.gain.setValueAtTime(0.001, now);
      waveSource.connect(waveFilter);
      waveFilter.connect(waveGain);
      waveGain.connect(master);
      waveSource.start(now);
      this.waterWaveFilter = waveFilter;
      this.waterWaveGain = waveGain;

      // Layer 2: Nhịp sống đô thị / dân cư / người đi bộ (bandpass murmur)
      const crowdSource = ctx.createBufferSource();
      crowdSource.buffer = pinkBuf;
      crowdSource.loop = true;
      const crowdFilter = ctx.createBiquadFilter();
      crowdFilter.type = 'bandpass';
      crowdFilter.frequency.setValueAtTime(580, now);
      crowdFilter.Q.setValueAtTime(1.8, now);
      const crowdGain = ctx.createGain();
      crowdGain.gain.setValueAtTime(0.001, now);
      crowdSource.connect(crowdFilter);
      crowdFilter.connect(crowdGain);
      crowdGain.connect(master);
      crowdSource.start(now);
      this.crowdFilter = crowdFilter;
      this.crowdGain = crowdGain;

      // Layer 3: Động cơ giao thông & nhà máy công nghiệp (low triangle drone)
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

      // Layer 4: Mưa rơi Mùa Mưa Bão (pink noise filtered rain wash)
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = pinkBuf;
      rainSource.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.setValueAtTime(1450, now);
      rainFilter.Q.setValueAtTime(0.55, now);
      const rainGain = ctx.createGain();
      rainGain.gain.setValueAtTime(0.0001, now);
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSource.start(now);
      this.rainFilter = rainFilter;
      this.rainGain = rainGain;

      this.ambienceStarted = true;
    } catch {
      // Ignore Web Audio graph error in restricted headless environments
    }
  }

  private playDistantThunder(ctx: AudioContext): void {
    if (!this.masterAmbienceGain) return;
    const now = ctx.currentTime;
    // Tiếng sấm rền xa trầm ấm + dư chấn ngắt quãng
    this.playFilteredNoiseBurst(
      ctx,
      now,
      2.3,
      'pink',
      'lowpass',
      160,
      46,
      0.85,
      0.24,
      0.18,
      this.masterAmbienceGain
    );
    this.playFilteredNoiseBurst(
      ctx,
      now + 0.55,
      1.7,
      'pink',
      'lowpass',
      115,
      38,
      0.9,
      0.16,
      0.14,
      this.masterAmbienceGain
    );
    this.playSubPunch(
      ctx,
      now + 0.08,
      1.4,
      62,
      28,
      0.11,
      'sine',
      this.masterAmbienceGain
    );
  }

  /**
   * Cập nhật âm thanh nền (Ambience) động theo vị trí Camera, loại công trình,
   * dân số, mật độ xe/người đi bộ, sông (elevation === -1) và Mùa Mưa Bão.
   */
  public updateAmbienceFromCamera(
    grid: TileData[][],
    focusGridX: number,
    focusGridZ: number,
    totalPopulation: number,
    cameraDistance = 42,
    options?: DynamicAmbienceOptions
  ): AmbienceProfile {
    const profile = computeCameraAmbienceProfile(
      grid,
      focusGridX,
      focusGridZ,
      totalPopulation,
      cameraDistance
    );
    this.currentAmbienceProfile = profile;

    if (this.settings.muted || this.settings.ambientVolume <= 0.001) {
      return profile;
    }
    const ctx = this.ensureContext();
    if (!ctx) return profile;
    this.ensureAmbienceGraph(ctx);

    const now = ctx.currentTime;
    const smoothTime = 0.28;
    const season = options?.season ?? 'dry';
    const zoomPresence = Math.max(
      0.35,
      Math.min(1.25, 1.25 - (cameraDistance - 14) / 110)
    );
    const vehicleFactor = Math.min(
      1,
      (options?.activeVehicleCount ?? 0) / 140
    );
    const pedFactor = Math.min(
      1,
      (options?.activePedestrianCount ?? 0) / 180
    );

    // Đếm độ gần sông (elevation === -1) trong bán kính 2 ô
    let riverProximity = 0;
    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = profile.focusGridX + dx;
        const tz = profile.focusGridZ + dz;
        if (tz < 0 || tz >= rows || tx < 0 || tx >= cols) continue;
        const cell = grid[tz][tx];
        if (cell.elevation === -1 || cell.type === 'river_water') {
          riverProximity += 1 / (1 + Math.hypot(dx, dz) * 0.7);
        }
      }
    }
    const riverLevel = Math.min(1, riverProximity / 4.2) * zoomPresence;

    if (this.natureGain && this.natureFilter) {
      const targetNatureGain = 0.018 + profile.natureWaterIntensity * 0.08;
      const targetNatureFreq =
        profile.dominantZone === 'waterfront' ? 420 : 280;
      this.natureGain.gain.setTargetAtTime(targetNatureGain, now, smoothTime);
      this.natureFilter.frequency.setTargetAtTime(
        targetNatureFreq,
        now,
        smoothTime
      );
    }

    if (this.waterWaveGain && this.waterWaveFilter) {
      const highTideBoost = season === 'high_tide' ? 1.35 : 1.0;
      const targetWaveGain =
        riverLevel > 0.05 ? 0.01 + riverLevel * 0.14 * highTideBoost : 0.0008;
      this.waterWaveGain.gain.setTargetAtTime(targetWaveGain, now, 0.35);
    }

    if (this.crowdGain && this.crowdFilter) {
      const bustle = Math.min(
        1,
        (profile.populationDensity * 0.55 +
          profile.commercialIntensity * 0.4 +
          pedFactor * 0.4) *
          zoomPresence
      );
      const targetCrowdGain = 0.002 + bustle * 0.11;
      const targetCrowdFreq = 460 + bustle * 420;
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
        (profile.industryIntensity * 0.6 +
          profile.trafficIntensity * 0.45 +
          vehicleFactor * 0.45) *
          zoomPresence
      );
      const targetIndGain = 0.001 + mechLevel * 0.07;
      const targetOscFreq =
        profile.dominantZone === 'industrial'
          ? 64 + profile.industryIntensity * 26
          : 78 + Math.max(profile.trafficIntensity, vehicleFactor) * 34;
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
        125 + mechLevel * 125,
        now,
        smoothTime
      );
    }

    if (this.rainGain && this.rainFilter) {
      const isMonsoon = season === 'monsoon';
      const targetRainGain = isMonsoon
        ? 0.19 * Math.max(0.65, zoomPresence * 0.9)
        : 0.0001;
      this.rainGain.gain.setTargetAtTime(targetRainGain, now, 0.55);
      this.rainFilter.frequency.setTargetAtTime(
        isMonsoon ? 1320 + zoomPresence * 480 : 1200,
        now,
        0.5
      );
      if (isMonsoon && now - this.lastThunderAt > this.nextThunderDelaySec) {
        this.lastThunderAt = now;
        this.nextThunderDelaySec = 9 + Math.random() * 9;
        this.playDistantThunder(ctx);
      }
    }

    // Điểm xuyết âm thanh chi tiết (Acoustic Micro-Accents)
    if (now - this.lastAccentAt > 2.6) {
      this.lastAccentAt = now;
      this.playZoneMicroAccent(ctx, profile);
    }

    return profile;
  }

  private playZoneMicroAccent(
    ctx: AudioContext,
    profile: AmbienceProfile
  ): void {
    const dest = this.masterAmbienceGain ?? ctx.destination;
    const now = ctx.currentTime;
    if (
      profile.dominantZone === 'commercial' ||
      profile.dominantZone === 'showbiz'
    ) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1174.66, now + 0.06);
      gain.gain.setValueAtTime(0.045 * profile.commercialIntensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.23);
    } else if (
      profile.dominantZone === 'residential' &&
      profile.populationDensity > 0.25
    ) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(493.88, now + 0.05);
      gain.gain.setValueAtTime(0.036 * profile.populationDensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (
      profile.dominantZone === 'nature' ||
      profile.dominantZone === 'waterfront'
    ) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1318.5, now);
      osc.frequency.exponentialRampToValueAtTime(1567.98, now + 0.09);
      gain.gain.setValueAtTime(0.03 * profile.natureWaterIntensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
      osc.connect(gain);
      gain.connect(dest);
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

  /**
   * Tiếng bíp trầm đôi đồng bộ nhịp rung thanh ngân sách khi thiếu tiền (budgetInsufficientNonce).
   */
  public playBudgetInsufficient(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastBudgetBeepMs < 140) return;
    this.lastBudgetBeepMs = nowMs;

    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.32)) return;

    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;
    const beeps = [
      { offset: 0, startFreq: 196.0, endFreq: 174.61 },
      { offset: 0.115, startFreq: 155.56, endFreq: 130.81 },
    ];
    for (const b of beeps) {
      const t = now + b.offset;
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(b.startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(b.endFreq, t + 0.085);

      sub.type = 'sine';
      sub.frequency.setValueAtTime(b.startFreq * 0.5, t);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      sub.start(t);
      osc.stop(t + 0.105);
      sub.stop(t + 0.105);
    }
  }

  /**
   * Tín hiệu cảnh báo đô thị thanh lịch khi phát sinh Alert mới.
   */
  public playAlertSignal(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastAlertSignalMs < 1200) return;
    this.lastAlertSignalMs = nowMs;

    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.42)) return;

    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;
    const notes = [659.25, 880.0, 987.77];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  /**
   * Hợp âm chuông thăng sáng khi duyệt / điều chỉnh chính sách đô thị.
   */
  public playPolicyApprove(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.36)) return;
    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.062, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playAdvisorAlert(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.32)) return;
    const out = this.getSfxOutput(ctx);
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
      gain.connect(out);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.23);
    });
  }

  /**
   * Tiếng thi công Foley đặt gạch/bê tông trầm chắc theo nhóm công trình.
   */
  public playBuildByCategory(toolId: ToolId): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.36)) return;

    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;
    const pitchVar = 0.95 + Math.random() * 0.1;

    if (toolId.startsWith('road_')) {
      this.playSubPunch(ctx, now, 0.22, 95 * pitchVar, 44, 0.19, 'triangle', out);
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
        0.012,
        out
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
        0.006,
        out
      );
      return;
    }

    if (toolId === 'agr_farm' || toolId === 'park') {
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
        0.014,
        out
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
        0.01,
        out
      );
      this.playSubPunch(ctx, now, 0.11, 112, 54, 0.09, 'sine', out);
      return;
    }

    if (toolId.startsWith('ind_')) {
      this.playSubPunch(ctx, now, 0.18, 138 * pitchVar, 42, 0.2, 'sawtooth', out);
      const clang = ctx.createOscillator();
      const clangGain = ctx.createGain();
      clang.type = 'square';
      clang.frequency.setValueAtTime(860 * pitchVar, now);
      clang.frequency.exponentialRampToValueAtTime(340, now + 0.09);
      clangGain.gain.setValueAtTime(0.06, now);
      clangGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      clang.connect(clangGain);
      clangGain.connect(out);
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
        0.01,
        out
      );
      return;
    }

    // res_* / pub_* / com_* / national_university / research_institute: Đặt gạch & bê tông trầm chắc
    this.playSubPunch(ctx, now, 0.25, 146 * pitchVar, 36, 0.24, 'sine', out);
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.16,
      'pink',
      'bandpass',
      900 * pitchVar,
      320,
      1.3,
      0.16,
      0.005,
      out
    );
    this.playSubPunch(
      ctx,
      now + 0.085,
      0.14,
      210 * pitchVar,
      82,
      0.1,
      'triangle',
      out
    );
  }

  public playLandStamp(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.26)) return;
    const out = this.getSfxOutput(ctx);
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
      0.012,
      out
    );
    this.playSubPunch(ctx, now + 0.052, 0.14, 178, 50, 0.22, 'sine', out);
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
      0.004,
      out
    );
  }

  public playCashRegister(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.44)) return;
    const out = this.getSfxOutput(ctx);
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
      0.003,
      out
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
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  public playMonthlySettlement(netCashflow: number): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.54)) return;
    const out = this.getSfxOutput(ctx);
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
        gain.connect(out);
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
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }
  }

  public playLevelUp(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.84)) return;
    const out = this.getSfxOutput(ctx);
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
      brassGain.connect(out);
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
      bellGain.connect(out);
      bell.start(t);
      bell.stop(t + 0.54);
    });
  }

  public playSliderTick(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastSliderTickMs < SLIDER_TICK_THROTTLE_MS) return;
    this.lastSliderTickMs = nowMs;

    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.05)) return;
    const out = this.getSfxOutput(ctx);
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
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playFloodWarning(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastFloodWarnMs < 4000) return;
    this.lastFloodWarnMs = nowMs;

    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.62)) return;
    const out = this.getSfxOutput(ctx);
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
      0.04,
      out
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
    gain.connect(out);
    osc.start(now + 0.05);
    osc.stop(now + 0.5);
  }

  public playOverloadBuzz(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastOverloadBuzzMs < 4000) return;
    this.lastOverloadBuzzMs = nowMs;

    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.45)) return;
    const out = this.getSfxOutput(ctx);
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
    gain.connect(out);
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
      0.004,
      out
    );
  }

  public playBuild(): void {
    this.playBuildByCategory('res_low');
  }

  /**
   * Tiếng rạn vỡ trầm + vụn đá bê tông khi giải tỏa công trình.
   */
  public playClearance(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.38)) return;
    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;

    this.playSubPunch(ctx, now, 0.28, 148, 36, 0.22, 'sawtooth', out);
    this.playFilteredNoiseBurst(
      ctx,
      now,
      0.28,
      'pink',
      'lowpass',
      1250,
      240,
      1.1,
      0.18,
      0.008,
      out
    );
    // Tiếng vụn đá rạn nứt ngắn
    this.playFilteredNoiseBurst(
      ctx,
      now + 0.065,
      0.18,
      'white',
      'bandpass',
      2100,
      740,
      1.9,
      0.09,
      0.005,
      out
    );
  }

  public playDrainage(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.28)) return;
    const out = this.getSfxOutput(ctx);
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
      0.012,
      out
    );
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.18);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playConcert(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.55)) return;
    const out = this.getSfxOutput(ctx);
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
      gain.connect(out);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.36);
    });
  }

  public playClick(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.06)) return;
    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playError(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.22)) return;
    const out = this.getSfxOutput(ctx);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.setValueAtTime(130, now + 0.08);
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /**
   * Hợp âm chuông thăng sáng khi nâng cấp công trình.
   */
  public playUpgrade(): void {
    const ctx = this.ensureSfxContext();
    if (!ctx) return;
    if (!this.reserveSfxVoice(0.42)) return;
    const out = this.getSfxOutput(ctx);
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
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}

export const soundEngine = new ProceduralSoundEngine();
export { ProceduralSoundEngine };
