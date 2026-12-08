import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversationMembers, messages, uploads } from "@/db/schema";
import {
  getAuthFromRequest,
  isUserPremiumActive,
  unauthorizedResponse,
} from "@/lib/auth";
import { fetchAndCacheLegacyUpload } from "@/lib/legacy-bridge";

export const dynamic = "force-dynamic";

const STT_TIMEOUT_MS = 10_000;

const globalForStt = globalThis as typeof globalThis & {
  __mcSttInFlight?: Map<string, Promise<{ transcript: string; provider: string } | null>>;
};

function getInFlightMap() {
  if (!globalForStt.__mcSttInFlight) {
    globalForStt.__mcSttInFlight = new Map();
  }
  return globalForStt.__mcSttInFlight;
}

function cleanTranscriptText(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  if (!s) return "";
  // Fix spacing before punctuation
  s = s.replace(/\s+([.,!?;:])/g, "$1");
  // Capitalize first letter of text and after sentence-ending punctuation
  s = s.charAt(0).toUpperCase() + s.slice(1);
  s = s.replace(/([.!?]\s+)([a-zа-яё])/gi, (_, p: string, ch: string) => p + ch.toUpperCase());
  return s.slice(0, 6000);
}

async function transcribeViaWhisperCompatible(params: {
  url: string;
  apiKey: string;
  model: string;
  audioBuffer: Buffer;
  filename: string;
  mimeType: string;
}): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STT_TIMEOUT_MS);
  try {
    const fd = new FormData();
    const safeMime = (params.mimeType || "audio/webm").split(";")[0].trim();
    const safeName = params.filename || "voice.webm";
    fd.append(
      "file",
      new Blob([new Uint8Array(params.audioBuffer)], { type: safeMime }),
      safeName
    );
    fd.append("model", params.model);
    fd.append("language", "ru");
    fd.append("temperature", "0");
    fd.append(
      "prompt",
      "Точная расшифровка голосового сообщения на русском языке с правильными знаками препинания."
    );
    fd.append("response_format", "json");

    const res = await fetch(params.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: fd,
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const text = typeof data?.text === "string" ? cleanTranscriptText(data.text) : "";
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function transcribeViaDeepgram(params: {
  apiKey: string;
  audioBuffer: Buffer;
  mimeType: string;
}): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STT_TIMEOUT_MS);
  try {
    const res = await fetch(
      "https://api.deepgram.com/v1/listen?model=nova-2&language=ru&smart_format=true&punctuate=true",
      {
        method: "POST",
        headers: {
          Authorization: `Token ${params.apiKey}`,
          "Content-Type": (params.mimeType || "audio/webm").split(";")[0].trim(),
        },
        body: new Uint8Array(params.audioBuffer),
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const raw =
      data?.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? "";
    return raw ? cleanTranscriptText(raw) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function transcribeViaGemini(params: {
  apiKey: string;
  audioBuffer: Buffer;
  mimeType: string;
}): Promise<string | null> {
  if (params.audioBuffer.length > 8 * 1024 * 1024) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STT_TIMEOUT_MS);
  try {
    const mime = (params.mimeType || "audio/webm").split(";")[0].trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
        params.apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Дословно и максимально точно расшифруй речь из этого аудиосообщения с правильными знаками препинания. Верни ТОЛЬКО текст расшифровки без комментариев.",
                },
                {
                  inline_data: {
                    mime_type: mime,
                    data: params.audioBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const raw =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p?.text ?? "")
        .join("")
        .trim() ?? "";
    return raw ? cleanTranscriptText(raw) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthFromRequest(req, false);
  if (!auth) return unauthorizedResponse();

  if (!isUserPremiumActive(auth.user)) {
    return NextResponse.json(
      {
        error: "Перевод голосовых сообщений в текст доступен только пользователям с MC Premium",
        code: "PREMIUM_REQUIRED",
      },
      { status: 403 }
    );
  }

  const { id: msgId } = await context.params;
  try {
    const [msg] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, msgId))
      .limit(1);

    if (!msg || msg.kind !== "voice") {
      return NextResponse.json(
        { error: "Голосовое сообщение не найдено" },
        { status: 404 }
      );
    }

    const [mem] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(
        and(
          eq(conversationMembers.conversationId, msg.conversationId),
          eq(conversationMembers.userId, auth.user.id)
        )
      )
      .limit(1);

    if (!mem) {
      return NextResponse.json({ error: "Нет доступа к сообщению" }, { status: 403 });
    }

    // 1. Instant return from PostgreSQL cache
    if (msg.voiceTranscript && msg.voiceTranscript.trim()) {
      return NextResponse.json({
        transcript: msg.voiceTranscript.trim(),
        cached: true,
        provider: "cache",
      });
    }

    const groqKey = process.env.GROQ_API_KEY?.trim();
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    const deepgramKey = process.env.DEEPGRAM_API_KEY?.trim();
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const hasCloudStt = Boolean(groqKey || openaiKey || deepgramKey || geminiKey);

    // 2. Ultra-fast path: when no cloud STT key is configured, skip reading binary audio blob!
    if (!hasCloudStt && msg.voiceSpeechDraft?.trim()) {
      const cleaned = cleanTranscriptText(msg.voiceSpeechDraft);
      await db
        .update(messages)
        .set({ voiceTranscript: cleaned })
        .where(eq(messages.id, msg.id));
      return NextResponse.json({
        transcript: cleaned,
        cached: false,
        provider: "web-speech",
      });
    }

    const inFlight = getInFlightMap();
    let task = inFlight.get(msg.id);
    if (!task) {
      task = (async () => {
        let audioBuffer: Buffer | null = null;
        let audioMime = msg.attachmentMime || "audio/webm";
        let audioName = msg.attachmentName || "voice.webm";

        if (hasCloudStt && msg.attachmentUrl?.startsWith("/api/uploads/")) {
          const uploadId = msg.attachmentUrl.slice("/api/uploads/".length).split("?")[0];
          let [fileRow] = await db
            .select()
            .from(uploads)
            .where(eq(uploads.id, uploadId))
            .limit(1);

          if (!fileRow && auth.legacyToken) {
            const fetched = await fetchAndCacheLegacyUpload(
              uploadId,
              auth.legacyToken,
              auth.user.id
            );
            if (fetched) fileRow = fetched;
          }

          if (fileRow && fileRow.data.length > 0) {
            audioBuffer = fileRow.data;
            audioMime = fileRow.mimeType || audioMime;
            audioName = fileRow.filename || audioName;
          }
        }

        if (audioBuffer && audioBuffer.length > 0) {
          // Fastest & sharpest first: Groq Whisper v3 Turbo -> Deepgram -> OpenAI Whisper -> Gemini Flash
          if (groqKey) {
            const t = await transcribeViaWhisperCompatible({
              url: "https://api.groq.com/openai/v1/audio/transcriptions",
              apiKey: groqKey,
              model: "whisper-large-v3-turbo",
              audioBuffer,
              filename: audioName,
              mimeType: audioMime,
            });
            if (t) return { transcript: t, provider: "groq-whisper-turbo" };
          }
          if (deepgramKey) {
            const t = await transcribeViaDeepgram({
              apiKey: deepgramKey,
              audioBuffer,
              mimeType: audioMime,
            });
            if (t) return { transcript: t, provider: "deepgram-nova-2" };
          }
          if (openaiKey) {
            const t = await transcribeViaWhisperCompatible({
              url: "https://api.openai.com/v1/audio/transcriptions",
              apiKey: openaiKey,
              model: "whisper-1",
              audioBuffer,
              filename: audioName,
              mimeType: audioMime,
            });
            if (t) return { transcript: t, provider: "openai-whisper" };
          }
          if (geminiKey) {
            const t = await transcribeViaGemini({
              apiKey: geminiKey,
              audioBuffer,
              mimeType: audioMime,
            });
            if (t) return { transcript: t, provider: "gemini-flash" };
          }
        }

        if (msg.voiceSpeechDraft?.trim()) {
          return {
            transcript: cleanTranscriptText(msg.voiceSpeechDraft),
            provider: "web-speech",
          };
        }
        return null;
      })();
      inFlight.set(msg.id, task);
    }

    let result: { transcript: string; provider: string } | null = null;
    try {
      result = await task;
    } finally {
      inFlight.delete(msg.id);
    }

    if (!result) {
      if (!msg.attachmentUrl) {
        return NextResponse.json(
          { error: "Аудиофайл голосового сообщения отсутствует или повреждён", code: "NO_AUDIO" },
          { status: 422 }
        );
      }
      if (!hasCloudStt) {
        return NextResponse.json(
          {
            error:
              "Для мгновенного распознавания старых и iOS-голосовых задайте ключ GROQ_API_KEY (или OPENAI_API_KEY / DEEPGRAM_API_KEY / GEMINI_API_KEY). Новые голосовые в Chrome/Android расшифровываются автоматически.",
            code: "STT_PROVIDER_UNCONFIGURED",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          error: "Не удалось распознать речь. Возможно, запись слишком тихая — попробуйте ещё раз.",
          code: "STT_FAILED",
        },
        { status: 502 }
      );
    }

    await db
      .update(messages)
      .set({ voiceTranscript: result.transcript })
      .where(eq(messages.id, msg.id));

    return NextResponse.json({
      transcript: result.transcript,
      cached: false,
      provider: result.provider,
    });
  } catch (err) {
    console.error("POST /api/messages/[id]/transcribe error:", err);
    return NextResponse.json(
      { error: "Сервис расшифровки временно недоступен, попробуйте ещё раз", code: "STT_ERROR" },
      { status: 500 }
    );
  }
}
