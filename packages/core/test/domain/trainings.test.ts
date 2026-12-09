import { describe, expect, it } from "vitest";
import {
  MAX_TRAINEES,
  MAX_TRAININGS,
  dueTrainings,
  readTrainingAnswer,
  readTrainings,
  trainingOf,
  type Training,
} from "../../src/domain/trainings.ts";
import { HARPER, skillsFor } from "../../src/domain/skills.ts";

const training = (overrides: Partial<Training> = {}): Training => ({
  id: "t1",
  facilityId: "f1",
  room: "Training Area",
  trainer: "skills",
  turn: 3,
  ...overrides,
});

describe("readTrainings", () => {
  it("keeps well-formed choices keyed by their own id, cleaned", () => {
    // Arrange
    const raw = {
      t1: training(),
      t2: training({ id: "t2", trainer: "weapon", room: "Yard {x}" }),
      t3: training({ id: "nope" }),
      t4: training({ id: "t4", trainer: "magic" as never }),
      t5: training({ id: "t5", turn: -1 }),
    };

    // Act
    const read = readTrainings(raw);

    // Assert
    expect(Object.keys(read)).toEqual(["t1", "t2"]);
    expect(read.t2?.room).toBe("Yard x");
  });

  it("reads at most the cap", () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_TRAININGS + 3 }, (_, i) => [
        `t${String(i)}`,
        training({ id: `t${String(i)}` }),
      ]),
    );
    expect(Object.keys(readTrainings(many))).toHaveLength(MAX_TRAININGS);
    expect(readTrainings(null)).toEqual({});
  });
});

describe("trainingOf and dueTrainings", () => {
  it("finds own keys only, and the choices of an earlier turn", () => {
    const read = readTrainings({
      t1: training({ turn: 2 }),
      t2: training({ id: "t2", turn: 3 }),
    });
    expect(trainingOf(read, "t1")?.id).toBe("t1");
    expect(trainingOf(read, "constructor")).toBeUndefined();
    expect(dueTrainings(read, 3).map((t) => t.id)).toEqual(["t1"]);
  });
});

describe("readTrainingAnswer", () => {
  const base = {
    characterUuid: "Actor.hero",
    choiceId: "t1",
    trainees: [
      { uuid: "Actor.hero", skill: "ste" },
      { uuid: "Actor.friend", weapon: "longsword" },
      { uuid: "Actor.third" },
    ],
  };

  it("reads trainees with their skill or weapon", () => {
    expect(readTrainingAnswer(base)).toEqual(base);
  });

  it("drops a repeated trainee and refuses broken parts", () => {
    expect(
      readTrainingAnswer({
        ...base,
        trainees: [{ uuid: "Actor.a" }, { uuid: "Actor.a" }],
      })?.trainees,
    ).toEqual([{ uuid: "Actor.a" }]);
    expect(readTrainingAnswer({ ...base, choiceId: "bad id" })).toBeUndefined();
    expect(readTrainingAnswer({ ...base, trainees: [] })).toBeUndefined();
    expect(
      readTrainingAnswer({ ...base, trainees: [{ uuid: "Item.x" }] }),
    ).toBeUndefined();
    expect(
      readTrainingAnswer({
        ...base,
        trainees: [{ uuid: "Actor.a", skill: "arc" }],
      }),
    ).toBeUndefined();
    expect(
      readTrainingAnswer({
        ...base,
        trainees: [{ uuid: "Actor.a", weapon: "Long Sword!" }],
      }),
    ).toBeUndefined();
    const crowd = Array.from({ length: MAX_TRAINEES + 1 }, (_, i) => ({
      uuid: `Actor.a${String(i)}`,
    }));
    expect(readTrainingAnswer({ ...base, trainees: crowd })).toBeUndefined();
  });
});

describe("a Harper's training", () => {
  it("reads a choice left by the Harper Hideout's Harper", () => {
    const read = readTrainings({ t1: training({ trainer: HARPER }) });

    expect(read.t1?.trainer).toBe("harper");
  });

  it("reads the Harper's skills in an answer", () => {
    const answer = readTrainingAnswer({
      characterUuid: "Actor.hero",
      choiceId: "t1",
      trainees: [
        { uuid: "Actor.a", skill: "dec" },
        { uuid: "Actor.b", skill: "inv" },
      ],
    });

    expect(answer?.trainees).toEqual([
      { uuid: "Actor.a", skill: "dec" },
      { uuid: "Actor.b", skill: "inv" },
    ]);
  });
});

describe("skillsFor", () => {
  it("gives each trainer its own skills, and none to the others", () => {
    expect(skillsFor("skills")).toEqual(["acr", "ath", "prf", "slt", "ste"]);
    expect(skillsFor(HARPER)).toEqual(["dec", "inv", "prf"]);
    expect(skillsFor("battle")).toEqual([]);
    expect(skillsFor("weapon")).toEqual([]);
  });
});
