"use client"

import { SessionProvider } from "next-auth/react"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    // 切回标签页时不重新查登录状态，接口自己会校验
    <SessionProvider refetchOnWindowFocus={false}>
      {children}
    </SessionProvider>
  )
} 