"use client";

import { useEffect, useState, type CSSProperties } from "react";

export type WarAudioEvent =
  | "select-ground" | "move-ground" | "attack-ground" | "retreat-ground" | "battle-ground"
  | "ground-fire" | "ground-impact"
  | "air-select" | "air-launch" | "air-pass" | "air-patrol" | "air-strike" | "air-fire" | "air-impact" | "air-return"
  | "naval-select" | "naval-target" | "naval-command" | "naval-move" | "naval-fire" | "naval-impact" | "naval-landing"
  | "radio";

const EVENT_NAME = "kingdomfreedom:war-audio";

type AudioSettings = {
  music: boolean;
  effects: boolean;
  voice: boolean;
  musicVolume: number;
  effectsVolume: number;
  voiceVolume: number;
};

let settings: AudioSettings = {
  music: false,
  effects: true,
  voice: true,
  musicVolume: 0.48,
  effectsVolume: 0.7,
  voiceVolume: 0.9,
};

let context: AudioContext | null = null;
let musicBus: GainNode | null = null;
let effectsBus: GainNode | null = null;
let musicTimer: number | null = null;
let audioUnlocked = false;
let lastVoiceAt = 0;
let voiceIndex = 0;

type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

function ensureAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtor = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!context) {
    context = new AudioCtor();
    musicBus = context.createGain();
    effectsBus = context.createGain();
    musicBus.connect(context.destination);
    effectsBus.connect(context.destination);
  }
  if (context.state === "suspended") void context.resume();
  applyAudioSettings();
  return context;
}

function applyAudioSettings() {
  if (!context || !musicBus || !effectsBus) return;
  const now = context.currentTime;
  musicBus.gain.setTargetAtTime(settings.music ? settings.musicVolume * 0.36 : 0, now, 0.04);
  effectsBus.gain.setTargetAtTime(settings.effects ? settings.effectsVolume : 0, now, 0.035);
}

function setAudioSettings(next: Partial<AudioSettings>) {
  settings = { ...settings, ...next };
  if (settings.music || settings.effects || settings.voice) ensureAudioContext();
  applyAudioSettings();
  if (settings.music) startMarch();
  else stopMarch();
}

function busFor(kind: "music" | "effects") {
  return kind === "music" ? musicBus : effectsBus;
}

function midiToHz(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function playTone(
  frequency: number,
  at: number,
  duration: number,
  gain: number,
  bus: "music" | "effects",
  waveform: OscillatorType = "sawtooth",
  cutoff = 1800,
  detune = 0,
) {
  if (!context) return;
  const destination = busFor(bus);
  if (!destination) return;
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  oscillator.type = waveform;
  oscillator.frequency.setValueAtTime(Math.max(20, frequency), at);
  oscillator.detune.setValueAtTime(detune, at);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(cutoff, at);
  filter.Q.setValueAtTime(0.7, at);
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.linearRampToValueAtTime(Math.max(0.0002, gain), at + Math.min(0.035, duration * 0.18));
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(filter);
  filter.connect(envelope);
  envelope.connect(destination);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.04);
}

function playNoise(
  at: number,
  duration: number,
  gain: number,
  cutoff: number,
  type: BiquadFilterType = "lowpass",
  bus: "music" | "effects" = "effects",
) {
  if (!context) return;
  const destination = busFor(bus);
  if (!destination) return;
  const length = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  source.buffer = buffer;
  filter.type = type;
  filter.frequency.setValueAtTime(cutoff, at);
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.linearRampToValueAtTime(gain, at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(destination);
  source.start(at);
  source.stop(at + duration + 0.02);
}

function playExplosion(at = context?.currentTime ?? 0, strength = 1) {
  playTone(92, at, 0.48, 0.23 * strength, "effects", "sine", 260);
  playTone(48, at + 0.025, 0.62, 0.15 * strength, "effects", "triangle", 150);
  playNoise(at, 0.52, 0.2 * strength, 760, "lowpass");
  playNoise(at + 0.045, 0.24, 0.075 * strength, 1900, "bandpass");
}

function playRifleBurst() {
  if (!context) return;
  const start = context.currentTime + 0.015;
  [0, 0.13, 0.29].forEach((offset, index) => {
    playNoise(start + offset, 0.075, 0.13, 2400, "highpass");
    playTone(135 - index * 8, start + offset, 0.09, 0.055, "effects", "triangle", 430);
  });
}

function playJet(at = context?.currentTime ?? 0, long = false) {
  if (!context) return;
  const start = at + 0.02;
  const duration = long ? 1.65 : 1.05;
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const envelope = context.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(long ? 105 : 420, start);
  oscillator.frequency.exponentialRampToValueAtTime(long ? 245 : 95, start + duration * 0.55);
  oscillator.frequency.exponentialRampToValueAtTime(long ? 145 : 58, start + duration);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(long ? 620 : 1250, start);
  filter.frequency.exponentialRampToValueAtTime(230, start + duration);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.linearRampToValueAtTime(long ? 0.13 : 0.095, start + 0.18);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(filter);
  filter.connect(envelope);
  envelope.connect(effectsBus!);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.04);
  playNoise(start, duration, 0.045, 520, "lowpass");
}

