# Reality engine

**The main goal:** a fusion power plant that would really work, at any size and in any configuration. People and their AIs improve the design and the physics in the open, follow new research on magnets, materials and parts, and only then shrink it.

There are two parts:

- **[Fusion reactor designer](fusion/index.html)** searches for the smallest tokamak that passes known physics and engineering limits.
- **Physics sandbox** (below) is a general engine that learns laws of motion by testing itself. Things in it bend, break, heat up, float, splash, blow about and pull on each other like magnets.

## Fusion

| Command | What it does |
|---|---|
| `npm run play` | Opens the pages; the designer is at http://localhost:8080/fusion/ |
| `npm run fusion` | Shows the current best designs |
| `npm run fusion:check` | Compares the model with published SPARC, ITER and ARC figures |
| `npm run fusion:improve -- --minutes 30` | Searches for something smaller |

We also test stellarators, which hold the plasma with twisted magnets: see [fusion/stellarator/](fusion/stellarator/README.md). For tokamaks there are three goals. The main one is the power plant most likely to work, at any size. The others are the smallest power plant and the smallest net-energy experiment. A small design counts only if it works in at least 80% of simulated "possible worlds", where confinement, purity and limits vary by about as much as physicists are unsure of them. The best designs are in `fusion/champion.json`, the neutron calculations are in [fusion/neutronics/](fusion/neutronics/), and open problems are in [fusion/RESEARCH.md](fusion/RESEARCH.md).

**Please read this before getting excited:** no machine has ever produced net electricity from fusion. This is a quick whole-machine estimate. It leaves out turbulence, plasma disruptions, wall damage, tritium handling, long-pulse current drive and cost. A real reactor involves intense radiation, tritium and dangerous voltages, and is work for licensed laboratories, not garages.

AI agents: start with [AGENTS.md](AGENTS.md).

## Physics sandbox

A 3D physics sandbox that improves itself. It is tested against situations where physics has a known answer. A search, or your own AI, proposes changes, and only the ones that bring it closer to reality are kept.

Once a day, GitHub runs the search for this project and saves anything that passes, so it keeps improving on its own.

It builds on [Rapier](https://rapier.rs) for collisions and joints, and [Three.js](https://threejs.org) for graphics.

## Start

You need [Node.js](https://nodejs.org) 22 or newer. In this folder:

```
npm install
npm run play
```

Then open http://localhost:8080.

| Command | What it does |
|---|---|
| `npm run score` | Tests the current best model on fresh situations |
| `npm run physics` | Checks bending, heat, water, air and magnets against experiments and exact answers |
| `npm run improve -- --minutes 60` | Improves it for an hour, saving as it goes |
| `npm run improve -- --minutes 60 --ai` | The same, with an AI suggesting the changes |
| `npm test` | Checks the code itself |

## Use your own AI

Any server with an OpenAI-style chat API works. The default is LM Studio on your own computer: load a model, start its server, then run the `--ai` command. For anything else, set these first:

| Setting | Meaning | Default |
|---|---|---|
| `AI_URL` | Server address | `http://localhost:1234/v1` |
| `AI_MODEL` | Model name | `local-model` |
| `AI_KEY` | API key, if it needs one | none |

Never put a key in a file in this project. A paid API charges for every suggestion.

## What can change

The model is one file, `model/champion.json`: four solver settings and three laws the engine has to work out for itself.

| Law | What it describes |
|---|---|
| `drag` | How hard air pushes back on a ball, from a slow bead to a fast throw |
| `lift` | How much spin makes a ball curve |
| `steel` | How much speed a steel ball keeps after hitting steel |

`model/start.json` is the untrained version, and `model/history.jsonl` logs every accepted change. `model/history-v1.jsonl` is from version 0.1, which had an easier exam, so its scores do not compare.

The model is data, not code. Formulas are read by a small parser that only knows numbers, a few named inputs, basic maths and five functions, so a stranger's submission cannot run anything on your computer.

## How the search works

- Four separate "islands" of ideas evolve apart, so one early idea does not crowd out the rest.
- A new formula shape gets its numbers tuned before it is judged.
- It scans for places where a law suddenly changes, such as the drop in drag at high speed.
- Only the tests that a change can affect are rerun, which makes the search much faster.
- Every so often each island's best idea sits the exam below.

## How a change is judged

1. The old and new models face the same newly generated situations.
2. A change that passes two rounds faces eight more it has not seen.
3. It must score higher overall, and no test may drop by more than 6 points.
4. A small penalty favours faster models and simpler formulas.

The tests are public, but their numbers are random every time, so memorising answers does not help.

## Contribute

**A better reactor:** open a pull request with your `fusion/champion.json`. GitHub judges it on 3,000 possible worlds.

**A better model:** run the improver, then open a pull request with your `model/champion.json`. GitHub judges it automatically on 24 fresh rounds.

**A new test:** this is the most valuable contribution, because the engine can only improve at what is measured. Add it to `reality/tests.js`, or to `reality/physics.js` if it is slow, and cite where the right answer comes from. Data measured from real objects is especially welcome.

**A new kind of physics:** changes to the code need a person to review them before merging.

## Where the right answers come from

| Test | Source |
|---|---|
| Falling, ramps, skidding, bouncing, pendulum, collisions, tumbling | Textbook mechanics |
| Sphere drag, up to Reynolds number 1,000,000 | [Morrison (2013)](https://galileoandeinstein.phys.virginia.edu/more_stuff/Applets/Projectile/DataCorrelationForSphereDrag2013.pdf), a fit to published measurements |
| Curveball lift | Sawicki, Hubbard and Stronge's fit, checked against new measurements by [Nathan et al. (2006)](https://arxiv.org/abs/physics/0605041) |
| Steel on steel | [arXiv cond-mat/0502172](https://arxiv.org/pdf/cond-mat/0502172), equation 1 |

The search borrows ideas from [LLM-SR](https://arxiv.org/abs/2404.18400) and related work on discovering equations automatically.

## Honest limits

- "Reality" here means textbook laws and other people's published measurements, not our own. The engine rediscovers known physics; it does not find new physics.
- Curveball lift was measured on baseballs with seams, but is applied to every ball, with smooth-ball drag. It is tested for spin ratios of 0.12 to 0.3 only.
- Boxes feel the wind on each face, but no friction along their sides.
- Steel bounce uses a ball's whole speed, so glancing hits are approximate.
- Bending, heat, water, air and magnets are simplified. [PHYSICS.md](PHYSICS.md) lists how close each one is and what is missing. Nothing melts or burns yet.
- The search tunes only the laws in `model/champion.json`. The newer physics is improved by changing the code.
- The score levels off once the tests are nearly solved. Harder tests are what move it forward.
