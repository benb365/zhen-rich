import { apkDigest, apkSize, apkPartSize } from "./release.mjs";

const apkPath = "/downloads/raise-up-android.apk";
const etag = `"${apkDigest}"`;

function parseRange(range) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range ?? "");
  if (!match || (!match[1] && !match[2])) return;
  const [, first, last] = match;
  if (!first) {
    const suffix = Number(last);
    return { start: Math.max(0, apkSize - suffix), end: apkSize - 1 };
  }
  return { start: Number(first), end: Math.min(last ? Number(last) : apkSize - 1, apkSize - 1) };
}

function sliceBody(body, remainingSkip, remainingLength) {
  const reader = body.getReader();
  return new ReadableStream({
    async pull(controller) {
      while (remainingLength > 0) {
        const { done, value } = await reader.read();
        if (done) throw new Error("APK asset ended early");
        const start = Math.min(remainingSkip, value.byteLength);
        remainingSkip -= start;
        const length = Math.min(remainingLength, value.byteLength - start);
        if (!length) continue;
        remainingLength -= length;
        controller.enqueue(value.subarray(start, start + length));
        if (remainingLength === 0) {
          await reader.cancel();
          controller.close();
        }
        return;
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

async function writeApk(assets, origin, start, end, writable) {
  try {
    for (let part = Math.floor(start / apkPartSize); part <= Math.floor(end / apkPartSize); part++) {
      const partStart = part * apkPartSize;
      const first = Math.max(start, partStart);
      const last = Math.min(end, partStart + apkPartSize - 1);
      const response = await assets.fetch(new URL(`/apk-parts/${apkDigest}/${part}.bin`, origin));
      if (response.status !== 200 || !response.body) throw new Error("Missing APK asset");
      const partEnd = Math.min(apkSize, partStart + apkPartSize) - 1;
      const body = first === partStart && last === partEnd
        ? response.body
        : sliceBody(response.body, first - partStart, last - first + 1);
      await body.pipeTo(writable, { preventClose: true });
    }
    await writable.close();
  } catch (error) {
    await writable.abort(error);
  }
}

function downloadApk(request, assets, ctx) {
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Disposition": 'attachment; filename="raise-up-android.apk"',
    "Content-Type": "application/vnd.android.package-archive",
    "ETag": etag,
    "X-Content-Type-Options": "nosniff",
  });
  const validator = request.headers.get("If-Range");
  const isGet = request.method === "GET";
  if (request.headers.get("If-None-Match")?.split(",").some(tag => tag.trim() === etag || tag.trim() === "*")) {
    return new Response(null, { status: 304, headers });
  }
  const range = isGet && (!validator || validator === etag) ? parseRange(request.headers.get("Range")) : undefined;
  if (range && range.start > range.end) {
    headers.set("Content-Range", `bytes */${apkSize}`);
    return new Response(null, { status: 416, headers });
  }
  const { start, end } = range ?? { start: 0, end: apkSize - 1 };
  const length = end - start + 1;
  const status = range ? 206 : 200;
  headers.set("Content-Length", String(length));
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${apkSize}`);
  if (!isGet) return new Response(null, { status, headers });

  const { readable, writable } = new FixedLengthStream(length);
  ctx.waitUntil(writeApk(assets, request.url, start, end, writable));
  return new Response(readable, { status, headers });
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname !== apkPath) {
      return new Response(null, { status: 404 });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    return downloadApk(request, env.ASSETS, ctx);
  },
};
