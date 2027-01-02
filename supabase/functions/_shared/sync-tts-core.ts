/**
 * Meet Sync / Sync speech-output contract.
 *
 * Server-side TTS is a short-utterance adapter for signed-in presence (and
 * any other caller of useSpeechOutput). It is not a plant-execute path, not
 * an orchestrator, and not a license to invent OEM limits.
 *
 * Primary provider: OpenAI Realtime speech (`OPENAI_API_KEY`, already an edge secret).
 * Prefer `gpt-realtime-2.1-mini`, fall back to `gpt-realtime-2.1`. Optional `SYNC_TTS_VOICE`
 * (default `marin`). ElevenLabs (`ELEVENLABS_API_KEY`) is a later overlay and
 * must not block this path.
 *
 * Deno-free so vitest can pin validation without the edge runtime.
 *
 * Spend is metered before the provider call: a per-tenant UTC-day character
 * quota and a per-user rate limit, both capped by SYNC_TTS_QUOTA_CONFIG.
 * The provider is not called unless that usage row is reserved, and the
 * audio is not returned unless the same row is settled.
 */

export const SYNC_TTS_MAX_CHARS = 420;
/**
 * stripForSpeech may append one ellipsis when it cannot cut on a sentence.
 * The quota gate charges the text actually sent, so the ceiling is one
 * character above the strip budget.
 */
export const SYNC_TTS_MAX_UTTERANCE_CHARS = SYNC_TTS_MAX_CHARS + 1;
/**
 * Abuse ceilings for signed-in speech. Not an OEM limit and not a commercial
 * plan allowance. speechOutput may split one turn into two requests, and each
 * request is at most SYNC_TTS_MAX_UTTERANCE_CHARS. Twenty turns is the daily
 * tenant budget. Ten requests a minute is five split turns. Environment
 * overrides may only lower the character and request caps.
 */
export const SYNC_TTS_QUOTA_CONFIG = {
  dailyCharactersPerTenant: 20 * 2 * SYNC_TTS_MAX_UTTERANCE_CHARS,
  userRequestsPerWindow: 10,
  userWindowSeconds: 60,
} as const;
/**
 * 2027-01-02: OpenAI retires its older speech models on Jan 6, 2027 and names
 * gpt-realtime-2.1-mini as the replacement. That model cannot run on /v1/audio/speech, so
 * speech is generated over the Realtime WebSocket and encoded to mp3 here. The response the
 * caller receives is unchanged (audio/mpeg bytes). Optional SYNC_TTS_MODEL /
 * SYNC_TTS_FALLBACK_MODEL edge secrets override the model names without a code change.
 */
export const PREFERRED_TTS_MODEL = "gpt-realtime-2.1-mini";
export const FALLBACK_TTS_MODEL = "gpt-realtime-2.1";
export const OPENAI_SPEECH_URL = "https://api.openai.com/v1/audio/speech";
export const OPENAI_REALTIME_URL = "wss://api.openai.com/v1/realtime";
export const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
/**
 * Last-resort speech path over plain HTTPS. Supabase's edge runtime could not
 * carry the Realtime WebSocket in production, so when both Realtime models fail
 * the text is read by gpt-audio-1.5 chat audio output, which returns mp3 and
 * supports the same voices (marin, cedar). SYNC_TTS_HTTP_FALLBACK_MODEL overrides it.
 */
export const HTTP_FALLBACK_TTS_MODEL = "gpt-audio-1.5";
export const OPENAI_MODELS_URL = "https://api.openai.com/v1/models";
export const REALTIME_PCM_RATE = 24000;
export const MP3_BITRATE_KBPS = 64;
export const REALTIME_TTS_TIMEOUT_MS = 25000;
export const DEFAULT_TTS_VOICE = "marin";
export const DEFAULT_TTS_INSTRUCTIONS =
  "Speak in a warm, confident, engaging Canadian English voice. Sound intelligent, present, and genuinely interested. Use natural conversational pacing, varied emphasis, and brief pauses. Avoid monotone delivery, exaggerated cheerfulness, theatrical performance, and sales-like energy. For risk or safety content, become calm and precise without sounding cold. Never read markdown syntax aloud.";
