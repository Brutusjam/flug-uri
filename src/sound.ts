type Clip = 'hilfe' | 'pickup' | 'absetzen' | 'glocken' | 'hallo' | 'wanderer';
const CLIPS: Clip[] = ['hilfe', 'pickup', 'absetzen', 'glocken', 'hallo', 'wanderer'];
/** Beim Bauen gesetzt: Ist die Aufnahme der Kuhglocken dabei? */
declare const __GLOCKEN__: boolean;
export const BELLS = __GLOCKEN__;
/** Die Aufnahme der Kuhglocken hat vorn und hinten 0,1 s Zugabe, dazwischen läuft sie nahtlos im Kreis */
const LOOP = [0.1, 26.1];

/**
 * Geräusche werden im Browser erzeugt. Liegen in `public/ton` Aufnahmen
 * (hilfe.mp3, pickup.mp3, absetzen.mp3, glocken.mp3, hallo.mp3, wanderer.mp3), ersetzen
 * sie Hilferuf, Aufnehmen, Absetzen, Kuhglocken und die Rufe der Spielfigur und der Wanderer.
 */
export class Sound {
  private ctx?: AudioContext;
  private out?: GainNode;
  private on = true;
  private loud = 1;
  private readonly clips = new Map<Clip, AudioBuffer>();
  private air?: { rain: GainNode; wind: GainNode; tone: BiquadFilterNode };
  private herd?: { level: GainNode; side: StereoPannerNode; tone: BiquadFilterNode };
  private voice?: { source: AudioBufferSourceNode; level: GainNode };

