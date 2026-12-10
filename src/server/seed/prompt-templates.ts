// Starter prompt templates (product.md §4.6) and the idempotent, race-safe "seed on first visit" that inserts them.
// Prompts are English (models follow it best); names and descriptions are Vietnamese for the team. The texts ask for
// a realistic everyday phone photo of a Vietnamese customer and keep the product identical to the reference; they make
// no claim about hiding that an image is AI-made (AGENTS.md rule 4). No {{placeholders}}: the prompt builder appends the
// user's note, the UGC scene and the aspect sentence itself when a body does not place them.
//
//   await ensurePromptTemplatesSeeded()   // pages call it; cheap no-op once anything exists
//
// Framework-free (no next/*): also usable from scripts and the worker.
import { count, like, sql } from "drizzle-orm"

import { logActivity, SYSTEM_ACTOR } from "@/server/audit/activity"
import { db, withTx, type DbOrTx } from "@/server/db"
import type { AspectRatio, GenerationMode } from "@/server/db/enums"
import {
  activityLog,
  promptTemplateRevisions,
  promptTemplates,
} from "@/server/db/schema"

export interface SeedPromptTemplate {
  /** stable key, stored in the activity log metadata (never shown) */
  key: string
  mode: GenerationMode
  name: string
  description: string
  body: string
  variations: string[]
  defaultCount: number
  defaultAspect: AspectRatio
}

export const KEEP_PRODUCT =
  "Keep the product exactly as in the reference image: same shape, exact original colors (no recoloring, no other color variant), materials, label layout and brand text. Do not add, translate or invent any text, logo or sticker."
export const PHONE_LOOK =
  "It must look like an ordinary photo taken with a smartphone camera: natural light, true-to-life colors, real skin and fabric texture, slight imperfections in framing, no studio lighting, no beauty filter, no text overlay, no watermark, no border."

