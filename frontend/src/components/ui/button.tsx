import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-[family-name:var(--font-display)] text-sm font-normal transition-[background-color,color,border-color] duration-[120ms] disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:outline-1 focus-visible:outline-foreground focus-visible:outline-offset-2 aria-invalid:border-err",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground border border-primary hover:bg-foreground hover:border-foreground",
        destructive:
          "bg-background text-err border border-line-2 hover:border-err",
        outline:
          "bg-background text-foreground border border-line-2 hover:border-fg-3",
        secondary:
          "bg-bg-2 text-foreground border border-line-2 hover:border-fg-3",
        ghost:
          "text-fg-2 border border-transparent hover:text-foreground hover:border-line-2",
        link: "text-foreground underline-offset-4 hover:underline",
      },
      size: {
        default: "h-[30px] px-3.5 has-[>svg]:px-3",
        sm: "h-[26px] gap-1.5 px-2.5 text-xs has-[>svg]:px-2",
        lg: "h-[38px] px-6 has-[>svg]:px-4",
        icon: "size-[30px]",
        "icon-sm": "size-[26px]",
        "icon-lg": "size-[38px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