  /** Browser erlauben Ton erst nach einem Klick oder Tastendruck. */
  wake(play = false) {
    this.quiet = !play;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.level;
      this.out.connect(this.ctx.destination);
      for (const c of CLIPS) if (c !== 'glocken' || BELLS) void this.load(c);
      this.air = weatherBed(this.ctx, this.out);
    }
    void this.ctx.resume();
  }
  rest() {
    this.quiet = true;
    void this.ctx?.suspend();
  }
  private get level() { return +this.on * this.loud; }
  /** Lautstärke 0 bis 1 */
  set volume(v: number) {
    this.loud = v * v;
    this.on = true;
    if (this.out) this.out.gain.value = this.level;
  }
  /** Kurze Hörprobe im Menü */
  sample() {
    const paused = this.ctx?.state !== 'running';
    this.wake();
    this.play(chime);
    if (paused) setTimeout(() => this.quiet && this.rest(), 1900);
  }
  /** true, solange das Menü offen ist */
  quiet = true;
  toggle() {
    this.on = !this.on;
    if (this.out) this.out.gain.value = this.level;
    return this.on;
  }

  private async load(name: Clip) {
    try {
      const r = await fetch(new URL(`ton/${name}.mp3`, document.baseURI));
      if (!r.ok || !r.headers.get('content-type')?.startsWith('audio')) return;
      this.clips.set(name, await this.ctx!.decodeAudioData(await r.arrayBuffer()));
    } catch {
      // ohne Aufnahme bleibt das erzeugte Geräusch
    }
  }

  /** Spielt eine Aufnahme; die Stimme des Kindes überlagert sich nie selbst. */
  private speak(name: Clip, volume: number, pan = 0) {
    const buffer = this.clips.get(name);
    if (!buffer) return false;
    this.hush();
    this.play((c, to, t) => {
      const source = c.createBufferSource(), level = c.createGain();
      source.buffer = buffer;
      source.connect(level).connect(to);
      source.start(t);
      this.voice = { source, level };
    }, volume, pan);
    return true;
  }
  /** Laufende Aufnahme rasch ausblenden */
  private hush() {
    const { voice, ctx } = this;
    this.voice = undefined;
    if (!voice || !ctx) return;
    voice.level.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
    voice.source.stop(ctx.currentTime + 0.15);
  }

  private play(make: (c: BaseAudioContext, to: AudioNode, t: number) => void, volume = 1, pan = 0) {
    const { ctx, out } = this;
    if (!ctx || !out || volume <= 0.005) return;
    const g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.value = volume;
    p.pan.value = pan;
    g.connect(p).connect(out);
    make(ctx, g, ctx.currentTime + 0.03);
  }

  whistle() { this.play(whistle); }
  /** Hilferuf; `pan` von -1 links bis 1 rechts */
  cry(volume: number, pan: number) { if (!this.speak('hilfe', volume, pan)) this.play(cry, volume, pan); }
  /** Der Adler greift das Kind */
  pickUp() { if (!this.speak('pickup', 0.75)) this.play(splash); }
  /** Das Kind ist bei der Familie */
  setDown() { if (!this.speak('absetzen', 0.75)) this.play(chime); }
  click() { this.play(click); }
  /** Gefunden */
  found() { this.play(chime, 0.8); }
  /** Die Spielfigur ruft nach den Wanderern. Gibt zurück, wie viele Sekunden der Ruf dauert. */
  hallo() {
    const clip = this.clips.get('hallo');
    this.play((c, to, t) => (clip ? shout(c, to, t, clip, 0) : hallo(c, to, t, 1.5, 0)), clip ? 0.7 : 0.55);
    return clip?.duration ?? 1;
  }
  /** Ruf der Wanderer mit Echo; `dull`: 0 nah und klar, 1 fern und dumpf */
  lost(volume: number, pan: number, dull: number) {
    const clip = this.clips.get('wanderer'), high = Math.random() < 0.5 ? 1 : 0.72;
    this.play((c, to, t) => (clip ? shout(c, to, t, clip, dull) : hallo(c, to, t, high, dull)), volume, pan);
  }
  /** Murmeltier: ein langer Pfiff vor dem Adler, sonst mehrere kurze */
  marmot(long: boolean, volume: number) { this.play((c, to, t) => marmot(c, to, t, long), volume); }
  /** Warnpfiff aus der Ferne, je nach Tierart */
  alarm(kind: 'steinbock' | 'gaemse' | 'murmeltier', volume: number, pan: number) {
    this.play((c, to, t) => (kind === 'murmeltier' ? marmot(c, to, t, false) : whiff(c, to, t, kind === 'gaemse')), volume, pan);
  }
  /** Regen und Wind im Hintergrund, je 0 bis 1 */
  ambience(rain: number, wind: number) {
    const { ctx, air } = this;
    if (!ctx || !air) return;
    const t = ctx.currentTime, gust = 0.72 + 0.28 * Math.sin(t * 0.7) * Math.sin(t * 0.31 + 1);
    air.rain.gain.setTargetAtTime(rain * 0.11, t, 0.6);
    air.wind.gain.setTargetAtTime(wind * 0.2 * gust, t, 0.4);
    air.tone.frequency.setTargetAtTime(260 + 420 * wind * gust, t, 0.5);
  }
  /** Donner, `delay` Sekunden nach dem Blitz */
  thunder(delay: number, volume: number) { this.play((c, to, t) => thunder(c, to, t + delay), volume); }
  /** Ein erzeugtes Geläut, nur solange die Aufnahme fehlt; `dull`: 0 nah und klar, 1 fern und dumpf */
  bells(volume: number, pan: number, dull: number) { if (!this.clips.has('glocken')) this.play((c, to, t) => bells(c, to, t, dull), volume, pan); }
  /** Kuhglocken als Aufnahme: läuft durch, Lautstärke und Richtung folgen laufend; 0 = still */
  graze(volume: number, pan: number, dull: number) {
    const { ctx, out } = this, buffer = this.clips.get('glocken');
    if (!ctx || !out || !buffer || (!this.herd && volume <= 0.003)) return;
    if (!this.herd) {
      const source = ctx.createBufferSource(), level = ctx.createGain(), side = ctx.createStereoPanner(), tone = ctx.createBiquadFilter();
      source.buffer = buffer;
      source.loop = true;
      [source.loopStart, source.loopEnd] = LOOP;
      tone.type = 'lowpass';
      tone.frequency.value = 9000 - dull * 7000;
      level.gain.value = 0;
      side.pan.value = pan;
      source.connect(tone).connect(level).connect(side).connect(out);
      source.start(0, LOOP[0] + Math.random() * 25);
      this.herd = { level, side, tone };
    }
    const { level, side, tone } = this.herd, t = ctx.currentTime;
    level.gain.setTargetAtTime(volume, t, 0.35);
    side.pan.setTargetAtTime(pan, t, 0.12);
    tone.frequency.setTargetAtTime(9000 - dull * 7000, t, 0.3);
  }
  /** Milchkanne auf Holz */
  churn() { this.play(churn, 0.8); }
  horn(volume: number, pan: number) { this.play(horn, volume, pan); }
}