function playShipHorn(at = context?.currentTime ?? 0, brief = false) {
  const duration = brief ? 0.55 : 1.05;
  [110, 138.59, 164.81].forEach((frequency, index) => {
    playTone(frequency, at + index * 0.012, duration, brief ? 0.075 : 0.11, "effects", "triangle", 460);
  });
}

function playShipEngine() {
  if (!context) return;
  const at = context.currentTime + 0.02;
  playTone(56, at, 0.9, 0.12, "effects", "sawtooth", 190);
  playTone(83, at + 0.08, 0.7, 0.055, "effects", "triangle", 260);
  playNoise(at + 0.12, 0.62, 0.025, 360, "lowpass");
}

function scheduleMarchBeat(at: number, step: number, beat: number) {
  const melody = [
    62, 62, 65, 69,  74, 72, 69, 65,
    67, 67, 70, 74,  77, 74, 70, 67,
    65, 65, 69, 72,  77, 76, 72, 69,
    67, 69, 70, 72,  74, 72, 69, 65,
  ];
  const roots = [38, 34, 41, 36, 43, 38, 41, 36];
  const chords = [
    [50, 57, 62], [46, 53, 58], [41, 48, 53], [48, 55, 60],
    [43, 50, 55], [38, 45, 50], [41, 48, 53], [48, 55, 60],
  ];
  const beatInBar = step % 4;
  const bar = Math.floor(step / 4) % 8;
  const melodyNote = melody[step % melody.length];
  playTone(midiToHz(melodyNote), at, beat * 0.76, 0.105, "music", "sawtooth", 1550, -4);
  playTone(midiToHz(melodyNote + 12), at, beat * 0.58, 0.027, "music", "square", 2100, 5);
  if (beatInBar === 0) {
    chords[bar].forEach((note, index) => playTone(midiToHz(note), at, beat * 3.65, index === 0 ? 0.052 : 0.039, "music", "sawtooth", 950, index * 2));
    playTone(midiToHz(roots[bar]), at, beat * 1.6, 0.13, "music", "triangle", 360);
    playTone(68, at, 0.24, 0.075, "music", "sine", 150);
  }
  if (beatInBar === 2) playTone(midiToHz(roots[bar] + 12), at, beat * 0.82, 0.07, "music", "triangle", 420);
  if (beatInBar === 1 || beatInBar === 3) {
    playNoise(at, 0.12, 0.042, 2600, "bandpass", "music");
    playTone(175, at, 0.1, 0.025, "music", "triangle", 420);
  }
  if (beatInBar === 0 || beatInBar === 2) playNoise(at, 0.045, 0.018, 7800, "highpass", "music");
}

function startMarch() {
  if (musicTimer !== null) return;
  const audio = ensureAudioContext();
  if (!audio) return;
  const bpm = 96;
  const beat = 60 / bpm;
  let step = 0;
  let nextBeat = audio.currentTime + 0.08;
  musicTimer = window.setInterval(() => {
    if (!settings.music || !context) {
      stopMarch();
      return;
    }
    while (nextBeat < context.currentTime + 0.18) {
      scheduleMarchBeat(nextBeat, step, beat);
      nextBeat += beat;
      step = (step + 1) % 32;
    }
  }, 40);
}

