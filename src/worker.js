// Cloudflare Worker 진입점. wrangler.jsonc 의 main 이 이 파일을 가리킵니다.
// /api, /f, /a 요청과 /제목_번호.webp 사진 요청은 src/app.js 가 처리하고,
// 나머지(화면 파일)는 public 폴더의 정적 파일을 그대로 돌려줍니다.
import { handle } from "./app.js";

// 캐시(Workers Cache)에 사진을 보관하는 시간(초). 삭제·숨김 후 캐시 비우기가 실패해도 이 시간이 지나면 만료됩니다.
const EDGE_SECONDS = 600;

// 사진 응답만 캐시에 저장합니다.
function withCachePolicy(request, res) {
  const path = new URL(request.url).pathname;
  const isPhoto = path.startsWith("/f/") || (!path.startsWith("/api/") && !path.startsWith("/a/") && /\.(webp|png|jpe?g|gif)$/i.test(path));
  const out = new Response(res.body, res);
  if (isPhoto && res.status === 200) out.headers.set("cloudflare-cdn-cache-control", `public, max-age=${EDGE_SECONDS}`);
  // 캐시 설정이 없는 응답은 기본값으로 저장될 수 있어서 막습니다. (로그인 정보 등)
  else if (!out.headers.has("cache-control")) out.headers.set("cache-control", "no-store");
  return out;
}

// 기존 사진 주소의 결과가 달라지는 요청: 앨범 제목 변경·삭제, 순서 변경, 사진 삭제, 숨김
function changesPhotos(request) {
  const p = new URL(request.url).pathname, m = request.method;
  return (/^\/api\/albums\/[a-z0-9]+$/.test(p) && (m === "PATCH" || m === "DELETE"))
    || (/^\/api\/albums\/[a-z0-9]+\/order$/.test(p) && m === "PUT")
    || (/^\/api\/images\/[a-z0-9]+$/.test(p) && m === "DELETE")
    || (/^\/api\/admin\/albums\/[a-z0-9]+\/hide$/.test(p) && m === "POST");
}

export default {
  async fetch(request, env, ctx) {
    const res = await handle(request, env);
    if (res && res.ok && changesPhotos(request) && ctx?.cache) {
      try {
        const r = await ctx.cache.purge({ purgeEverything: true });
        if (r && r.success === false) console.error("캐시 비우기 실패", JSON.stringify(r.errors));
      } catch (e) { console.error("캐시 비우기 실패", e); }
    }
    return withCachePolicy(request, res || await env.ASSETS.fetch(request));
  },
};