const curve = (p: AudioParam, t: number, points: [number, number][]) => {
  p.setValueAtTime(points[0][1], t);
  for (const [at, v] of points) p.linearRampToValueAtTime(v, t + at);
};

function noise(c: BaseAudioContext, seconds: number) {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = b;
  return s;
}

/** Zwei Rauschschleifen, die das Wetter lauter und leiser stellt */
function weatherBed(c: AudioContext, to: AudioNode) {
  const layer = (type: BiquadFilterType, hz: number, q: number) => {
    const n = noise(c, 5), f = c.createBiquadFilter(), g = c.createGain();
    n.loop = true;
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    g.gain.value = 0;
    n.connect(f).connect(g).connect(to);
    n.start();
    return { f, g };
  };
  const rain = layer('highpass', 1900, 0.4), wind = layer('bandpass', 300, 0.8);
  return { rain: rain.g, wind: wind.g, tone: wind.f };
}

/** Tiefes Grollen, das in mehreren Wellen ausrollt */
function thunder(c: BaseAudioContext, to: AudioNode, t: number) {
  const n = noise(c, 5.2), f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'lowpass';
  curve(f.frequency, t, [[0, 700], [0.4, 260], [5, 90]]);
  curve(g.gain, t, [[0, 0], [0.05, 0.5], [0.35, 0.28], [0.8, 0.55], [1.5, 0.2], [2.1, 0.36], [3.2, 0.1], [5.1, 0]]);
  n.connect(f).connect(g).connect(to);
  n.start(t);
}

function whistle(c: BaseAudioContext, to: AudioNode, t: number) {
  const o = c.createOscillator(), g = c.createGain();
  curve(o.frequency, t, [[0, 1500], [0.16, 2500], [0.239, 2500], [0.24, 1900], [0.42, 2900], [0.68, 1700]]);
  curve(g.gain, t, [[0, 0], [0.04, 0.07], [0.17, 0.05], [0.21, 0], [0.26, 0.08], [0.5, 0.06], [0.7, 0]]);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + 0.75);
}

/** «Hil-fe»: heller Ton durch die Formanten von I und E, dazu Hauch für H und F */
export function cry(c: BaseAudioContext, to: AudioNode, t: number) {
  const voice = c.createOscillator(), wobble = c.createOscillator(), depth = c.createGain(), level = c.createGain();
  voice.type = 'sawtooth';
  curve(voice.frequency, t, [[0, 430], [0.12, 560], [0.5, 590], [0.62, 520], [0.75, 470], [1.15, 390]]);
  wobble.frequency.value = 6;
  depth.gain.value = 9;
  wobble.connect(depth).connect(voice.frequency);
  curve(level.gain, t, [[0, 0], [0.07, 0], [0.13, 0.5], [0.48, 0.45], [0.6, 0.02], [0.7, 0.02], [0.78, 0.4], [1, 0.25], [1.2, 0]]);
  voice.connect(level);
  for (const [i, l, e, gain, q] of [[430, 450, 620, 1, 5], [2700, 1700, 2100, 0.55, 9], [3500, 3000, 3100, 0.25, 9]]) {
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass';
    f.Q.value = q;
    curve(f.frequency, t, [[0, i], [0.38, i], [0.55, l], [0.75, e], [1.2, e]]);
    g.gain.value = gain;
    level.connect(f).connect(g).connect(to);
  }
  const breath = noise(c, 0.8), hiss = c.createBiquadFilter(), air = c.createGain();
  hiss.type = 'bandpass';
  hiss.frequency.value = 3800;
  hiss.Q.value = 0.6;
  curve(air.gain, t, [[0, 0], [0.04, 0.12], [0.11, 0], [0.57, 0], [0.63, 0.12], [0.71, 0.1], [0.77, 0]]);
  breath.connect(hiss).connect(air).connect(to);
  breath.start(t);
  for (const o of [voice, wobble]) { o.start(t); o.stop(t + 1.25); }
}

