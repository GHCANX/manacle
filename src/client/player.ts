// Native audio engine + floating playback dock.
//
// The Bandcamp iframe is cross-origin and exposes no control API, so a dock that
// can pause, skip and seek has to drive its own <audio> element. Tracks with an
// `audio_url` (files in the AUDIO R2 bucket, served at /audio/<key>) play here;
// releases without audio fall back to the Bandcamp embed in app.js.

export interface Track {
  title: string;
  duration_seconds: number | null;
  audio_url?: string | null;
}

export interface Release {
  title: string;
  cover_art_url?: string | null;
  bandcamp_url?: string | null;
  tracks: Track[];
}

export interface PlayerState {
  release: Release | null;
  index: number;
  track: Track | null;
  playing: boolean;
  loading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  error: string | null;
}

const VOLUME_KEY = 'manacle.volume';

// Image URL -> content hash, stamped by scripts/build.mjs; unbuilt `wrangler dev` serves plain paths.
declare const __IMAGE_VERSIONS__: Record<string, string> | undefined;
const IMAGE_V: Record<string, string> = typeof __IMAGE_VERSIONS__ === 'undefined' ? {} : __IMAGE_VERSIONS__;
export const versioned = (src: string): string => (IMAGE_V[src] ? `${src}?v=${IMAGE_V[src]}` : src);

export const playable = (t: Track | undefined | null): t is Track & { audio_url: string } => !!t?.audio_url;