export const SEED_PROMPT_TEMPLATES: readonly SeedPromptTemplate[] = [
  {
    key: "feedback-cosmetics-hand",
    mode: "feedback",
    name: "Feedback mỹ phẩm - cầm tay",
    description:
      "Khách cầm sản phẩm skincare, son, nước hoa khoe sau khi nhận hàng.",
    body: `A candid photo taken by a Vietnamese woman showing the cosmetic product from the reference image in her hand, right after receiving her online order. ${KEEP_PRODUCT} Everyday Vietnamese home or office setting. ${PHONE_LOOK}`,
    variations: [
      "close-up of the product held between fingers in front of a bathroom mirror, soft morning light",
      "product held over a wooden dressing table with a few other skincare items slightly out of focus",
      "hand holding the product next to a laptop on an office desk, daylight from a window",
      "product resting in an open palm, warm evening lamp light in a bedroom",
      "product held near the face, only chin and shoulder visible, natural daylight",
      "product on a bedsheet next to a phone and a hair clip, top-down shot",
      "hand with simple manicure holding the product outdoors on a balcony with plants",
      "product held in front of a motorbike seat in the parking area of an apartment building",
    ],
    defaultCount: 4,
    defaultAspect: "4:5",
  },
  {
    key: "feedback-household",
    mode: "feedback",
    name: "Feedback đồ gia dụng - trong nhà",
    description:
      "Sản phẩm đặt hoặc đang dùng trong bếp, phòng khách của gia đình Việt.",
    body: `A real customer photo of the household product from the reference image in use inside a typical Vietnamese home (apartment or tube house). ${KEEP_PRODUCT} Show realistic scale and a lived-in background. ${PHONE_LOOK}`,
    variations: [
      "on a tiled kitchen counter next to a rice cooker and a dish rack, afternoon light",
      "being used by a hand in a small kitchen, slight motion, ceiling light",
      "on a wooden coffee table in a living room with a sofa in the background",
      "on the floor of a bright room next to its opened shipping box",
      "close-up of the product details with a hand pointing at a feature",
      "on a balcony shelf with potted plants, natural daylight",
      "in a bathroom on a sink counter, cool white light",
      "wide shot of the room showing where the product is placed, evening warm light",
    ],
    defaultCount: 4,
    defaultAspect: "1:1",
  },
  {
    key: "feedback-fashion",
    mode: "feedback",
    name: "Feedback thời trang - mặc thử",
    description:
      "Khách mặc hoặc cầm quần áo, túi, giày chụp khoe sau khi nhận.",
    body: `A casual customer photo of a young Vietnamese person wearing or holding the fashion item from the reference image. ${KEEP_PRODUCT} Fabric folds, stitching and fit should look natural on a real body. The face may be partly out of frame or turned away. ${PHONE_LOOK}`,
    variations: [
      "mirror shot in a bedroom, full body, phone partly covering the face",
      "half body shot standing at a cafe entrance, daylight",
      "item laid flat on a bed next to the opened package, top-down",
      "walking on a sidewalk in Ho Chi Minh City, slightly blurred background",
      "close-up of the material and details held in hand near a window",
      "sitting on a motorbike, outfit visible, overcast daylight",
      "standing in an office corridor, waist-up, fluorescent light",
      "back view showing the fit, in a small apartment living room",
    ],
    defaultCount: 4,
    defaultAspect: "3:4",
  },
  {
    key: "feedback-food",
    mode: "feedback",
    name: "Feedback thực phẩm - bàn ăn",
    description:
      "Đồ ăn, đồ uống, đặc sản bày trên bàn ăn gia đình hoặc văn phòng.",
    body: `A real customer photo of the food or drink product from the reference image, served or opened at a Vietnamese family meal or office snack time. ${KEEP_PRODUCT} The food should look appetizing but real, with crumbs, condensation or steam where natural. ${PHONE_LOOK}`,
    variations: [
      "on a family dinner table with rice bowls and chopsticks, warm ceiling light",
      "opened package on an office desk next to a cup of iced coffee",
      "hand holding a piece of the food near the package, close-up",
      "on a low table at a Tet gathering with fruit and tea cups",
      "top-down shot on a picnic mat at a park, daylight",
      "in a small kitchen just after opening the box, product partly unpacked",
      "glass or bowl served with the product package beside it, cafe table",
      "kids' hands reaching for the snack on a living room table",
    ],
    defaultCount: 4,
    defaultAspect: "1:1",
  },
  {
    key: "feedback-unbox",
    mode: "feedback",
    name: "Unbox - mở hộp nhận hàng",
    description:
      "Khoảnh khắc mở gói hàng giao tận nhà, có hộp và bọc chống sốc.",
    body: `An unboxing photo taken by a Vietnamese customer who just received the product from the reference image from a delivery driver. ${KEEP_PRODUCT} Include a realistic shipping box or poly mailer, bubble wrap or paper filling. ${PHONE_LOOK}`,
    variations: [
      "box opened on the living room floor, product lifted out with one hand",
      "top-down shot on a bed: open box, product, bubble wrap and a box cutter",
      "at the front door of a tube house, package on the doorstep, daylight",
      "on an office desk, coworker's hand visible, fluorescent light",
      "product still half wrapped, close-up of hands removing the wrap",
      "all items from the box laid out neatly on a table",
      "on the seat of a motorbike just after pickup, afternoon sun",
    ],
    defaultCount: 4,
    defaultAspect: "4:5",
  },
  {
    key: "feedback-mirror-selfie",
    mode: "feedback",
    name: "Selfie gương",
    description:
      "Selfie trước gương cầm sản phẩm, kiểu ảnh khách hay gửi qua Zalo.",
    body: `A mirror selfie of a young Vietnamese person holding the product from the reference image so it is clearly visible. ${KEEP_PRODUCT} The phone is visible in the mirror and may hide part of the face. Real room behind (bedroom, elevator, shop fitting room). ${PHONE_LOOK}`,
    variations: [
      "bedroom wardrobe mirror, evening warm lamp light",
      "apartment elevator mirror, cool light, product held at chest height",
      "bathroom mirror with slight steam, morning",
      "full length mirror in a hallway, casual outfit",
      "gym mirror after a workout, product in the free hand",
      "office restroom mirror, product held next to the face",
    ],
    defaultCount: 4,
    defaultAspect: "9:16",
  },
  {
    key: "compose-ugc-in-hand",
    mode: "compose",
    name: "UGC - nhân vật cầm sản phẩm",
    description:
      "Ghép nhân vật trong Kho cầm đồ vật, ảnh tự nhiên như khách tự chụp.",
    body: `Create a natural user-generated photo where the person from the character reference image is holding and using the product from the product reference image. Keep the person's face, hair and body type consistent with the character reference. ${KEEP_PRODUCT} ${PHONE_LOOK}`,
    variations: [
      "selfie angle, arm extended, product next to the face",
      "a friend takes the photo, half body, person smiling at the product",
      "close-up of hands using the product, face partly visible",
      "person sitting at a cafe table showing the product to the camera",
      "person at home on the sofa, product in hand, relaxed pose",
      "outdoor street scene in Vietnam, person holding the product while walking",
    ],
    defaultCount: 4,
    defaultAspect: "4:5",
  },
  {
    key: "compose-ugc-review",
    mode: "compose",
    name: "UGC - review tại nhà",
    description:
      "Nhân vật đang dùng thử và review sản phẩm trong nhà, như ảnh cắt từ video.",
    body: `A frame that looks like it was taken from a casual smartphone review video: the person from the character reference image is trying the product from the product reference image at home and talking to the camera. Keep the person consistent with the character reference. ${KEEP_PRODUCT} ${PHONE_LOOK}`,
    variations: [
      "phone on a tripod in front of a desk, ring light off, natural window light",
      "person holding the product up to the lens, slight motion blur",
      "kitchen counter review, product in use",
      "bedroom review sitting on the bed, warm lamp",
      "before and after moment, person pointing at the result",
    ],
    defaultCount: 4,
    defaultAspect: "9:16",
  },
]

