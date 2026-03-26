"use client"

import { useState } from "react"
import { CheckIcon, CopyIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast.success("Copied to clipboard.")
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error("Unable to copy to clipboard.")
      setCopied(false)
    }
  }

  return (
    <Button variant="outline" size="sm" type="button" onClick={copy}>
      {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
      <span>{copied ? "Copied" : label}</span>
    </Button>
  )
}
