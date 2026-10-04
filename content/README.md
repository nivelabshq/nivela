# Exercise bank

One JSON file per exercise, in `<world>/level-N/`. The API validates the bank and syncs it to the database on startup: if a file does not match the schema, the API refuses to start and lists what is wrong.

```bash
pnpm bank:validate                                 # validate the whole bank without starting anything
pnpm bank:approve vr-l1-03 --reviewer "Andrea"     # mark an exercise as approved
pnpm bank:reject vr-l1-03 --reviewer "Andrea" --notes "The reference answer needs a fact the passage does not give"
```

**Only exercises with `review.status = "approved"` reach students** (HT-01).

The exercise text itself (stimulus, question, reference answer, criteria) is written in Spanish: it is product content for Peruvian students.

## Exercise structure

Every exercise is a **short item**: a one-to-three-line stimulus (about 40 words at most), a one-line question, and an answer of one line (10–25 words) with the answer **and why**. A student should solve it in 30–60 seconds; a level session has 10 items.

| Field | What it is | Shown to the student |
|---|---|---|
| `title` | Short label for summaries and the lab | Yes |
| `stimulus` | What the student reads: a sentence, a word list, an equation or a sequence | Yes |
| `alteredPremise` | Context-shift only: the premise that changes | Yes |
| `question` | What the student must answer | Yes |
| `referenceAnswer` | Model answer that guides the grader | **Never** |
| `criteria` | Usually 2: the answer (40) and its justification (60). Weights add up to 100 | **Never** |
| `commonMistakes` | Predictable mistakes | **Never** |

The language model does not assign a number: it judges each criterion as `meets`, `partial` or `missing`, and the system computes the score from the weights. That is why **grading quality depends mostly on how the criteria are written**. The justification weighs more than the answer because Nivela grades reasoning.

## Worlds and item types

| World | Folder | Id prefix | Item types |
|---|---|---|---|
| Verbal reasoning | `verbal-reasoning/` | `vr` | analogy, odd one out, connector, sentence elimination, short inference, contextual meaning, context shift |
| Science | `science/` | `sc` | explain a phenomenon, predict a change, spot the misconception |
| Math reasoning | `math/` | `ma` | justify a step, spot the error, find the pattern rule |

Each world has 4 levels of 10 items. Difficulty comes from the kind of inference and how subtle the item is, not from length.

## Review checklist

Before approving, the reviewer checks that:

1. **The answer can be derived from the stimulus** (plus, in science and math, the school knowledge the level assumes).
2. **The reference answer is correct** and is not the only valid wording; the criteria accept other ways of saying the same thing.
3. **Each criterion is an idea, not a keyword.** "Mentions the fog" is bad; "Attributes the greening to the moisture of the winter fog" is good.
4. **Criteria do not overlap**: one sentence of the student should not satisfy two criteria at once.
5. **Weights reflect what matters**: the central idea weighs more than the supporting detail.
6. **The question cannot be answered by copying part of the stimulus.**
7. **In context-shift exercises**, the altered premise really changes the conclusion, and the stimulus makes clear which conclusion depended on it.
8. **Facts are true** (especially in science), or the stimulus is explicitly fictional (a character, a case).
9. **It was tried in the lab** (`/lab`) with at least three answers (good, partial, bad) and each score falls in the expected band.

If an exercise fails a check, fix the file or reject it with a note. Rejected exercises stay in the repository as a record (bank coverage indicator).

## Source

`source.type` is `original` (written by the team in the style of the admission exam) or `exam` (adapted from a public admission exam; `source.reference` gives university, year and question number).