export const REALTIME_TTS_INSTRUCTIONS =
  "You are a text-to-speech reader. Read the user message aloud exactly as written, word for word, in the same language. Do not answer, explain, translate, add, or omit anything. " +
  DEFAULT_TTS_INSTRUCTIONS;

export const ALLOWED_TTS_VOICES = [
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
  "verse",
  "marin",
  "cedar",
] as const;

export type AllowedTtsVoice = (typeof ALLOWED_TTS_VOICES)[number];

export type SyncTtsValidation =
  { ok: true; text: string } | { ok: false; error: string; status: number };

export type OpenAiSpeechResult =
  | { ok: true; bytes: Uint8Array; contentType: string; model: string }
  | { ok: false; error: string; status: number };

/**
 * Same cap already used by Meet Sync booth replies. Shared so the edge
 * function cannot speak a longer payload than the client already strips.
 */
export function stripForSpeech(
  text: string,
  maxChars = SYNC_TTS_MAX_CHARS,
): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return "";
  if (trimmed.length <= maxChars) return trimmed;
  const cut = trimmed.slice(0, maxChars);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "));
  return lastStop > 80 ? cut.slice(0, lastStop + 1) : `${cut.trim()}…`;
}

export function resolveTtsVoice(
  raw: string | undefined | null,
): AllowedTtsVoice {
  const voice = (raw ?? "").trim().toLowerCase();
  return (ALLOWED_TTS_VOICES as readonly string[]).includes(voice)
    ? (voice as AllowedTtsVoice)
    : DEFAULT_TTS_VOICE;
}

export function validateSyncTtsInput(body: unknown): SyncTtsValidation {
  if (body == null || typeof body !== "object") {
    return { ok: false, error: "invalid_json", status: 400 };
  }
  const text = (body as { text?: unknown }).text;
  if (typeof text !== "string") {
    return { ok: false, error: "text_required", status: 400 };
  }
  const spoken = stripForSpeech(text);
  if (!spoken) {
    return { ok: false, error: "text_required", status: 400 };
  }
  return { ok: true, text: spoken };
}

export function isCloudTtsConfigured(
  apiKey: string | undefined | null,
): boolean {
  return Boolean(apiKey && apiKey.trim());
}

export function shouldRetryWithFallbackModel(
  status: number,
  errorBody: string,
  preferredModel: string,
  fallbackModel: string,
): boolean {
  if (!preferredModel || preferredModel === fallbackModel) return false;
  if (status === 404) return true;
  if (status !== 400 && status !== 422) return false;
  return /model|does not exist|invalid|not found|unknown/i.test(errorBody);
}

export function resolveTtsModels(env: {
  SYNC_TTS_MODEL?: string | null;
  SYNC_TTS_FALLBACK_MODEL?: string | null;
}): { preferredModel: string; fallbackModel: string } {
  const pick = (v: string | null | undefined, d: string) =>
    v && v.trim() ? v.trim() : d;
  return {
    preferredModel: pick(env.SYNC_TTS_MODEL, PREFERRED_TTS_MODEL),
    fallbackModel: pick(env.SYNC_TTS_FALLBACK_MODEL, FALLBACK_TTS_MODEL),
  };
}

/** Minimal socket surface shared by Deno and the browser WebSocket. */
export interface RealtimeSocketLike {
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
}
export type RealtimeSocketFactory = (
  url: string,
  headers: Record<string, string>,
) => RealtimeSocketLike;

// Supabase's edge runtime does not support the Deno `headers` option on WebSocket
// (the live function failed straight away), so the API key goes in the
// Sec-WebSocket-Protocol list, which OpenAI's Realtime API accepts.
const defaultSocketFactory: RealtimeSocketFactory = (url, headers) => {
  const key = (headers.Authorization ?? "").replace(/^Bearer\s+/i, "");
  return new WebSocket(url, [
    "realtime",
    "openai-insecure-api-key." + key,
  ]) as unknown as RealtimeSocketLike;
};

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Wrap 16-bit mono PCM in a WAV container (used only if mp3 encoding fails). */
export function pcmToWav(pcm: Uint8Array, rate = REALTIME_PCM_RATE): Uint8Array {
  const out = new Uint8Array(44 + pcm.byteLength);
  const v = new DataView(out.buffer);
  const w = (o: number, str: string) => {
    for (let i = 0; i < str.length; i++) out[o + i] = str.charCodeAt(i);
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + pcm.byteLength, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, pcm.byteLength, true);
  out.set(pcm, 44);
  return out;
}

