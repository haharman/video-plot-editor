export const RATES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];

interface Media {
  element: HTMLVideoElement;
  /** The video may come from another version, where the same scene sits at another time. */
  toMedia: (time: number) => number;
  toTimeline: (time: number) => number;
}

interface Sound {
  element: HTMLMediaElement;
  toMedia: (time: number) => number;
}

/** Further apart than this, the sound has to jump. Anything less is the two clocks drifting. */
const DRIFT = 0.3;

/** The playhead. While a video is attached and playing, the video is the clock. */
export class Player {
  time = 0;
  playing = false;
  rate = 1;
  duration = 0;
  /** Set while a range is being marked: playback goes on past the end. */
  openEnded = false;
  /** Starts over at the end instead of stopping. */
  loop = false;
  /** Silences everything that plays. */
  muted = false;
  private media: Media | null = null;
  /** Heard while there is no video to see. Unlike a video, it has no say in which parts are played. */
  private sound: Sound | null = null;
  /** Set when the browser would not play the sound. The clock then runs without it until the next start. */
  private refused = false;
  /** Set when the range being marked began where the video has nothing. The clock then runs without it. */
  private alone = false;
  private frame = 0;
  private last = 0;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  seek(time: number): void {
    this.time = Math.min(Math.max(0, time), this.limit);
    if (this.media) this.media.element.currentTime = this.media.toMedia(this.time);
    if (this.playing) this.startSound();
    this.emit();
  }

  toggle = (): void => (this.playing ? this.pause() : this.play());

  play(): void {
    if (!this.openEnded) {
      if (this.duration === 0) return;
      if (this.time >= this.duration - 0.01) this.seek(0);
    }
    this.playing = true;
    this.last = performance.now();
    this.startMedia();
    this.startSound();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.tick);
    this.emit();
  }

  pause(): void {
    // Frames can be far apart; stop where the video really is.
    if (this.playing && this.media && !this.pastMedia()) this.time = Math.min(this.limit, this.media.toTimeline(this.media.element.currentTime));
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.media?.element.pause();
    this.sound?.element.pause();
    this.emit();
  }

  setRate(rate: number): void {
    this.rate = rate;
    for (const { element } of this.sources) element.playbackRate = rate;
    this.emit();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const { element } of this.sources) element.muted = muted;
    this.emit();
  }

  private get sources(): (Media | Sound)[] {
    return [this.media, this.sound].filter((source) => source !== null);
  }

  setDuration(duration: number): void {
    this.duration = duration;
    if (this.time > duration && !this.openEnded) this.seek(duration);
  }

  /** Ends the marking of a range. Playback goes on only if it was running before and something is left to play. */
  closeEnd(keepPlaying: boolean): void {
    const past = this.time >= this.duration;
    if (!keepPlaying || (past && !this.loop)) this.pause();
    const behind = this.pastMedia();
    this.openEnded = false;
    if (this.playing && behind) {
      this.seek(this.time);
      this.startMedia();
    }
  }

  private get limit(): number {
    return this.openEnded ? Infinity : this.duration;
  }

  /** The video is over, but a range is still being marked: the clock takes over. */
  private pastMedia(): boolean {
    return this.openEnded && this.media !== null && (this.alone || this.media.element.ended);
  }

  attach(media: Media): () => void {
    this.media = media;
    media.element.playbackRate = this.rate;
    media.element.muted = this.muted;
    media.element.currentTime = media.toMedia(this.time);
    if (this.playing) this.startMedia();
    return () => {
      if (this.media !== media) return;
      media.element.pause();
      this.media = null;
      this.last = performance.now();
    };
  }

  attachSound(sound: Sound): () => void {
    this.sound = sound;
    sound.element.playbackRate = this.rate;
    sound.element.muted = this.muted;
    if (this.playing) this.startSound();
    return () => {
      sound.element.pause();
      if (this.sound === sound) this.sound = null;
    };
  }

  /** Plays the sound from where the playhead is. */
  private startSound(): void {
    this.refused = false;
    if (!this.sound) return;
    const { element, toMedia } = this.sound;
    const time = toMedia(this.time);
    if (time >= element.duration) return element.pause();
    element.currentTime = time;
    element.play().catch((error: unknown) => {
      // A pause that came first is not a refusal.
      if (!(error instanceof DOMException && error.name === 'AbortError')) this.refused = true;
    });
  }

  /** Moves the playhead on, in step with the sound where there is one. */
  private advance(elapsed: number): number {
    const next = this.time + Math.max(0, elapsed);
    if (!this.sound || this.refused) return next;
    const { element, toMedia } = this.sound;
    const time = toMedia(next);
    if (time >= element.duration) {
      element.pause();
      return next;
    }
    if (element.seeking) return this.time;
    const ahead = element.currentTime - time;
    if (element.paused || Math.abs(ahead) > DRIFT) {
      this.time = next;
      this.startSound();
      return next;
    }
    // It waits for a sound that is late, but never goes back.
    return Math.max(this.time, next + ahead);
  }

  /** A video that is over would start from its beginning, and take the playhead along. */
  private hasMoment({ element, toMedia, toTimeline }: Media): boolean {
    const time = toMedia(this.time);
    return !(time >= element.duration) && Math.abs(toTimeline(time) - this.time) < 0.05;
  }

  private startMedia(): void {
    this.alone = this.openEnded && this.media !== null && !this.hasMoment(this.media);
    if (this.alone) return this.media!.element.pause();
    // Rejects when a pause or a source change comes first; the next play starts it again.
    this.media?.element.play().catch(() => undefined);
  }

  /** What happens at the end. */
  private finish(): void {
    if (!this.loop || this.duration === 0) return this.pause();
    this.seek(0);
    this.startMedia();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    if (!this.playing) return;
    const elapsed = ((now - this.last) / 1000) * this.rate;
    this.last = now;
    if (this.media && !this.pastMedia()) {
      const { element, toTimeline } = this.media;
      if (!element.seeking) this.time = Math.min(this.limit, toTimeline(element.currentTime));
      if (element.ended && !this.openEnded) return this.finish();
    } else {
      this.time = Math.min(this.limit, this.advance(elapsed));
      if (this.time >= this.limit) return this.finish();
    }
    this.emit();
    this.frame = requestAnimationFrame(this.tick);
  };

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}
