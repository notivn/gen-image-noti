// Ported from giapducthang/topskill test/library/camera-profiles.test.ts@b958cc7.
// GEN-IMAGE additions at the end (VN time zone, future guard, device filter).

import { describe, it, expect } from "vitest"
import {
  CAMERA_BODIES,
  CAMERA_LENSES,
  PHONE_DEVICES,
  PHONE_DEVICE_OPTIONS,
  exifValuesFor,
  lensesForBody,
  maxApertureAt,
  pickDeviceProfile,
  pickExposure,
  pickPhoneProfileFrom,
  randomTakenAt,
  type DeviceProfile,
  type Rng,
} from "./camera-profiles"

/**
 * HỒ SƠ MÁY ẢNH / ĐIỆN THOẠI (09/2026).
 *
 * Metadata bịa mà mâu thuẫn thì TỆ HƠN không có metadata - nó tự tố cáo. Test
 * này chạy vài nghìn lượt bốc ngẫu nhiên rồi soi từng bộ số, vì lỗi ở đây không
 * bao giờ tự lộ ra: ảnh vẫn xuất bình thường, EXIF vẫn đọc được, chỉ là ai rành
 * nhìn vào thì thấy ngay ống Sony đang cắm trên thân Canon.
 */

/** Nguồn ngẫu nhiên tất định (mulberry32) - test phải lặp lại được. */
function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function sample(count: number, kind?: "camera" | "phone"): DeviceProfile[] {
  const rng = seeded(20260907)
  return Array.from({ length: count }, () => pickDeviceProfile(rng, kind))
}

const ALL = sample(4000)
const CAMERAS = sample(2000, "camera")
const PHONES = sample(2000, "phone")

describe("dữ liệu thiết bị", () => {
  it("mọi thân máy đều có ít nhất một ống lắp được", () => {
    // Thân không có ống nào là thân không bao giờ bốc ra được bộ hợp lệ.
    for (const body of CAMERA_BODIES) {
      expect(
        lensesForBody(body).length,
        `${body.model} không có ống nào`
      ).toBeGreaterThan(0)
    }
  })

  it("mọi chuỗi tên đều nằm trong bảng ASCII", () => {
    // Trường ASCII của EXIF là 7-bit. Chữ có dấu sẽ bị bộ ghi thay bằng "?",
    // tức tên máy hiện ra rác - phải chặn ngay từ dữ liệu.
    const strings = [
      ...CAMERA_BODIES.flatMap((b) => [b.make, b.model, ...(b.software ?? [])]),
      ...CAMERA_LENSES.flatMap((l) => [l.make, l.model]),
      ...PHONE_DEVICES.flatMap((p) => [
        p.make,
        p.model,
        ...(p.software ?? []),
        ...p.cameras.map((c) => c.label),
      ]),
    ]
    const bad = strings.filter((s) => s.length > 0 && !/^[\x20-\x7e]+$/.test(s))
    expect(bad).toEqual([])
  })

  it("dải tiêu cự và khẩu của ống khai đúng chiều", () => {
    for (const lens of CAMERA_LENSES) {
      expect(lens.focal[0], lens.model).toBeGreaterThan(0)
      expect(lens.focal[1], lens.model).toBeGreaterThanOrEqual(lens.focal[0])
      expect(lens.aperture[0], lens.model).toBeGreaterThan(0)
      // Zoom khẩu thay đổi thì đầu tele LUÔN khép hơn hoặc bằng đầu rộng.
      expect(lens.aperture[1], lens.model).toBeGreaterThanOrEqual(
        lens.aperture[0]
      )
    }
  })

  it("không có hai thân máy trùng model, không có hai ống trùng model", () => {
    expect(new Set(CAMERA_BODIES.map((b) => b.model)).size).toBe(
      CAMERA_BODIES.length
    )
    expect(new Set(CAMERA_LENSES.map((l) => l.model)).size).toBe(
      CAMERA_LENSES.length
    )
    expect(new Set(PHONE_DEVICES.map((p) => p.model)).size).toBe(
      PHONE_DEVICES.length
    )
  })

  it("đủ đa dạng để 'mỗi ảnh một máy' có nghĩa", () => {
    expect(CAMERA_BODIES.length).toBeGreaterThanOrEqual(20)
    expect(CAMERA_LENSES.length).toBeGreaterThanOrEqual(40)
    expect(PHONE_DEVICES.length).toBeGreaterThanOrEqual(10)
  })
})

