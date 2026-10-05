# Verbal reasoning: stage descriptors

What each level asks of the reader, so that «Nivel 2 · Preuniversitario» means the same thing in every item. Writers use it to pitch an item; reviewers use it to check that the declared level is right. Every item lists in `source.calibration` the references below that its difficulty was calibrated against.

The same question types appear at several stages. **What raises the stage is not the type but how many cues the reader must coordinate, how plausible the wrong reading is, and how much the answer must judge rather than retrieve.**

## Stage 1 · 5to de secundaria

Anchored to the start of the level 7 standard of the national curriculum, the reading expected at the end of secondary school [CNEB7, SEC5]. The full standard is demanding: it already includes ambiguous and opposed information, stances and validity, which Nivela reaches only at stages 3 and 4. Stage 1 is pitched closer to what a typical student actually reads today: PISA 2025 places 58 % of Peruvian 15-year-olds below the minimum reading level.

- The text is short and the decisive cue is in it, close to the question.
- Local inferences: cause and effect, the meaning of a word from its context, which conclusion depends on a stated premise («por eso»).
- The answer names the cue that supports it.

## Stage 2 · Preuniversitario

Anchored to the admission formats taught in preparatory cycles and listed in admission syllabi [CEPRE, PUCP]. The jump from stage 1 is the **exam convention**: a task that names the operation (eliminate, connect, infer, apply to a case) and a wrong answer that looks almost right.

- Two pieces of information from different sentences must be joined.
- Sentence elimination by redundancy or inclusion, not only by an off-topic sentence.
- Applying the relation in a text to a new or hypothetical case.

## Stage 3 · Admisión exigente

Anchored to the official answer key of the UNI 2021-1 exam and the UNMSM 2023-I reading syllabus [UNI, UNMSM]. The reader must **coordinate several restrictions of the text** and explain why a plausible reading fails.

- Telling voices apart: what the author holds, what others held, what a third party claims.
- Compatibility: whether a statement follows from the text, contradicts it or goes beyond it.
- Figurative or conceptual meaning that only the rest of the passage explains.
- Extrapolation: what changes in a conclusion if the knowledge behind it changes.

## Stage 4 · Universidad, primeros ciclos

Anchored to the level 8 («destacado») standard of the curriculum, PISA reading levels 5–6 and first-cycle university reading courses [CNEB8, PISA, PUCP1]. The reader **judges the strength of a claim**, not only its meaning.

- The unstated assumption an argument needs, and why it is debatable.
- Whether a piece of data supports what it is used for (definitions, samples, alternative explanations).
- Intentional nuance: what an emphasis, an understatement or an ironic word does to the stance.

Irony alone does not make an item stage 4: when the contrast between praise and facts is obvious, it is stage 2.

## Limit of the format

A one-line answer can show the conclusion and the decisive cue. It cannot show an extended evaluation of sources. Stage 4 items therefore ask for one judgment and one reason, and the stage label refers to the kind of judgment, not to the length of the work.

## Open decision: how demanding stage 1 is

Stage 1 sits below the full level 7 standard on purpose (decided 2026-10-05). It may move up to the full standard, possibly with an easier stage added below it, depending on:

- the course instructor's feedback on the scale;
- user testing (OE-4): whether students placed at level 1 find it too easy, and how the placement test distributes them.

If it changes, level 1 items, the `LEVEL_STAGE` label and this file change together.

## References

| Key | Source | Checked |
|---|---|---|
| CNEB7 | MINEDU (2016), [Currículo Nacional de la Educación Básica](https://www.minedu.gob.pe/curriculo/pdf/curriculo-nacional-de-la-educacion-basica.pdf), reading standards, level 7 «esperado al final del ciclo VII» (PDF p. 77) | 2026-10-05 |
| SEC5 | MINEDU (2016), [Programa curricular de Educación Secundaria](https://www.minedu.gob.pe/curriculo/pdf/03062016-programa-nivel-secundaria-ebr.pdf), reading performances of 5th grade (PDF p. 82) | 2026-10-05 |
| CEPRE | CEPRE-UNI, [modelo de prueba del ciclo básico 2019-2](https://www.cepre.uni.edu.pe/assets/archivos/ciclo-basico/Modelo-prueba-ciclo-b%C3%A1sico-2019-2.pdf), verbal reasoning questions 38–45 | 2026-10-05 |
| PUCP | PUCP, [temas priorizados de admisión](https://admision.pucp.net/temas-priorizados/), Comprensión de Lectura | 2026-10-05 |
| UNI | UNI, [solucionario del examen de admisión 2021-1](https://admision.uni.edu.pe/wp-content/uploads/2022/11/solucionario2021.pdf), verbal reasoning questions 13–25 | 2026-10-05 |
| UNMSM | UNMSM, [reglamento de admisión 2023-I](https://medicina.unmsm.edu.pe/wp-content/uploads/2023/02/Reglamento-de-Admision-2023-I.pdf), reading syllabus (PDF p. 37) | 2026-10-05 |
| CNEB8 | MINEDU (2016), Currículo Nacional, reading standards, level 8 «destacado» (PDF p. 77) | 2026-10-05 |
| PISA | OECD, PISA 2022 reading proficiency levels 5 and 6, as described in a [PISA 2022 national report](https://www.oecd.org/content/dam/oecd/en/about/programmes/edu/pisa/publications/national-reports/pisa-2022/Palestinian-Authority-PISA-2022-National-Report.pdf), table 2.2 | 2026-10-05 |
| PUCP1 | PUCP Estudios Generales Letras, [Argumentación](https://estudios-generales-letras.pucp.edu.pe/cursos/argumentacion/), first-cycle course | 2026-10-05 |

Admission exams are used to calibrate difficulty, never copied: every item is original.
