// Product photos of "Ghép UGC" batches (generation_batch_products, ugc-compose.md "Nhiều sản phẩm"). One reader for the
// runner, the Studio pre-fill and the library: a batch without rows (created before 0.1.6, or on an older version
// after a rollback) falls back to its single generation_batches.product_asset_id / product_mask_asset_id.
// Framework-free (web + worker).
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm"

import { db, type DbOrTx } from "@/server/db"
import { generationBatchProducts, generationBatches } from "@/server/db/schema"

export interface BatchProduct {
  position: number
  assetId: string
  maskAssetId: string | null
  /** optional short name given by the user ("áo sơ mi trắng") */
  label: string | null
}

/** Products of each compose batch, in position order. Batches with none (feedback mode) are absent from the map. */
export async function listBatchProducts(
  batchIds: readonly string[],
  tx: DbOrTx = db
): Promise<Map<string, BatchProduct[]>> {
  const out = new Map<string, BatchProduct[]>()
  if (batchIds.length === 0) return out
  const ids = [...new Set(batchIds)]
  const rows = await tx
    .select({
      batchId: generationBatchProducts.batchId,
      position: generationBatchProducts.position,
      assetId: generationBatchProducts.assetId,
      maskAssetId: generationBatchProducts.maskAssetId,
      label: generationBatchProducts.label,
    })
    .from(generationBatchProducts)
    .where(inArray(generationBatchProducts.batchId, ids))
    .orderBy(
      asc(generationBatchProducts.batchId),
      asc(generationBatchProducts.position)
    )
  for (const { batchId, ...p } of rows) {
    const list = out.get(batchId) ?? []
    list.push(p)
    out.set(batchId, list)
  }
  const legacy = ids.filter((id) => !out.has(id))
  if (legacy.length > 0) {
    const old = await tx
      .select({
        id: generationBatches.id,
        assetId: generationBatches.productAssetId,
        maskAssetId: generationBatches.productMaskAssetId,
      })
      .from(generationBatches)
      .where(
        and(
          inArray(generationBatches.id, legacy),
          eq(generationBatches.mode, "compose"),
          isNotNull(generationBatches.productAssetId)
        )
      )
    for (const b of old)
      out.set(b.id, [
        {
          position: 0,
          assetId: b.assetId!,
          maskAssetId: b.maskAssetId,
          label: null,
        },
      ])
  }
  return out
}

/** Products of one batch ([] for feedback batches). */
export async function getBatchProducts(
  batchId: string,
  tx: DbOrTx = db
): Promise<BatchProduct[]> {
  return (await listBatchProducts([batchId], tx)).get(batchId) ?? []
}
