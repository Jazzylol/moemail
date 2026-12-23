import { getRequestContext } from "@cloudflare/next-on-pages"
import { z } from "zod"

/**
 * 普通用户的授权范围，存在 KV（SITE_CONFIG），key = USER_SCOPE:<userId>。皇帝不受限，不需要这条记录。
 *
 * domains   可以用来创建邮箱的域名，精确匹配（填根域不包含子域名）
 * mailboxes 额外授权查看的完整邮箱地址（小写），只读：能看收到的邮件，不能删除 / 分享 / 发件
 * disabled  停用后不能登录，已登录的会话也会被拒绝
 *
 * 没有记录 = 什么域名都不能用。KV 有边缘缓存，修改最多约 1 分钟后全部生效。
 */
export interface UserScope {
  domains: string[]
  mailboxes: string[]
  disabled: boolean
}

// D1 单条语句最多绑定 100 个参数，邮箱列表查询会把授权地址放进 IN (...)
const MAX_MAILBOXES = 50

export const userScopeSchema = z.object({
  domains: z.array(z.string().trim().toLowerCase().min(1)).max(500),
  mailboxes: z.array(z.string().trim().toLowerCase().email("邮箱地址格式不正确"))
    .max(MAX_MAILBOXES, `最多授权 ${MAX_MAILBOXES} 个邮箱`),
  disabled: z.boolean(),
})

const scopeKey = (userId: string) => `USER_SCOPE:${userId}`

const emptyScope = (): UserScope => ({ domains: [], mailboxes: [], disabled: false })

export async function getUserScope(userId: string): Promise<UserScope> {
  const raw = await getRequestContext().env.SITE_CONFIG.get(scopeKey(userId))
  if (!raw) return emptyScope()

  const parsed = userScopeSchema.safeParse(JSON.parse(raw))
  if (!parsed.success) {
    console.error("Invalid user scope:", userId, parsed.error.message)
    return emptyScope()
  }
  return parsed.data
}

export async function saveUserScope(userId: string, scope: UserScope) {
  await getRequestContext().env.SITE_CONFIG.put(scopeKey(userId), JSON.stringify({
    domains: [...new Set(scope.domains)],
    mailboxes: [...new Set(scope.mailboxes)],
    disabled: scope.disabled,
  }))
}

export async function deleteUserScope(userId: string) {
  await getRequestContext().env.SITE_CONFIG.delete(scopeKey(userId))
}

export async function getSiteDomains(): Promise<string[]> {
  const domains = await getRequestContext().env.SITE_CONFIG.get("EMAIL_DOMAINS")
  return (domains || "moemail.app").split(",").map(d => d.trim()).filter(Boolean)
}

/** 普通用户实际可用的域名：授权过、且站点仍在使用的 */
export async function getAllowedDomains(userId: string): Promise<string[]> {
  const [scope, siteDomains] = await Promise.all([getUserScope(userId), getSiteDomains()])
  return siteDomains.filter(d => scope.domains.includes(d.toLowerCase()))
}
