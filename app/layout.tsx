import type { Metadata } from "next"
import type { ReactNode } from "react"
import { JetBrains_Mono, Manrope, Space_Grotesk } from "next/font/google"
import { Providers } from "@/app/providers"
import { AppShell } from "@/components/control-panel/app-shell"
import { instanceRepository } from "@/lib/repository"
import { versionService } from "@/lib/version-service"
import "./globals.css"

export const dynamic = "force-dynamic"

const headingFont = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
})

const bodyFont = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
})

const monoFont = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
})

export const metadata: Metadata = {
  title: "HetzClaw",
  description: "Self-hosted control plane for multi-instance OpenClaw and Clawbot deployments.",
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const latestVersion = await versionService.getLatestVersion().catch(() => ({
    latestVersion: null,
    checkedAt: null,
    error: "Unable to check the latest OpenClaw image version.",
  }))

  const instances = instanceRepository
    .list()
    .map((instance) => ({ id: instance.id, name: instance.name, subdomain: instance.subdomain }))

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${headingFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <body>
        <Providers>
          <AppShell
            latestVersion={latestVersion.latestVersion}
            checkedAt={latestVersion.checkedAt}
            versionError={latestVersion.error}
            instances={instances}
          >
            {children}
          </AppShell>
        </Providers>
      </body>
    </html>
  )
}
