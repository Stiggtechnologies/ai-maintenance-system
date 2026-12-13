import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  PUBLIC_ASSESSMENT_IP_DAILY_LIMIT,
  PUBLIC_DECISION_CASE_DAILY_LIMIT,
  PUBLIC_DECISION_CASE_IP_DAILY_LIMIT,
  parsePublicDecisionCaseContext,
} from "../_shared/decision-case-chat.ts";
import { buildReliabilityEngineerRequest } from "../_shared/reliability-engineer-request.ts";
import { retrieveReliabilityContext } from "../_shared/reliability-context.ts";
import {
  RELIABILITY_PROMPT_VERSION,
  appendApprovedReliabilityContext,
  buildReliabilityEngineerPrompt,
  sanitizeReliabilityCitations,
} from "../_shared/reliability-engineer-core.ts";
import { buildSpecialistBrief, selectReliabilitySpecialists } from "../_shared/reliability-specialists.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") ?? "";
const MODEL = Deno.env.get("PUBLIC_RELIABILITY_MODEL") ?? "gpt-5.6-terra";
const RATE_LIMIT_SECRET =
  Deno.env.get("PUBLIC_RELIABILITY_RATE_LIMIT_SECRET") ?? "";
const ALLOWED_ORIGINS = (
  Deno.env.get("ALLOWED_ORIGINS") ??
  "https://app.syncai.ca,http://localhost:5173"
)
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

const scenarios = {
  "open-question": {
    asset: "User-described asset or system",
    facts: [] as string[],
  },
  "pump-seal": {
    asset: "P-101 process pump",
    question: "Why does P-101 keep leaking after seal replacement?",
    facts: [
      "P-101 has six coded events in the approved reference-case history: five seal leaks and one bearing-temperature event.",
      "The five seal events total 89 downtime hours and CAD 21,300 captured maintenance cost.",
      "Seal leakage recurred after replacement and around restart/change in operating conditions.",
      "Deterministic portfolio inputs: 8,760 operating hours, 8 failures, 38 repair hours, 168-hour mission.",
    ],
  },
  "conveyor-mistracking": {
    asset: "CV-204 conveyor",
    question: "What is driving CV-204 belt mistracking?",
    facts: [
      "CV-204 has five coded events: four belt-mistracking events and one carryback-buildup event.",
      "Those events total 45 downtime hours and CAD 5,500 captured maintenance cost.",
      "Spillage, wet feed, carryback and only temporary recovery after idler adjustment are recorded.",
      "Deterministic portfolio inputs: 6,200 operating hours, 7 failures, 22 repair hours, 120-hour mission.",
    ],
  },
  "compressor-vibration": {
    asset: "C-330 compressor",
    question:
      "What evidence should be collected before a permanent mechanical change?",
    facts: [
      "C-330 has five coded events: four high-vibration events and one coupling-wear event.",
      "Those events total 114 downtime hours and CAD 33,400 captured maintenance cost.",
      "A process-rate change, drive-end vibration, coupling wear and repeat excursions are recorded.",
      "Deterministic portfolio inputs: 7,100 operating hours, 7 failures, 51 repair hours, 168-hour mission.",
    ],
  },
} as const;

type ScenarioId = keyof typeof scenarios;
type PublicMode = "assessment" | "decision_case_chat";

interface PublicRequest {
  mode?: PublicMode;
  scenarioId?: string;
  question?: string;
  browserId?: string;
  caseContext?: unknown;
}

function headers(origin: string | null): Record<string, string> {
  const allowed =
    origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
  };
}

function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: headers(origin),
  });
}

async function hmac(value: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(RATE_LIMIT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(value),
  );
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function extractText(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = Array.isArray((item as { content?: unknown[] }).content)
      ? (item as { content: unknown[] }).content
      : [];
    for (const part of content) {
      if (
        part &&
        typeof part === "object" &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        return (part as { text: string }).text;
      }
    }
  }
  return "";
}

