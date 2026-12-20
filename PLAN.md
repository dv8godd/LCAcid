# LCAcid plan

LCAcid is an eight-column generative groovebox for the browser, played from a Novation Launch Control XL and a Launchpad Pro. Six columns are synthesized drum voices modeled on classic drum machines and two are synth lines: a TB-303 style acid line and a chord stab voice that can also be a second 303. Patterns are generated from rules and seeds, as in LCRain, and can also be edited by hand or recorded from a MIDI keyboard.

Target genres: acid house, acid techno, Belgian New Beat (reference tracks: 101 "Rock to the Beat", Lords of Acid "Hey Ho!" and "I Sit on Acid", Boy Toy "Touch My Body"), Chicago house, electro and EBM.

## Starting point

LCAcid is a fork of [LCRain](https://github.com/dv8godd/LCRain), which is built on [LCDrone](https://github.com/dv8godd/LCDrone). Kept from them:

- `src/template.html`, `src/engine.js` and `src/guide.js`, stitched by `src/build.py` into `index.html`, `manifest.webmanifest` and `sw.js`, served by GitHub Pages and installable as an offline app.
- One AudioWorklet engine where every voice writes its own stereo buffer, so per-voice stems keep working.
- Eight columns of three knobs, a fader and two buttons, matching the Launch Control XL mk2 and mk3, with pages and a Perform page.
- Seeded, repeatable randomness; sets and scenes; Morph; Journeys; Mutate and Undo; knob-motion loops; the recorder (WAV, stems, MIDI file); MIDI clock in; the library folder; the guide; glitch, Wear, reverb and delay.

## Columns (default)

| Column | Voice |
|---|---|
| 1 | Kick |
| 2 | Snare / clap |
| 3 | Closed hat |
| 4 | Open hat / ride / crash (choked by column 3) |
| 5 | Toms / congas |
| 6 | Percussion: rim, cowbell, clave, shaker, tambourine |
| 7 | Acid line (303 style) |
| 8 | Chord stab, or a second 303 |

Each column has a Type setting so any column can be any voice.

## Drums

All synthesized, voiced after the real machines. A Machine knob per drum column sweeps between models: 808, 909, 606, 626, 707/727, LinnDrum, and a Crushed lo-fi setting. Main-page knobs: Machine, Chance, Change. Deeper pages: Tune, Decay, Tone, Snap, Drive, Accent, Pan.

Patterns start from genre templates (four on the floor, offbeat hats, 2 and 4 clap, electro syncopation, New Beat stomp) and drift away through Chance, Euclidean hits and Change. Accent lane, ghost notes, 909-style shuffle, and fills and rolls at the ends of 4, 8 or 16 bar phrases.

## Acid line

Saw or square into an 18 dB diode-ladder style filter: Cutoff, Resonance, Env mod, Decay, Accent, Slide, Tuning, and a pedal-style Distortion. A 1 to 32 step pattern of note, octave, accent, slide and rest, generated from the seed and key with Density, Accent chance, Slide chance, Range and Change. Steps can be edited by hand, and a MIDI keyboard can record a pattern into the selected voice.

## Chord stab

Organ stabs, Juno-style chords, orchestra hits and hoover-style sounds, playing the Harmony page's progression.

## Arrangement

Proposed: an Arrange knob per scene. At zero the scene is a steady loop; turned up, it fires Breakdown, Build and Kick drop on phrase boundaries, using the same actions as the Perform pads. Journeys gain a "cut on the bar" option for punchy section changes.

## Controllers

Launch Control XL mk2/mk3 as in the siblings. Launchpad Pro mk3 (in Programmer mode) for step editing, pads and mutes. No MIDI out.

## Milestones

1. **Fork.** Copy LCRain into LCAcid and rename it, with the shell working on the old engine. *(done)*
2. **Drums.** 808 and 909 drum models with template and Euclidean patterns; one starter scene. First-pass 606, 707 and Crushed values come along, since the Sound knob blends five machines. *(done)*
3. **Acid.** 3a: the 303 voice, its pattern generator and distortion *(done)*. 3b: hand editing and MIDI step recording of patterns, on screen. Launchpad Pro step editing comes with milestone 6. *(done)*
4. **More machines.** 606, 626, 707/727, LinnDrum and Crushed; swing, accents, fills and phrases. Adds conga, clave, shaker, crash and ride, and a New Beat starter scene. *(done)*
5. **Stab voice.** Chord stabs that play on each chord change of the progression; a second 303 is any other voice set to Acid. *(done)* A stab rhythm of its own may come later.
6. **Perform, pages and controllers.** 6a: Launchpad Pro mk3 support; the Launch Control follows the acid, drum and stab rows *(done)*. 6b: Arrange (a build knob per scene, and Journeys that cut on the bar). *(done)* 6c: new Perform pads, Squelch and Break in place of Strum and Cascade. *(done)*
7. **Scenes.** Two sets of eight scenes, 16 in all, across the target genres: Starter (New Beat and acid) and Experimental (Chicago, acid trance, EBM, industrial, rave, Goa, drone and Euclidean). *(done)*
8. **Guide and README.** Guide pages and demos, screenshots, README. *(done)*

## Still open


