import { describe, expect, it } from "vitest";
import {
  getStepId,
  getStepTitle,
  getStepTopics,
  getTopicKey,
  getTopicName,
  getTopicPoints,
} from "../components/roadmap/roadmapUtils";

describe("roadmap DTO helpers", () => {
  it("normalizes tuple-based roadmap data", () => {
    const step = [7, "Classes and Objects", [["Fields and methods", ["Fields", "methods"]]]];
    const topic = step[2][0];

    expect(getStepId(step)).toBe(7);
    expect(getStepTitle(step)).toBe("Classes and Objects");
    expect(getStepTopics(step)).toEqual([topic]);
    expect(getTopicName(topic)).toBe("Fields and methods");
    expect(getTopicPoints(topic)).toEqual(["Fields", "methods"]);
    expect(getTopicKey(step, topic, 0)).toBe("7-0");
  });

  it("normalizes DTO objects and uses an explicit topic ID when available", () => {
    const step = {
      id: 8,
      title: "Encapsulation",
      topics: [{ id: 42, name: "Access modifiers", points: ["private", "public"] }],
    };
    const topic = step.topics[0];

    expect(getStepId(step)).toBe(8);
    expect(getStepTitle(step)).toBe("Encapsulation");
    expect(getStepTopics(step)).toEqual([topic]);
    expect(getTopicName(topic)).toBe("Access modifiers");
    expect(getTopicPoints(topic)).toEqual(["private", "public"]);
    expect(getTopicKey(step, topic, 0)).toBe("42");
    expect(getTopicKey(step, { name: "No ID" }, 1)).toBe("8-1");
    expect(getStepTopics({ id: 9 })).toEqual([]);
    expect(getTopicPoints({ name: "No points" })).toEqual([]);
  });
});
