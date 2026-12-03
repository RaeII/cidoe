import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** Merge Tailwind classes: resolves conditionals (clsx) + dedupes conflicts (tailwind-merge). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Iniciais de ONG: "Abrigo Quatro Patas" → AQ, "Lar dos Bigodes" → LB (pula conectivos em minúscula). */
export function initials(name: string) {
  const words = name.split(/\s+/).filter((word) => /^\p{Lu}/u.test(word))
  return words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2).toUpperCase()
}