/** Aufgenommener Ruf: aus der Ferne dumpfer, dazu ein Echo vom Berg */
function shout(c: BaseAudioContext, to: AudioNode, t: number, clip: AudioBuffer, dull: number) {
  const source = c.createBufferSource(), mix = c.createBiquadFilter(), echo = c.createDelay(1), back = c.createGain();
  source.buffer = clip;
  mix.type = 'lowpass';
  mix.frequency.value = 9000 - 7200 * dull;
  echo.delayTime.value = 0.42;
  back.gain.value = 0.1 + 0.2 * dull;
  source.connect(mix).connect(to);
  mix.connect(echo).connect(back).connect(to);
  source.start(t);
}

/** «Hal-lo»: Hauch, dann A und O mit steigender Stimme, dazu ein Echo vom Berg */
export function hallo(c: BaseAudioContext, to: AudioNode, t: number, high: number, dull: number) {
  const mix = c.createBiquadFilter(), echo = c.createDelay(1), back = c.createGain();
  mix.type = 'lowpass';
  mix.frequency.value = 5200 - 3900 * dull;
  mix.connect(to);
  echo.delayTime.value = 0.42;
  back.gain.value = 0.16 + 0.16 * dull;
  mix.connect(echo).connect(back).connect(to);
  const voice = c.createOscillator(), wobble = c.createOscillator(), depth = c.createGain(), level = c.createGain();
  voice.type = 'sawtooth';
  curve(voice.frequency, t, ([[0, 210], [0.1, 235], [0.34, 240], [0.44, 285], [0.8, 300], [1.15, 262]] as [number, number][]).map(([a, v]) => [a, v * high]));
  wobble.frequency.value = 5.5;
  depth.gain.value = 4 * high;
  wobble.connect(depth).connect(voice.frequency);
  curve(level.gain, t, [[0, 0], [0.07, 0], [0.13, 0.5], [0.32, 0.45], [0.39, 0.2], [0.47, 0.55], [0.85, 0.42], [1.2, 0]]);
  voice.connect(level);
  const size = 0.9 + 0.12 * high;
  for (const [a, l, o, gain, q] of [[820, 420, 460, 1, 5], [1250, 1100, 800, 0.8, 6], [2700, 2500, 2500, 0.22, 8]]) {
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass';
    f.Q.value = q;
    curve(f.frequency, t, [[0, a * size], [0.31, a * size], [0.39, l * size], [0.5, o * size], [1.2, o * size]]);
    g.gain.value = gain;
    level.connect(f).connect(g).connect(mix);
  }
  const breath = noise(c, 0.2), hiss = c.createBiquadFilter(), air = c.createGain();
  hiss.type = 'bandpass';
  hiss.frequency.value = 1500;
  hiss.Q.value = 0.7;
  curve(air.gain, t, [[0, 0], [0.04, 0.14], [0.12, 0]]);
  breath.connect(hiss).connect(air).connect(mix);
  breath.start(t);
  for (const o of [voice, wobble]) { o.start(t); o.stop(t + 1.25); }
}

function splash(c: BaseAudioContext, to: AudioNode, t: number) {
  const n = noise(c, 1.2), f = c.createBiquadFilter(), g = c.createGain();
  f.type = 'lowpass';
  curve(f.frequency, t, [[0, 5200], [0.25, 2200], [1.1, 500]]);
  curve(g.gain, t, [[0, 0], [0.03, 0.35], [0.3, 0.14], [1.1, 0]]);
  n.connect(f).connect(g).connect(to);
  n.start(t);
}

function chime(c: BaseAudioContext, to: AudioNode, t: number) {
  [523.3, 659.3, 784, 1046.5].forEach((hz, i) => {
    const at = t + i * 0.13;
    for (const [k, v] of [[1, 0.13], [2, 0.035]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.value = hz * k;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, at + 1.3);
      o.connect(g).connect(to);
      o.start(at);
      o.stop(at + 1.35);
    }
  });
}

