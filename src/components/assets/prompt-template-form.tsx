"use client"

// Prompt template editor (/settings/prompts/new, /settings/prompts/[id]), admins only.
// Mobile: one column with a sticky save bar above the tab bar; desktop: content panels left, a sticky inspector right
// (defaults + history, the save bar as its footer), like Tạo ảnh.
// Validated with the shared zod schema before the server action (which validates again). Unsaved edits are guarded
// (beforeunload) and block "Khôi phục" so nothing is lost silently.
import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Alert02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
  Inspector,
  Panel,
  PanelHeader,
  SegmentedControl,
  SwitchTile,
} from "@/components/app"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { assets as tAssets } from "@/lib/i18n/vi/assets"
import { common } from "@/lib/i18n/vi/common"
import {
  PROMPT_BODY_MAX,
  PROMPT_DESCRIPTION_MAX,
  PROMPT_NAME_MAX,
  promptTemplateSchema,
  PROMPT_TAGS_MAX,
  type PromptTemplateInput,
} from "@/lib/schemas/assets"
import { PROMPT_TAGS } from "@/lib/prompt-tags"

import { PromptRevisionHistory } from "./prompt-revision-history"
import { PROMPTS_HREF, promptHref } from "./prompt-routes"
import { TagPicker } from "./tag-picker"
import type {
  PromptTemplateActions,
  PromptTemplateDetail,
  PromptTemplateRevisionView,
} from "./types"
import {
  toRows,
  VariationsEditor,
  type VariationRow,
} from "./variations-editor"

const t = tAssets.prompts
const f = t.fields

const ASPECTS = ["1:1", "4:5", "3:4", "9:16", "16:9"] as const
const PROVIDERS = ["auto", "random", "chatgpt", "gemini"] as const
const MODES = ["feedback", "compose"] as const

export const EMPTY_TEMPLATE: PromptTemplateInput = {
  name: "",
  description: "",
  mode: "feedback",
  body: "",
  variations: [],
  tags: [],
  defaultCount: 4,
  defaultAspect: "1:1",
  providerPref: "auto",
  active: true,
}

interface FormState extends Omit<
  PromptTemplateInput,
  "variations" | "defaultCount"
> {
  rows: VariationRow[]
  defaultCount: string
}

function toState(v: PromptTemplateInput): FormState {
  const { variations, defaultCount, ...rest } = v
  return {
    ...rest,
    rows: toRows(variations),
    defaultCount: String(defaultCount),
  }
}

function toInput(s: FormState): PromptTemplateInput {
  const { rows, defaultCount, ...rest } = s
  return {
    ...rest,
    variations: rows.map((r) => r.text.trim()).filter(Boolean),
    defaultCount:
      defaultCount.trim() === "" ? Number.NaN : Number(defaultCount),
  }
}

const KEYS = [
  "name",
  "description",
  "mode",
  "body",
  "variations",
  "tags",
  "defaultCount",
  "defaultAspect",
  "providerPref",
  "active",
] as const satisfies readonly (keyof PromptTemplateInput)[]

/** Same values (key order independent; variations compared in order). */
function sameInput(a: PromptTemplateInput, b: PromptTemplateInput) {
  return KEYS.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]))
}

