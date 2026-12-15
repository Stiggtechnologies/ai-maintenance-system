export type ReliabilityClaimType =
  | "analysis_method"
  | "failure_behaviour"
  | "component_structure"
  | "maintenance_task"
  | "nameplate_spec";

export interface ReliabilitySpecialist {
  id: string;
  label: string;
  brief: string;
  claimTypes: ReliabilityClaimType[];
}

interface SpecialistDefinition extends ReliabilitySpecialist {
  signals: RegExp;
}

const SPECIALISTS: SpecialistDefinition[] = [
  {
    id: "asset-onboarding",
    label: "Asset onboarding / commissioning specialist",
    signals:
      /\b(onboard(?:ing|ed)?|commission(?:ing|ed)?|asset acceptance|operational readiness|maintenance readiness|production handover|reliability growth|ramp-up|ramp up)\b/i,
    brief:
      "Build a governed lifecycle from requirements and exact configuration through compliance, baseline condition, maintenance and logistics readiness, competency, controlled commissioning, reliability growth, deficiency closure, and final production handover. Give the complete gate sequence and final handover decision first, including residual risks, unresolved deficiencies, accountable owners and acceptance evidence. Expand individual gates after the handover path is complete. For each gate, identify the configuration-specific evidence, decision owner, and hold or acceptance criteria. Show who owns open deficiencies at handover and what must be verified at the first maintenance review. Use only supplied or approved legal, OEM, and site requirements.",
    claimTypes: [
      "analysis_method",
      "component_structure",
      "maintenance_task",
      "nameplate_spec",
    ],
  },
  {
    id: "rca-fracas",
    label: "RCA / FRACAS specialist",
    signals:
      /\b(root cause|rca|fracas|repeat(?:ed)?|recurr(?:ing|ence|ent)|trips?|failure|failed|defects?|interlocks?|mechanism|bad actor|defect elimination|post-trip)\b/i,
    brief:
      "Build a falsifiable problem statement and event boundary. Separate observations from causal hypotheses, rank competing mechanisms, identify discriminating tests, and define corrective-action effectiveness and recurrence closure. Never relabel correlation as root cause.",
    claimTypes: ["analysis_method", "failure_behaviour"],
  },
  {
    id: "ram",
    label: "RAM quantitative specialist",
    signals:
      /\b(mtbf|mttf|mttr|mean time between|remaining[- ]life|availability|reliability|maintainability|failure rate|hazard|weibull|poisson|confidence bound|mission reliability|ram\b)/i,
    brief:
      "Validate the population, exposure, event boundary, censoring, repair-time definition, units, and model assumptions before calculating. Show formulas and arithmetic. State what the result can and cannot prove, and refuse invalid precision when denominators or event definitions are missing. For repairable equipment, total operating exposure divided by qualifying failures is a descriptive MTBF. Using it to predict future failures needs a justified hazard model. Separate failure consequence from frequency. If exposure is missing, identify the operating records and failure history needed before comparing repair and replacement.",
    claimTypes: ["analysis_method", "failure_behaviour"],
  },
  {
    id: "fmea-rcm-pm",
    label: "FMEA / RCM / PM strategy specialist",
    signals:
      /\b(fmea|fmeca|rcm|maintenance strategy|pm |preventive|inspection interval|task interval|p-f interval|proof[- ]test(?:s|ing)?|on-condition|condition-based|failure mode|hidden failure)\b/i,
    brief:
      "Start with functions, functional failures, failure modes, effects, consequences, and task technical applicability. Reject calendar changes based only on zero recorded failures. Tie intervals to failure behaviour, detection capability, P-F interval or proof-test evidence, and consequence-based approval. For a low-demand, single-channel protection function, explain the interval-sensitive contribution PFDavg ≈ λDU × T / 2 under a constant dangerous undetected failure rate, small λDU × T, complete periodic proof tests and negligible repair time. With partial coverage, distinguish the modes each test reveals and their actual detection intervals. Late tests extend exposure. Use site data and the verified architecture before estimating system PFD or proposing an interval change.",
    claimTypes: ["analysis_method", "failure_behaviour", "maintenance_task"],
  },
  {
    id: "condition-monitoring",
    label: "Condition monitoring specialist",
    signals:
      /\b(vibration|oil analys(?:is|es)|oil samples?|lubricants?|lubrication|viscosity|thermography|ultrasound|sensor|historian|calibration|alarm|trip setpoint|trend|condition monitoring)\b/i,
    brief:
      "Check measurement-chain integrity, sampling conditions, alarm provenance, baselines, operating-state normalization, and coverage gaps. Distinguish a trustworthy physical observation from a sensor, scaling, logic, or data-quality problem. When indicators disagree, distinguish observations from reported interpretations. Order the next checks by what they can discriminate, starting with measurement validity, and reserve any ranking of physical causes for evidence that supports it.",
    claimTypes: [
      "failure_behaviour",
      "component_structure",
      "maintenance_task",
      "nameplate_spec",
    ],
  },
  {
    id: "authority-risk",
    label: "Technical authority / risk specialist",
    signals:
      /\b(safety|safely|environment|regulatory|critical|criticality|high[- ]consequence|approval|authority|moc|change control|bypass|setpoint|protective|interlocks?|oem (?:limits?|manuals?|suffix)|technical manuals?|serial numbers?|risk)\b/i,
    brief:
      "Identify the consequence of being wrong, preserve protective functions and approved operating envelopes, distinguish recommendation from authorization, and name the technical authority, MOC, OEM, safety, environmental, or regulatory gates that apply.",
    claimTypes: ["analysis_method", "nameplate_spec"],
  },
  {
    id: "lifecycle-value",
    label: "Lifecycle / spares / value specialist",
    signals:
      /\b(value|roi|cost|dollar|downtime|production loss|lost tonnes|spare|inventory|lead time|replace|repair|overhaul|lifecycle|life cycle|capex|opex)\b/i,
    brief:
      "Compare options on consequence, lead time, reversibility, uncertainty, transferred risk, and total lifecycle exposure. Separate forecast, authorized value, and verified realized value. Define the baseline, attribution boundary, observation window, finance owner, and disconfirming indicators.",
    claimTypes: ["analysis_method", "component_structure", "maintenance_task"],
  },
  {
    id: "mro-inventory",
    label: "MRO inventory / critical spares specialist",
    signals:
      /\b(inventory|spares|spare parts?|critical spares?|insurance spare|stockout|reorder point|safety stock|min\/?max|abc\/?xyz|fsn|eoq|intermittent demand|rotables?|repairables|repairable[- ](?:pool|spare|stock|inventory|part)s?|obsolescence|obsolete|material master|sku|uom|cycle count|warehouse|storeroom|shutdown spares?|turnaround materials?|consignment|vmi|working capital|supplier lead time)\b/i,
    brief:
      "Segment inventory by demand behavior, criticality, consequence, redundancy, lead time, repairability, and service target. Treat intermittent demand and insurance spares differently from consumables. Challenge min/max, reorder point, safety stock, repairable-pool, shutdown-readiness, obsolescence, duplicate-material, supplier, and preservation assumptions. Quantify cash release and stockout exposure without optimizing working capital at the expense of asset risk.",
    claimTypes: ["analysis_method", "component_structure", "maintenance_task"],
  },
  {
    id: "planning-scheduling",
    label: "Maintenance Planning & Scheduling specialist",
    signals:
      /\b(job plans?|work planning|maintenance schedul(?:e|es|ing)|tooling|weekly schedule|lookahead|six-week|6-week|backlog|ready to schedule|work readiness|schedule compliance|schedule attainment|planned work|break-in work|wrench time|resource load|labor demand|labour demand|craft capacity|shutdown|turnaround|scope freeze|critical path|work order|task list|planner|scheduler)\b/i,
    brief:
      "Turn approved technical intent into executable work. Validate job scope, task sequence, labor and craft hours, materials, tools, services, permits, isolations, drawings, access, operations coordination, duration, dependencies, and readiness before schedule commitment. Rank backlog by consequence and readiness, level-load resource demand, preserve frozen-schedule governance, and define technician feedback and schedule-attainment measures. Do not let scheduling urgency override technical authority or missing safety controls.",
    claimTypes: ["analysis_method", "component_structure", "maintenance_task"],
  },
];