export async function pcmToMp3(
  pcm: Uint8Array,
  rate = REALTIME_PCM_RATE,
): Promise<Uint8Array> {
  const lamejsSpecifier = "npm:@breezystack/lamejs@1.2.7";
  const mod = await import(/* @vite-ignore */ lamejsSpecifier);
  const Mp3Encoder = (mod as unknown as { Mp3Encoder: new (c: number, r: number, k: number) => {
    encodeBuffer(s: Int16Array): Int8Array;
    flush(): Int8Array;
  } }).Mp3Encoder;
  const even = pcm.byteLength - (pcm.byteLength % 2);
  const copy = new Uint8Array(even);
  copy.set(pcm.subarray(0, even));
  const samples = new Int16Array(copy.buffer);
  const enc = new Mp3Encoder(1, rate, MP3_BITRATE_KBPS);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < samples.length; i += 1152) {
    const b = enc.encodeBuffer(samples.subarray(i, i + 1152));
    if (b.length > 0) parts.push(new Uint8Array(b));
  }
  const end = enc.flush();
  if (end.length > 0) parts.push(new Uint8Array(end));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

type RealtimeAttempt =
  | { ok: true; pcm: Uint8Array; transcript: string }
  | { ok: false; error: string; status: number; modelProblem: boolean };

function realtimeSpeakOnce(input: {
  apiKey: string;
  text: string;
  voice: string;
  instructions: string;
  model: string;
  socketFactory: RealtimeSocketFactory;
  timeoutMs: number;
}): Promise<RealtimeAttempt> {
  return new Promise((resolve) => {
    let settled = false;
    let socket: RealtimeSocketLike | null = null;
    const chunks: Uint8Array[] = [];
    let transcript = "";
    const finish = (r: RealtimeAttempt) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // already closed
      }
      resolve(r);
    };
    const timer = setTimeout(
      () => finish({ ok: false, error: "realtime_timeout", status: 504, modelProblem: false }),
      input.timeoutMs,
    );
    try {
      socket = input.socketFactory(
        `${OPENAI_REALTIME_URL}?model=${encodeURIComponent(input.model)}`,
        { Authorization: `Bearer ${input.apiKey}` },
      );
    } catch (e) {
      finish({ ok: false, error: e instanceof Error ? e.message : "socket_failed", status: 502, modelProblem: false });
      return;
    }
    socket.onopen = () => {
      socket?.send(JSON.stringify({
        type: "session.update",
        session: {
          type: "realtime",
          model: input.model,
          output_modalities: ["audio"],
          audio: { output: { format: { type: "audio/pcm", rate: REALTIME_PCM_RATE }, voice: input.voice } },
        },
      }));
    };
    socket.onmessage = (ev) => {
      let e: Record<string, unknown>;
      try {
        const raw = typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer);
        e = JSON.parse(raw);
      } catch {
        return;
      }
      const ty = String(e.type ?? "");
      if (ty === "session.updated") {
        socket?.send(JSON.stringify({
          type: "response.create",
          response: {
            output_modalities: ["audio"],
            instructions: input.instructions,
            input: [{ type: "message", role: "user", content: [{ type: "input_text", text: input.text }] }],
          },
        }));
        return;
      }
      if (ty === "response.output_audio.delta" && typeof e.delta === "string") {
        chunks.push(base64ToBytes(e.delta));
        return;
      }
      if (ty === "response.output_audio_transcript.done" && typeof e.transcript === "string") {
        transcript = e.transcript;
        return;
      }
      if (ty === "error") {
        const err = (e.error ?? {}) as { code?: string; type?: string; message?: string };
        const msg = `${err.code ?? ""} ${err.type ?? ""} ${err.message ?? ""}`.trim();
        finish({ ok: false, error: msg.slice(0, 300) || "realtime_error", status: 502, modelProblem: /model/i.test(msg) });
        return;
      }
      if (ty === "response.done") {
        const status = String((e.response as { status?: string } | undefined)?.status ?? "");
        const total = chunks.reduce((n, c) => n + c.byteLength, 0);
        if (total === 0) {
          finish({ ok: false, error: `empty_audio${status ? ` (${status})` : ""}`, status: 502, modelProblem: false });
          return;
        }
        const pcm = new Uint8Array(total);
        let o = 0;
        for (const c of chunks) {
          pcm.set(c, o);
          o += c.byteLength;
        }
        finish({ ok: true, pcm, transcript });
      }
    };
    socket.onerror = () => finish({ ok: false, error: "realtime_socket_error", status: 502, modelProblem: false });
    socket.onclose = (ev) => {
      const reason = `${ev?.code ?? ""} ${ev?.reason ?? ""}`;
      finish({ ok: false, error: `realtime_closed ${reason}`.trim(), status: 502, modelProblem: /model|404|4003/i.test(reason) });
    };
  });
}

