import { useCallback } from "react"
import { useTranslations } from "next-intl"

/**
 * 接口的 error 文案固定（API Key 调用方也在用），页面展示前按当前语言翻译。
 * 新增会展示给用户的接口报错时，在这里和 messages/<locale>/errors.json 各加一条；没匹配到的原样显示。
 */
const EXACT: Record<string, string> = {
  "未授权": "unauthorized",
  "Unauthorized": "unauthorized",
  "权限不足": "forbidden",
  "非法请求": "badRequest",
  "Invalid request": "badRequest",
  "缺少必要参数": "badRequest",
  "账号已停用": "accountDisabled",
  "操作失败": "operationFailed",
  "权限检查失败": "operationFailed",
  "无效的过期时间": "invalidExpiry",
  "无效的域名": "invalidDomain",
  "该邮箱地址已被使用": "addressTaken",
  "创建邮箱失败": "createEmailFailed",
  "邮箱不存在或无权限删除": "cannotDeleteEmail",
  "删除邮箱失败": "deleteEmailFailed",
  "无权限查看": "cannotView",
  "无权访问此邮箱": "cannotView",
  "Email not found or no permission to view": "cannotView",
  "您没有查看发送邮件的权限": "cannotView",
  "邮箱不存在": "emailNotFound",
  "Email not found": "emailNotFound",
  "Message not found": "messageNotFound",
  "Message not found or already deleted": "messageNotFound",
  "Failed to delete message": "deleteMessageFailed",
  "Failed to fetch message": "fetchFailed",
  "Failed to fetch messages": "fetchFailed",
  "Failed to fetch emails": "fetchFailed",
  "邮件发送服务未启用": "sendDisabled",
  "您的角色没有发件权限": "sendForbidden",
  "收件人、主题和内容都是必填项": "sendFieldsRequired",
  "Resend 发件服务未配置，请联系管理员": "sendNotConfigured",
  "Resend发送失败，请稍后重试": "sendFailed",
  "发送邮件失败": "sendFailed",
  "未找到用户": "userNotFound",
  "用户名已存在": "usernameTaken",
  "用户名不能为空": "usernameRequired",
  "用户名不能超过20个字符": "usernameTooLong",
  "用户名只能包含字母、数字、下划线和横杠": "usernameInvalid",
  "用户名不能是邮箱格式": "usernameInvalid",
  "密码长度必须大于等于8位": "passwordTooShort",
  "创建用户失败": "createUserFailed",
  "不能删除自己": "cannotDeleteSelf",
  "不能删除皇帝": "cannotChangeEmperor",
  "不能降级皇帝": "cannotChangeEmperor",
  "皇帝不受授权范围限制": "cannotChangeEmperor",
  "角色不合法": "invalidRole",
  "无效的角色": "invalidRole",
  "邮箱地址格式不正确": "invalidEmailFormat",
  "启用 Resend 时，API Key 为必填项": "resendKeyRequired",
  "保存 Resend 发件服务配置失败": "operationFailed",
  "注册已关闭": "registrationClosed",
  "注册失败": "operationFailed",
  "输入格式不正确": "invalidInput",
  "请先完成安全验证": "verificationRequired",
  "安全验证未通过": "verificationFailed",
  // Auth.js 登录失败只返回错误类型
  "CredentialsSignin": "loginFailed",
  "Configuration": "loginFailed",
}

const PATTERNS: [RegExp, string][] = [
  [/^已达到最大邮箱数量限制 \((.+)\)$/, "maxEmails"],
  [/^您今天已达到发件限制 \((.+) 封\)，请明天再试$/, "dailySendLimit"],
  [/^最多授权 (.+) 个邮箱$/, "tooManyMailboxes"],
  [/^域名不存在：(.+)$/, "unknownDomains"],
  [/^邮箱不存在：(.+)$/, "unknownMailboxes"],
]

export function useApiError() {
  const t = useTranslations("errors")

  return useCallback((message: string) => {
    const key = EXACT[message]
    if (key) return t(key as Parameters<typeof t>[0])

    for (const [pattern, patternKey] of PATTERNS) {
      const match = message.match(pattern)
      if (match) return t(patternKey as Parameters<typeof t>[0], { value: match[1] })
    }
    return message
  }, [t])
}
