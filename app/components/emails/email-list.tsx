"use client"

import { useEffect, useMemo, useState } from "react"
import { useSession } from "next-auth/react"
import { useTranslations } from "next-intl"
import { CreateDialog } from "./create-dialog"
import { ShareDialog } from "./share-dialog"
import { Mail, RefreshCw, Trash2, List, FolderTree, ChevronRight, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useThrottle } from "@/hooks/use-throttle"
import { EMAIL_CONFIG } from "@/config"
import { useToast } from "@/components/ui/use-toast"
import { useApiError } from "@/hooks/use-api-error"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ROLES } from "@/lib/permissions"
import { useUserRole } from "@/hooks/use-user-role"
import { useConfig } from "@/hooks/use-config"

interface Email {
  id: string
  address: string
  createdAt: number
  expiresAt: number
  userId?: string
  ownerName?: string
  // 授权查看的邮箱：不能分享、删除
  readOnly?: boolean
}

interface EmailListProps {
  onEmailSelect: (email: Email | null) => void
  selectedEmailId?: string
}

interface EmailResponse {
  emails: Email[]
  nextCursor: string | null
  total: number
}

type ViewMode = "list" | "domain"
const VIEW_MODE_KEY = "moemail:email-list-view"

interface DomainGroup {
  domain: string
  emails: Email[]
}

// 按域名分组：域名按字母序；组内 admin@ 置顶，其余按创建时间倒序
function groupByDomain(list: Email[]): DomainGroup[] {
  const map = new Map<string, Email[]>()
  for (const email of list) {
    const domain = email.address.split("@")[1] || ""
    const arr = map.get(domain)
    if (arr) arr.push(email)
    else map.set(domain, [email])
  }
  const isAdmin = (e: Email) => e.address.split("@")[0].toLowerCase() === "admin"
  const createdAt = (e: Email) => new Date(e.createdAt).getTime()
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([domain, items]) => ({
      domain,
      emails: [...items].sort((a, b) => {
        const adminDiff = Number(isAdmin(b)) - Number(isAdmin(a))
        if (adminDiff !== 0) return adminDiff
        return createdAt(b) - createdAt(a)
      }),
    }))
}