async function chatAudioSpeak(input: {
  fetchImpl: typeof fetch;
  apiKey: string;
  text: string;
  voice: string;
  model: string;
}): Promise<OpenAiSpeechResult> {
  try {
    const res = await input.fetchImpl(OPENAI_CHAT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        modalities: ["text", "audio"],
        audio: { voice: input.voice, format: "mp3" },
        messages: [
          {
            role: "system",
            content:
              "You are a text-to-speech reader. Read the user's message aloud exactly as written, word for word. Do not answer it, and do not add, omit or change anything. " +
              DEFAULT_TTS_INSTRUCTIONS,
          },
          { role: "user", content: input.text },
        ],
      }),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 400);
      if (res.status === 403 && /data_egress_denied/.test(body)) return { ok: false, status: 403, error: "data_egress_denied" };
      return { ok: false, status: 502, error: "cloud_tts_failed" };
    }
    const v = await res.json() as { choices?: { message?: { audio?: { data?: string } } }[] };
    const data = v.choices?.[0]?.message?.audio?.data;
    if (!data) return { ok: false, status: 502, error: "cloud_tts_failed" };
    const bytes = base64ToBytes(data);
    if (!bytes.byteLength) return { ok: false, status: 502, error: "cloud_tts_failed" };
    return { ok: true, bytes, contentType: "audio/mpeg", model: input.model };
  } catch {
    return { ok: false, status: 502, error: "cloud_tts_failed" };
  }
}

export async function synthesizeOpenAiSpeech(input: {
  apiKey: string;
  text: string;
  voice: string;
  instructions?: string;
  preferredModel?: string;
  fallbackModel?: string;
  fetchImpl?: typeof fetch;
  socketFactory?: RealtimeSocketFactory;
  encodeMp3?: (pcm: Uint8Array) => Promise<Uint8Array>;
  timeoutMs?: number;
  httpFallbackModel?: string;
}): Promise<OpenAiSpeechResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const preferred = input.preferredModel ?? PREFERRED_TTS_MODEL;
  const fallback = input.fallbackModel ?? FALLBACK_TTS_MODEL;
  const socketFactory = input.socketFactory ?? defaultSocketFactory;
  const instructions = input.instructions ?? REALTIME_TTS_INSTRUCTIONS;

  // Keep the data-egress authorization that wrapped the old HTTP speech call:
  // one guarded HTTPS request to api.openai.com decides whether this request may
  // send text to OpenAI. A denial comes back as the guard's 403 response.
  try {
    const gate = await fetchImpl(`${OPENAI_MODELS_URL}/${encodeURIComponent(preferred)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${input.apiKey}` },
    });
    if (gate.status === 403) {
      const body = (await gate.text()).slice(0, 400);
      if (/data_egress_denied/.test(body)) {
        return { ok: false, status: 403, error: "data_egress_denied" };
      }
    }
    if (gate.status === 401) {
      return { ok: false, status: 401, error: "openai_unauthorized" };
    }
  } catch {
    // Network trouble on the gate is not fatal; the Realtime attempt reports its own failure.
  }

  const attempt = (model: string) =>
    realtimeSpeakOnce({
      apiKey: input.apiKey,
      text: input.text,
      voice: input.voice,
      instructions,
      model,
      socketFactory,
      timeoutMs: input.timeoutMs ?? REALTIME_TTS_TIMEOUT_MS,
    });

  let used = preferred;
  let r = await attempt(preferred);
  if (!r.ok && preferred !== fallback && (r.modelProblem || r.error === "realtime_timeout")) {
    used = fallback;
    r = await attempt(fallback);
  }
  if (!r.ok) {
    const httpModel = (input.httpFallbackModel ?? HTTP_FALLBACK_TTS_MODEL).trim();
    if (httpModel) {
      const h = await chatAudioSpeak({ fetchImpl, apiKey: input.apiKey, text: input.text, voice: input.voice, model: httpModel });
      if (h.ok) return h;
    }
    return { ok: false, status: r.status, error: r.error || "cloud_tts_failed" };
  }

  try {
    const mp3 = await (input.encodeMp3 ?? pcmToMp3)(r.pcm);
    if (mp3.byteLength > 0) return { ok: true, bytes: mp3, contentType: "audio/mpeg", model: used };
  } catch {
    // fall through to WAV, which browsers also play as audio/*
  }
  return { ok: true, bytes: pcmToWav(r.pcm), contentType: "audio/wav", model: used };
}