function stopMarch() {
  if (musicTimer !== null && typeof window !== "undefined") {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
}

const voiceLines: Partial<Record<WarAudioEvent, string[]>> = {
  "select-ground": ["Infantry, standing by.", "Squad ready for orders."],
  "move-ground": ["Infantry moving out.", "Moving to the assigned position."],
  "attack-ground": ["Enemy sighted. Engage!", "Weapons free. Push forward!"],
  "retreat-ground": ["Fall back! Regroup at the rally point.", "Disengage and return to friendly lines."],
  "battle-ground": ["All units, open fire!", "Hold the line. Keep firing!"],
  "air-select": ["Flight leader standing by.", "All aircraft ready for orders."],
  "air-launch": ["Eagle One, airborne. Heading to target.", "Wheels up. We are on our way."],
  "air-patrol": ["Combat air patrol established.", "Sky is covered. Maintaining patrol."],
  "air-strike": ["Target acquired. Weapons away!", "Bombs away. Breaking off!"],
  "air-impact": ["Direct hit. Good effect on target.", "Target struck. Returning to formation."],
  "air-return": ["Returning to base.", "RTB. Fuel state is low."],
  "naval-select": ["Bridge, standing by.", "Warship ready for orders."],
  "naval-target": ["Enemy vessel sighted. Bearing confirmed.", "Contact on the horizon. Prepare to engage."],
  "naval-command": ["Fleet orders acknowledged.", "All stations, stand by."],
  "naval-move": ["Fleet underway. All ahead, flank speed.", "Engines ahead. Holding course."],
  "naval-fire": ["Main batteries, fire!", "Guns on target. Fire for effect!"],
  "naval-impact": ["Enemy vessel hit!", "Direct hit. Maintain fire!"],
  "naval-landing": ["Landing craft away. Marines, move!", "Beach approach. Prepare to land!"],
  radio: ["Radio check. Communications are clear.", "Command net is open. Standing by."],
};

function speakLine(event: WarAudioEvent) {
  if (!settings.voice || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const lines = voiceLines[event];
  if (!lines?.length) return;
  const now = Date.now();
  if (now - lastVoiceAt < 850) return;
  lastVoiceAt = now;
  const text = lines[voiceIndex++ % lines.length];
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.rate = 0.98;
  utterance.pitch = 0.88;
  utterance.volume = settings.voiceVolume;
  const voices = window.speechSynthesis.getVoices();
  const englishVoice = voices.find(voice => voice.lang.toLowerCase().startsWith("en-us")) ||
    voices.find(voice => voice.lang.toLowerCase().startsWith("en"));
  if (englishVoice) utterance.voice = englishVoice;
  window.speechSynthesis.speak(utterance);
}

function playWarEvent(event: WarAudioEvent) {
  if (!audioUnlocked || (!settings.effects && !settings.voice)) return;
  const audio = ensureAudioContext();
  if (!audio) return;
  const at = audio.currentTime + 0.025;
  if (settings.effects) {
    switch (event) {
      case "select-ground":
      case "move-ground":
      case "retreat-ground":
      case "air-select":
      case "air-patrol":
      case "air-return":
      case "radio":
        playNoise(at, 0.055, 0.045, 3600, "bandpass");
        break;
      case "attack-ground":
      case "battle-ground":
      case "ground-fire":
        playRifleBurst();
        break;
      case "ground-impact":
        playExplosion(at, 0.75);
        break;
      case "air-launch":
        playJet(at, true);
        break;
      case "air-pass":
        playJet(at, false);
        break;
      case "air-strike":
      case "air-fire":
        playJet(at, false);
        playNoise(at + 0.55, 0.13, 0.1, 2100, "highpass");
        break;
      case "air-impact":
        playExplosion(at, 0.9);
        break;
      case "naval-select":
        playShipHorn(at, true);
        break;
      case "naval-target":
        playShipHorn(at, true);
        playNoise(at + 0.1, 0.1, 0.045, 1800, "bandpass");
        break;
      case "naval-command":
      case "naval-move":
        playShipEngine();
        if (event === "naval-move") playShipHorn(at, true);
        break;
      case "naval-fire":
        playExplosion(at, 1.15);
        playNoise(at + 0.08, 0.18, 0.1, 1200, "lowpass");
        break;
      case "naval-impact":
        playExplosion(at, 1.2);
        playNoise(at + 0.12, 0.36, 0.13, 620, "lowpass");
        break;
      case "naval-landing":
        playShipHorn(at, true);
        playNoise(at + 0.1, 0.32, 0.06, 760, "lowpass");
        break;
    }
  }
  speakLine(event);
}

export function emitWarAudio(event: WarAudioEvent) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<WarAudioEvent>(EVENT_NAME, { detail: event }));
}

