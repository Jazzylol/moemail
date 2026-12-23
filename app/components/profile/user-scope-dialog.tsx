"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { useApiError } from "@/hooks/use-api-error"
import { useConfig } from "@/hooks/use-config"

export interface UserScope {
  domains: string[]
  mailboxes: string[]
  disabled: boolean
}

interface UserScopeDialogProps {
  // null 表示新建用户
  user: { id: string; label: string; scope: UserScope | null } | null
  onClose: () => void
  onSaved: (userId: string | null, scope: UserScope) => void
}

export function UserScopeDialog({ user, onClose, onSaved }: UserScopeDialogProps) {
  const t = useTranslations("profile.promote")
  const { config } = useConfig()
  const { toast } = useToast()
  const apiError = useApiError()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [domains, setDomains] = useState<string[]>(user?.scope?.domains ?? [])
  const [mailboxes, setMailboxes] = useState((user?.scope?.mailboxes ?? []).join("\n"))
  const [disabled, setDisabled] = useState(user?.scope?.disabled ?? false)
  const [search, setSearch] = useState("")
  const [saving, setSaving] = useState(false)

  // 已选的排前面，方便核对；站点里已删除的域名不再显示
  const siteDomains = (config?.emailDomainsArray ?? []).map(d => d.trim().toLowerCase())
  const visibleDomains = siteDomains
    .filter(d => d.includes(search.trim().toLowerCase()))
    .sort((a, b) => Number(domains.includes(b)) - Number(domains.includes(a)))

  const toggleDomain = (domain: string) => {
    setDomains(prev => prev.includes(domain) ? prev.filter(d => d !== domain) : [...prev, domain])
  }

  const save = async () => {
    setSaving(true)
    try {
      const scope: UserScope = {
        domains: domains.filter(d => siteDomains.includes(d)),
        mailboxes: mailboxes.split(/[\s,，;；]+/).filter(Boolean),
        disabled,
      }
      const res = await fetch(user ? `/api/users/${user.id}/scope` : "/api/users", {
        method: user ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(user ? scope : { ...scope, username: username.trim(), password }),
      })
      const data = await res.json() as { error?: string; scope?: UserScope }
      if (!res.ok) throw new Error(data.error)

      toast({ title: user ? t("scopeSaved") : t("userCreated") })
      onSaved(user?.id ?? null, data.scope ?? scope)
    } catch (error) {
      toast({
        title: t("scopeFailed"),
        description: error instanceof Error ? apiError(error.message) : undefined,
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{user ? `${t("editScope")} · ${user.label}` : t("createUser")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {!user && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t("username")}
                autoComplete="off"
              />
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("password")}
                autoComplete="new-password"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label>{t("scopeDomains")} ({domains.length})</Label>
            <p className="text-xs text-muted-foreground">{t("scopeDomainsHint")}</p>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchDomain")}
            />
            <div className="max-h-48 overflow-y-auto rounded-md border p-2 space-y-1">
              {visibleDomains.map(domain => (
                <div key={domain} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={domains.includes(domain)} onChange={() => toggleDomain(domain)} />
                  <span className="flex-1 truncate cursor-pointer" onClick={() => toggleDomain(domain)}>{domain}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="scope-mailboxes">{t("scopeMailboxes")}</Label>
            <p className="text-xs text-muted-foreground">{t("scopeMailboxesHint")}</p>
            <Textarea
              id="scope-mailboxes"
              value={mailboxes}
              onChange={(e) => setMailboxes(e.target.value)}
              placeholder="name@example.com"
              rows={3}
            />
          </div>

          {user && (
            <div className="flex items-center justify-between">
              <Label htmlFor="scope-disabled">{t("disableUser")}</Label>
              <Switch id="scope-disabled" checked={disabled} onCheckedChange={setDisabled} />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>{t("cancel")}</Button>
          <Button onClick={save} disabled={saving || (!user && (!username.trim() || !password))}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t("save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