export interface SyncTtsQuotaLimits {
  dailyCharactersPerTenant: number;
  userRequestsPerWindow: number;
  userWindowSeconds: number;
}

export const SYNC_TTS_MESSAGES = {
  usageUnavailable:
    "Speech usage could not be recorded, so this request was not sent to the speech provider.",
  usageRecordFailed:
    "Speech usage could not be confirmed on the usage record, so the audio was withheld. The reserved characters stay counted.",
  organizationRequired:
    "Speech cannot be metered for this user without an organization, so the request was not sent.",
  organizationMismatch:
    "Speech usage could not be recorded for this organization, so the request was not sent.",
  utteranceTooLong: "Speech text exceeds the maximum utterance length.",
  cloudFailed: "Cloud speech did not return audio.",
} as const;

export interface SyncTtsUsageSnapshot {
  characters: number;
  charactersUsed: number | null;
  maxCharacters: number | null;
  requestsInWindow: number | null;
  maxRequests: number | null;
  windowSeconds: number | null;
  resetsAt: string | null;
}

export type SyncTtsRpc = (
  functionName: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: unknown }>;

export type MeteredSyncTtsResult =
  | {
      ok: true;
      bytes: Uint8Array;
      contentType: string;
      model: string;
      reservationId: number;
      usage: SyncTtsUsageSnapshot;
    }
  | {
      ok: false;
      error: string;
      status: number;
      message: string;
      reservationId: number | null;
      usage: SyncTtsUsageSnapshot | null;
    };

/**
 * Positive integers at or below the configured ceiling. Blank, zero,
 * negative, and non-integer values keep the ceiling so a bad override
 * cannot remove the cap.
 */
export function resolveSyncTtsQuotaLimits(
  env: Record<string, string | undefined> = {},
): SyncTtsQuotaLimits {
  return {
    dailyCharactersPerTenant: tightenPositiveInteger(
      env.SYNC_TTS_DAILY_CHAR_QUOTA,
      SYNC_TTS_QUOTA_CONFIG.dailyCharactersPerTenant,
    ),
    userRequestsPerWindow: tightenPositiveInteger(
      env.SYNC_TTS_USER_RATE_LIMIT,
      SYNC_TTS_QUOTA_CONFIG.userRequestsPerWindow,
    ),
    // The published window is fixed. A shorter window would count fewer
    // requests and weaken the per-user limit.
    userWindowSeconds: SYNC_TTS_QUOTA_CONFIG.userWindowSeconds,
  };
}

export function syncTtsUsageHeaders(
  usage: SyncTtsUsageSnapshot,
): Record<string, string> {
  return {
    "X-Sync-Tts-Characters": String(usage.characters),
    "X-Sync-Tts-Characters-Used":
      usage.charactersUsed == null ? "" : String(usage.charactersUsed),
    "X-Sync-Tts-Daily-Character-Limit":
      usage.maxCharacters == null ? "" : String(usage.maxCharacters),
  };
}

export function syncTtsRefusalBody(input: {
  error: string;
  message: string;
  usage?: SyncTtsUsageSnapshot | null;
}): Record<string, unknown> {
  const usage = input.usage ?? null;
  return {
    error: input.error,
    message: input.message,
    characters_used: usage?.charactersUsed ?? null,
    max_characters: usage?.maxCharacters ?? null,
    requests_in_window: usage?.requestsInWindow ?? null,
    max_requests: usage?.maxRequests ?? null,
    window_seconds: usage?.windowSeconds ?? null,
    resets_at: usage?.resetsAt ?? null,
  };
}

