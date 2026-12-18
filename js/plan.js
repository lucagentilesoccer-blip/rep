// ─────────────────────────────────────────────────────────────
//  THE PLAN  —  edit this file to change your training.
//  Everything the app shows comes from here. You can also edit
//  a copy of it inside the app: Settings → Edit plan.
// ─────────────────────────────────────────────────────────────
//
//  Exercise fields
//    id      unique, never change it once you've logged it (history links to it)
//    name    what you see
//    sets    planned working sets (full day, build week)
//    reps    "6-8", "10", "8 / side", "30 s" ...
//    rir     reps left in the tank, e.g. "2-3"
//    rest    rest timer in seconds after each set (0 = no timer)
//    group   "legs" | "upper" | "core" | "mobility"  (used for soreness + volume)
//    log     true = log weight + reps.  false = just tick it off
//    full    true = only on "Full day" (dropped on "Short day")
//    secs    for timed holds: a hold timer in seconds
//    note    small cue under the name
//    muscles worked, main one first: chest shoulders biceps triceps upperback lats core
//            glutes quads hamstrings adductors calves   (drives the recovery map)
//    bar     true = Smith/barbell: plate calculator, warm-ups, weights rounded to your plates
//    inc     lb to add when you beat the rep range (default: next plate jump for bars, 5 for cables)
//    alts    swaps if something pinches or the station is busy: [{ id, name }]
//
//  Session kinds:  "lift" (logged, counts toward progress) | "routine" (checklist)