export function EmailList({ onEmailSelect, selectedEmailId }: EmailListProps) {
  const { data: session } = useSession()
  const { config } = useConfig()
  const { role } = useUserRole()
  const t = useTranslations("emails.list")
  const tCommon = useTranslations("common.actions")
  const [emails, setEmails] = useState<Email[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [total, setTotal] = useState(0)
  const [emailToDelete, setEmailToDelete] = useState<Email | null>(null)
  const { toast } = useToast()
  const apiError = useApiError()
  // 视图模式：list=平铺（默认）；domain=按域名分组折叠（默认全部折叠）
  const [viewMode, setViewMode] = useState<ViewMode>("list")
  const [expandedDomains, setExpandedDomains] = useState<Set<string>>(new Set())
  const [loadingAll, setLoadingAll] = useState(false)

  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_MODE_KEY)
    if (saved === "domain" || saved === "list") setViewMode(saved)
  }, [])

  const switchViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    window.localStorage.setItem(VIEW_MODE_KEY, mode)
  }

  const fetchEmails = async (cursor?: string) => {
    try {
      const url = new URL("/api/emails", window.location.origin)
      if (cursor) {
        url.searchParams.set('cursor', cursor)
      }
      const response = await fetch(url)
      const data = await response.json() as EmailResponse

      if (!cursor) {
        const newEmails = data.emails
        const oldEmails = emails

        const lastDuplicateIndex = newEmails.findIndex(
          newEmail => oldEmails.some(oldEmail => oldEmail.id === newEmail.id)
        )

        if (lastDuplicateIndex === -1) {
          setEmails(newEmails)
          setNextCursor(data.nextCursor)
          setTotal(data.total)
          return
        }
        const uniqueNewEmails = newEmails.slice(0, lastDuplicateIndex)
        setEmails([...uniqueNewEmails, ...oldEmails])
        setTotal(data.total)
        return
      }
      setEmails(prev => [...prev, ...data.emails])
      setNextCursor(data.nextCursor)
      setTotal(data.total)
    } catch (error) {
      console.error("Failed to fetch emails:", error)
    } finally {
      setLoading(false)
      setRefreshing(false)
      setLoadingMore(false)
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await fetchEmails()
  }

  const handleScroll = useThrottle((e: React.UIEvent<HTMLDivElement>) => {
    // 域名模式会一次拉全，不需要滚动加载
    if (loadingMore || viewMode === "domain") return

    const { scrollHeight, scrollTop, clientHeight } = e.currentTarget
    const threshold = clientHeight * 1.5
    const remainingScroll = scrollHeight - scrollTop

    if (remainingScroll <= threshold && nextCursor) {
      setLoadingMore(true)
      fetchEmails(nextCursor)
    }
  }, 200)

  useEffect(() => {
    if (session) fetchEmails()
  }, [session])

  // 域名模式需要完整列表才能分组：把剩余分页一次拉完
  useEffect(() => {
    if (viewMode !== "domain" || loading || loadingAll || !nextCursor) return
    let cancelled = false
    const loadRest = async () => {
      setLoadingAll(true)
      let cursor: string | null = nextCursor
      const collected: Email[] = []
      try {
        while (cursor && !cancelled) {
          const url = new URL("/api/emails", window.location.origin)
          url.searchParams.set("cursor", cursor)
          const data = await (await fetch(url)).json() as EmailResponse
          collected.push(...data.emails)
          cursor = data.nextCursor
        }
        if (!cancelled) {
          setEmails(prev => {
            const seen = new Set(prev.map(e => e.id))
            return [...prev, ...collected.filter(e => !seen.has(e.id))]
          })
          setNextCursor(null)
        }
      } catch (error) {
        console.error("Failed to load all emails:", error)
      } finally {
        if (!cancelled) setLoadingAll(false)
      }
    }
    loadRest()
    return () => { cancelled = true }
  }, [viewMode, loading, nextCursor]) // eslint-disable-line react-hooks/exhaustive-deps

  const domainGroups = useMemo(() => groupByDomain(emails), [emails])

  const toggleDomain = (domain: string) => {
    setExpandedDomains(prev => {
      const next = new Set(prev)
      if (next.has(domain)) next.delete(domain)
      else next.add(domain)
      return next
    })
  }

  const handleDelete = async (email: Email) => {
    try {
      const response = await fetch(`/api/emails/${email.id}`, {
        method: "DELETE"
      })

      if (!response.ok) {
        const data = await response.json()
        toast({
          title: t("error"),
          description: apiError((data as { error: string }).error),
          variant: "destructive"
        })
        return
      }

      setEmails(prev => prev.filter(e => e.id !== email.id))
      setTotal(prev => prev - 1)

      toast({
        title: t("success"),
        description: t("deleteSuccess")
      })

      if (selectedEmailId === email.id) {
        onEmailSelect(null)
      }
    } catch {
      toast({
        title: t("error"),
        description: t("deleteFailed"),
        variant: "destructive"
      })
    } finally {
      setEmailToDelete(null)
    }
  }

  const renderEmail = (email: Email) => (
    <div
      key={email.id}
      className={cn("flex items-center gap-2 p-2 rounded cursor-pointer text-sm group",
        "hover:bg-primary/5",
        selectedEmailId === email.id && "bg-primary/10"
      )}
      onClick={() => onEmailSelect(email)}
    >
      <Mail className="h-4 w-4 text-primary/60" />
      <div className="truncate flex-1">
        <div className="font-medium truncate">
          {email.address}
          {role === ROLES.EMPEROR && email.userId && email.userId !== session?.user?.id && email.ownerName && (
            <span className="ml-1 text-xs text-orange-500">({email.ownerName})</span>
          )}
          {email.readOnly && (
            <span className="ml-1 text-xs text-orange-500">({t("readOnly")})</span>
          )}
        </div>
        <div className="text-xs text-gray-500">
          {new Date(email.expiresAt).getFullYear() === 9999 ? (
            t("permanent")
          ) : (
            `${t("expiresAt")}: ${new Date(email.expiresAt).toLocaleString()}`
          )}
        </div>
      </div>
      {!email.readOnly && <div className="opacity-0 group-hover:opacity-100 flex gap-1" onClick={(e) => e.stopPropagation()}>
        <ShareDialog emailId={email.id} emailAddress={email.address} />
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={(e) => {
            e.stopPropagation()
            setEmailToDelete(email)
          }}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>}
    </div>
  )

  if (!session) return null

  return (
    <>
      <div className="flex flex-col h-full">
        <div className="p-2 flex justify-between items-center border-b border-primary/20">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleRefresh}
              disabled={refreshing}
              className={cn("h-8 w-8", refreshing && "animate-spin")}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <span className="text-xs text-gray-500">
              {role === ROLES.EMPEROR ? (
                t("emailCountUnlimited", { count: total })
              ) : (
                t("emailCount", { count: total, max: config?.maxEmails || EMAIL_CONFIG.MAX_ACTIVE_EMAILS })
              )}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              title={viewMode === "list" ? t("viewByDomain") : t("viewList")}
              onClick={() => switchViewMode(viewMode === "list" ? "domain" : "list")}
            >
              {viewMode === "list" ? <FolderTree className="h-4 w-4" /> : <List className="h-4 w-4" />}
            </Button>
          </div>
          <CreateDialog onEmailCreated={handleRefresh} />
        </div>

        <div className="flex-1 overflow-auto p-2" onScroll={handleScroll}>
          {loading ? (
            <div className="text-center text-sm text-gray-500">{t("loading")}</div>
          ) : emails.length > 0 ? (
            <div className="space-y-1">
              {viewMode === "domain" ? (
                domainGroups.map(group => {
                  const expanded = expandedDomains.has(group.domain)
                  return (
                    <div key={group.domain}>
                      <div
                        className="flex items-center gap-2 p-2 rounded cursor-pointer text-sm hover:bg-primary/5 select-none"
                        onClick={() => toggleDomain(group.domain)}
                      >
                        {expanded
                          ? <ChevronDown className="h-4 w-4 text-primary/60" />
                          : <ChevronRight className="h-4 w-4 text-primary/60" />}
                        <span className="font-medium truncate flex-1">{group.domain}</span>
                        <span className="text-xs text-gray-500">{group.emails.length}</span>
                      </div>
                      {expanded && (
                        <div className="pl-4 space-y-1">
                          {group.emails.map(renderEmail)}
                        </div>
                      )}
                    </div>
                  )
                })
              ) : (
                emails.map(renderEmail)
              )}
              {(loadingMore || loadingAll) && (
                <div className="text-center text-sm text-gray-500 py-2">
                  {t("loadingMore")}
                </div>
              )}
            </div>
          ) : (
            <div className="text-center text-sm text-gray-500">
              {t("noEmails")}
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={!!emailToDelete} onOpenChange={() => setEmailToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDescription", { email: emailToDelete?.address || "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => emailToDelete && handleDelete(emailToDelete)}
            >
              {tCommon("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