export function formatTime(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '0:00';
  const total = Math.floor(s);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Owns the <audio> element and the play queue. Emits 'change' on state changes
 *  and 'time' on progress updates (kept separate so the UI can update cheaply). */
export class AudioController extends EventTarget {
  readonly audio: HTMLAudioElement;
  private release: Release | null = null;
  private index = -1;
  private loading = false;
  private error: string | null = null;

  constructor(audio = new Audio()) {
    super();
    this.audio = audio;
    audio.preload = 'metadata';
    try {
      const saved = Number(localStorage.getItem(VOLUME_KEY));
      if (saved >= 0 && saved <= 1 && localStorage.getItem(VOLUME_KEY) !== null) audio.volume = saved;
    } catch { /* storage unavailable */ }

    const changed = () => this.emit('change');
    audio.addEventListener('play', changed);
    audio.addEventListener('pause', changed);
    audio.addEventListener('volumechange', () => {
      try { localStorage.setItem(VOLUME_KEY, String(audio.volume)); } catch { /* ignore */ }
      changed();
    });
    audio.addEventListener('loadedmetadata', changed);
    audio.addEventListener('waiting', () => { this.loading = true; changed(); });
    audio.addEventListener('playing', () => { this.loading = false; this.error = null; changed(); });
    audio.addEventListener('canplay', () => { this.loading = false; changed(); });
    audio.addEventListener('timeupdate', () => this.emit('time'));
    audio.addEventListener('ended', () => { if (!this.next()) changed(); });
    audio.addEventListener('error', () => {
      this.loading = false;
      this.error = 'This track could not be loaded.';
      changed();
    });
    this.bindMediaSession();
  }

  get state(): PlayerState {
    const a = this.audio;
    return {
      release: this.release,
      index: this.index,
      track: this.release?.tracks[this.index] ?? null,
      playing: !a.paused,
      loading: this.loading,
      currentTime: a.currentTime,
      duration: Number.isFinite(a.duration) ? a.duration : (this.release?.tracks[this.index]?.duration_seconds ?? 0),
      volume: a.volume,
      muted: a.muted,
      error: this.error,
    };
  }

  /** Loads track `index` of `release` and starts playback. */
  async play(release: Release, index: number): Promise<void> {
    const track = release.tracks[index];
    if (!playable(track)) return;
    if (this.release === release && this.index === index) return this.resume();
    this.release = release;
    this.index = index;
    this.error = null;
    this.loading = true;
    this.audio.src = track.audio_url;
    this.updateMediaSession();
    this.emit('change');
    await this.resume();
  }

  async resume(): Promise<void> {
    try {
      await this.audio.play();
    } catch (err) {
      // AbortError: superseded by another load. NotAllowedError: autoplay blocked.
      if ((err as DOMException).name !== 'AbortError') { this.loading = false; this.emit('change'); }
    }
  }

  pause(): void { this.audio.pause(); }

  toggle(): void {
    if (!this.release) return;
    if (this.audio.paused) void this.resume(); else this.pause();
  }

  /** Skips to the next playable track. Returns false at the end of the release. */
  next(): boolean {
    const i = this.findPlayable(this.index + 1, 1);
    if (i < 0 || !this.release) return false;
    void this.play(this.release, i);
    return true;
  }

  /** Restarts the track if more than 3s in, otherwise goes to the previous playable track. */
  previous(): void {
    if (!this.release) return;
    const i = this.findPlayable(this.index - 1, -1);
    if (this.audio.currentTime > 3 || i < 0) { this.seek(0); return; }
    void this.play(this.release, i);
  }

  seek(seconds: number): void {
    const { duration } = this.state;
    this.audio.currentTime = Math.max(0, Math.min(seconds, duration || seconds));
    this.emit('time');
  }

  setVolume(v: number): void {
    this.audio.volume = Math.max(0, Math.min(1, v));
    if (this.audio.volume > 0) this.audio.muted = false;
  }

  toggleMute(): void { this.audio.muted = !this.audio.muted; }

  hasNext(): boolean { return this.findPlayable(this.index + 1, 1) >= 0; }

  private findPlayable(from: number, step: 1 | -1): number {
    const tracks = this.release?.tracks ?? [];
    for (let i = from; i >= 0 && i < tracks.length; i += step) if (playable(tracks[i])) return i;
    return -1;
  }

  private emit(type: 'change' | 'time'): void { this.dispatchEvent(new Event(type)); }

  private bindMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (action: MediaSessionAction, fn: MediaSessionActionHandler) => {
      try { ms.setActionHandler(action, fn); } catch { /* unsupported action */ }
    };
    set('play', () => void this.resume());
    set('pause', () => this.pause());
    set('previoustrack', () => this.previous());
    set('nexttrack', () => { this.next(); });
    set('seekto', (d) => { if (d.seekTime != null) this.seek(d.seekTime); });
  }

  private updateMediaSession(): void {
    const { track, release } = this.state;
    if (!('mediaSession' in navigator) || !track || !release) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: 'Manacle',
      album: release.title,
      artwork: release.cover_art_url ? [{ src: new URL(release.cover_art_url, location.href).href, sizes: '1200x1200' }] : [],
    });
  }
}

// ---------------------------------------------------------------- Dock UI

const ICONS = {
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  prev: '<path d="M6 6h2v12H6zM9.5 12 18 18V6z"/>',
  next: '<path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9zM16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="m16 9 5 6m0-6-5 6" stroke="currentColor" stroke-width="1.8"/>',
};
const icon = (name: keyof typeof ICONS) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">${ICONS[name]}</svg>`;