describe("ràng buộc thân - ống - tiêu cự - khẩu", () => {
  it("ống LUÔN đúng ngàm của thân", () => {
    // Đây là ràng buộc số một: thân Canon RF không lắp được ống ngàm Sony E.
    for (const p of CAMERAS) {
      const body = CAMERA_BODIES.find((b) => b.model === p.model)
      expect(body, p.model).toBeDefined()
      const lens = CAMERA_LENSES.find((l) => l.model === p.lensModel)
      expect(lens, p.lensModel).toBeDefined()
      if (!body || !lens) continue
      const accepted = new Set([body.mount, ...(body.alsoAccepts ?? [])])
      expect(accepted.has(lens.mount), `${body.model} + ${lens.model}`).toBe(
        true
      )
    }
  })

  it("tiêu cự LUÔN nằm trong dải của chính ống đó", () => {
    for (const p of CAMERAS) {
      const lens = CAMERA_LENSES.find((l) => l.model === p.lensModel)
      if (!lens) continue
      expect(
        p.focalLength,
        `${lens.model} @ ${p.focalLength}mm`
      ).toBeGreaterThanOrEqual(lens.focal[0])
      expect(
        p.focalLength,
        `${lens.model} @ ${p.focalLength}mm`
      ).toBeLessThanOrEqual(lens.focal[1])
    }
  })

  it("khẩu KHÔNG BAO GIỜ lớn hơn khẩu lớn nhất của ống tại tiêu cự đang dùng", () => {
    // Ống f/4 mà ghi f/1.8 là điều vật lý không cho phép.
    for (const p of CAMERAS) {
      const lens = CAMERA_LENSES.find((l) => l.model === p.lensModel)
      if (!lens) continue
      const widest = maxApertureAt(lens, p.focalLength)
      expect(
        p.aperture + 0.011,
        `${lens.model} @ ${p.focalLength}mm f/${p.aperture}`
      ).toBeGreaterThanOrEqual(widest)
    }
  })

  it("tiêu cự quy đổi = tiêu cự thật nhân hệ số cắt", () => {
    for (const p of CAMERAS) {
      const body = CAMERA_BODIES.find((b) => b.model === p.model)
      if (!body) continue
      expect(p.focalLength35).toBe(Math.round(p.focalLength * body.crop))
    }
  })

  it("thân full-frame thì tiêu cự quy đổi bằng chính tiêu cự", () => {
    for (const p of CAMERAS) {
      const body = CAMERA_BODIES.find((b) => b.model === p.model)
      if (body?.crop !== 1) continue
      expect(p.focalLength35).toBe(p.focalLength)
    }
  })

  it("phần mềm ghi ra phải là một chuỗi có khai cho chính thân máy đó", () => {
    for (const p of CAMERAS) {
      const body = CAMERA_BODIES.find((b) => b.model === p.model)
      if (!body?.software || !p.software) continue
      expect(body.software).toContain(p.software)
    }
  })
})

describe("bộ ba phơi sáng hợp lý", () => {
  /** EV quy về ISO 100: log2(N^2/t) - log2(ISO/100). */
  const ev100 = (p: DeviceProfile) =>
    Math.log2((p.aperture * p.aperture) / (1 / p.shutterDenominator)) -
    Math.log2(p.iso / 100)

  it("KHÔNG sinh ra bộ số vô lý kiểu ISO 100 + 1/8000 + f/16", () => {
    // Bộ đó có EV100 khoảng 21 - sáng gấp 64 lần nắng gắt, tức ảnh đen kịt.
    // Ngoài đời EV100 nằm trong khoảng 4 (tối) tới 16 (nắng gắt trên tuyết).
    for (const p of ALL) {
      const ev = ev100(p)
      expect(
        ev,
        `${p.label}: f/${p.aperture} 1/${p.shutterDenominator} ISO${p.iso} -> EV${ev.toFixed(1)}`
      ).toBeGreaterThan(3)
      expect(
        ev,
        `${p.label}: f/${p.aperture} 1/${p.shutterDenominator} ISO${p.iso} -> EV${ev.toFixed(1)}`
      ).toBeLessThan(17)
    }
  })

  it("tốc độ nằm trong dải máy làm được", () => {
    for (const p of ALL) {
      expect(p.shutterDenominator).toBeGreaterThanOrEqual(4)
      expect(p.shutterDenominator).toBeLessThanOrEqual(8000)
    }
  })

  it("ISO và tốc độ đều rơi vào nấc chuẩn", () => {
    const isoStops = new Set([
      100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000,
      2500, 3200, 4000, 5000, 6400,
    ])
    const shutterStops = new Set([
      8000, 6400, 5000, 4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500,
      400, 320, 250, 200, 160, 125, 100, 80, 60, 50, 40, 30, 25, 20, 15, 13, 10,
      8, 6, 5, 4,
    ])
    for (const p of ALL) {
      expect(isoStops.has(p.iso), `ISO ${p.iso}`).toBe(true)
      expect(
        shutterStops.has(p.shutterDenominator),
        `1/${p.shutterDenominator}`
      ).toBe(true)
    }
  })

  it("khẩu cố định thì trả lại ĐÚNG con số đã truyền", () => {
    const rng = seeded(7)
    for (let i = 0; i < 500; i++) {
      expect(pickExposure(1.68, rng, true).aperture).toBe(1.68)
    }
  })
})

