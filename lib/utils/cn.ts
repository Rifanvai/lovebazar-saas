/**
 * Minimal class-name joiner (no extra dependency).
 * Usage: cn("px-4 py-2", isActive && "bg-orange-600", className)
 */
export function cn(
  ...inputs: (string | false | null | undefined)[]
): string {
  return inputs.filter(Boolean).join(" ");
}
