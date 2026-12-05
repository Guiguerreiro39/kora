import { isSafeHttpsUrl } from "@/shared/lib/url";

export type VideoProvider = "youtube" | "vimeo";

export interface VideoEmbed {
  provider: VideoProvider;
  videoId: string;
  embedUrl: string;
  posterUrl: string | null;
  fallbackPosterUrl: string | null;
  startSeconds: number | null;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID_REGEX = /^\d+$/;
const TIMESTAMP_TOKEN_REGEX = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const YOUTU_BE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com"]);

function parseSafeHttpUrl(rawUrl: string): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractYouTubeId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);

  let candidate: string | null = null;
  if (YOUTU_BE_HOSTS.has(host)) {
    candidate = segments[0] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (parsed.pathname === "/watch" || parsed.pathname === "/watch/") {
      candidate = parsed.searchParams.get("v");
    } else if (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") {
      candidate = segments[1] ?? null;
    }
  }

  return candidate && YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
}

function extractVimeoId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);

  let candidate: string | null = null;
  if (VIMEO_HOSTS.has(host)) {
    candidate = segments[0] ?? null;
  } else if (host === "player.vimeo.com" && segments[0] === "video") {
    candidate = segments[1] ?? null;
  }

  return candidate && VIMEO_ID_REGEX.test(candidate) ? candidate : null;
}

function parseTimestampValue(raw: string | null): number | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const match = TIMESTAMP_TOKEN_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const [, hours, minutes, seconds] = match;
  if (hours === undefined && minutes === undefined && seconds === undefined) {
    return null;
  }
  const total = Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0);
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}

function extractStartSeconds(parsed: URL): number | null {
  const hashRaw = parsed.hash.startsWith("#") ? parsed.hash.slice(1) : parsed.hash;
  const hashParams = new URLSearchParams(hashRaw);
  const candidates = [
    parsed.searchParams.get("start"),
    parsed.searchParams.get("t"),
    hashParams.get("start"),
    hashParams.get("t"),
  ];
  for (const candidate of candidates) {
    const parsedSeconds = parseTimestampValue(candidate);
    if (parsedSeconds !== null) {
      return parsedSeconds;
    }
  }
  return null;
}

/**
 * Parses YouTube or Vimeo URLs into privacy-enhanced click-to-load embed metadata.
 */
export function parseVideoEmbed(rawUrl: string, ogImageUrl?: string | null): VideoEmbed | null {
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed) {
    return null;
  }

  const startSeconds = extractStartSeconds(parsed);
  const safeOgImage = isSafeHttpsUrl(ogImageUrl) ? (ogImageUrl?.trim() ?? null) : null;

  const youtubeId = extractYouTubeId(parsed);
  if (youtubeId) {
    const embedUrl = new URL(`https://www.youtube-nocookie.com/embed/${youtubeId}`);
    embedUrl.searchParams.set("rel", "0");
    embedUrl.searchParams.set("autoplay", "1");
    if (startSeconds !== null) {
      embedUrl.searchParams.set("start", String(startSeconds));
    }
    const primaryPoster = `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
    const fallbackPosterUrl = safeOgImage && safeOgImage !== primaryPoster ? safeOgImage : null;

    return {
      provider: "youtube",
      videoId: youtubeId,
      embedUrl: embedUrl.toString(),
      posterUrl: primaryPoster,
      fallbackPosterUrl,
      startSeconds,
    };
  }

  const vimeoId = extractVimeoId(parsed);
  if (vimeoId) {
    const embedUrl = new URL(`https://player.vimeo.com/video/${vimeoId}`);
    embedUrl.searchParams.set("autoplay", "1");
    if (startSeconds !== null) {
      embedUrl.hash = `t=${startSeconds}s`;
    }

    return {
      provider: "vimeo",
      videoId: vimeoId,
      embedUrl: embedUrl.toString(),
      posterUrl: safeOgImage,
      fallbackPosterUrl: null,
      startSeconds,
    };
  }

  return null;
}
