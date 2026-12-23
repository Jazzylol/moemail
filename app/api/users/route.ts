import { createDb } from "@/lib/db"
import { assignRoleToUser, checkPermission, findOrCreateRole, register } from "@/lib/auth"
import { PERMISSIONS, ROLES } from "@/lib/permissions"
import { saveUserScope } from "@/lib/user-scope"
import { validateScope } from "@/lib/validate-scope"
import { authSchema } from "@/lib/validation"

export const runtime = "edge"

// 管理员直接创建用户（不受注册开关影响），默认骑士角色
export async function POST(request: Request) {
  if (!await checkPermission(PERMISSIONS.PROMOTE_USER)) {
    return Response.json({ error: "权限不足" }, { status: 403 })
  }

  try {
    const { username, password, domains, mailboxes } = await request.json() as Record<string, unknown>

    const account = authSchema.safeParse({ username, password })
    if (!account.success) {
      return Response.json({ error: account.error.issues[0].message }, { status: 400 })
    }

    const result = await validateScope({ domains, mailboxes, disabled: false })
    if ("error" in result) {
      return Response.json({ error: result.error }, { status: 400 })
    }

    const db = createDb()
    const user = await register(account.data.username, account.data.password)
    const role = await findOrCreateRole(db, ROLES.KNIGHT)
    await assignRoleToUser(db, user.id, role.id)
    await saveUserScope(user.id, result.scope)

    return Response.json({ id: user.id, username: user.username })
  } catch (error) {
    console.error("Failed to create user:", error)
    return Response.json(
      { error: error instanceof Error ? error.message : "创建用户失败" },
      { status: 500 }
    )
  }
}