describe("điện thoại", () => {
  it("khẩu ghi ra đúng bằng khẩu của module đã chọn", () => {
    // Điện thoại không có lá khẩu - ghi một con số khác với thông số phần cứng
    // là điểm lệch mà ai tra máy đó cũng thấy.
    const known = new Set(
      PHONE_DEVICES.flatMap((p) => p.cameras.map((c) => c.aperture))
    )
    for (const p of PHONES)
      expect(known.has(p.aperture), `f/${p.aperture}`).toBe(true)
  })

  it("iPhone/Pixel ghi LensModel theo mẫu '<Model> <mô tả ống>'", () => {
    for (const p of PHONES) {
      const device = PHONE_DEVICES.find((d) => d.model === p.model)
      if (device?.lensPattern !== "apple") continue
      expect(p.lensModel?.startsWith(`${p.model} `)).toBe(true)
      expect(p.lensMake).toBe(p.make)
    }
  })

  it("Samsung KHÔNG ghi LensModel - đúng như máy thật", () => {
    for (const p of PHONES) {
      const device = PHONE_DEVICES.find((d) => d.model === p.model)
      if (device?.lensPattern !== "none") continue
      expect(p.lensModel).toBeUndefined()
      expect(p.lensMake).toBeUndefined()
    }
  })

  it("cặp tiêu cự thật / quy đổi khớp với module đã khai", () => {
    for (const p of PHONES) {
      const device = PHONE_DEVICES.find((d) => d.model === p.model)
      const cam = device?.cameras.find((c) => c.focalMm === p.focalLength)
      expect(cam, `${p.model} @ ${p.focalLength}mm`).toBeDefined()
      expect(p.focalLength35).toBe(cam?.focal35)
    }
  })
})

describe("quy về giá trị EXIF", () => {
  const profile = pickDeviceProfile(seeded(1), "camera")

  it("kích thước lấy ĐÚNG số truyền vào, không lấy độ phân giải của máy", () => {
    // Ghi độ phân giải gốc của thân máy trong khi ảnh chỉ 1920px là tự mâu thuẫn.
    const v = exifValuesFor({
      profile,
      width: 1920,
      height: 1080,
      takenAt: new Date(),
    })
    expect(v.width).toBe(1920)
    expect(v.height).toBe(1080)
  })

  it("tốc độ ra phân số 1/x, khẩu và tiêu cự ra phân số đọc lại đúng", () => {
    const v = exifValuesFor({
      profile,
      width: 100,
      height: 100,
      takenAt: new Date(),
    })
    expect(v.exposureTime[0]).toBe(1)
    expect(v.exposureTime[1]).toBe(profile.shutterDenominator)
    expect(v.fNumber[0] / v.fNumber[1]).toBeCloseTo(profile.aperture, 5)
    expect(v.focalLength[0] / v.focalLength[1]).toBeCloseTo(
      profile.focalLength,
      5
    )
  })

  it("mẫu số của mọi phân số khác 0", () => {
    // Mẫu 0 làm trình đọc chia cho 0 - có nơi hiện NaN, có nơi coi file hỏng.
    for (const p of ALL.slice(0, 200)) {
      const v = exifValuesFor({
        profile: p,
        width: 800,
        height: 600,
        takenAt: new Date(),
      })
      expect(v.exposureTime[1]).toBeGreaterThan(0)
      expect(v.fNumber[1]).toBeGreaterThan(0)
      expect(v.focalLength[1]).toBeGreaterThan(0)
    }
  })
})

