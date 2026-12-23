import { eq } from "drizzle-orm"
import { createDb } from "./db"
import { emails } from "./schema"
import { getUserRole } from "./auth"
import { ROLES } from "./permissions"
import { getUserScope } from "./user-scope"

/** 查找用户能查看的邮箱：自己的、被授权查看的（readOnly，只能看收件），管理员可以看所有人的。没有权限返回 null */
export async function findReadableEmail(emailId: string, userId: string) {
  const email = await createDb().query.emails.findFirst({
    where: eq(emails.id, emailId)
  })
  if (!email) return null
  if (email.userId === userId || await getUserRole(userId) === ROLES.EMPEROR) {
    return { email, readOnly: false }
  }

  const { mailboxes } = await getUserScope(userId)
  return mailboxes.includes(email.address.toLowerCase()) ? { email, readOnly: true } : null
}
