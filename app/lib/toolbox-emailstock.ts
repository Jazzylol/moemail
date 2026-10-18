/**
 * 邮箱创建后回写 toolbox 的 email_stock 表。
 *
 * 环境变量（Cloudflare Pages 项目里配置）：
 *   TOOLBOX_EMAIL_STOCK_URL  toolbox 的 save 接口，默认 http://toolboxapi.caixukun.de/toolbox/external/emailStock/save
 *   TOOLBOX_EMAIL_STOCK_AUTH        toolbox 的 app.authKey2，必填；缺失时直接跳过并打 warn
 *
 * password 字段实际存的是 moemail 这条邮箱的 emailId（UUID），
 * 后续 toolbox 要拉这个邮箱的邮件，就用这个 id 调 moemail 的 /api/emails/{emailId}。
 *
 * rtExpiresAt 是这条邮箱的实际过期时间（epoch 毫秒），
 * toolbox 那边会写到 email_stock.rt_expires_at 列；toolbox-python 的取号续期逻辑全靠它判断。
 */

import { getRequestContext } from "@cloudflare/next-on-pages"

const DEFAULT_URL = "http://toolboxapi.caixukun.de/toolbox/external/emailStock/save"
// toolboxapi 前面有 Cloudflare WAF，非浏览器 UA 会被 403，所以带一个浏览器 UA
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"

export async function notifyToolboxEmailStock(
  account: string,
  emailId: string,
  expiresAtMs: number,
): Promise<void> {
  const env = getRequestContext().env as unknown as Record<string, string | undefined>
  const url = env.TOOLBOX_EMAIL_STOCK_URL || DEFAULT_URL
  const authKey = env.TOOLBOX_EMAIL_STOCK_AUTH
  if (!authKey) {
    console.warn("[toolbox-emailstock] TOOLBOX_EMAIL_STOCK_AUTH not set, skip sync:", account)
    return
  }
  if (!account) return

  const body = { account, password: emailId, rtExpiresAt: expiresAtMs }
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${authKey}`,
        "User-Agent": USER_AGENT,
        "Accept": "application/json, text/plain, */*",
      },
      body: JSON.stringify(body),
    })
    const text = await resp.text()
    // toolbox 鉴权失败也返回 HTTP 200，但 body 里 success=false，所以要看内容
    let ok = resp.ok
    try {
      const json = JSON.parse(text) as { success?: boolean; msg?: string }
      if (json.success === false) ok = false
    } catch { /* 非 JSON 响应按 HTTP 状态判断 */ }
    if (!ok) {
      console.error("[toolbox-emailstock] sync failed:", account, resp.status, text.slice(0, 300))
    }
  } catch (err) {
    console.error("[toolbox-emailstock] sync error:", account, err)
  }
}
