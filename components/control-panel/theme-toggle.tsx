"use client"

import { useEffect, useState } from "react"
import { MonitorCogIcon, MoonStarIcon, SunMediumIcon } from "lucide-react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const options = [
  { label: "Light", value: "light", icon: SunMediumIcon },
  { label: "Dark", value: "dark", icon: MoonStarIcon },
  { label: "System", value: "system", icon: MonitorCogIcon },
] as const

export function ThemeToggle() {
  const { setTheme, theme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const active = options.find((option) => option.value === theme) ?? options[2]
  const Icon = mounted ? active.icon : MonitorCogIcon
  const label = mounted ? active.label : "Theme"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="lg" className="rounded-full px-3" />}>
        <Icon className="size-4" />
        <span className="hidden sm:inline">{label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40 rounded-xl">
        {options.map((option) => {
          const OptionIcon = option.icon
          return (
            <DropdownMenuItem key={option.value} onClick={() => setTheme(option.value)}>
              <OptionIcon className="size-4" />
              <span>{option.label}</span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
