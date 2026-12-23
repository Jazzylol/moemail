import { eq } from "drizzle-orm"
import { createDb } from "@/lib/db"
import { users } from "@/lib/schema"
import { checkPermission, getUserRole } from "@/lib/auth"
import { PERMISSIONS, ROLES } from "@/lib/permissions"
import { saveUserScope } from "@/lib/user-scope"
import { validateScope } from "@/lib/validate-scope"

export const runtime = "edge"

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!await checkPermission(PERMISSIONS.PROMOTE_USER)) {
    return Response.json({ error: "权限不足" }, { status: 403 })
  }

  try {
    const { id } = await params
    const user = await createDb().query.users.findFirst({ where: eq(users.id, id) })
    if (!user) {
      return Response.json({ error: "未找到用户" }, { status: 404 })
    }
    if (await getUserRole(id) === ROLES.EMPEROR) {
      return Response.json({ error: "皇帝不受授权范围限制" }, { status: 400 })
    }

    const result = await validateScope(await request.json())
    if ("error" in result) {
      return Response.json({ error: result.error }, { status: 400 })
    }

    await saveUserScope(id, result.scope)
    return Response.json({ scope: result.scope })
  } catch (error) {
    console.error("Failed to update user scope:", error)
    return Response.json({ error: "操作失败" }, { status: 500 })
  }
}