describe("mốc thời gian chụp", () => {
  it("nằm trong khoảng ngày đã cho và luôn ở quá khứ", () => {
    const rng = seeded(42)
    const now = Date.now()
    for (let i = 0; i < 500; i++) {
      const d = randomTakenAt(rng, 30)
      expect(d.getTime()).toBeLessThanOrEqual(now + 24 * 60 * 60 * 1000)
      expect(now - d.getTime()).toBeLessThan(32 * 24 * 60 * 60 * 1000)
    }
  })

  it("giờ chụp rơi vào ban ngày", () => {
    // Cả lô ảnh sản phẩm chụp lúc 3h sáng là một điểm lệch không cần thiết.
    const rng = seeded(99)
    for (let i = 0; i < 500; i++) {
      const h = randomTakenAt(rng, 30).getHours()
      expect(h).toBeGreaterThanOrEqual(7)
      expect(h).toBeLessThanOrEqual(20)
    }
  })

  it("tham số thứ tự đẩy mốc giờ đi, để cả lô không trùng khít", () => {
    const base = randomTakenAt(seeded(5), 30, 0)
    const later = randomTakenAt(seeded(5), 30, 3)
    expect(later.getTime()).toBeGreaterThan(base.getTime())
  })
})

describe("GEN-IMAGE: mốc giờ theo múi VN và lô không trùng giây", () => {
  const now = new Date(Date.UTC(2026, 11, 9, 1, 30, 0)) // 08:30 giờ VN
  const VN = 420
  const DAY = 24 * 60 * 60 * 1000

  it("giờ địa phương VN luôn 7h-20h59, bất kể TZ của tiến trình", () => {
    const rng = seeded(1234)
    for (let i = 0; i < 1000; i++) {
      const d = randomTakenAt(rng, 30, 0, { now, utcOffsetMinutes: VN })
      const vnHour = new Date(d.getTime() + VN * 60_000).getUTCHours()
      expect(vnHour).toBeGreaterThanOrEqual(7)
      expect(vnHour).toBeLessThanOrEqual(20)
    }
  })

  it("không bao giờ ở tương lai, kể cả daysBack = 0 lúc sáng sớm", () => {
    const rng = seeded(77)
    for (let i = 0; i < 1000; i++) {
      const days = i % 2 === 0 ? 0 : 30
      const d = randomTakenAt(rng, days, 19, { now, utcOffsetMinutes: VN })
      expect(d.getTime()).toBeLessThanOrEqual(now.getTime())
      expect(now.getTime() - d.getTime()).toBeLessThan((days + 2) * DAY)
    }
  })

  it("cùng seed lô: 20 ảnh tăng dần, không trùng giây", () => {
    for (const seed of [1, 2, 3, 99, 20261209]) {
      const times = Array.from({ length: 20 }, (_, k) =>
        randomTakenAt(seeded(seed), 30, k, {
          now,
          utcOffsetMinutes: VN,
        }).getTime()
      )
      const seconds = new Set(times.map((t) => Math.floor(t / 1000)))
      expect(seconds.size).toBe(20)
      for (let k = 1; k < times.length; k++) {
        expect(times[k]!).toBeGreaterThan(times[k - 1]!)
      }
    }
  })
})

describe("GEN-IMAGE: chọn điện thoại theo danh sách admin bật", () => {
  it("PHONE_DEVICE_OPTIONS dùng model làm id, đủ máy", () => {
    expect(PHONE_DEVICE_OPTIONS.map((o) => o.id)).toEqual(
      PHONE_DEVICES.map((d) => d.model)
    )
  })

  it("chỉ bốc trong các máy được bật", () => {
    const rng = seeded(5)
    const allowed = ["iPhone 15 Pro", "SM-S928B"]
    for (let i = 0; i < 300; i++) {
      const p = pickPhoneProfileFrom(rng, allowed)
      expect(allowed).toContain(p.model)
      expect(p.kind).toBe("phone")
    }
  })

  it("danh sách rỗng hoặc toàn id lạ thì bốc trong tất cả", () => {
    const rng = seeded(6)
    const seen = new Set<string>()
    for (let i = 0; i < 500; i++) {
      seen.add(
        pickPhoneProfileFrom(rng, i % 2 ? [] : ["khong-co-may-nay"]).model
      )
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})