export function PromptTemplateForm({
  template,
  revisions,
  actions,
}: {
  /** null = new template */
  template: PromptTemplateDetail | null
  revisions: PromptTemplateRevisionView[]
  actions: PromptTemplateActions
}) {
  const router = useRouter()
  const initial = React.useMemo<PromptTemplateInput>(
    () =>
      template
        ? {
            name: template.name,
            description: template.description,
            mode: template.mode,
            body: template.body,
            variations: template.variations,
            tags: template.tags,
            defaultCount: template.defaultCount,
            defaultAspect: template.defaultAspect,
            providerPref: template.providerPref,
            active: template.active,
          }
        : EMPTY_TEMPLATE,
    [template]
  )
  const [state, setState] = React.useState<FormState>(() => toState(initial))
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)

  // server data changed (save, restore, another admin): reset the form to it
  const initialKey = JSON.stringify(KEYS.map((k) => initial[k]))
  const lastKey = React.useRef(initialKey)
  React.useEffect(() => {
    if (lastKey.current === initialKey) return
    lastKey.current = initialKey
    setState(toState(initial))
    setErrors({})
  }, [initial, initialKey])

  const dirty = !sameInput(toInput(state), initial)

  React.useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setState((s) => ({ ...s, [key]: value }))
    if (errors[key as string])
      setErrors(({ [key as string]: _, ...rest }) => rest)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = promptTemplateSchema.safeParse(toInput(state))
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const i of parsed.error.issues) next[i.path.join(".")] ??= i.message
      setErrors(next)
      setError(t.invalid)
      // bring the first invalid field into view (phones: the form is long)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()
      )
      return
    }
    setErrors({})
    setPending(true)
    try {
      const res = template
        ? await actions.update({ ...parsed.data, id: template.id })
        : await actions.create(parsed.data)
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {})
        setError(res.error)
        return
      }
      toast.success(res.message ?? (template ? t.saved : t.created))
      if (!template && "id" in (res.data as object)) {
        lastKey.current = JSON.stringify(KEYS.map((k) => parsed.data[k]))
        router.replace(promptHref((res.data as { id: string }).id))
      } else {
        router.refresh()
      }
    } catch {
      setError(common.networkError)
    } finally {
      setPending(false)
    }
  }

  const bodyLength = state.body.length

  return (
    // Tạo ảnh layout: content panels on the left (Biến thể gets its own column on 2xl), a sticky inspector on the right
    // (defaults + edit history) whose footer bar holds Huỷ + the brand "Lưu prompt mẫu"; phones: one column and the
    // same bar stuck to the bottom above the tab bar.
    <form
      id="prompt-template-form"
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_24rem]"
    >
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1 lg:gap-5">
        <Panel title={t.sections.basics} hint={t.sections.basicsHint}>
          <FieldGroup className="gap-4">
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="tpl-name">{f.name}</FieldLabel>
              <Input
                id="tpl-name"
                value={state.name}
                maxLength={PROMPT_NAME_MAX}
                placeholder={f.namePlaceholder}
                aria-invalid={errors.name ? true : undefined}
                onChange={(e) => set("name", e.target.value)}
                autoComplete="off"
              />
              <FieldError>{errors.name}</FieldError>
            </Field>
            <Field data-invalid={errors.description ? true : undefined}>
              <FieldLabel htmlFor="tpl-description">{f.description}</FieldLabel>
              <Input
                id="tpl-description"
                value={state.description}
                maxLength={PROMPT_DESCRIPTION_MAX}
                placeholder={f.descriptionPlaceholder}
                aria-invalid={errors.description ? true : undefined}
                onChange={(e) => set("description", e.target.value)}
                autoComplete="off"
              />
              <FieldError>{errors.description}</FieldError>
            </Field>
            <Field>
              <FieldLabel id="tpl-mode-label">{f.mode}</FieldLabel>
              <SegmentedControl
                value={state.mode}
                onValueChange={(v) => set("mode", v)}
                options={MODES.map((m) => ({
                  value: m,
                  label: t.modes[m],
                }))}
                ariaLabel={f.mode}
                fill="mobile"
              />
              <FieldDescription>{t.modeHints[state.mode]}</FieldDescription>
            </Field>
            <Field data-invalid={errors.tags ? true : undefined}>
              <FieldLabel htmlFor="tpl-tags">{f.tags}</FieldLabel>
              <TagPicker
                id="tpl-tags"
                options={PROMPT_TAGS}
                value={state.tags}
                onChange={(tags) => set("tags", tags)}
                max={PROMPT_TAGS_MAX}
                invalid={!!errors.tags}
              />
              <FieldError>{errors.tags}</FieldError>
            </Field>
          </FieldGroup>
        </Panel>

        <Panel title={t.sections.prompt} hint={t.sections.promptHint}>
          <Field data-invalid={errors.body ? true : undefined}>
            <FieldLabel htmlFor="tpl-body">{f.body}</FieldLabel>
            <Textarea
              id="tpl-body"
              value={state.body}
              maxLength={PROMPT_BODY_MAX}
              placeholder={f.bodyPlaceholder}
              aria-invalid={errors.body ? true : undefined}
              aria-describedby="tpl-body-count"
              className="max-h-[60dvh] min-h-40 text-[15px] leading-6 md:text-sm lg:min-h-52"
              spellCheck={false}
              onChange={(e) => set("body", e.target.value)}
            />
            <FieldDescription id="tpl-body-count" className="tabular-nums">
              {f.bodyCount(bodyLength, PROMPT_BODY_MAX)}
            </FieldDescription>
            <FieldError>{errors.body}</FieldError>
          </Field>
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2 lg:gap-5 2xl:col-start-2 2xl:row-start-1">
        <Panel
          title={t.sections.variations}
          hint={t.sections.variationsHint}
          aside={
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {t.variationCount(state.rows.filter((r) => r.text.trim()).length)}
            </span>
          }
        >
          <VariationsEditor
            rows={state.rows}
            onChange={(rows) => set("rows", rows)}
            errors={errors}
          />
        </Panel>
      </div>

      <Inspector
        label={t.sections.inspector}
        className="lg:col-start-2 lg:row-span-2 lg:row-start-1 2xl:col-start-3"
        bodyClassName="gap-0 p-0 lg:p-0"
        bar={
          <>
            <p
              className="min-w-0 flex-1 truncate text-sm font-medium text-muted-foreground max-sm:sr-only lg:basis-full"
              aria-live="polite"
            >
              {dirty ? common.saveBar.unsaved : tAssets.noChanges}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 sm:flex-none lg:flex-1"
              asChild
            >
              <Link href={PROMPTS_HREF}>{common.cancel}</Link>
            </Button>
            <Button
              type="submit"
              variant="brand"
              className="h-11 flex-[2] px-5 sm:flex-none lg:flex-[2]"
              disabled={pending || (!!template && !dirty)}
            >
              {pending && <Spinner aria-hidden />}
              {pending ? t.saving : t.save}
            </Button>
          </>
        }
      >
        {error && (
          <div className="border-b p-4 lg:p-5">
            <Alert variant="destructive" role="alert">
              <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
        )}
        <section aria-labelledby="tpl-defaults-title">
          <PanelHeader
            titleId="tpl-defaults-title"
            title={t.sections.defaults}
            hint={t.sections.defaultsHint}
          />
          <FieldGroup className="gap-4 p-4 lg:p-5">
            <Field data-invalid={errors.defaultCount ? true : undefined}>
              <FieldLabel htmlFor="tpl-count">{f.defaultCount}</FieldLabel>
              <Input
                id="tpl-count"
                inputMode="numeric"
                value={state.defaultCount}
                aria-invalid={errors.defaultCount ? true : undefined}
                className="max-w-32"
                onChange={(e) =>
                  set(
                    "defaultCount",
                    e.target.value.replace(/[^\d]/g, "").slice(0, 2)
                  )
                }
              />
              <FieldError>{errors.defaultCount}</FieldError>
            </Field>
            <Field>
              <FieldLabel id="tpl-aspect-label">{f.defaultAspect}</FieldLabel>
              <SegmentedControl
                value={state.defaultAspect}
                onValueChange={(v) => set("defaultAspect", v)}
                options={ASPECTS.map((a) => ({ value: a, label: a }))}
                ariaLabel={f.defaultAspect}
                fill="always"
              />
            </Field>
            <Field>
              <FieldLabel id="tpl-provider-label">{f.providerPref}</FieldLabel>
              <SegmentedControl
                value={state.providerPref}
                onValueChange={(v) => set("providerPref", v)}
                options={PROVIDERS.map((p) => ({
                  value: p,
                  label: t.providers[p],
                }))}
                ariaLabel={f.providerPref}
                fill="always"
                // 4 options do not fit the narrow side column of the desktop layout: 2 x 2 there
                className="lg:grid lg:grid-cols-2"
              />
            </Field>
            <SwitchTile
              id="tpl-active"
              label={f.active}
              description={f.activeHint}
              checked={state.active}
              onCheckedChange={(v) => set("active", v)}
            />
          </FieldGroup>
        </section>
        {template && (
          <section aria-labelledby="tpl-history-title">
            <PanelHeader
              titleId="tpl-history-title"
              title={t.history.title}
              hint={t.history.description}
              className="border-t"
            />
            <div className="p-4 lg:p-5">
              <PromptRevisionHistory
                templateId={template.id}
                revisions={revisions}
                restore={actions.restore}
                dirty={dirty}
              />
            </div>
          </section>
        )}
      </Inspector>
    </form>
  )
}