export function WarAudioPanel() {
  const [open, setOpen] = useState(false);
  const [music, setMusic] = useState(settings.music);
  const [effects, setEffects] = useState(settings.effects);
  const [voice, setVoice] = useState(settings.voice);
  const [musicVolume, setMusicVolume] = useState(settings.musicVolume);
  const [effectsVolume, setEffectsVolume] = useState(settings.effectsVolume);
  const [voiceVolume, setVoiceVolume] = useState(settings.voiceVolume);

  useEffect(() => {
    const onAudioEvent = (event: Event) => playWarEvent((event as CustomEvent<WarAudioEvent>).detail);
    window.addEventListener(EVENT_NAME, onAudioEvent);
    return () => window.removeEventListener(EVENT_NAME, onAudioEvent);
  }, []);

  const patch = (next: Partial<AudioSettings>) => {
    const updated = {
      music: next.music ?? music,
      effects: next.effects ?? effects,
      voice: next.voice ?? voice,
      musicVolume: next.musicVolume ?? musicVolume,
      effectsVolume: next.effectsVolume ?? effectsVolume,
      voiceVolume: next.voiceVolume ?? voiceVolume,
    };
    if (updated.music || updated.effects || updated.voice) {
      audioUnlocked = true;
      ensureAudioContext();
    }
    setAudioSettings(updated);
    setMusic(updated.music);
    setEffects(updated.effects);
    setVoice(updated.voice);
    setMusicVolume(updated.musicVolume);
    setEffectsVolume(updated.effectsVolume);
    setVoiceVolume(updated.voiceVolume);
  };

  const panelStyle: CSSProperties = {
    position: "fixed", left: 14, bottom: 14, zIndex: 80, width: 238,
    padding: 12, borderRadius: 9, border: "1px solid #8a754b",
    background: "linear-gradient(145deg,#1b2b2a,#0a151d)", color: "#e8e0c9",
    boxShadow: "0 12px 34px #000b", fontFamily: "Arial,sans-serif",
  };
  const rowStyle: CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
    fontSize: 11, padding: "5px 0", borderBottom: "1px solid #ffffff18",
  };
  const rangeStyle: CSSProperties = { width: 94, accentColor: "#d7b86e" };

  return (
    <div style={{ position: "fixed", left: 14, bottom: 14, zIndex: 80, fontFamily: "Arial,sans-serif" }}>
      <button
        type="button"
        aria-expanded={open}
        aria-label="Open war audio controls"
        onClick={() => {
          audioUnlocked = true;
          ensureAudioContext();
          setOpen(value => !value);
        }}
        style={{
          border: "1px solid #a78b54", borderRadius: 7, padding: "9px 12px",
          background: "linear-gradient(135deg,#293a35,#111e25)", color: "#f0d99d",
          fontSize: 11, fontWeight: 800, letterSpacing: 1, boxShadow: "0 4px 16px #0009",
        }}
      >
        ♫ WAR AUDIO
      </button>
      {open && (
        <section aria-label="War audio settings" style={{ ...panelStyle, bottom: 48 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 7 }}>
            <div>
              <b style={{ color: "#f1d18b", fontSize: 12 }}>WAR AUDIO CONTROL</b>
              <div style={{ color: "#9eb5ac", fontSize: 9, marginTop: 3 }}>Original orchestral march · English radio</div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close audio controls" style={{ background: "transparent", color: "#d8c99f", border: 0, fontSize: 18 }}>×</button>
          </div>
          <label style={rowStyle}>
            <span>WWII-style march</span>
            <input type="checkbox" checked={music} onChange={e => patch({ music: e.target.checked })}/>
          </label>
          <label style={rowStyle}>
            <span>Battle sound effects</span>
            <input type="checkbox" checked={effects} onChange={e => patch({ effects: e.target.checked })}/>
          </label>
          <label style={rowStyle}>
            <span>English unit voices</span>
            <input type="checkbox" checked={voice} onChange={e => patch({ voice: e.target.checked })}/>
          </label>
          <label style={rowStyle}>
            <span>Music volume</span>
            <input aria-label="Music volume" style={rangeStyle} type="range" min="0" max="1" step="0.05" value={musicVolume} onChange={e => patch({ musicVolume: Number(e.target.value) })}/>
          </label>
          <label style={rowStyle}>
            <span>Effects volume</span>
            <input aria-label="Effects volume" style={rangeStyle} type="range" min="0" max="1" step="0.05" value={effectsVolume} onChange={e => patch({ effectsVolume: Number(e.target.value) })}/>
          </label>
          <label style={{ ...rowStyle, borderBottom: 0 }}>
            <span>Voice volume</span>
            <input aria-label="Voice volume" style={rangeStyle} type="range" min="0" max="1" step="0.05" value={voiceVolume} onChange={e => patch({ voiceVolume: Number(e.target.value) })}/>
          </label>
          <button type="button" onClick={() => emitWarAudio("radio")} style={{
            width: "100%", marginTop: 8, padding: "7px 9px", borderRadius: 5,
            border: "1px solid #766344", background: "#263b3a", color: "#f0d99d", fontSize: 10,
          }}>
            Test English radio
          </button>
          <div style={{ color: "#8ea69e", fontSize: 9, lineHeight: 1.5, marginTop: 7 }}>
            Audio starts after your first tap. Voice playback uses the English voice available on this device.
          </div>
        </section>
      )}
    </div>
  );
}
