// Sound, all synthesized with WebAudio — no audio files, no network.
// Engine hum follows speed, skids are filtered noise, and the countdown,
// lap chime and finish fanfare are short oscillator phrases.
export function createAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engineOsc1: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    skidSource: null,
    skidGain: null,
    skidFilter: null,
    started: false,
  };

  /** Must be called from a user gesture at least once. */
  audio.ensure = function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    audio.ctx = ctx;
    // Engine: two detuned saws through a low-pass, gain follows the throttle.
    audio.engineOsc1 = ctx.createOscillator();
    audio.engineOsc1.type = 'sawtooth';
    audio.engineOsc2 = ctx.createOscillator();
    audio.engineOsc2.type = 'square';
    audio.engineFilter = ctx.createBiquadFilter();
    audio.engineFilter.type = 'lowpass';
    audio.engineFilter.frequency.value = 900;
    audio.engineGain = ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc1.connect(audio.engineFilter);
    audio.engineOsc2.connect(audio.engineFilter);
    audio.engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(ctx.destination);
    audio.engineOsc1.start();
    audio.engineOsc2.start();
    // Skid: looped noise through a band-pass.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    audio.skidSource = ctx.createBufferSource();
    audio.skidSource.buffer = buf;
    audio.skidSource.loop = true;
    audio.skidFilter = ctx.createBiquadFilter();
    audio.skidFilter.type = 'bandpass';
    audio.skidFilter.frequency.value = 950;
    audio.skidFilter.Q.value = 1.2;
    audio.skidGain = ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skidSource.connect(audio.skidFilter);
    audio.skidFilter.connect(audio.skidGain);
    audio.skidGain.connect(ctx.destination);
    audio.skidSource.start();
    audio.started = true;
  };

  /** Engine pitch and volume from speed (0..1) and throttle. */
  audio.engine = function engine(speedRatio, throttle, racing) {
    if (!audio.ctx || audio.muted) {
      if (audio.engineGain) audio.engineGain.gain.value = 0;
      return;
    }
    const base = 55 + speedRatio * 165 + throttle * 18;
    audio.engineOsc1.frequency.setTargetAtTime(base, audio.ctx.currentTime, 0.05);
    audio.engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, audio.ctx.currentTime, 0.05);
    audio.engineFilter.frequency.setTargetAtTime(500 + speedRatio * 2200, audio.ctx.currentTime, 0.08);
    const vol = racing ? 0.05 + speedRatio * 0.075 + throttle * 0.02 : 0.0;
    audio.engineGain.gain.setTargetAtTime(vol, audio.ctx.currentTime, 0.08);
  };

  /** Skid noise while drifting or scraping. */
  audio.skid = function skid(on) {
    if (!audio.ctx) return;
    const v = on && !audio.muted ? 0.11 : 0;
    audio.skidGain.gain.setTargetAtTime(v, audio.ctx.currentTime, 0.06);
  };

  audio.beep = function beep(freq, seconds, when = 0) {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime + when;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  };

  /** Countdown: three low beeps and one high GO. */
  audio.countdown = function countdown() {
    audio.beep(440, 0.16, 0);
    audio.beep(440, 0.16, 0.75);
    audio.beep(440, 0.16, 1.5);
    audio.beep(880, 0.4, 2.25);
  };

  /** Two-note chime when a lap is completed. */
  audio.lapChime = function lapChime() {
    audio.beep(660, 0.12, 0);
    audio.beep(990, 0.18, 0.12);
  };

  /** Short fanfare when the player finishes. */
  audio.fanfare = function fanfare() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => audio.beep(f, 0.22, i * 0.14));
  };

  /** Low thud when the car hits the wall. */
  audio.thud = function thud() {
    if (!audio.ctx || audio.muted) return;
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.12);
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  };

  audio.toggleMute = function toggleMute() {
    audio.muted = !audio.muted;
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.skidGain) audio.skidGain.gain.value = 0;
    return audio.muted;
  };

  return audio;
}