export const PLAN = {
  version: 3,
  name: "My plan",

  // 8-week cycle. ramp = 2 sets, extra reps in reserve. deload = half sets.
  cycle: ["ramp", "ramp", "build", "deload", "build", "build", "build", "deload"],

  // Mon = 1 ... Sun = 0 (JavaScript's getDay()).  weekend: lift depends on games.
  week: {
    1: { am: "ptCore", lift: "A", night: "GK practice, 1 hr" },
    2: { am: "ptLegs", lift: null, night: "Soccer 1.5 hr or hoops" },
    3: { am: "abs", lift: "B", night: "Free night" },
    4: { am: "flush", lift: null, night: "Team practice" },
    5: { am: "ptCoreEasy", lift: "C", night: "Free night" },
    6: { am: "weekendAM", lift: "weekend", night: "Game or free" },
    0: { am: "weekendAM", lift: "weekend", night: "Game or free" },
  },

  // Weekend rule: how many games this weekend?
  weekend: {
    0: { session: "D", label: "0 games", tip: "Lift D + speed work." },
    1: { session: "recovery", label: "1 game", tip: "Play, then recover. Mobility opener as your warm-up." },
    2: { session: "recovery", label: "2+ games", tip: "Recovery only. Eat big, sleep in a bit." },
  },

  sessions: {
    // ── LIFTS ───────────────────────────────────────────
    A: {
      kind: "lift", title: "Upper A", sub: "Chest, back, shoulders and arms",
      tip: "Lift 3+ hrs before GK practice so your hands and shoulders are fresh.",
      ex: [
        { id: "smith-incline", name: "Smith incline press", sets: 3, reps: "6-10", rir: "1-2", rest: 120, group: "upper", log: true, bar: true, muscles: ["chest", "shoulders", "triceps"], alts: [{ id: "low-cable-press", name: "Low-to-high cable press" }, { id: "incline-pushup", name: "Deficit push-up" }] },
        { id: "cable-row", name: "Cable row", sets: 3, reps: "8-12", rir: "1-2", rest: 90, group: "upper", log: true, muscles: ["upperback", "lats", "biceps"], alts: [{ id: "smith-row", name: "Smith bent-over row" }, { id: "inverted-row", name: "Inverted row (Smith bar)" }] },
        { id: "lat-raise", name: "Cable lateral raise", sets: 3, reps: "12-15", rir: "1-2", rest: 60, group: "upper", log: true, muscles: ["shoulders"], alts: [{ id: "band-lat-raise", name: "Band lateral raise" }] },
        { id: "cable-curl", name: "Cable curl", sets: 2, reps: "10-12", rir: "1-2", rest: 60, group: "upper", log: true, full: true, muscles: ["biceps"], alts: [{ id: "barbell-curl", name: "Barbell curl" }] },
        { id: "pushdown", name: "Cable pushdown", sets: 2, reps: "10-12", rir: "1-2", rest: 60, group: "upper", log: true, full: true, muscles: ["triceps"], alts: [{ id: "oh-cable-ext", name: "Overhead cable extension" }] },
      ],
    },
    B: {
      kind: "lift", title: "Legs + pull", sub: "Main leg day",
      tip: "Squats and RDLs end 2-3 reps short, 2 sec on the way down. Carbs + protein after, lights out by 10.",
      ex: [
        { id: "smith-squat", name: "Smith squat", sets: 3, reps: "6-8", rir: "2-3", rest: 150, group: "legs", log: true, bar: true, note: "Pain-free depth. Stop any rep that pinches.", muscles: ["quads", "glutes", "adductors"], alts: [{ id: "smith-box-squat", name: "Smith box squat (to bench)" }, { id: "smith-split-squat", name: "Smith split squat" }] },
        { id: "rdl", name: "Romanian deadlift", sets: 2, reps: "8", rir: "3", rest: 120, group: "legs", log: true, bar: true, note: "Stop at a firm hamstring stretch.", muscles: ["hamstrings", "glutes", "upperback"], alts: [{ id: "cable-pull-through", name: "Cable pull-through" }, { id: "sl-rdl", name: "Single-leg RDL" }] },
        { id: "lat-pulldown", name: "Lat pulldown", sets: 3, reps: "8-12", rir: "1-2", rest: 90, group: "upper", log: true, muscles: ["lats", "biceps"], alts: [{ id: "pullup", name: "Pull-up" }] },
        { id: "hip-thrust", name: "Hip thrust", sets: 3, reps: "8-10", rir: "1-2", rest: 90, group: "legs", log: true, full: true, bar: true, muscles: ["glutes", "hamstrings"], alts: [{ id: "glute-bridge-bb", name: "Barbell glute bridge (floor)" }] },
        { id: "calf-raise", name: "Calf raise", sets: 3, reps: "10-12", rir: "1-2", rest: 60, group: "legs", log: true, full: true, bar: true, muscles: ["calves"] },
      ],
    },
    C: {
      kind: "lift", title: "Upper C", sub: "Upper + arms",
      tip: "No legs, so you're fresh for the weekend.",
      ex: [
        { id: "smith-flat", name: "Smith flat press", sets: 3, reps: "6-10", rir: "1-2", rest: 120, group: "upper", log: true, bar: true, muscles: ["chest", "triceps", "shoulders"], alts: [{ id: "cable-press", name: "Standing cable press" }, { id: "pushup", name: "Push-up" }] },
        { id: "cable-row", name: "Cable row", sets: 3, reps: "8-12", rir: "1-2", rest: 90, group: "upper", log: true, muscles: ["upperback", "lats", "biceps"], alts: [{ id: "smith-row", name: "Smith bent-over row" }, { id: "inverted-row", name: "Inverted row (Smith bar)" }] },
        { id: "lat-raise", name: "Cable lateral raise", sets: 3, reps: "12-15", rir: "1-2", rest: 60, group: "upper", log: true, muscles: ["shoulders"], alts: [{ id: "band-lat-raise", name: "Band lateral raise" }] },
        { id: "face-pull", name: "Face pull", sets: 2, reps: "15", rir: "1-2", rest: 60, group: "upper", log: true, full: true, muscles: ["shoulders", "upperback"] },
        { id: "cable-curl", name: "Cable curl", sets: 2, reps: "10-12", rir: "1-2", rest: 60, group: "upper", log: true, full: true, muscles: ["biceps"], alts: [{ id: "barbell-curl", name: "Barbell curl" }] },
        { id: "pushdown", name: "Cable pushdown", sets: 2, reps: "10-12", rir: "1-2", rest: 60, group: "upper", log: true, full: true, muscles: ["triceps"], alts: [{ id: "oh-cable-ext", name: "Overhead cable extension" }] },
        { id: "knee-raise", name: "Hanging knee raise", sets: 3, reps: "10", rir: "1-2", rest: 60, group: "core", log: true, full: true, muscles: ["core"] },
      ],
    },
    D: {
      kind: "lift", title: "Legs D + speed", sub: "Free weekends only",
      tip: "Accelerations only once your PT OKs them.",
      ex: [
        { id: "rfess", name: "Rear-foot split squat", db: true, sets: 3, reps: "8 / side", rir: "2", rest: 90, group: "legs", log: true, muscles: ["quads", "glutes", "adductors"] },
        { id: "sl-rdl", name: "Single-leg RDL", db: true, sets: 2, reps: "8 / side", rir: "2", rest: 75, group: "legs", log: true, muscles: ["hamstrings", "glutes"] },
        { id: "hip-thrust", name: "Hip thrust", sets: 3, reps: "8", rir: "1-2", rest: 90, group: "legs", log: true, bar: true, muscles: ["glutes", "hamstrings"] },
        { id: "calf-raise", name: "Calf raise", sets: 2, reps: "10-12", rir: "1-2", rest: 60, group: "legs", log: true, full: true, bar: true, muscles: ["calves"] },
        { id: "accel", name: "Accelerations 10-20 m @ 85-90%", sets: 5, reps: "1", rest: 75, group: "legs", log: false, full: true, note: "Walk back. Needs PT clearance.", muscles: ["quads", "hamstrings", "calves"] },
      ],
    },
    minimum: {
      kind: "lift", title: "Minimum session", sub: "20 minutes that keep the habit alive",
      tip: "2 exercises × 2 sets, 3 reps short. A short session beats skipping.",
      ex: [
        { id: "smith-flat", name: "Smith flat press", sets: 2, reps: "8-10", rir: "3", rest: 90, group: "upper", log: true, bar: true, muscles: ["chest", "triceps", "shoulders"] },
        { id: "cable-row", name: "Cable row", sets: 2, reps: "10-12", rir: "3", rest: 90, group: "upper", log: true, muscles: ["upperback", "lats", "biceps"] },
        { id: "hip-thrust", name: "Hip thrust", sets: 2, reps: "10", rir: "3", rest: 90, group: "legs", log: true, bar: true, muscles: ["glutes", "hamstrings"] },
        { id: "calf-raise", name: "Calf raise", sets: 2, reps: "12", rir: "3", rest: 60, group: "legs", log: true, bar: true, muscles: ["calves"] },
      ],
    },

    // ── ROUTINES (checklists) ───────────────────────────
    recovery: {
      kind: "routine", title: "Recovery", sub: "Busy weekend or too sore",
      tip: "Easy the whole way. Nothing should hurt.",
      ex: [
        { id: "r-walk", name: "Easy walk or bike", reps: "10-20 min", group: "mobility" },
        { id: "r-roll", name: "Foam roll or massage gun", reps: "90 s / sore muscle", group: "mobility" },
        { id: "r-9090", name: "Hip 90/90 switches", reps: "2 × 6 / side", group: "mobility" },
        { id: "r-sideplank", name: "Side plank + top leg lift", reps: "2 × 8 / side", group: "core" },
        { id: "r-pallof", name: "Split-stance Pallof press", reps: "2 × 10 / side", group: "core" },
      ],
    },
    nightly: {
      kind: "routine", title: "Nightly reset", sub: "8-10 min before bed",
      tip: "Screens off and lights out 9:45-10.",
      ex: [
        { id: "n-walk", name: "Easy walk or bike", reps: "3-5 min", group: "mobility" },
        { id: "n-roll", name: "Foam roll / massage gun sore spots", reps: "90 s each", group: "mobility" },
        { id: "n-protein", name: "Protein snack + water", reps: "", group: "mobility" },
      ],
    },
    ptCore: {
      kind: "routine", title: "PT core trio", sub: "Morning, 10 minutes",
      ex: [
        { id: "side-plank", name: "Side plank + top leg lift", reps: "3 × 8 / side", group: "core" },
        { id: "copenhagen", name: "Modified Copenhagen plank", reps: "3 × 20 s / side", secs: 20, lead: 5, swap: 10, gap: 30, group: "core" },
        { id: "pallof", name: "Split-stance Pallof press", reps: "3 × 10 / side", group: "core" },
      ],
    },
    ptCoreEasy: {
      kind: "routine", title: "PT core, easy", sub: "Morning, easy so you stay fresh",
      ex: [
        { id: "side-plank", name: "Side plank + top leg lift", reps: "2 × 8 / side", group: "core" },
        { id: "copenhagen", name: "Modified Copenhagen plank", reps: "2 × 20 s / side", secs: 20, lead: 5, swap: 10, gap: 30, group: "core" },
        { id: "pallof", name: "Split-stance Pallof press", reps: "2 × 10 / side", group: "core" },
      ],
    },
    ptLegs: {
      kind: "routine", title: "PT legs, light", sub: "Morning, bodyweight and smooth reps",
      ex: [
        { id: "pt-rfess", name: "Rear-foot elevated split squat", reps: "2 × 8 / side", group: "legs" },
        { id: "pt-slrdl", name: "Single-leg RDL", reps: "2 × 8 / side", group: "legs" },
        { id: "pt-stepdown", name: "Lateral step-down", reps: "2 × 10 / side", group: "legs" },
      ],
    },
    abs: {
      kind: "routine", title: "Abs", sub: "Morning, your one loaded ab day",
      tip: "Add weight or reps each week. Rest 45-60 s.",
      ex: [
        { id: "cable-crunch", name: "Kneeling cable crunch", reps: "3 × 10-15", group: "core" },
        { id: "dead-bug", name: "Weighted dead bug", reps: "3 × 8", group: "core" },
        { id: "hkr-am", name: "Hanging knee raise", reps: "3 × 8-12", group: "core" },
        { id: "woodchop", name: "Cable woodchop, high to low", reps: "2 × 10 / side", group: "core" },
      ],
    },
    flush: {
      kind: "routine", title: "Leg flush", sub: "Morning after leg day",
      tip: "Move the sore muscles lightly before practice tonight.",
      ex: [
        { id: "f-march", name: "Easy march or jog in place", reps: "3 min", secs: 180, group: "mobility" },
        { id: "f-swings", name: "Leg swings, front + side", reps: "10 / side each", group: "mobility" },
        { id: "f-bridge", name: "Slow glute bridge", reps: "2 × 12", group: "legs" },
        { id: "f-squat", name: "Slow bodyweight squat to bench", reps: "2 × 10", group: "legs" },
        { id: "f-9090", name: "Hip 90/90 switches", reps: "2 × 6 / side", group: "mobility" },
        { id: "f-gun", name: "Massage gun: quads, glutes, hams", reps: "2 min", secs: 120, group: "mobility" },
      ],
    },
    weekendAM: {
      kind: "routine", title: "Opener + mobility", sub: "Weekend morning",
      ex: [
        { id: "w-9090", name: "Hip 90/90 switches", reps: "2 × 6 / side", group: "mobility" },
        { id: "w-swings", name: "Leg swings", reps: "2 × 10 / side", group: "mobility" },
        { id: "w-bridge", name: "Glute bridge", reps: "2 × 12", group: "legs" },
      ],
    },
  },

  // Coach + check-in thresholds. Tweak freely.
  rules: {
    soreGreen: 3,      // 0-3 → train as planned
    soreYellow: 6,     // 4-6 → sore muscles get half sets, +1 rep in reserve
    restartDays: 7,    // a gap this long triggers the restart ramp
    legGapDays: 8,     // coach warns if legs go this long untrained
    weeklySetTarget: { legs: [8, 15], upper: [10, 18], core: [4, 10] },
    increment: 5,      // lb to add on cable/machine lifts when every set hits the top of the range
    sleepTarget: 8.5,  // hours. Teens need 8-10.
    protein: [130, 150], // g/day. Only shown if your food app writes to Apple Health.
    // hours for a muscle to fully recover after a hard session
    recoverHours: { quads: 72, hamstrings: 72, glutes: 72, adductors: 72, calves: 48, chest: 48, upperback: 48, lats: 48, shoulders: 48, biceps: 36, triceps: 36, core: 36 },
    // soccer counts as leg work on the recovery map
    sportMuscles: ["quads", "hamstrings", "glutes", "adductors", "calves"],
  },

  // Red flags from the PT + research. Any one of these = stop.
  redFlags: [
    "Sharp pinching, catching, or locking in a joint",
    "Groin pain",
    "A 'pop', bruising, or a dent in a muscle",
    "Dark tea- or cola-colored urine",
    "Big swelling or unusual weakness",
  ],

};