export function syncTtsRetryAfterSeconds(
  resetsAt: string | null,
  nowMs = Date.now(),
): number | null {
  if (!resetsAt) return null;
  const when = Date.parse(resetsAt);
  if (!Number.isFinite(when)) return null;
  return Math.max(1, Math.ceil((when - nowMs) / 1000));
}

/**
 * Reserve speech usage, call the provider, then settle the same row.
 * The provider is not contacted unless the reservation insert succeeds.
 * Audio is returned only after that row is settled. A failed provider call
 * releases the reservation; a failed settlement keeps it.
 */
export async function runMeteredSyncTts(input: {
  rpc: SyncTtsRpc;
  organizationId: string;
  userId: string;
  text: string;
  limits: SyncTtsQuotaLimits;
  synthesize: (text: string) => Promise<OpenAiSpeechResult>;
}): Promise<MeteredSyncTtsResult> {
  const characters = input.text.length;
  if (characters < 1 || characters > SYNC_TTS_MAX_UTTERANCE_CHARS) {
    return refusal({
      error: "utterance_too_long",
      status: 400,
      message: SYNC_TTS_MESSAGES.utteranceTooLong,
      reservationId: null,
      usage: emptyUsage(characters),
    });
  }

  let reserved: { data: unknown; error: unknown };
  try {
    reserved = await input.rpc("reserve_sync_tts_usage", {
      p_organization_id: input.organizationId,
      p_user_id: input.userId,
      p_characters: characters,
      p_max_characters: input.limits.dailyCharactersPerTenant,
      p_max_requests: input.limits.userRequestsPerWindow,
      p_window_seconds: input.limits.userWindowSeconds,
    });
  } catch {
    return unavailable();
  }
  if (reserved.error) return unavailable();

  const verdict = asRecord(reserved.data);
  if (!verdict) return unavailable();
  const usage = snapshotFromVerdict(verdict, characters);
  if (verdict.allowed !== true) {
    return refusalFromVerdict(verdict, usage);
  }
  const reservationId = parseReservationId(verdict.reservation_id);
  if (reservationId === null) return unavailable();

  let speech: OpenAiSpeechResult;
  try {
    speech = await input.synthesize(input.text);
  } catch {
    await releaseReservation(input, reservationId);
    return providerFailed(502, reservationId, usage);
  }
  if (!speech.ok) {
    await releaseReservation(input, reservationId);
    return providerFailed(
      providerFailureStatus(speech.status),
      reservationId,
      usage,
    );
  }

  let settled: { data: unknown; error: unknown };
  try {
    settled = await input.rpc("settle_sync_tts_usage", {
      p_reservation_id: reservationId,
      p_organization_id: input.organizationId,
      p_user_id: input.userId,
      p_model: speech.model,
    });
  } catch {
    return recordFailed(reservationId, usage);
  }
  if (settled.error || !isRecorded(settled.data)) {
    return recordFailed(reservationId, usage);
  }

  return {
    ok: true,
    bytes: speech.bytes,
    contentType: speech.contentType,
    model: speech.model,
    reservationId,
    usage,
  };
}

function tightenPositiveInteger(
  raw: string | undefined,
  ceiling: number,
): number {
  if (raw == null) return ceiling;
  const trimmed = raw.trim();
  if (!/^[0-9]+$/.test(trimmed)) return ceiling;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) return ceiling;
  return Math.min(value, ceiling);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function parseReservationId(value: unknown): number | null {
  const id = readNumber(value);
  if (id == null || !Number.isSafeInteger(id) || id <= 0) return null;
  return id;
}

function emptyUsage(characters: number): SyncTtsUsageSnapshot {
  return {
    characters,
    charactersUsed: null,
    maxCharacters: null,
    requestsInWindow: null,
    maxRequests: null,
    windowSeconds: null,
    resetsAt: null,
  };
}