async function runDecisionCaseChat(
  body: PublicRequest,
  question: string,
  resetsAt: string,
  origin: string | null,
): Promise<Response> {
  const caseContext = parsePublicDecisionCaseContext(body.caseContext);
  if (!caseContext) return json({ error: "invalid_case_context" }, 400, origin);
  const specialists = selectReliabilitySpecialists(
    `${question} ${caseContext.questionScope === "active_case" ? caseContext.objective : ""}`,
  );
  const request = buildReliabilityEngineerRequest(caseContext, question);
  let processorResponse: Response;
  try {
    processorResponse = await fetch(
      `${SUPABASE_URL}/functions/v1/ai-agent-processor`,
      {
        method: "POST",
        signal: AbortSignal.timeout(82_000),
        headers: {
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          apikey: SERVICE_ROLE_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...request,
          publicOnly: true,
        }),
      },
    );
  } catch (error) {
    console.error("public Reliability Engineer invocation failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return json({ error: "decision_case_agent_unavailable" }, 502, origin);
  }

  const result = (await processorResponse.json().catch(() => null)) as null | {
    success?: boolean;
    response?: string;
    citations?: Array<{
      title?: string;
      pageRange?: string;
      documentClass?: string;
      label?: string;
    }>;
    knowledgeBaseUsed?: boolean;
    provider?: string;
    modelUsed?: string;
    agentType?: string;
  };
  if (
    !processorResponse.ok ||
    !result?.success ||
    typeof result.response !== "string" ||
    !result.response.trim()
  ) {
    console.error("public Reliability Engineer returned no usable answer", {
      status: processorResponse.status,
    });
    return json({ error: "decision_case_agent_unavailable" }, 502, origin);
  }

  return json(
    {
      success: true,
      response: result.response.trim(),
      citations: (result.citations ?? []).map((citation) => ({
        title: citation.title ?? "Approved reliability reference",
        pageRange: citation.pageRange ?? "",
        documentClass: citation.documentClass ?? "approved_reference",
        label: citation.label ?? "",
      })),
      knowledgeBaseUsed: result.knowledgeBaseUsed === true,
      provider: result.provider ?? "ai-agent-processor",
      modelUsed: result.modelUsed,
      agentType: result.agentType ?? "ReliabilityAgent",
      specialists: specialists.map((specialist) => specialist.id),
      resetsAt,
    },
    200,
    origin,
  );
}

const schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "executiveSummary",
    "observedPattern",
    "ramInterpretation",
    "riskExposure",
    "financialImpact",
    "confidence",
    "hypotheses",
    "actions",
    "evidenceGaps",
    "bottomLine",
    "citations",
  ],
  properties: {
    executiveSummary: { type: "string" },
    observedPattern: { type: "string" },
    ramInterpretation: { type: "string" },
    riskExposure: { type: "string" },
    financialImpact: { type: "string" },
    confidence: { enum: ["low", "medium", "high"] },
    hypotheses: {
      type: "array",
      minItems: 2,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["hypothesis", "evidenceFor", "verification", "confidence"],
        properties: {
          hypothesis: { type: "string" },
          evidenceFor: { type: "string" },
          verification: { type: "string" },
          confidence: { enum: ["low", "medium", "high"] },
        },
      },
    },
    actions: {
      type: "array",
      minItems: 3,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "action",
          "owner",
          "timeWindow",
          "verification",
          "approvalRequired",
        ],
        properties: {
          action: { type: "string" },
          owner: { type: "string" },
          timeWindow: { type: "string" },
          verification: { type: "string" },
          approvalRequired: { type: "boolean" },
        },
      },
    },
    evidenceGaps: {
      type: "array",
      minItems: 2,
      maxItems: 6,
      items: { type: "string" },
    },
    bottomLine: { type: "string" },
    citations: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "pageRange"],
        properties: {
          title: { type: "string" },
          pageRange: { type: "string" },
        },
      },
    },
  },
};

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: headers(origin) });
  if (req.method !== "POST")
    return json({ error: "method_not_allowed" }, 405, origin);
  if (origin && !ALLOWED_ORIGINS.includes(origin))
    return json({ error: "origin_not_allowed" }, 403, origin);
  if (
    !SUPABASE_URL ||
    !SERVICE_ROLE_KEY ||
    !OPENAI_API_KEY ||
    !RATE_LIMIT_SECRET
  ) {
    return json({ error: "service_not_configured" }, 503, origin);
  }

  let body: PublicRequest;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400, origin);
  }
  const mode: PublicMode =
    body.mode === "decision_case_chat" ? "decision_case_chat" : "assessment";
  if (
    typeof body.question !== "string" ||
    typeof body.browserId !== "string" ||
    (mode === "assessment" &&
      (!body.scenarioId || !(body.scenarioId in scenarios)))
  ) {
    return json({ error: "invalid_request" }, 400, origin);
  }
  const question = body.question.trim().slice(0, 2400);
  if (!question || body.browserId.length < 8 || body.browserId.length > 100)
    return json({ error: "invalid_request" }, 400, origin);

  // The client address must come from a header the PLATFORM writes, never
  // one the caller can seed. Cloudflare (which fronts the Supabase edge)
  // OVERWRITES cf-connecting-ip with the true peer address, so it is trusted
  // first. x-forwarded-for is different: proxies APPEND the connecting peer
  // to whatever chain the CLIENT sent, so entry [0] is attacker-controlled —
  // `curl -H "X-Forwarded-For: <random>"` would mint a fresh per-IP
  // allowance on every request, reproducing the exact unbounded-spend hole
  // the per-IP key exists to close. When XFF is the only signal we therefore
  // take the LAST hop (the one the trusted edge appended), never the first.
  const forwardedChain = req.headers.get("x-forwarded-for");
  const clientAddress =
    req.headers.get("cf-connecting-ip")?.trim() ||
    forwardedChain?.split(",").pop()?.trim() ||
    "unknown";
  // Two allowances, and BOTH must pass.
  //
  // 1. Per-IP, derived SERVER-SIDE from the client address + mode + UTC day
  //    (the day is the window key in the rate-limit table). The browserId is
  //    deliberately EXCLUDED here: it is client-supplied, so rotating it used
  //    to mint a fresh daily allowance and made unauthenticated frontier
  //    -model spend unlimited. The IP cap is what actually bounds spend.
  // 2. Per-browser, which still mixes in browserId + user-agent so separate
  //    people behind one IP get their own small allowance for UX — included,
  //    but never sufficient alone.
  //
  // Both consumes FAIL CLOSED on infrastructure error (503): this is the
  // unauthenticated rail to a frontier model.
  const ipKey = await hmac(`ip|${mode}|${clientAddress}`);
  const fingerprintInput = `${clientAddress}|${req.headers.get("user-agent") ?? ""}|${body.browserId}`;
  const fingerprint = await hmac(
    mode === "assessment" ? fingerprintInput : `${mode}|${fingerprintInput}`,
  );
  const now = new Date();
  const windowStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const resetsAt = new Date(windowStart.getTime() + 86_400_000).toISOString();
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const limitReachedBody = {
    error:
      mode === "decision_case_chat"
        ? "public_decision_case_limit_reached"
        : "public_reliability_limit_reached",
    resetsAt,
  };
  // Browser allowance FIRST, IP allowance second — deliberate order:
  //   * A visitor repeating past their per-browser allowance is refused
  //     WITHOUT charging the shared per-IP counter, so one over-eager
  //     browser can never walk a NATed office's IP allowance to its cap
  //     and lock out everyone behind that IP (self-DoS).
  //   * The reverse leak — an exhausted IP burning a fresh browser's
  //     allowance on a refused request — costs nothing: both windows reset
  //     at the same UTC midnight, and while the IP is exhausted no request
  //     from behind it can be served anyway, so the burned per-browser
  //     allowance was unusable for the rest of the window regardless.
  // The per-IP counter is still what bounds SPEND: rotating browserIds
  // passes the browser check each time but drains the one IP allowance.
  const { data: allowed, error: allowanceError } = await admin.rpc(
    "consume_public_reliability_allowance",
    {
      p_fingerprint_hash: fingerprint,
      p_window_start: windowStart.toISOString(),
      p_limit:
        mode === "decision_case_chat" ? PUBLIC_DECISION_CASE_DAILY_LIMIT : 1,
    },
  );
  if (allowanceError)
    return json({ error: "rate_limit_unavailable" }, 503, origin);
  if (!allowed) {
    return json(limitReachedBody, 429, origin);
  }

  const { data: ipAllowed, error: ipError } = await admin.rpc(
    "consume_public_reliability_ip_allowance",
    {
      p_fingerprint_hash: ipKey,
      p_window_start: windowStart.toISOString(),
      p_limit:
        mode === "decision_case_chat"
          ? PUBLIC_DECISION_CASE_IP_DAILY_LIMIT
          : PUBLIC_ASSESSMENT_IP_DAILY_LIMIT,
    },
  );
  if (ipError) return json({ error: "rate_limit_unavailable" }, 503, origin);
  if (!ipAllowed) return json(limitReachedBody, 429, origin);

  if (mode === "decision_case_chat") {
    return runDecisionCaseChat(body, question, resetsAt, origin);
  }

  const scenario = scenarios[body.scenarioId as ScenarioId];
  const assessmentSubject = `${scenario.asset} ${question}`;
  const specialists = selectReliabilitySpecialists(assessmentSubject);
  const knowledge = await retrieveReliabilityContext(
    admin,
    assessmentSubject,
    { publicOnly: true, limitPerClaim: 3 },
  );
  const instructions = appendApprovedReliabilityContext(
    `${buildReliabilityEngineerPrompt({
      industry: "asset-intensive reliability engineering",
      accessMode: "public",
      structuredOutput: true,
    })}\nSelected Reliability Engineer lenses:\n${buildSpecialistBrief(specialists)}\nProduce a concise, board-ready but field-usable assessment. Retrieved passages support authorized general claims, not observations about the demonstrated asset. Return the required JSON only.`,
    knowledge.promptContext,
  );
  const input = [
    `Assessment context: ${scenario.asset}`,
    `User question and unverified context: ${question}`,
    ...(scenario.facts.length > 0
      ? [
          "Trusted reference-case facts:",
          ...scenario.facts.map((fact) => `- ${fact}`),
        ]
      : ["Trusted reference-case facts: none supplied."]),
    "No tenant documents, site operating envelope, teardown evidence, condition-monitoring data, production value, consequence model, or OEM limits are available in free access.",
    knowledge.promptContext
      ? `Approved public reliability reference passages:\n${knowledge.promptContext}`
      : "Approved public reliability reference passages: none matched.",
  ].join("\n");

  try {
    const provider = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: AbortSignal.timeout(60_000),
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        store: false,
        max_output_tokens: 2600,
        instructions,
        input,
        text: {
          format: {
            type: "json_schema",
            name: "reliability_analysis",
            strict: true,
            schema,
          },
        },
      }),
    });
    if (!provider.ok) {
      console.error("public-reliability-agent provider failure", {
        status: provider.status,
      });
      return json({ error: "provider_unavailable" }, 502, origin);
    }
    const payload = (await provider.json()) as Record<string, unknown>;
    const text = extractText(payload);
    const analysis = JSON.parse(text) as Record<string, unknown>;
    analysis.citations = sanitizeReliabilityCitations(
      analysis.citations,
      knowledge.citations,
    );
    // Cost telemetry (private.llm_usage) — FAIL-SOFT: a telemetry failure
    // must never fail or delay the visitor's answer. organization_id is null
    // on this anonymous rail; the per-IP allowance above is what bounds it.
    try {
      const rawUsage =
        payload.usage && typeof payload.usage === "object"
          ? (payload.usage as Record<string, number>)
          : {};
      const { error: usageError } = await admin.rpc("record_llm_usage", {
        p_organization_id: null,
        p_fn: "public-reliability-agent",
        p_model: typeof payload.model === "string" ? payload.model : MODEL,
        p_prompt_tokens: rawUsage.input_tokens ?? 0,
        p_completion_tokens: rawUsage.output_tokens ?? 0,
      });
      if (usageError)
        console.error("public-reliability-agent usage insert failed", {
          message: usageError.message,
        });
    } catch (usageException) {
      console.error("public-reliability-agent usage insert failed", {
        name:
          usageException instanceof Error ? usageException.name : "unknown",
      });
    }
    return json(
      {
        success: true,
        analysis,
        modelUsed: MODEL,
        promptVersion: RELIABILITY_PROMPT_VERSION,
        knowledgeBaseUsed: knowledge.knowledgeBaseUsed,
        retrievedSources: knowledge.citations.map((citation) => ({
          title: citation.title,
          pageRange: citation.pageRange,
          documentClass: citation.documentClass,
          label: citation.label,
        })),
        resetsAt,
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("public-reliability-agent failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return json({ error: "expert_review_unavailable" }, 502, origin);
  }
});
