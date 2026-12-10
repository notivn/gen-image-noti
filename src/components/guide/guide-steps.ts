// Hướng dẫn (/guide): the recommended steps in order (sample character first, background when the scene must match,
// starred templates, create, library, logo) and their live state. Pure (no React, no server imports) so it is unit
// tested and shared by the page and its progress column.
import type { GuideStepKey } from "@/lib/i18n/vi/guide"

export interface GuideState {
  isAdmin: boolean
  characters: number
  backgrounds: number
  templates: number
  starred: number
  batches: number
  logos: number
  aiAccounts: number
}

export interface GuideStep {
  key: GuideStepKey
  /** 1-based position on the page */
  n: number
  done: boolean
  optional: boolean
  /** the number the status line shows ("Kho đang có 6 nhân vật") */
  count: number
  href: string
}

export function guideSteps(s: GuideState): GuideStep[] {
  const steps: Omit<GuideStep, "n">[] = [
    {
      key: "character",
      done: s.characters > 0,
      optional: false,
      count: s.characters,
      href: "/assets?tab=characters",
    },
    {
      key: "background",
      done: s.backgrounds > 0,
      optional: true,
      count: s.backgrounds,
      href: "/assets?tab=backgrounds",
    },
    {
      key: "prompt",
      done: s.starred > 0,
      optional: true,
      count: s.starred,
      href: "/studio",
    },
    {
      key: "studio",
      done: s.batches > 0,
      optional: false,
      count: s.batches,
      href: "/studio",
    },
    {
      key: "library",
      done: s.batches > 0,
      optional: false,
      count: s.batches,
      href: "/library",
    },
    {
      key: "logo",
      done: s.logos > 0,
      optional: true,
      count: s.logos,
      // only admins add logos; staff look at the ones the team has
      href: s.isAdmin ? "/assets/logos/new" : "/assets?tab=logos",
    },
  ]
  return steps.map((step, i) => ({ ...step, n: i + 1 }))
}

/** The step the page recommends next: the first open required step (null once they are all done). */
export function nextGuideStep(steps: GuideStep[]): GuideStep | null {
  return steps.find((s) => !s.done && !s.optional) ?? null
}
