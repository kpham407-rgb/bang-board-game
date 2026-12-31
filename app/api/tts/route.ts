import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT_LEN = 180;
const MAX_CACHE_ITEMS = 200;
const FETCH_TIMEOUT_MS = 6000;

const audioCache = new Map<string, ArrayBuffer>();

function getCached(key: string): ArrayBuffer | undefined {
  const hit = audioCache.get(key);
  if (!hit) return undefined;
  audioCache.delete(key);
  audioCache.set(key, hit);
  return hit;
}

function setCached(key: string, data: ArrayBuffer) {
  if (audioCache.size >= MAX_CACHE_ITEMS) {
    const oldest = audioCache.keys().next().value;
    if (oldest !== undefined) audioCache.delete(oldest);
  }
  audioCache.set(key, data);
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("q") || "";
  const text = raw.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT_LEN);
  if (!text) {
    return NextResponse.json({ error: "Missing text" }, { status: 400 });
  }

  const cached = getCached(text);
  if (cached) {
    return new NextResponse(cached.slice(0), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-TTS-Cache": "HIT",
      },
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url =
      "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=" +
      encodeURIComponent(text);

    const upstream = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BangBoardGame/1.0)",
        Accept: "audio/mpeg,audio/*;q=0.9,*/*;q=0.8",
      },
    });

    const contentType = upstream.headers.get("content-type") || "";
    if (!upstream.ok || !contentType.toLowerCase().includes("audio")) {
      return NextResponse.json({ error: "Upstream TTS unavailable" }, { status: 502 });
    }

    const buf = await upstream.arrayBuffer();
    if (buf.byteLength === 0) {
      return NextResponse.json({ error: "Empty TTS audio" }, { status: 502 });
    }

    setCached(text, buf);

    return new NextResponse(buf.slice(0), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-TTS-Cache": "MISS",
      },
    });
  } catch {
    return NextResponse.json({ error: "TTS fetch failed" }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
