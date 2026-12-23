"use client"

import { useCallback } from "react"
import { useTranslations } from "next-intl"
import { useToast } from "@/components/ui/use-toast"

export function useCopy() {
  const { toast } = useToast()
  const t = useTranslations("common.copy")

  const copyToClipboard = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast({
        title: t("successTitle"),
        description: t("success")
      })
      return true
    } catch {
      toast({
        title: t("failedTitle"),
        description: t("failed"),
        variant: "destructive"
      })
      return false
    }
  }, [t, toast])

  return {
    copyToClipboard
  }
}