# LCAcid

**A generative acid groovebox you play from a Novation Launch Control XL and a Launchpad Pro.**

You get 303-style acid lines, chord stabs and drum machines in the spirit of the TR-808, TR-909, TR-606, TR-626, TR-707 and LinnDrum. It's made for Belgian New Beat, acid house, Chicago, electro and EBM. The patterns can write themselves: you set how busy they are and how much they change, then ride the filter, accents and distortion while the track keeps moving. When you want a line exactly, write it step by step or record it from a MIDI keyboard. It runs in your browser, so there's nothing to install.

### [▶ Open LCAcid](https://dv8godd.github.io/LCAcid/)

Use Chrome or Edge on a Mac or PC. Press **Start**, allow MIDI, and the first scene plays.

![LCAcid playing the New Beat scene: six drums and two synth voices laid out like a mixer](images/lcacid.png)

## It's laid out like a mixer

Every column is a voice, with three knobs, a fader, and buttons to bring it in or select it. The Launch Control XL has the same layout, so you can play without looking at the screen. In the scenes, the first six columns are drums and the last two are synth lines.

On the main page the knobs are **Sound**, **Chance** and **Change**.
- **Sound** sweeps a drum through eight machines. On an acid line or stab, this knob is the filter.
- **Chance** makes the voice busier or sparser.
- **Change** goes from a loop that repeats exactly to one that keeps rewriting itself.

Above each column, a ring of steps shows the pattern and lights up as it plays.

## The voices

| | |
|---|---|
| **Drums** | Kick, snare, clap, closed and open hat, tom, rim, cowbell, conga, clave, shaker, crash and ride. All are synthesized, and each is modeled on eight machines: 808, 909, 606, 707, 626, Linn, Crushed and Hard (a hard techno kit, with a Rumble knob on the kick). Sound blends between them. |
| **Acid** | An acid line with three engines. **Origin** is the classic 303: saw or square through a resonant four-pole filter. **Vintage** is denser and warmer. **Modern** is fat and aggressive, with up to seven unison saws spread in stereo, a second oscillator, a resonator before the filter and a three-band distortion. All three have env mod, Squelch, accents, slides and octave jumps. Any number of voices can be acid lines. |
| **Stab** | A chord from the scene's progression, struck on each chord change. It sweeps from a detuned saw stack through a hollow square and a house organ to an orchestra hit. |
| **Pluck and drone** | LCRain's plucks and LCDrone's drones, for when a track needs them |

Drums play classic **grooves** (four on the floor, backbeats with ghost notes, offbeat hats, shuffles, electro kicks) or Euclidean rhythms. They also have **Accent**, **Swing** and **Fills** at the end of each phrase. The acid line's steps play, accent, slide and jump octaves by chance from its seed, so the same seed always gives the same line.

It comes with 16 scenes in two sets:
- **Starter** builds from a first beat and a first acid line to New Beat at its slowest and heaviest, acid house, a distorted acid sermon, synth-pop New Beat and slow Brussels EBM.
- **Experimental** goes to Chicago, acid trance, EBM, industrial, crushed rave, Goa, drones and Euclidean loops.

## Write it by hand

Open **Voice pattern** and press **Edit steps**. What the voice is playing is copied into steps you can click: hits, accents and ghost notes on a drum, and notes, accents and slides on an acid line. You can also press **Record from MIDI** to fill the steps from a keyboard. Play hard for an accent, and hold one note into the next to slide.

![The steps panel for an acid line, with notes, accents and slides](images/steps.png)

## Launchpad Pro mk3

Plug in a Launchpad Pro mk3 and LCAcid puts it in Programmer mode:
- **Top four rows:** the selected voice's steps. Tap softly for a ghost note and hard for an accent.
- **Below them:** a keyboard for setting acid notes, plus Accent and Slide pads.
- **Rows under the grid:** select and mute voices.
- **Right column:** scenes 1 to 8.
- **Side buttons:** Clear, Duplicate, Play and Capture.

## Perform

- **Scene strip.** Under the voices, a row of knobs for tempo, key, scale, bar, phrase, arrange, master filter, delay and reverb mix and master volume, on every page.
- **Pads.** The Perform page turns the buttons under the faders into 16 pads to hold or latch:
  - **Squelch** opens up every acid line and stab: the filter rises, the resonance and env mod dig in, and more steps are accented.
  - **Break** drops the kick, or every drum but the hats.
  - Fill, Half time, Double time, Drop, Hold and Octave up change the patterns.
  - Stutter, Reverse, Freeze, Tape stop, Filter dive, Echo throw, Wash and Crush work on the sound.
- **Arrange.** Turn it up and a scene builds over its first phrases: the kick first, then the hats, then the other drums, and the acid and stabs last. At the top, every fourth phrase is a break.
- **Journeys.** LCAcid plays through a set by itself, cutting to the next scene on the bar so each one builds again.
- **Mutate, morph and motion loops.** These work as in the siblings.

## Get it into your DAW

Press **Record** to save a 24-bit WAV and a **MIDI file of the notes**, with each voice on its own track and drums on General MIDI notes. The layers icon also saves **each voice as its own WAV**. LCAcid follows MIDI clock, so pressing play in another program restarts every pattern on its first beat.

## Family

LCAcid is the third sibling of [LCDrone](https://github.com/dv8godd/LCDrone) and [LCRain](https://github.com/dv8godd/LCRain). It shares their scenes, morphing, journeys, recorder, library folder, Launch Control support and guide. The full guide is in the app, under the **?** button.

---

<sub>LCAcid is an independent project and isn't affiliated with or endorsed by Roland, Linn, Novation or Focusrite.</sub>
