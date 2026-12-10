import { describe, expect, it } from "vitest"

import { parseSetting, SETTING_KEYS, settingDefault } from "./app-settings"

describe("app settings defaults", () => {
  it("giá trị mặc định khi chưa có dòng nào", () => {
    expect(settingDefault("team_can_view")).toBe(true)
    expect(settingDefault("chatgpt_hide_image_chats")).toBe(true)
    expect(settingDefault("require_2fa_admin")).toBe(false)
    expect(settingDefault("session_max_hours")).toBe(12)
    expect(settingDefault("image_processing")).toEqual({
      jpgQuality: 95,
      keepMaster: true,
      phoneDevices: null,
      exifDaysBack: 30,
      maxUploadEdge: 4096,
      watermarkRemoval: true,
      synthidRemoval: false,
      retentionDays: null,
    })
    expect(settingDefault("update_state").latestVersion).toBeNull()
  })

  it("mọi khoá đều đọc được khi DB trống", () => {
    for (const k of SETTING_KEYS) expect(() => settingDefault(k)).not.toThrow()
  })

  it("giá trị lưu sai thì từng trường quay về mặc định, trường đúng được giữ", () => {
    expect(
      parseSetting("image_processing", {
        jpgQuality: 300,
        keepMaster: false,
        phoneDevices: ["iphone-15"],
      })
    ).toEqual({
      jpgQuality: 95,
      keepMaster: false,
      phoneDevices: ["iphone-15"],
      exifDaysBack: 30,
      maxUploadEdge: 4096,
      watermarkRemoval: true,
      synthidRemoval: false,
      retentionDays: null,
    })
    expect(parseSetting("image_processing", "rác")).toMatchObject({
      jpgQuality: 95,
    })
    expect(parseSetting("team_can_view", "yes")).toBe(true)
    expect(parseSetting("team_can_view", false)).toBe(false)
  })
})
