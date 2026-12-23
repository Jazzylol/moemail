import { inArray, sql } from "drizzle-orm"
import { createDb } from "./db"
import { emails } from "./schema"
import { getSiteDomains, UserScope, userScopeSchema } from "./user-scope"

/** 校验管理员提交的授权范围：域名必须在站点域名里，邮箱必须已经存在 */
export async function validateScope(input: unknown): Promise<{ scope: UserScope } | { error: string }> {
  const parsed = userScopeSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const scope = parsed.data

  const siteDomains = (await getSiteDomains()).map(d => d.toLowerCase())
  const badDomains = scope.domains.filter(d => !siteDomains.includes(d))
  if (badDomains.length) return { error: `域名不存在：${badDomains.join(", ")}` }

  if (scope.mailboxes.length) {
    const address = sql<string>`LOWER(${emails.address})`
    const rows = await createDb().select({ address }).from(emails).where(inArray(address, scope.mailboxes))
    const found = new Set(rows.map(r => r.address))
    const missing = scope.mailboxes.filter(m => !found.has(m))
    if (missing.length) return { error: `邮箱不存在：${missing.join(", ")}` }
  }

  return { scope }
}