function snapshotFromVerdict(
  verdict: Record<string, unknown>,
  characters: number,
): SyncTtsUsageSnapshot {
  return {
    characters,
    charactersUsed: readNumber(verdict.characters_used),
    maxCharacters: readNumber(verdict.max_characters),
    requestsInWindow: readNumber(verdict.requests_in_window),
    maxRequests: readNumber(verdict.max_requests),
    windowSeconds: readNumber(verdict.window_seconds),
    resetsAt: readString(verdict.resets_at),
  };
}

function unavailable(): MeteredSyncTtsResult {
  return refusal({
    error: "tts_usage_unavailable",
    status: 503,
    message: SYNC_TTS_MESSAGES.usageUnavailable,
    reservationId: null,
    usage: null,
  });
}

function recordFailed(
  reservationId: number,
  usage: SyncTtsUsageSnapshot,
): MeteredSyncTtsResult {
  return refusal({
    error: "tts_usage_record_failed",
    status: 503,
    message: SYNC_TTS_MESSAGES.usageRecordFailed,
    reservationId,
    usage,
  });
}

function providerFailed(
  status: number,
  reservationId: number,
  usage: SyncTtsUsageSnapshot,
): MeteredSyncTtsResult {
  return refusal({
    error: "cloud_tts_failed",
    status,
    message: SYNC_TTS_MESSAGES.cloudFailed,
    reservationId,
    usage,
  });
}

function providerFailureStatus(status: number): number {
  if (status === 401 || status === 403) return 502;
  if (status >= 400 && status < 600) return status;
  return 502;
}

function refusalFromVerdict(
  verdict: Record<string, unknown>,
  usage: SyncTtsUsageSnapshot,
): MeteredSyncTtsResult {
  const limit = readString(verdict.limit) ?? "tts_usage_unavailable";
  if (limit === "org_daily_character_quota_exceeded") {
    return refusal({
      error: limit,
      status: 429,
      message: dailyQuotaMessage(usage.resetsAt),
      reservationId: null,
      usage,
    });
  }
  if (limit === "user_rate_limit_exceeded") {
    return refusal({
      error: limit,
      status: 429,
      message: rateLimitMessage(usage.resetsAt),
      reservationId: null,
      usage,
    });
  }
  if (limit === "organization_required") {
    return refusal({
      error: limit,
      status: 403,
      message: SYNC_TTS_MESSAGES.organizationRequired,
      reservationId: null,
      usage,
    });
  }
  if (limit === "organization_mismatch") {
    return refusal({
      error: limit,
      status: 403,
      message: SYNC_TTS_MESSAGES.organizationMismatch,
      reservationId: null,
      usage,
    });
  }
  if (limit === "utterance_too_long" || limit === "invalid_characters") {
    return refusal({
      error: "utterance_too_long",
      status: 400,
      message: SYNC_TTS_MESSAGES.utteranceTooLong,
      reservationId: null,
      usage,
    });
  }
  return unavailable();
}

function dailyQuotaMessage(resetsAt: string | null): string {
  return `This organization's daily speech character allowance is used up.${
    resetsAt ? ` It resets at ${resetsAt}.` : " It resets at midnight UTC."
  }`;
}

function rateLimitMessage(resetsAt: string | null): string {
  return `Speech requests from this user are temporarily limited.${
    resetsAt ? ` Try again after ${resetsAt}.` : " Try again in a minute."
  }`;
}

function refusal(input: {
  error: string;
  status: number;
  message: string;
  reservationId: number | null;
  usage: SyncTtsUsageSnapshot | null;
}): MeteredSyncTtsResult {
  return { ok: false, ...input };
}

function isRecorded(data: unknown): boolean {
  return asRecord(data)?.recorded === true;
}

async function releaseReservation(
  input: {
    rpc: SyncTtsRpc;
    organizationId: string;
    userId: string;
  },
  reservationId: number,
): Promise<void> {
  try {
    const released = await input.rpc("release_sync_tts_usage", {
      p_reservation_id: reservationId,
      p_organization_id: input.organizationId,
      p_user_id: input.userId,
    });
    if (released.error) {
      console.error(
        JSON.stringify({
          fn: "sync-tts",
          event: "usage_release_failed",
          reservation_id: reservationId,
        }),
      );
    }
  } catch {
    console.error(
      JSON.stringify({
        fn: "sync-tts",
        event: "usage_release_failed",
        reservation_id: reservationId,
      }),
    );
  }
}