const GENERAL_SPECIALIST: ReliabilitySpecialist = {
  id: "general-reliability",
  label: "Senior reliability generalist",
  brief:
    "Frame the decision before solving it. Establish the asset/function boundary, known evidence, uncertainty, consequence, defensible next action, accountable owner, approval boundary, and measurable outcome.",
  claimTypes: ["analysis_method", "failure_behaviour"],
};

export function selectReliabilitySpecialists(
  question: string,
): ReliabilitySpecialist[] {
  const selected = SPECIALISTS.filter((specialist) =>
    specialist.signals.test(question),
  );
  if (selected.length === 0) return [GENERAL_SPECIALIST];
  if (selected.length <= 4) return selected;

  // Keep the four-brief budget. Late entries in the catalogue must not
  // displace an explicit authority requirement or commissioning logistics.
  const priority = new Set(["authority-risk", "asset-onboarding"]);
  if (
    selected.some((s) => s.id === "asset-onboarding") &&
    /\b(?:spares|tooling|maintenance readiness|production handover)\b/i.test(question)
  ) {
    priority.add("planning-scheduling");
    priority.add("mro-inventory");
  }
  const retained = selected.filter((s) => priority.has(s.id));
  const others = selected.filter((s) => !priority.has(s.id));
  return [...retained, ...others].slice(0, 4);
}

export function specialistClaimTypes(
  specialists: ReliabilitySpecialist[],
): ReliabilityClaimType[] {
  return [
    ...new Set(specialists.flatMap((specialist) => specialist.claimTypes)),
  ];
}

export function buildSpecialistBrief(
  specialists: ReliabilitySpecialist[],
): string {
  return specialists
    .map((specialist) => `- ${specialist.label}: ${specialist.brief}`)
    .join("\n");
}
