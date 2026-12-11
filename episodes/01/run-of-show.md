# Episode 1 run-of-show: "Meet Axel"

**Series:** Co-op Mode · **Game:** Iron Foundry · **Target length:** 10–12 min after the cut · **Status:** LLM draft, for the Executive Producer to review

Drafted from [#21](https://github.com/stoudtio/co-op-mode/issues/21) (format and roles), [#19](https://github.com/stoudtio/co-op-mode/issues/19) (open design questions) and [#29](https://github.com/stoudtio/co-op-mode/issues/29) (the Workshop). Narration for the cold open, recap and voice-over is written *after* filming, from the cut's transcript.

## How to use this

- **Jason has lines** (intro, segues, outro). Say them in your own words; they're a guide, not a teleprompter.
- **The Co-designer has questions, never lines.** Their answers are the design. Don't steer toward an answer; if they're stuck, offer two options or say "what would make it more fun?"
- **Hands off the Workshop.** Jason never types into or speaks to the Co-designer's agent. If they're stuck, ask a question.
- **"Pause"** quiets the Workshop at any moment. Use it freely: if anyone is tired, upset or the build goes sideways, take a break and keep recording.
- **Chapter button:** press it at each 🔖 so the editing platform can place a draft chapter.
- Film more than you need. Target about 40–60 minutes of raw footage for a 10–12 minute Episode.

## Before you roll

- [ ] The Workshop ([#33](https://github.com/stoudtio/co-op-mode/issues/33)) works: a sentence becomes a change in under 60 s, and "undo that" works.
- [ ] Iron Foundry is open on the empty foundry floor, with the dev server running.
- [ ] The big push-to-talk button is plugged in and the Co-designer has practised one hold-and-speak.
- [ ] OBS has one scene: screen capture full frame, the camera composited in a corner (both faces in frame). Hybrid MP4; tracks T1 mix, T2 mics (L = Jason, R = the Co-designer), T3 game.
- [ ] Both lav mics are on and checked in Audio MIDI Setup (two separate channels).
- [ ] Axel's origin art (`games/iron-foundry/design/axel.png`) is ready to show, either printed or as a second window.
- [ ] Paper and markers are on the desk for the design segment.
- [ ] Nothing personal is on screen: notifications off, no email, no browser tabs with names, no school or location visible in the room.
- [ ] Water and snacks are within reach, and you've agreed a break signal.

## Running order

### 1. Cold open (about 30 s in the cut) 🔖 *Meet Axel*

Filmed **late**, during segment 4, at the first jump that works. In the edit, it moves to the front.

- **On screen:** the Co-designer holds the button: "make Axel jump higher!" The agent replies in one sentence; Axel jumps higher, mid-run, without restarting.
- **Capture:** the Co-designer's real reaction. Don't prompt it.
- **Jason (after the reaction, optional):** "…and that's how we're building a whole video game. By *talking* to it."

### 2. Intro (about 1 min) 🔖 *Who we are*

- **Jason:** "Hi, welcome to Co-op Mode! I'm Jason, and this is my co-designer. They're the boss of this game. We're building a video game together, and the twist is that we don't type the code. We *tell* an AI what we want, and it builds it."
- **Jason:** "The game is called Iron Foundry. Want to show everyone where Axel came from?"
- **The Co-designer shows Axel's origin art.**
  - **Question:** "Who is Axel? Tell everyone about him."
  - **Question:** "How did you come up with him?" (This is where the AI picture can be explained in their words: they described Axel, and an AI drew it.)
- **Name the agent.**
  - **Jason:** "Our AI helper needs a name. What should we call it?"
  - **Question:** "What's its name, and what's it like?"
  - Jason types the name into the Workshop's settings off camera, after this segment.
- **Series name check** (keep it light, cut it if it drags).
  - **Jason:** "I've been calling this show Co-op Mode, because we're a team. What do you think?"
  - **Question:** "Do you like it, or should we call it something else?" A veto is real: if they change it, note it for #23.

### 3. Design session (3–4 min in the cut) 🔖 *Designing the foundry*

Paper and markers. The Co-designer draws while answering.

**Part A: confirm the draft.** These answers came from an off-camera session in November. Read each one back and let them keep it, change it or throw it out.

- **Jason:** "A while ago you told me some ideas. Let's check if you still like them."
  1. **Axel:** blocky dark armour with glowing blue lines, blond hair, a crystal sword, a pickaxe on his back.
     - **Question:** "Is that still Axel? Anything you'd change?"
  2. **The sword:** Axel smashes glowing crystal crates, and some crates have a Gear hidden inside.
     - **Question:** "Still want that? What happens when a crate breaks?"
  3. **The foundry:** one big room, a river of molten metal, catwalks and platforms at different heights, conveyor belts (some going the wrong way), furnaces throwing sparks, and the Machine in the middle.
     - **Question:** "Draw me the foundry. What's in it?"

**Part B: the new questions** (from #19).

- **Dangers:**
  - **Question:** "What else is dangerous in the foundry, besides the molten metal?"
  - **Question:** "What happens when Axel gets hit? Does he go back, or get pushed away?"
- **Checkpoints:**
  - **Question:** "When Axel falls in the molten metal, where does he come back? What does that spot look like?"
- **Gears:**
  - **Question:** "What do the Gears look like?"
  - **Question:** "How many does Axel need to find?"
- **The win:**
  - **Question:** "Axel puts the last Gear in the Machine. What happens? What does it do, what does it sound like?"
- **Not yet:**
  - **Question:** "What's a cool idea we should save for later, not this first version?" (This gives "save it for later" a home, so nothing gets rejected.)
- **Jason (segue):** "That's a lot of foundry. Let's start building the most important thing: Axel."

### 4. First voice build (4–5 min in the cut, sped up) 🔖 *Building Axel*

The Co-designer drives the Workshop. Jason only asks questions.

- **Goal by the end:** a blocky greybox Axel, one platform, and a jump the Co-designer has tuned.
- **Seed questions** (use only if needed):
  - "What should we ask for first?"
  - "Axel's here! Does he look right? What would you change?"
  - "Can he jump? Try it."
  - "Too floaty or too heavy? Higher or lower?" (The jump starts at #26's values: 2 m high, 0.40 s to the top.)
  - "Let's add a platform to jump onto. Where should it go?"
- **The undo beat (needs at least one):** when a change isn't liked, or deliberately as a demo:
  - **Jason:** "Don't like it? Say 'undo that'."
  - **Capture:** Axel snapping back.
- **🔖 *First jump*:** chapter marker at the first good jump. This is also where the cold open (segment 1) is taken from.
- **Jason (narration hook, optional):** "Every time you speak, the AI changes the code, and the game updates while you're still playing."

### 5. Playtest (about 1 min) 🔖 *Playtest*

- The Co-designer plays: running, jumping, landing on the platform.
- **Question:** "What's the best part?"
- **Question:** "What's the first thing you want to fix next time?"
- **Jason (on camera, at the end):** "This is my job: checking everything before anyone else sees it." He approves the session's pull request on screen. Keep it to about 10 s in the cut.

### 6. "Meanwhile…" (about 1 min) 🔖 *Meanwhile…*

Jason's segment, filmed separately.

- **On screen:** the editing platform with *this Episode's* transcript, a line being deleted, the cut updating.
- **Jason:** "Meanwhile, I'm building something too: the tool that's editing this very video. I cut it by deleting words from the transcript. So if you see a jump cut… that was me deleting a word."
- **Fallback:** if the platform isn't ready, film the in-progress app or its first test instead, and say so honestly.

### 7. Next time (about 15 s) 🔖 *Next time*

- **Jason:** "Next time on Co-op Mode…"
- **Question:** "What's the scariest thing in the foundry?" (Let them tease the molten metal in their own words.)
- **Jason:** "See you in the foundry!"

## Chapter plan (draft)

| Chapter | Starts with |
|---|---|
| 00:00 Meet Axel | Cold open |
| Who we are | Intro |
| Designing the foundry | Design session |
| Building Axel | First voice build |
| Playtest | Playtest |
| Meanwhile… | Jason's segment |
| Next time | Teaser |

The editing platform checks these against YouTube's rules (first at 00:00, at least three, each at least 10 s) once the cut exists.

## After filming

- [ ] Draft `narration.md` from the cut's transcript: cold-open voice-over, any bridge over skipped stretches, the recap.
- [ ] Update #19 with the Co-designer's on-camera answers, in their own words, and close it.
- [ ] Note the agent's name and any Series name change (#23).
- [ ] Credits: Axel's origin art (from `ASSETS.md`) and the copyright-safe YouTube Audio Library track used.
- [ ] Retention: transcripts and extracted audio are deleted 30 days after publishing.