/** Renders the floating dock into `root` and keeps it in sync with `player`. */
export function mountDock(root: HTMLElement, player: AudioController): void {
  root.innerHTML = `
    <div class="dock-inner">
      <img class="dock-art" alt="">
      <div class="dock-meta">
        <strong class="dock-title"></strong>
        <span class="dock-sub"></span>
      </div>
      <div class="dock-transport">
        <button type="button" class="dock-btn" data-act="prev" aria-label="Previous track">${icon('prev')}</button>
        <button type="button" class="dock-btn dock-play" data-act="toggle" aria-label="Play">${icon('play')}</button>
        <button type="button" class="dock-btn" data-act="next" aria-label="Next track">${icon('next')}</button>
      </div>
      <div class="dock-scrub">
        <time class="dock-elapsed">0:00</time>
        <input type="range" class="dock-seek" min="0" max="0" step="0.1" value="0" aria-label="Seek">
        <time class="dock-remaining">-0:00</time>
      </div>
      <div class="dock-volume">
        <button type="button" class="dock-btn" data-act="mute" aria-label="Mute">${icon('vol')}</button>
        <input type="range" class="dock-vol" min="0" max="1" step="0.01" aria-label="Volume">
      </div>
    </div>`;

  const q = <T extends Element>(sel: string) => root.querySelector(sel) as T;
  const art = q<HTMLImageElement>('.dock-art');
  const title = q<HTMLElement>('.dock-title');
  const sub = q<HTMLElement>('.dock-sub');
  const playBtn = q<HTMLButtonElement>('[data-act="toggle"]');
  const nextBtn = q<HTMLButtonElement>('[data-act="next"]');
  const muteBtn = q<HTMLButtonElement>('[data-act="mute"]');
  const seek = q<HTMLInputElement>('.dock-seek');
  const vol = q<HTMLInputElement>('.dock-vol');
  const elapsed = q<HTMLElement>('.dock-elapsed');
  const remaining = q<HTMLElement>('.dock-remaining');
  let scrubbing = false;

  root.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'toggle') player.toggle();
    if (act === 'prev') player.previous();
    if (act === 'next') player.next();
    if (act === 'mute') player.toggleMute();
  });

  // Scrub: preview the time while dragging, commit the seek on release.
  seek.addEventListener('input', () => {
    scrubbing = true;
    const d = player.state.duration;
    elapsed.textContent = formatTime(Number(seek.value));
    remaining.textContent = `-${formatTime(d - Number(seek.value))}`;
    paintRange(seek);
  });
  seek.addEventListener('change', () => { scrubbing = false; player.seek(Number(seek.value)); });
  vol.addEventListener('input', () => { player.setVolume(Number(vol.value)); paintRange(vol); });

  const renderTime = () => {
    const { currentTime, duration } = player.state;
    if (scrubbing) return;
    seek.max = String(duration || 0);
    seek.value = String(currentTime);
    elapsed.textContent = formatTime(currentTime);
    remaining.textContent = `-${formatTime(duration - currentTime)}`;
    paintRange(seek);
  };

  const render = () => {
    const s = player.state;
    if (!s.track || !s.release) return;
    root.hidden = false;
    requestAnimationFrame(() => document.body.classList.add('dock-open'));
    art.src = versioned(s.release.cover_art_url ?? '/images/logo.png');
    title.textContent = s.track.title;
    sub.textContent = s.error ?? `${s.release.title} · ${formatTime(s.duration)}`;
    root.classList.toggle('is-error', !!s.error);
    root.classList.toggle('is-loading', s.loading);
    playBtn.innerHTML = icon(s.playing ? 'pause' : 'play');
    playBtn.setAttribute('aria-label', s.playing ? 'Pause' : 'Play');
    nextBtn.disabled = !player.hasNext();
    muteBtn.innerHTML = icon(s.muted || s.volume === 0 ? 'mute' : 'vol');
    muteBtn.setAttribute('aria-label', s.muted ? 'Unmute' : 'Mute');
    vol.value = String(s.muted ? 0 : s.volume);
    paintRange(vol);
    renderTime();
  };

  player.addEventListener('change', render);
  player.addEventListener('time', renderTime);

  // Space toggles playback, except while typing or on a focused control.
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || !player.state.release) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select, button, a, [contenteditable], dialog[open]')) return;
    e.preventDefault();
    player.toggle();
  });
}

/** Fills the range track up to the thumb (WebKit has no native "progress" styling). */
function paintRange(input: HTMLInputElement): void {
  const max = Number(input.max) || 1;
  input.style.setProperty('--fill', `${(Number(input.value) / max) * 100}%`);
}
