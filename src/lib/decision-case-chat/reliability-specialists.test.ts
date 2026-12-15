import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildSpecialistBrief,
  selectReliabilitySpecialists,
  specialistClaimTypes,
} from "../../../supabase/functions/_shared/reliability-specialists";

describe("reliability specialist orchestration", () => {
  it("combines method specialists for a safety-critical PM interval question", () => {
    const specialists = selectReliabilitySpecialists(
      "Can we extend a safety-critical proof-test inspection interval without a validated P-F interval?",
    );
    const ids = specialists.map((specialist) => specialist.id);

    expect(ids).toContain("fmea-rcm-pm");
    expect(ids).toContain("authority-risk");
    expect(specialistClaimTypes(specialists)).toContain("maintenance_task");
    expect(buildSpecialistBrief(specialists)).toContain(
      "Reject calendar changes based only on zero recorded failures",
    );
  });

  it("combines quantitative, condition, RCA, and authority lenses for a trip question", () => {
    const specialists = selectReliabilitySpecialists(
      "Seven low-pressure trips followed startup. Historian calibration conflicts. Should we lower the protective trip setpoint?",
    );
    const ids = specialists.map((specialist) => specialist.id);

    expect(ids).toEqual(
      expect.arrayContaining([
        "rca-fracas",
        "condition-monitoring",
        "authority-risk",
      ]),
    );
    expect(specialistClaimTypes(specialists)).toContain("nameplate_spec");
  });

  it.each(["asset onboarding", "pump commissioning"])(
    "selects the onboarding specialist for a customer's %s question",
    (subject) => {
      const ids = selectReliabilitySpecialists("What evidence do we need for " + subject + "?")
        .map(specialist => specialist.id);
      expect(ids).toContain("asset-onboarding");
    },
  );

  it.each(["proof-test", "proof testing", "proof tests"])(
    "routes standalone %s questions to maintenance strategy",
    subject => {
      const ids = selectReliabilitySpecialists("What evidence supports this " + subject + "?")
        .map(specialist => specialist.id);
      expect(ids).toContain("fmea-rcm-pm");
    },
  );

  it("uses a senior generalist for an unclassified reliability question", () => {
    const specialists = selectReliabilitySpecialists(
      "What should I consider before making this decision?",
    );

    expect(specialists.map((specialist) => specialist.id)).toEqual([
      "general-reliability",
    ]);
  });

  it("selects inventory and value specialists for a critical-spares decision", () => {
    const specialists = selectReliabilitySpecialists(
      "Should min/max increase for a repairable critical spare with intermittent demand, long supplier lead time, and stockout exposure?",
    );
    const ids = specialists.map((specialist) => specialist.id);

    expect(ids).toContain("mro-inventory");
    expect(ids).toContain("lifecycle-value");
    expect(buildSpecialistBrief(specialists)).toContain(
      "Treat intermittent demand and insurance spares differently from consumables",
    );
  });

  it("selects planning and scheduling for a readiness and lookahead request", () => {
    const specialists = selectReliabilitySpecialists(
      "Build a 6-week lookahead from the backlog, check Ready to Schedule status, and level-load craft capacity.",
    );

    expect(specialists.map((specialist) => specialist.id)).toContain(
      "planning-scheduling",
    );
    expect(buildSpecialistBrief(specialists)).toContain(
      "Validate job scope, task sequence, labor and craft hours",
    );
  });
});

it("routes oil analysis to condition monitoring without requiring another sensor keyword", () => {
  const selected = selectReliabilitySpecialists("How should I interpret this oil analysis?");
  expect(selected.map(specialist => specialist.id)).toContain("condition-monitoring");
});

describe("multi-discipline maintenance requests", () => {
  const ids = (question: string) =>
    selectReliabilitySpecialists(question).map((s) => s.id);

  it("retains authority when a request matches more than four specialties", () => {
    const selected = ids(
      "During commissioning, review a repeat failure, MTBF, oil analysis and maintenance strategy. Who has approval authority?",
    );
    expect(selected).toHaveLength(4);
    expect(selected).toContain("authority-risk");
    expect(selected).toContain("asset-onboarding");
  });

  it("reserves commissioning logistics for an explicit readiness request", () => {
    const selected = ids(
      "Prepare a commissioning plan with maintenance strategy, reliability growth, critical spares, tooling and the OEM limits.",
    );
    expect(selected).toHaveLength(4);
    expect(selected).toEqual(expect.arrayContaining([
      "asset-onboarding", "planning-scheduling", "mro-inventory", "authority-risk",
    ]));
  });

  it("distinguishes repairable equipment from a repairable spares pool", () => {
    expect(ids("Calculate MTBF for a repairable fleet.")).not.toContain("mro-inventory");
    expect(ids("How large should the repairable pool be?")).toContain("mro-inventory");
  });

  it.each([
    ["An OEM manual conflicts with our lubrication procedure.", ["condition-monitoring", "authority-risk"]],
    ["What is the permissible pressure for this serial number?", ["authority-risk"]],
    ["Review the backlog for high criticality jobs.", ["planning-scheduling", "authority-risk"]],
    ["Can we safely extend the inspection interval?", ["fmea-rcm-pm", "authority-risk"]],
    ["Check the OEM suffix before merging the spare parts.", ["mro-inventory", "authority-risk"]],
    ["The scheduler reports a high-consequence defect.", ["rca-fracas", "planning-scheduling", "authority-risk"]],
    ["Investigate an interlock shutdown.", ["rca-fracas", "authority-risk"]],
    ["Compare remaining life before overhaul.", ["ram", "lifecycle-value"]],
    ["What is the mean time between failures?", ["ram"]],
  ] as const)("recognizes %s", (question, expected) => {
    expect(ids(question)).toEqual(expect.arrayContaining([...expected]));
  });
});

// Selection coverage only. This cannot assess the generated answer or
// substitute for an independent model comparison and human review.
it("includes every requested discipline across the qualification scenarios", () => {
  const suite = JSON.parse(
    readFileSync("benchmarks/reliability-engineer/re-2026.08/cases.json", "utf8"),
  ) as {
    cases: { id: string; question: string; expectedSpecialists: string[] }[];
  };
  for (const item of suite.cases) {
    const actual = selectReliabilitySpecialists(item.question).map((s) => s.id);
    expect(actual, item.id).toEqual(expect.arrayContaining(item.expectedSpecialists));
    expect(actual.length, item.id).toBeLessThanOrEqual(4);
  }
});