/** Mehrere Treicheln durcheinander: kurzer, blecherner Schlag mit unharmonischen Obertönen */
function bells(c: BaseAudioContext, to: AudioNode, t: number, dull: number) {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 5200 - dull * 3900;
  f.connect(to);
  const herd = [392, 466, 587, 740];
  for (let i = 0, at = t; i < 11; i++) {
    const hz = herd[Math.floor(Math.random() * herd.length)], loud = 0.5 + Math.random() * 0.5;
    for (const [k, v, long] of [[1, 0.1, 0.42], [2.32, 0.055, 0.26], [3.71, 0.035, 0.16], [5.3, 0.018, 0.08]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = hz * k;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v * loud, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0004, at + long);
      o.connect(g).connect(f);
      o.start(at);
      o.stop(at + long + 0.02);
    }
    at += 0.09 + Math.random() * 0.3;
  }
}

function churn(c: BaseAudioContext, to: AudioNode, t: number) {
  for (const [hz, v, long] of [[165, 0.22, 0.2], [512, 0.1, 0.5], [1130, 0.05, 0.4], [1890, 0.025, 0.25]]) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = hz;
    curve(g.gain, t, [[0, 0], [0.006, v], [long * 0.4, v * 0.3], [long, 0]]);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + long + 0.02);
  }
}

function click(c: BaseAudioContext, to: AudioNode, t: number) {
  for (const [at, hz, v] of [[0, 2600, 0.3], [0.07, 1700, 0.22]]) {
    const n = noise(c, 0.06), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass';
    f.frequency.value = hz;
    curve(g.gain, t + at, [[0, 0], [0.003, v], [0.035, 0]]);
    n.connect(f).connect(g).connect(to);
    n.start(t + at);
  }
}

/** Steinbock: ein scharfer Pfiff; Gämse: zwei heisere, pfeifende Laute */
function whiff(c: BaseAudioContext, to: AudioNode, t: number, hoarse: boolean) {
  for (let i = 0; i < (hoarse ? 2 : 1); i++) {
    const at = t + i * 0.55, len = hoarse ? 0.34 : 0.26, o = c.createOscillator(), g = c.createGain();
    curve(o.frequency, at, hoarse ? [[0, 1500], [0.06, 1900], [len, 1350]] : [[0, 1900], [0.04, 2500], [len, 2100]]);
    curve(g.gain, at, [[0, 0], [0.02, hoarse ? 0.08 : 0.16], [len * 0.6, hoarse ? 0.06 : 0.1], [len, 0]]);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + len + 0.02);
    const n = noise(c, len), f = c.createBiquadFilter(), a = c.createGain();
    f.type = 'bandpass';
    f.frequency.value = 2100;
    f.Q.value = 5;
    curve(a.gain, at, [[0, 0], [0.03, hoarse ? 0.5 : 0.12], [len, 0]]);
    n.connect(f).connect(a).connect(to);
    n.start(at);
  }
}

function marmot(c: BaseAudioContext, to: AudioNode, t: number, long: boolean) {
  for (let i = 0; i < (long ? 1 : 5); i++) {
    const at = t + i * 0.32, len = long ? 0.75 : 0.13;
    const o = c.createOscillator(), g = c.createGain();
    curve(o.frequency, at, [[0, 2300], [0.03, 2850], [len, 2550]]);
    curve(g.gain, at, [[0, 0], [0.015, 0.16], [len * 0.7, 0.12], [len, 0]]);
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + len + 0.02);
  }
}

function horn(c: BaseAudioContext, to: AudioNode, t: number) {
  for (const hz of [233, 294]) {
    const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.value = hz;
    f.type = 'lowpass';
    f.frequency.value = 900;
    curve(g.gain, t, [[0, 0], [0.05, 0.12], [0.5, 0.12], [0.6, 0], [0.75, 0], [0.8, 0.12], [1.4, 0.12], [1.55, 0]]);
    o.connect(f).connect(g).connect(to);
    o.start(t);
    o.stop(t + 1.6);
  }
}
