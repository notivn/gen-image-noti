import { describe, expect, it } from "vitest"

import { ACTIVITY_ACTIONS } from "@/server/db/enums"

import { account } from "./account"

describe("account.activity.actions", () => {
  it("has a Vietnamese label for every activity action", () => {
    const missing = ACTIVITY_ACTIONS.filter((a) => !account.activity.actions[a])
    expect(missing).toEqual([])
  })
})