/** advisory lock key of the seed (pg_advisory_xact_lock, transaction scoped) */
const SEED_LOCK_KEY = 7373811

/**
 * Inserts SEED_PROMPT_TEMPLATES (+ one revision each, + an activity row each) when the table is empty AND no
 * prompt template was ever created / deleted before (activity log): an admin who deleted every template does not get
 * them back. Serialised with an advisory lock, so concurrent first visits seed once. Returns how many were inserted.
 */
export async function ensurePromptTemplatesSeeded(): Promise<number> {
  // fast path without a transaction: any row -> nothing to do
  const any = await db
    .select({ id: promptTemplates.id })
    .from(promptTemplates)
    .limit(1)
  if (any.length > 0) return 0
  return withTx(seedPromptTemplatesInTx)
}

/** The locked check + insert of ensurePromptTemplatesSeeded, inside the caller's transaction. */
export async function seedPromptTemplatesInTx(tx: DbOrTx): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(${SEED_LOCK_KEY})`)
  const [again] = await tx.select({ n: count() }).from(promptTemplates)
  if ((again?.n ?? 0) > 0) return 0
  const [history] = await tx
    .select({ n: count() })
    .from(activityLog)
    .where(like(activityLog.action, "prompt_template.%"))
  if ((history?.n ?? 0) > 0) return 0
  return insertSeed(tx)
}

async function insertSeed(tx: DbOrTx): Promise<number> {
  let sort = 0
  for (const s of SEED_PROMPT_TEMPLATES) {
    const [row] = await tx
      .insert(promptTemplates)
      .values({
        mode: s.mode,
        name: s.name,
        description: s.description,
        body: s.body,
        variations: [...s.variations],
        defaultCount: s.defaultCount,
        defaultAspect: s.defaultAspect,
        providerPref: "auto",
        active: true,
        sort: sort++,
      })
      .returning({ id: promptTemplates.id })
    await tx.insert(promptTemplateRevisions).values({
      templateId: row!.id,
      body: s.body,
      variations: [...s.variations],
    })
    await logActivity(tx, {
      actor: SYSTEM_ACTOR,
      action: "prompt_template.create",
      target: { type: "prompt_template", id: row!.id, label: s.name },
      metadata: { seed: s.key },
    })
  }
  return SEED_PROMPT_TEMPLATES.length
}
