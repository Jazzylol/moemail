/**
 * 邮件 HTML 反追踪清洗。
 *
 * 在把邮件 HTML 塞进渲染 iframe 之前跑一遍，精准摘掉"埋点/追踪点"：
 *   1) 开信追踪像素（open tracking）：1×1 透明图、或指向已知追踪域/追踪路径的 <img>。
 *   2) 点击追踪包装链接（click tracking）：ls/click、/CL0/ 等 → 尽量还原成真实目标，
 *      还原不出来的（SparkPost 的 upn 是签名编码）就保留原样（只在点击时才触发，渲染不触发）。
 *   3) 邮箱服务商的二次跳转（deref-gmx.com / deref-mail.com 的 ?to=）→ 拆掉直接指向真实地址。
 *   4) 内联样式里的远程 background-image 追踪 → 去掉。
 *
 * 正常图片（logo、配图）不受影响，仍然显示。CSP 作为兜底再拦脚本/iframe/字体等。
 *
 * 纯字符串/DOM 处理，只在浏览器端调用（渲染组件是 "use client"）。
 */

// 已知邮件追踪域（ESP 的追踪/跳转子域）。命中即视为追踪资源。
const TRACKER_HOST_PATTERNS: RegExp[] = [
  /\bmail\.anthropic\.com$/i,       // url8792.mail.anthropic.com —— Claude/Anthropic 追踪域
  /\bemail\.claude\.com$/i,         // links.email.claude.com
  /(^|\.)sparkpostmail\.com$/i,
  /(^|\.)sendgrid\.net$/i,
  /(^|\.)mailgun\.org$/i,
  /(^|\.)list-manage\.com$/i,       // mailchimp
  /(^|\.)mcsv\.net$/i,
  /(^|\.)rs6\.net$/i,               // constant contact
  /(^|\.)exct\.net$/i,              // salesforce marketing cloud
  /(^|\.)hubspotemail\.net$/i,
  /(^|\.)mailanthpropic/i,
]

// 开信像素的典型路径片段。
const OPEN_PIXEL_PATH = /(\/wf\/open|\/open(s)?(\b|\/|\?)|\/o\/|\/q\/|\/trk|\/track|\/pixel|\/img\/open|\/oo\/)/i

// 点击追踪的典型路径片段。
const CLICK_PATH = /(\/ls\/click|\/wf\/click|\/CL0\/|\/ss\/c\/|\/c\/|\/click|\/l\/)/i

// 二次跳转网关：真实地址藏在某个 query 参数里，拆出来即可。
const REDIRECT_GATEWAYS: { host: RegExp; params: string[] }[] = [
  { host: /(^|\.)deref-gmx\.com$/i, params: ["to"] },
  { host: /(^|\.)deref-mail\.com$/i, params: ["to"] },
]
// 通用跳转参数（命中追踪域时尝试从中还原真实地址）。
const REDIRECT_PARAMS = ["url", "u", "to", "target", "redirect", "r", "dest", "link"]

const hostMatches = (host: string, pats: RegExp[]) => pats.some((p) => p.test(host))

const safeUrl = (raw: string | null): URL | null => {
  if (!raw) return null
  try {
    return new URL(raw, "https://invalid.local/")
  } catch {
    return null
  }
}

/** 从跳转网关/追踪链接里尽量还原真实目标地址；还原不出返回 null。 */
const unwrapUrl = (href: string): string | null => {
  const u = safeUrl(href)
  if (!u || u.hostname === "invalid.local") return null

  for (const gw of REDIRECT_GATEWAYS) {
    if (gw.host.test(u.hostname)) {
      for (const p of gw.params) {
        const v = u.searchParams.get(p)
        if (v) {
          // 可能再套一层（deref 包了 ls/click），递归拆
          return unwrapUrl(v) ?? v
        }
      }
    }
  }

  if (hostMatches(u.hostname, TRACKER_HOST_PATTERNS) && CLICK_PATH.test(u.pathname)) {
    for (const p of REDIRECT_PARAMS) {
      const v = u.searchParams.get(p)
      const nested = safeUrl(v)
      if (nested && nested.hostname !== "invalid.local") {
        return unwrapUrl(v!) ?? v
      }
    }
    // SparkPost 这类 upn 是签名编码，拆不出 → 交给调用方决定
    return null
  }
  return href
}

/** 判断一个 <img> 是不是追踪像素。 */
const isTrackingPixel = (img: HTMLImageElement): boolean => {
  const w = (img.getAttribute("width") || "").trim()
  const h = (img.getAttribute("height") || "").trim()
  const style = (img.getAttribute("style") || "").toLowerCase()
  const tiny =
    (w === "1" || w === "0") && (h === "1" || h === "0")
  const tinyStyle = /(^|[;\s])(width|height)\s*:\s*0?1(\.0)?px/.test(style)
  if (tiny || tinyStyle) return true

  const u = safeUrl(img.getAttribute("src"))
  if (!u || u.hostname === "invalid.local") return false
  if (hostMatches(u.hostname, TRACKER_HOST_PATTERNS)) {
    // 来自追踪域：开信像素路径一律砍；其余（可能是正常素材 CDN）保留
    if (OPEN_PIXEL_PATH.test(u.pathname)) return true
    if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(u.pathname)) return true
  }
  return false
}

/** 去掉内联样式里的远程 background-image（CSS 像素）。 */
const stripRemoteCssUrl = (css: string): string =>
  css.replace(/url\(\s*(['"]?)(https?:\/\/[^)'"]+)\1\s*\)/gi, (m, _q, link) => {
    const u = safeUrl(link)
    if (u && hostMatches(u.hostname, TRACKER_HOST_PATTERNS)) return "none"
    return m
  })

export interface SanitizeResult {
  html: string
  removedPixels: number
  rewrittenLinks: number
}

export function sanitizeEmailHtmlDetailed(html: string): SanitizeResult {
  if (!html || typeof window === "undefined") {
    return { html: html || "", removedPixels: 0, rewrittenLinks: 0 }
  }

  let removedPixels = 0
  let rewrittenLinks = 0

  const doc = new DOMParser().parseFromString(html, "text/html")

  // 1) 追踪像素
  doc.querySelectorAll("img").forEach((img) => {
    if (isTrackingPixel(img as HTMLImageElement)) {
      img.remove()
      removedPixels++
    }
  })

  // 2) 点击追踪链接 / 二次跳转网关 → 还原真实地址
  doc.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href") || ""
    const real = unwrapUrl(href)
    if (real && real !== href) {
      a.setAttribute("href", real)
      rewrittenLinks++
    }
  })

  // 3) 内联样式里的远程背景图追踪
  doc.querySelectorAll<HTMLElement>("[style]").forEach((el) => {
    const css = el.getAttribute("style") || ""
    const cleaned = stripRemoteCssUrl(css)
    if (cleaned !== css) el.setAttribute("style", cleaned)
  })
  doc.querySelectorAll("style").forEach((s) => {
    const cleaned = stripRemoteCssUrl(s.textContent || "")
    if (cleaned !== s.textContent) s.textContent = cleaned
  })

  return { html: doc.body.innerHTML, removedPixels, rewrittenLinks }
}

/** 便捷版：只要清洗后的 HTML。 */
export function sanitizeEmailHtml(html: string): string {
  return sanitizeEmailHtmlDetailed(html).html
}
