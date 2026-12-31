(() => {
  "use strict";

  const BL = window.BL;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  const create = () => {
    let context = null, channel = null, disposed = false, hushed = false, level = 0;
    let effects, audience, air, rumble, murmur, cheering, cheerHigh;
    let glide, edge, grit, knock, crack, wood, snap, thump, clap, creak, hollow;
    let whistleTone, whistleAir, zipNoise, miss, hornA, hornB, hornC, hornD;
    let previousSpeed = 0, previousSlip = 0, lastScrape = -1;
    const voices = [], sources = [], steel = [];
    const partials = [726, 1133, 1739, 2461, 3557];
    const strengths = [.19, .145, .095, .066, .036];
    const decays = [1.12, .82, .62, .44, .28];
    const live = () => !!context && !disposed && !BL.sound.muted;
    const audible = () => live() && !hushed;

    const gainNode = (parent, volume) => {
      const g = context.createGain();
      g.gain.value = volume; g.connect(parent); return g;
    };
    const filterNode = (parent, type, frequency, q) => {
      const f = context.createBiquadFilter();
      f.type = type; f.frequency.value = frequency; f.Q.value = q;
      f.connect(parent); return f;
    };
    const voice = (source, parent, type, frequency, q) => {
      const volume = gainNode(parent, 0);
      const filter = filterNode(volume, type, frequency, q);
      source.connect(filter); source.start();
      sources.push(source);
      const v = { source, gain: volume.gain, frequency: filter.frequency, q: filter.Q };
      voices.push(v);
      return v;
    };
    const tone = (type, pitch, cutoff, q = .65) => {
      const oscillator = context.createOscillator();
      oscillator.type = type; oscillator.frequency.value = pitch;
      return voice(oscillator, effects, "lowpass", cutoff, q);
    };

    // Impulse density makes each edge bite a cluster of tiny grains.
    const noiseBuffer = (seconds, grain, brown) => {
      const rate = context.sampleRate, length = Math.round(rate * seconds);
      const buffer = context.createBuffer(1, length, rate), data = buffer.getChannelData(0);
      let slow = 0, envelope = 0;
      const decay = Math.exp(-1 / (rate * .0021));
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        slow = slow * .976 + white * .024;
        if (grain) {
          if (Math.random() < 165 / rate) envelope = .25 + .75 * Math.random();
          else envelope *= decay;
        }
        data[i] = brown ? clamp(slow * 5.2, -1, 1) : white * (grain ? .14 + .86 * envelope : 1);
      }
      return buffer;
    };
    const noise = (buffer, parent, type, frequency, q, rate = 1) => {
      const source = context.createBufferSource();
      source.buffer = buffer; source.loop = true; source.playbackRate.value = rate;
      return voice(source, parent, type, frequency, q);
    };
    const target = (param, value, time, lag) => {
      param.cancelScheduledValues(time);
      param.setTargetAtTime(value, time, lag);
    };
    const hit = (v, time, peak, attack, tail) => {
      const g = v.gain;
      g.cancelScheduledValues(time);
      g.setValueAtTime(Math.max(.00001, g.value), time);
      g.linearRampToValueAtTime(peak, time + attack);
      g.exponentialRampToValueAtTime(.00001, time + attack + tail);
      g.setValueAtTime(0, time + attack + tail + .002);
    };
    const sweep = (param, time, start, end, duration) => {
      param.cancelScheduledValues(time);
      param.setValueAtTime(start, time);
      param.exponentialRampToValueAtTime(end, time + duration);
    };
    const setBed = () => {
      if (!live()) return;
      const t = context.currentTime;
      target(audience.gain, level * (hushed ? .53 : 1), t, .15);
      target(air.gain, hushed ? 0 : level * .14, t, .23);
      target(rumble.gain, hushed ? 0 : level * .24, t, .28);
      target(murmur.gain, .43, t, .15);
    };

    const wake = () => {
      if (disposed || BL.sound.muted || navigator.userActivation?.hasBeenActive === false) return;
      if (context) {
        if (context.state === "suspended") context.resume();
        return;
      }
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context = new Audio();
      channel = BL.sound.channel("poker");
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -10; limiter.knee.value = 12;
      limiter.ratio.value = 12; limiter.attack.value = .0025; limiter.release.value = .17;
      limiter.connect(channel.node(context));
      effects = gainNode(limiter, hushed ? 0 : .82);
      audience = gainNode(limiter, 0);

      const white = noiseBuffer(3.73, false, false);
      const chips = noiseBuffer(2.81, true, false);
      const dark = noiseBuffer(5.17, false, true);

      // A low moving crowd bed survives the replay cut.
      murmur = noise(dark, audience, "bandpass", 470, .72, .91);
      air = noise(white, limiter, "lowpass", 440, .48, .74);
      rumble = noise(dark, limiter, "lowpass", 105, .64, .61);
      cheering = noise(dark, effects, "bandpass", 790, .82, 1.19);
      cheerHigh = noise(white, effects, "bandpass", 1710, .62, .91);

      glide = noise(white, effects, "bandpass", 1650, .65, .84);
      edge = noise(chips, effects, "bandpass", 3500, .86, 1.06);
      grit = noise(chips, effects, "highpass", 2100, .75, .79);
      knock = tone("triangle", 415, 2100);
      crack = noise(white, effects, "bandpass", 2670, .71, 1.22);
      wood = noise(chips, effects, "bandpass", 810, 1.5, .92);
      snap = tone("triangle", 196, 1350);
      thump = tone("sine", 126, 460);
      hollow = noise(dark, effects, "bandpass", 285, 1.6, 1.31);
      clap = noise(white, effects, "bandpass", 1280, .96, .96);
      creak = noise(chips, effects, "bandpass", 670, 3.3, .57);
      miss = noise(white, effects, "bandpass", 950, .64, .68);
      zipNoise = noise(chips, effects, "bandpass", 1950, 1.35, 1.44);
      whistleTone = tone("sine", 2110, 4200);
      whistleAir = noise(white, effects, "bandpass", 2510, 3.8, 1.34);

      for (let i = 0; i < partials.length; i++) steel.push(tone("sine", partials[i], 6500));
      hornA = tone("sawtooth", 116.54, 590, .78);
      hornB = tone("sawtooth", 117.21, 810, .73);
      hornC = tone("triangle", 174.61, 880);
      hornD = tone("sawtooth", 232.92, 1080, .7);

      setBed();
      if (context.state === "suspended") context.resume();
    };

    const skate = (speed, slip) => {
      if (!audible()) return;
      const t = context.currentTime;
      const v = clamp(speed / 9, 0, 1), s = clamp(Math.abs(slip), 0, 1);
      if (Math.abs(v - previousSpeed) < .008 && Math.abs(s - previousSlip) < .012) return;
      const weight = Math.sqrt(v);
      target(glide.gain, .071 * weight * (1 - .36 * s), t, .052);
      target(glide.frequency, 930 + 1740 * v, t, .075);
      target(edge.gain, .26 * s * (.28 + .72 * weight), t, .027);
      target(edge.frequency, 1890 + 2400 * s + 560 * v, t, .035);
      if (s > .22 && s - previousSlip > .055 && t - lastScrape > .102) {
        lastScrape = t;
        hit(grit, t, .074 + .142 * s, .009, .105 + s * .07);
        sweep(grit.frequency, t, 1250, 2450 + s * 1400, .1);
      }
      previousSpeed = v; previousSlip = s;
    };

    const stick = () => {
      if (!audible()) return;
      const t = context.currentTime;
      sweep(knock.source.frequency, t, 510, 235, .039);
      hit(knock, t, .082, .0014, .064);
      hit(wood, t, .145, .001, .048);
    };
    const shot = power => {
      if (!audible()) return;
      const t = context.currentTime, p = clamp(power, 0, 1);
      sweep(crack.frequency, t, 3900, 1540, .049);
      hit(crack, t, .37 + .38 * p, .001, .082);
      hit(wood, t + .004, .31 + .36 * p, .002, .137);
      sweep(snap.source.frequency, t, 232 + 42 * p, 74, .095);
      hit(snap, t, .17 + .21 * p, .002, .205);
      sweep(knock.source.frequency, t, 610, 280, .043);
      hit(knock, t, .08 + .09 * p, .001, .065);
    };
    const post = () => {
      if (!audible()) return;
      const t = context.currentTime;
      hit(crack, t, .31, .0008, .045);
      for (let i = 0; i < steel.length; i++) {
        sweep(steel[i].source.frequency, t, partials[i] * 1.007, partials[i], .042);
        hit(steel[i], t, strengths[i], .0013, decays[i]);
      }
    };
    const save = part => {
      if (!audible()) return;
      const t = context.currentTime;
      const glove = part === "glove", hard = part === "blocker" || part === "stick" || part === "poke";
      const pad = part === "pads";
      sweep(thump.source.frequency, t, hard ? 184 : glove ? 143 : 121, hard ? 83 : 55, .11);
      hit(thump, t, glove ? .18 : hard ? .23 : .35, .003, pad ? .27 : .19);
      sweep(clap.frequency, t, glove ? 2300 : hard ? 3150 : 1300, glove ? 1040 : 630, .072);
      hit(clap, t, glove ? .56 : hard ? .42 : .29, .0013, glove ? .085 : .125);
      hit(hollow, t + .003, pad ? .47 : .26, .004, pad ? .32 : .21);
      if (glove) {
        sweep(creak.frequency, t + .064, 510, 1020, .125);
        hit(creak, t + .064, .24, .018, .19);
      } else if (hard) {
        sweep(knock.source.frequency, t, 490, 165, .05);
        hit(knock, t, .119, .0015, .092);
      }
      groan(t + .1, glove ? .2 : .15);
    };

    // The whole house lets its breath go, falling in pitch.
    const groan = (t, peak) => {
      sweep(cheering.frequency, t, 690, 330, .8);
      hit(cheering, t, peak, .16, .95);
    };

    // The crowd draws breath as the goalie goes the wrong way.
    const gasp = () => {
      if (!audible()) return;
      const t = context.currentTime;
      sweep(cheering.frequency, t, 420, 860, .34);
      hit(cheering, t, .12, .08, .5);
    };
    const blast = (v, t, pitch, peak) => {
      const f = v.source.frequency, g = v.gain;
      f.cancelScheduledValues(t);
      f.setValueAtTime(pitch * .953, t);
      f.exponentialRampToValueAtTime(pitch, t + .047);
      f.setValueAtTime(pitch, t + .235);
      f.exponentialRampToValueAtTime(pitch * .983, t + .3);
      f.setValueAtTime(pitch * 1.088, t + .342);
      f.exponentialRampToValueAtTime(pitch * 1.12246, t + .382);
      f.exponentialRampToValueAtTime(pitch * 1.108, t + .69);
      g.cancelScheduledValues(t);
      g.setValueAtTime(0, t);
      g.linearRampToValueAtTime(peak, t + .026);
      g.linearRampToValueAtTime(peak * .84, t + .225);
      g.exponentialRampToValueAtTime(.0001, t + .306);
      g.setValueAtTime(.0001, t + .337);
      g.linearRampToValueAtTime(peak, t + .365);
      g.linearRampToValueAtTime(peak * .91, t + .585);
      g.exponentialRampToValueAtTime(.0001, t + .755);
      g.setValueAtTime(0, t + .76);
    };
    const goal = () => {
      if (!audible()) return;
      const t = context.currentTime;
      blast(hornA, t, 116.54, .24);
      blast(hornB, t, 117.21, .128);
      blast(hornC, t, 174.61, .135);
      blast(hornD, t, 232.92, .067);
      hit(cheering, t, .68, .138, 3.3);
      hit(cheerHigh, t + .027, .31, .18, 2.7);
      sweep(cheering.frequency, t, 470, 1020, .49);
    };
    const wide = () => {
      if (!audible()) return;
      const t = context.currentTime;
      sweep(miss.frequency, t, 1790, 430, .22);
      hit(miss, t, .146, .017, .3);
      groan(t + .12, .13);
    };
    // A shoulder into the boards.
    const boards = hard => {
      if (!audible()) return;
      const t = context.currentTime;
      sweep(knock.source.frequency, t, 190, 74, .09);
      hit(knock, t, .3 * hard, .002, .16);
      sweep(miss.frequency, t, 620, 210, .12);
      hit(miss, t, .16 * hard, .003, .15);
    };
    const whistle = () => {
      if (!audible()) return;
      const t = context.currentTime;
      sweep(whistleTone.source.frequency, t, 1860, 2380, .038);
      whistleTone.source.frequency.exponentialRampToValueAtTime(2240, t + .168);
      hit(whistleTone, t, .056, .009, .206);
      hit(whistleAir, t, .14, .012, .209);
    };
    const zip = () => {
      if (!audible()) return;
      const t = context.currentTime;
      sweep(zipNoise.frequency, t, 740, 3200, .19);
      hit(zipNoise, t, .155, .03, .2);
    };
    const crowd = value => {
      level = clamp(value, 0, 1);
      setBed();
    };
    const quiet = on => {
      hushed = !!on;
      if (!live()) return;
      const t = context.currentTime;
      target(effects.gain, hushed ? 0 : .82, t, hushed ? .014 : .046);
      if (hushed) {
        for (let i = 0; i < voices.length; i++) {
          const v = voices[i];
          if (v === murmur || v === air || v === rumble) continue;
          target(v.gain, 0, t, .012);
        }
        previousSpeed = previousSlip = 0;
      }
      setBed();
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      if (!context) return;
      for (let i = 0; i < sources.length; i++) {
        sources[i].stop(); sources[i].disconnect();
      }
      channel.release();
      context.close().catch(() => {});
      context = channel = null;
      voices.length = sources.length = steel.length = 0;
    };

    return { wake, skate, stick, shot, post, boards, gasp, save, goal, wide, whistle, zip, crowd, quiet, dispose };
  };

  BL.iceShootoutAudio = { create };
})();
