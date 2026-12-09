import { describe, expect, it } from "vitest";
import { readBenefitAnswer } from "../../src/domain/benefit-answer.ts";

const hero = "Actor.hero";

describe("readBenefitAnswer", () => {
  it("reads a pour, a meditation and its stop", () => {
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "pour",
        facilityId: "f1",
        drink: "spider",
        targetUuid: "Actor.friend",
      }),
    ).toEqual({
      characterUuid: hero,
      action: "pour",
      facilityId: "f1",
      drink: "spider",
      targetUuid: "Actor.friend",
    });
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "meditate",
        facilityId: "f2",
      }),
    ).toEqual({ characterUuid: hero, action: "meditate", facilityId: "f2" });
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "stop",
        facilityId: "f2",
      })?.action,
    ).toBe("stop");
  });

  it("reads a training answer", () => {
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "train",
        choiceId: "t1",
        trainees: [{ uuid: hero, skill: "acr" }],
      }),
    ).toEqual({
      characterUuid: hero,
      action: "train",
      choiceId: "t1",
      trainees: [{ uuid: hero, skill: "acr" }],
    });
  });

  it("refuses what doesn't read", () => {
    expect(readBenefitAnswer(null)).toBeUndefined();
    expect(
      readBenefitAnswer({ characterUuid: hero, action: "fly" }),
    ).toBeUndefined();
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "pour",
        facilityId: "f1",
        drink: "ale",
        targetUuid: hero,
      }),
    ).toBeUndefined();
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "pour",
        facilityId: "f1",
        drink: "spider",
        targetUuid: "Scene.x",
      }),
    ).toBeUndefined();
    expect(
      readBenefitAnswer({
        characterUuid: "Item.x",
        action: "meditate",
        facilityId: "f1",
      }),
    ).toBeUndefined();
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "meditate",
        facilityId: "bad id",
      }),
    ).toBeUndefined();
  });

  it("reads a Museum's study of a treasure and its end", () => {
    // Act / Assert
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "study",
        facilityId: "f3",
        origin: "khyber",
      }),
    ).toEqual({
      characterUuid: hero,
      action: "study",
      facilityId: "f3",
      origin: "khyber",
    });
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "endStudy",
        facilityId: "f3",
      }),
    ).toEqual({ characterUuid: hero, action: "endStudy", facilityId: "f3" });
    expect(
      readBenefitAnswer({
        characterUuid: hero,
        action: "study",
        facilityId: "f3",
        origin: "fernia",
      }),
    ).toBeUndefined();
  });
});
