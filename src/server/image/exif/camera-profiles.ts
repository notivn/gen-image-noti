// Ported from giapducthang/topskill src/lib/tools/camera-profiles.ts@b958cc7 (pure: no DOM,
// no Node API). Project changes are marked "GEN-IMAGE:".

/**
 * BỘ HỒ SƠ MÁY ẢNH / ĐIỆN THOẠI cho tính năng "thay metadata giả" (09/2026).
 *
 * Nơi này lo TOÀN BỘ việc chọn ngẫu nhiên và giữ cho các con số hợp lý với nhau;
 * `exif-writer.ts` chỉ nhận kết quả đã chốt rồi ghi ra byte.
 *
 * VÌ SAO PHẢI RÀNG BUỘC CHỨ KHÔNG RANDOM TỰ DO: metadata bịa mà mâu thuẫn thì
 * TỆ HƠN không có metadata - nó tự tố cáo. Bốn ràng buộc bắt buộc, đều có test:
 *   1. Ống kính phải đúng NGÀM của thân máy (thân Canon RF không lắp được ống
 *      ngàm Sony E).
 *   2. Tiêu cự phải nằm trong dải của chính ống đó.
 *   3. Khẩu độ không được lớn hơn khẩu lớn nhất của ống tại tiêu cự đang dùng.
 *   4. ISO / tốc độ / khẩu phải là một bộ phơi sáng đúng (xem `pickExposure`).
 *
 * CHUỖI TÊN LÀ THỨ QUYẾT ĐỊNH ĐỘ THẬT. Mỗi hãng ghi một kiểu và không hãng nào
 * giống hãng nào: Canon ghi `Canon` + `Canon EOS R6m2` (lặp lại chữ Canon),
 * Nikon ghi `NIKON CORPORATION` + `NIKON Z 6_2` (gạch dưới, không phải chữ II),
 * Sony ghi `SONY` + mã `ILCE-7M4` chứ không phải tên thương mại "A7 IV",
 * Samsung ghi `samsung` viết thường. Sửa mấy chuỗi này cho "đẹp" là hỏng.
 *
 * THÊM THIẾT BỊ MỚI: chỉ nối vào mảng. Nhưng phải LẤY CHUỖI TỪ FILE THẬT (mở
 * một tấm ảnh do chính máy đó chụp rồi đọc EXIF), đừng suy đoán mã model - mã
 * đoán sai là đúng thứ người rành nhìn ra ngay.
 *
 * File THUẦN: không đụng DOM, không đụng Node API.
 */

import type { ExifValues, Rational } from "./exif-writer"

/* ------------------------------------------------------------------ *
 * Kiểu dữ liệu
 * ------------------------------------------------------------------ */

/** Ngàm ống kính. Thân và ống chỉ ghép được khi trùng ngàm. */
export type Mount =
  "RF" | "RF-S" | "EF" | "F" | "Z" | "Z-DX" | "E" | "E-APSC" | "X" | "MFT" | "L"

export type CameraBody = {
  make: string
  model: string
  mount: Mount
  /** Ngàm phụ lắp được lên thân này (RF lắp được cả ống RF-S...). */
  alsoAccepts?: readonly Mount[]
  /** Hệ số cắt: 1 = full-frame, 1.5 APS-C, 1.6 APS-C Canon, 2 Micro 4/3. */
  crop: number
  /** Độ phân giải gốc của cảm biến. */
  resolution: readonly [number, number]
  software?: readonly string[]
}

export type CameraLens = {
  make: string
  model: string
  mount: Mount
  /** Dải tiêu cự [rộng nhất, dài nhất] mm. Ống một tiêu cự thì hai số bằng nhau. */
  focal: readonly [number, number]
  /** Khẩu lớn nhất ở [đầu rộng, đầu tele]. Ống khẩu cố định thì hai số bằng nhau. */
  aperture: readonly [number, number]
}

export type PhoneCamera = {
  /** Phần mô tả ống, ghép sau tên máy để thành LensModel. */
  label: string
  /** Tiêu cự thật của module (mm). */
  focalMm: number
  aperture: number
  /** Tiêu cự quy đổi full-frame. */
  focal35: number
}

export type PhoneDevice = {
  make: string
  model: string
  /** Tên hiển thị cho người dùng chọn (mã model không ai đọc được). */
  label: string
  cameras: readonly PhoneCamera[]
  resolution: readonly [number, number]
  software?: readonly string[]
  /**
   * Cách hãng ghi trường LensModel:
   *  - "apple": "<Model> <label>" (vd "iPhone 15 Pro back triple camera 6.765mm f/1.78")
   *  - "none": hãng không ghi LensModel (Samsung phần lớn máy)
   */
  lensPattern: "apple" | "none"
}

/* ------------------------------------------------------------------ *
 * Thân máy
 * ------------------------------------------------------------------ */

export const CAMERA_BODIES: readonly CameraBody[] = [
  // --- Canon ngàm RF (full-frame) ---
  {
    make: "Canon",
    model: "Canon EOS R5",
    mount: "RF",
    alsoAccepts: ["RF-S"],
    crop: 1,
    resolution: [8192, 5464],
    software: ["Firmware Version 1.9.0", "Adobe Lightroom 14.2"],
  },
  {
    make: "Canon",
    model: "Canon EOS R6m2",
    mount: "RF",
    alsoAccepts: ["RF-S"],
    crop: 1,
    resolution: [6000, 4000],
    software: ["Firmware Version 1.5.0"],
  },
  {
    make: "Canon",
    model: "Canon EOS R8",
    mount: "RF",
    alsoAccepts: ["RF-S"],
    crop: 1,
    resolution: [6000, 4000],
    software: ["Firmware Version 1.4.0"],
  },
  // --- Canon ngàm RF-S (APS-C) ---
  {
    make: "Canon",
    model: "Canon EOS R7",
    mount: "RF-S",
    alsoAccepts: ["RF"],
    crop: 1.6,
    resolution: [6960, 4640],
    software: ["Firmware Version 1.6.0"],
  },
  {
    make: "Canon",
    model: "Canon EOS R50",
    mount: "RF-S",
    alsoAccepts: ["RF"],
    crop: 1.6,
    resolution: [6000, 4000],
  },
  // --- Canon ngàm EF ---
  {
    make: "Canon",
    model: "Canon EOS 5D Mark IV",
    mount: "EF",
    crop: 1,
    resolution: [6720, 4480],
    software: [
      "Firmware Version 1.4.0",
      "Adobe Photoshop Lightroom Classic 13.5",
    ],
  },
  {
    make: "Canon",
    model: "Canon EOS 6D Mark II",
    mount: "EF",
    crop: 1,
    resolution: [6240, 4160],
  },

  // --- Nikon ngàm Z ---
  {
    make: "NIKON CORPORATION",
    model: "NIKON Z 6_2",
    mount: "Z",
    alsoAccepts: ["Z-DX"],
    crop: 1,
    resolution: [6048, 4024],
    software: ["Ver.1.60"],
  },
  {
    make: "NIKON CORPORATION",
    model: "NIKON Z 7_2",
    mount: "Z",
    alsoAccepts: ["Z-DX"],
    crop: 1,
    resolution: [8256, 5504],
    software: ["Ver.1.51"],
  },
  {
    make: "NIKON CORPORATION",
    model: "NIKON Z 8",
    mount: "Z",
    alsoAccepts: ["Z-DX"],
    crop: 1,
    resolution: [8256, 5504],
    software: ["Ver.2.10"],
  },
  {
    make: "NIKON CORPORATION",
    model: "NIKON Z f",
    mount: "Z",
    alsoAccepts: ["Z-DX"],
    crop: 1,
    resolution: [6048, 4032],
  },
  {
    make: "NIKON CORPORATION",
    model: "NIKON Z 50",
    mount: "Z-DX",
    alsoAccepts: ["Z"],
    crop: 1.5,
    resolution: [5568, 3712],
  },
  // --- Nikon ngàm F ---
  {
    make: "NIKON CORPORATION",
    model: "NIKON D850",
    mount: "F",
    crop: 1,
    resolution: [8256, 5504],
    software: ["Ver.1.20"],
  },
  {
    make: "NIKON CORPORATION",
    model: "NIKON D780",
    mount: "F",
    crop: 1,
    resolution: [6048, 4024],
  },

  // --- Sony ngàm E (full-frame) ---
  {
    make: "SONY",
    model: "ILCE-7M4",
    mount: "E",
    alsoAccepts: ["E-APSC"],
    crop: 1,
    resolution: [7008, 4672],
    software: ["ILCE-7M4 v2.00"],
  },
  {
    make: "SONY",
    model: "ILCE-7RM5",
    mount: "E",
    alsoAccepts: ["E-APSC"],
    crop: 1,
    resolution: [9504, 6336],
    software: ["ILCE-7RM5 v2.01"],
  },
  {
    make: "SONY",
    model: "ILCE-7CM2",
    mount: "E",
    alsoAccepts: ["E-APSC"],
    crop: 1,
    resolution: [7008, 4672],
  },
  {
    make: "SONY",
    model: "ILCE-1",
    mount: "E",
    alsoAccepts: ["E-APSC"],
    crop: 1,
    resolution: [8640, 5760],
  },
  // --- Sony ngàm E (APS-C) ---
  {
    make: "SONY",
    model: "ILCE-6700",
    mount: "E-APSC",
    alsoAccepts: ["E"],
    crop: 1.5,
    resolution: [6192, 4128],
  },
  {
    make: "SONY",
    model: "ILCE-6400",
    mount: "E-APSC",
    alsoAccepts: ["E"],
    crop: 1.5,
    resolution: [6000, 4000],
  },

  // --- Fujifilm ngàm X ---
  {
    make: "FUJIFILM",
    model: "X-T5",
    mount: "X",
    crop: 1.5,
    resolution: [7728, 5152],
    software: ["Digital Camera X-T5 Ver3.00"],
  },
  {
    make: "FUJIFILM",
    model: "X-T4",
    mount: "X",
    crop: 1.5,
    resolution: [6240, 4160],
    software: ["Digital Camera X-T4 Ver1.60"],
  },
  {
    make: "FUJIFILM",
    model: "X-S20",
    mount: "X",
    crop: 1.5,
    resolution: [6240, 4160],
  },

  // --- Micro 4/3 ---
  {
    make: "Panasonic",
    model: "DC-GH6",
    mount: "MFT",
    crop: 2,
    resolution: [5776, 4336],
  },
  {
    make: "OM Digital Solutions",
    model: "OM-5",
    mount: "MFT",
    crop: 2,
    resolution: [5184, 3888],
  },

  // --- Ngàm L ---
  {
    make: "Panasonic",
    model: "DC-S5M2",
    mount: "L",
    crop: 1,
    resolution: [6000, 4000],
  },
]

/* ------------------------------------------------------------------ *
 * Ống kính
 * ------------------------------------------------------------------ */

export const CAMERA_LENSES: readonly CameraLens[] = [
  // --- Canon RF ---
  {
    make: "Canon",
    model: "RF24-70mm F2.8 L IS USM",
    mount: "RF",
    focal: [24, 70],
    aperture: [2.8, 2.8],
  },
  {
    make: "Canon",
    model: "RF24-105mm F4 L IS USM",
    mount: "RF",
    focal: [24, 105],
    aperture: [4, 4],
  },
  {
    make: "Canon",
    model: "RF70-200mm F2.8 L IS USM",
    mount: "RF",
    focal: [70, 200],
    aperture: [2.8, 2.8],
  },
  {
    make: "Canon",
    model: "RF50mm F1.2 L USM",
    mount: "RF",
    focal: [50, 50],
    aperture: [1.2, 1.2],
  },
  {
    make: "Canon",
    model: "RF85mm F1.2 L USM",
    mount: "RF",
    focal: [85, 85],
    aperture: [1.2, 1.2],
  },
  {
    make: "Canon",
    model: "RF35mm F1.8 MACRO IS STM",
    mount: "RF",
    focal: [35, 35],
    aperture: [1.8, 1.8],
  },
  {
    make: "Canon",
    model: "RF16mm F2.8 STM",
    mount: "RF",
    focal: [16, 16],
    aperture: [2.8, 2.8],
  },
  {
    make: "Canon",
    model: "RF100-500mm F4.5-7.1 L IS USM",
    mount: "RF",
    focal: [100, 500],
    aperture: [4.5, 7.1],
  },
  // --- Canon RF-S ---
  {
    make: "Canon",
    model: "RF-S18-150mm F3.5-6.3 IS STM",
    mount: "RF-S",
    focal: [18, 150],
    aperture: [3.5, 6.3],
  },
  {
    make: "Canon",
    model: "RF-S18-45mm F4.5-6.3 IS STM",
    mount: "RF-S",
    focal: [18, 45],
    aperture: [4.5, 6.3],
  },
  // --- Canon EF ---
  {
    make: "Canon",
    model: "EF24-70mm f/2.8L II USM",
    mount: "EF",
    focal: [24, 70],
    aperture: [2.8, 2.8],
  },
  {
    make: "Canon",
    model: "EF70-200mm f/2.8L IS III USM",
    mount: "EF",
    focal: [70, 200],
    aperture: [2.8, 2.8],
  },
  {
    make: "Canon",
    model: "EF50mm f/1.8 STM",
    mount: "EF",
    focal: [50, 50],
    aperture: [1.8, 1.8],
  },
  {
    make: "Canon",
    model: "EF16-35mm f/2.8L III USM",
    mount: "EF",
    focal: [16, 35],
    aperture: [2.8, 2.8],
  },
  {
    make: "Canon",
    model: "EF85mm f/1.4L IS USM",
    mount: "EF",
    focal: [85, 85],
    aperture: [1.4, 1.4],
  },

  // --- Nikon Z ---
  {
    make: "NIKON",
    model: "NIKKOR Z 24-70mm f/2.8 S",
    mount: "Z",
    focal: [24, 70],
    aperture: [2.8, 2.8],
  },
  {
    make: "NIKON",
    model: "NIKKOR Z 24-120mm f/4 S",
    mount: "Z",
    focal: [24, 120],
    aperture: [4, 4],
  },
  {
    make: "NIKON",
    model: "NIKKOR Z 70-200mm f/2.8 VR S",
    mount: "Z",
    focal: [70, 200],
    aperture: [2.8, 2.8],
  },
  {
    make: "NIKON",
    model: "NIKKOR Z 50mm f/1.8 S",
    mount: "Z",
    focal: [50, 50],
    aperture: [1.8, 1.8],
  },
  {
    make: "NIKON",
    model: "NIKKOR Z 35mm f/1.8 S",
    mount: "Z",
    focal: [35, 35],
    aperture: [1.8, 1.8],
  },
  {
    make: "NIKON",
    model: "NIKKOR Z 85mm f/1.8 S",
    mount: "Z",
    focal: [85, 85],
    aperture: [1.8, 1.8],
  },
  {
    make: "NIKON",
    model: "NIKKOR Z DX 16-50mm f/3.5-6.3 VR",
    mount: "Z-DX",
    focal: [16, 50],
    aperture: [3.5, 6.3],
  },
  // --- Nikon F ---
  {
    make: "NIKON",
    model: "AF-S NIKKOR 24-70mm f/2.8E ED VR",
    mount: "F",
    focal: [24, 70],
    aperture: [2.8, 2.8],
  },
  {
    make: "NIKON",
    model: "AF-S NIKKOR 70-200mm f/2.8E FL ED VR",
    mount: "F",
    focal: [70, 200],
    aperture: [2.8, 2.8],
  },
  {
    make: "NIKON",
    model: "AF-S NIKKOR 50mm f/1.8G",
    mount: "F",
    focal: [50, 50],
    aperture: [1.8, 1.8],
  },
  {
    make: "NIKON",
    model: "AF-S NIKKOR 35mm f/1.8G ED",
    mount: "F",
    focal: [35, 35],
    aperture: [1.8, 1.8],
  },

  // --- Sony E ---
  {
    make: "SONY",
    model: "FE 24-70mm F2.8 GM II",
    mount: "E",
    focal: [24, 70],
    aperture: [2.8, 2.8],
  },
  {
    make: "SONY",
    model: "FE 20-70mm F4 G",
    mount: "E",
    focal: [20, 70],
    aperture: [4, 4],
  },
  {
    make: "SONY",
    model: "FE 70-200mm F2.8 GM OSS II",
    mount: "E",
    focal: [70, 200],
    aperture: [2.8, 2.8],
  },
  {
    make: "SONY",
    model: "FE 16-35mm F2.8 GM II",
    mount: "E",
    focal: [16, 35],
    aperture: [2.8, 2.8],
  },
  {
    make: "SONY",
    model: "FE 50mm F1.2 GM",
    mount: "E",
    focal: [50, 50],
    aperture: [1.2, 1.2],
  },
  {
    make: "SONY",
    model: "FE 35mm F1.4 GM",
    mount: "E",
    focal: [35, 35],
    aperture: [1.4, 1.4],
  },
  {
    make: "SONY",
    model: "FE 85mm F1.4 GM",
    mount: "E",
    focal: [85, 85],
    aperture: [1.4, 1.4],
  },
  {
    make: "SONY",
    model: "E 16-55mm F2.8 G",
    mount: "E-APSC",
    focal: [16, 55],
    aperture: [2.8, 2.8],
  },
  {
    make: "SONY",
    model: "E 18-135mm F3.5-5.6 OSS",
    mount: "E-APSC",
    focal: [18, 135],
    aperture: [3.5, 5.6],
  },

  // --- Fujifilm X ---
  {
    make: "FUJIFILM",
    model: "XF16-55mmF2.8 R LM WR",
    mount: "X",
    focal: [16, 55],
    aperture: [2.8, 2.8],
  },
  {
    make: "FUJIFILM",
    model: "XF18-55mmF2.8-4 R LM OIS",
    mount: "X",
    focal: [18, 55],
    aperture: [2.8, 4],
  },
  {
    make: "FUJIFILM",
    model: "XF23mmF1.4 R LM WR",
    mount: "X",
    focal: [23, 23],
    aperture: [1.4, 1.4],
  },
  {
    make: "FUJIFILM",
    model: "XF35mmF1.4 R",
    mount: "X",
    focal: [35, 35],
    aperture: [1.4, 1.4],
  },
  {
    make: "FUJIFILM",
    model: "XF56mmF1.2 R",
    mount: "X",
    focal: [56, 56],
    aperture: [1.2, 1.2],
  },
  {
    make: "FUJIFILM",
    model: "XF50-140mmF2.8 R LM OIS WR",
    mount: "X",
    focal: [50, 140],
    aperture: [2.8, 2.8],
  },

  // --- Micro 4/3 ---
  {
    make: "Panasonic",
    model: "LUMIX G VARIO 12-60/F3.5-5.6",
    mount: "MFT",
    focal: [12, 60],
    aperture: [3.5, 5.6],
  },
  {
    make: "OLYMPUS",
    model: "OLYMPUS M.12-40mm F2.8",
    mount: "MFT",
    focal: [12, 40],
    aperture: [2.8, 2.8],
  },
  {
    make: "Panasonic",
    model: "LEICA DG SUMMILUX 25/F1.4",
    mount: "MFT",
    focal: [25, 25],
    aperture: [1.4, 1.4],
  },

  // --- Ngàm L ---
  {
    make: "Panasonic",
    model: "LUMIX S 24-105/F4",
    mount: "L",
    focal: [24, 105],
    aperture: [4, 4],
  },
  {
    make: "Panasonic",
    model: "LUMIX S PRO 50/F1.4",
    mount: "L",
    focal: [50, 50],
    aperture: [1.4, 1.4],
  },
]

/* ------------------------------------------------------------------ *
 * Điện thoại
 * ------------------------------------------------------------------ */

export const PHONE_DEVICES: readonly PhoneDevice[] = [
  {
    make: "Apple",
    model: "iPhone 16 Pro",
    label: "iPhone 16 Pro",
    lensPattern: "apple",
    resolution: [5712, 4284],
    software: ["18.1", "18.1.1", "18.2"],
    cameras: [
      {
        label: "back triple camera 6.765mm f/1.78",
        focalMm: 6.765,
        aperture: 1.78,
        focal35: 24,
      },
      {
        label: "back triple camera 2.22mm f/2.2",
        focalMm: 2.22,
        aperture: 2.2,
        focal35: 13,
      },
      {
        label: "back triple camera 15.66mm f/2.8",
        focalMm: 15.66,
        aperture: 2.8,
        focal35: 120,
      },
    ],
  },
  {
    make: "Apple",
    model: "iPhone 15 Pro",
    label: "iPhone 15 Pro",
    lensPattern: "apple",
    resolution: [5712, 4284],
    software: ["17.4.1", "17.5.1", "18.0.1"],
    cameras: [
      {
        label: "back triple camera 6.765mm f/1.78",
        focalMm: 6.765,
        aperture: 1.78,
        focal35: 24,
      },
      {
        label: "back triple camera 2.22mm f/2.2",
        focalMm: 2.22,
        aperture: 2.2,
        focal35: 13,
      },
      {
        label: "back triple camera 9.0mm f/2.8",
        focalMm: 9.0,
        aperture: 2.8,
        focal35: 77,
      },
    ],
  },
  {
    make: "Apple",
    model: "iPhone 15",
    label: "iPhone 15",
    lensPattern: "apple",
    resolution: [4284, 5712],
    software: ["17.5.1", "18.0.1"],
    cameras: [
      {
        label: "back dual camera 5.96mm f/1.6",
        focalMm: 5.96,
        aperture: 1.6,
        focal35: 26,
      },
      {
        label: "back dual camera 2.22mm f/2.4",
        focalMm: 2.22,
        aperture: 2.4,
        focal35: 13,
      },
    ],
  },
  {
    make: "Apple",
    model: "iPhone 14 Pro",
    label: "iPhone 14 Pro",
    lensPattern: "apple",
    resolution: [4032, 3024],
    software: ["16.6", "17.5.1"],
    cameras: [
      {
        label: "back triple camera 6.86mm f/1.78",
        focalMm: 6.86,
        aperture: 1.78,
        focal35: 24,
      },
      {
        label: "back triple camera 2.22mm f/2.2",
        focalMm: 2.22,
        aperture: 2.2,
        focal35: 13,
      },
      {
        label: "back triple camera 9.0mm f/2.8",
        focalMm: 9.0,
        aperture: 2.8,
        focal35: 77,
      },
    ],
  },
  {
    make: "Apple",
    model: "iPhone 13",
    label: "iPhone 13",
    lensPattern: "apple",
    resolution: [4032, 3024],
    software: ["16.7.8", "17.5.1"],
    cameras: [
      {
        label: "back dual wide camera 5.1mm f/1.6",
        focalMm: 5.1,
        aperture: 1.6,
        focal35: 26,
      },
      {
        label: "back dual wide camera 1.54mm f/2.4",
        focalMm: 1.54,
        aperture: 2.4,
        focal35: 13,
      },
    ],
  },
  {
    make: "samsung",
    model: "SM-S928B",
    label: "Galaxy S24 Ultra",
    lensPattern: "none",
    resolution: [4000, 3000],
    software: ["S928BXXU1AXBD", "S928BXXS4AXK5"],
    cameras: [
      { label: "", focalMm: 6.3, aperture: 1.7, focal35: 24 },
      { label: "", focalMm: 2.2, aperture: 2.2, focal35: 13 },
      { label: "", focalMm: 16.5, aperture: 3.4, focal35: 111 },
    ],
  },
  {
    make: "samsung",
    model: "SM-S918B",
    label: "Galaxy S23 Ultra",
    lensPattern: "none",
    resolution: [4000, 3000],
    software: ["S918BXXU3BWL2"],
    cameras: [
      { label: "", focalMm: 6.3, aperture: 1.7, focal35: 23 },
      { label: "", focalMm: 2.2, aperture: 2.2, focal35: 13 },
      { label: "", focalMm: 17.0, aperture: 2.4, focal35: 70 },
    ],
  },
  {
    make: "samsung",
    model: "SM-S926B",
    label: "Galaxy S24+",
    lensPattern: "none",
    resolution: [4000, 3000],
    software: ["S926BXXU1AXBA"],
    cameras: [
      { label: "", focalMm: 6.4, aperture: 1.8, focal35: 24 },
      { label: "", focalMm: 1.8, aperture: 2.2, focal35: 13 },
    ],
  },
  {
    make: "samsung",
    model: "SM-A556E",
    label: "Galaxy A55",
    lensPattern: "none",
    resolution: [4000, 3000],
    software: ["A556EXXU1AXD5"],
    cameras: [{ label: "", focalMm: 5.4, aperture: 1.8, focal35: 26 }],
  },
  {
    make: "Google",
    model: "Pixel 8 Pro",
    label: "Pixel 8 Pro",
    lensPattern: "apple",
    resolution: [4080, 3072],
    software: ["HDR+ 1.0.680196274zd"],
    cameras: [
      {
        label: "back camera 6.9mm f/1.68",
        focalMm: 6.9,
        aperture: 1.68,
        focal35: 25,
      },
      {
        label: "back camera 2.35mm f/1.95",
        focalMm: 2.35,
        aperture: 1.95,
        focal35: 12,
      },
    ],
  },
  {
    make: "Google",
    model: "Pixel 7",
    label: "Pixel 7",
    lensPattern: "apple",
    resolution: [4080, 3072],
    software: ["HDR+ 1.0.542098013zd"],
    cameras: [
      {
        label: "back camera 6.81mm f/1.85",
        focalMm: 6.81,
        aperture: 1.85,
        focal35: 25,
      },
    ],
  },
]

/* ------------------------------------------------------------------ *
 * Chọn ngẫu nhiên
 * ------------------------------------------------------------------ */

/**
 * Nguồn ngẫu nhiên tiêm từ ngoài để test chạy tất định.
 * CỐ Ý dùng `Math.random` làm mặc định chứ không `crypto.getRandomValues`: đây
 * không phải bốc thăm có giải như vòng quay may mắn, chỉ là chọn một hồ sơ.
 */
export type Rng = () => number

function pick<T>(list: readonly T[], rng: Rng): T {
  const item = list[Math.floor(rng() * list.length) % list.length]
  if (!item) throw new Error("danh sách rỗng")
  return item
}

function between(min: number, max: number, rng: Rng): number {
  return min + rng() * (max - min)
}

/** Nấc khẩu độ chuẩn - máy ảnh không bao giờ ghi f/3.07. */
const APERTURE_STOPS = [
  1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.5, 2.8, 3.2, 3.5, 4, 4.5, 5, 5.6, 6.3, 7.1, 8,
  9, 10, 11, 13, 14, 16,
] as const

/** Nấc ISO chuẩn. */
const ISO_STOPS = [
  100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000,
  2500, 3200, 4000, 5000, 6400,
] as const

/** Mẫu số của các nấc tốc độ chuẩn (1/x giây). */
const SHUTTER_DENOMINATORS = [
  8000, 6400, 5000, 4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500,
  400, 320, 250, 200, 160, 125, 100, 80, 60, 50, 40, 30, 25, 20, 15, 13, 10, 8,
  6, 5, 4,
] as const

function nearest(list: readonly number[], value: number): number {
  let best = list[0] ?? value
  let bestDiff = Math.abs(best - value)
  for (const v of list) {
    const d = Math.abs(v - value)
    if (d < bestDiff) {
      best = v
      bestDiff = d
    }
  }
  return best
}

/**
 * Cảnh chụp, mô tả bằng EV100 (độ sáng quy về ISO 100).
 * Nắng gắt ~15 (quy tắc "sunny 16"), trong nhà ban ngày ~9, tối ~6.
 */
const SCENES: ReadonlyArray<{ ev100: number; isoMin: number; isoMax: number }> =
  [
    { ev100: 15, isoMin: 100, isoMax: 200 }, // ngoài trời nắng
    { ev100: 13, isoMin: 100, isoMax: 400 }, // ngoài trời râm
    { ev100: 11, isoMin: 200, isoMax: 800 }, // bóng râm / trời nhiều mây
    { ev100: 9, isoMin: 400, isoMax: 1600 }, // trong nhà sáng
    { ev100: 7, isoMin: 800, isoMax: 3200 }, // trong nhà thiếu sáng
    { ev100: 5, isoMin: 1600, isoMax: 6400 }, // tối
  ]

export type Exposure = {
  aperture: number
  iso: number
  /** Mẫu số của tốc độ: 250 nghĩa là 1/250 giây. */
  shutterDenominator: number
}

/**
 * Chọn bộ ba khẩu / ISO / tốc độ SAO CHO PHƠI SÁNG ĐÚNG.
 *
 * Đây là chốt chống ra những bộ số vô lý kiểu "ISO 100 + 1/8000 + f/16" (thiếu
 * tới 8 khẩu sáng, ảnh sẽ đen kịt). Công thức chuẩn: EV = log2(N^2 / t), và với
 * ISO S thì EV cần = EV100 + log2(S/100). Suy ra t = N^2 * 100 / (S * 2^EV100).
 *
 * Tính xong mới ép về nấc chuẩn gần nhất, rồi nếu tốc độ rơi ra ngoài dải máy
 * làm được thì kéo ISO chứ KHÔNG kéo tốc độ - kéo tốc độ là quay lại đúng chỗ
 * vô lý vừa tránh.
 */
export function pickExposure(
  maxAperture: number,
  rng: Rng,
  fixedAperture = false
): Exposure {
  const scene = pick(SCENES, rng)
  // Khẩu: từ khẩu lớn nhất của ống tới vài nấc khép hơn, không vượt f/16.
  // `fixedAperture` dành cho điện thoại - chúng KHÔNG có lá khẩu, khẩu là hằng
  // số của module nên phải tính phơi sáng theo đúng con số đó, không được bốc
  // một nấc khác rồi ghi ra một nấc khác (lệch nửa khẩu là bộ ba hết khớp).
  const usable = APERTURE_STOPS.filter(
    (a) => a >= maxAperture - 0.01 && a <= 16
  )
  const aperture = fixedAperture
    ? maxAperture
    : usable.length > 0
      ? pick(usable.slice(0, 8), rng)
      : maxAperture

  const isoRange = ISO_STOPS.filter(
    (v) => v >= scene.isoMin && v <= scene.isoMax
  )
  let iso = isoRange.length > 0 ? pick(isoRange, rng) : 400

  const shutterFor = (s: number) =>
    (aperture * aperture * 100) / (s * Math.pow(2, scene.ev100))
  let seconds = shutterFor(iso)

  // 1/4 giây là mức chậm nhất còn cầm tay được; nhanh hơn 1/8000 thì không máy
  // phổ thông nào làm được. Lệch ra ngoài thì chỉnh ISO cho về trong dải.
  const slowest = 1 / 4
  const fastest = 1 / 8000
  if (seconds > slowest) {
    for (const candidate of ISO_STOPS) {
      if (candidate <= iso) continue
      if (shutterFor(candidate) <= slowest) {
        iso = candidate
        seconds = shutterFor(candidate)
        break
      }
    }
  } else if (seconds < fastest) {
    for (let k = ISO_STOPS.length - 1; k >= 0; k--) {
      const candidate = ISO_STOPS[k] ?? 100
      if (candidate >= iso) continue
      if (shutterFor(candidate) >= fastest) {
        iso = candidate
        seconds = shutterFor(candidate)
        break
      }
    }
  }

  const denominator = nearest(SHUTTER_DENOMINATORS, 1 / Math.max(seconds, 1e-9))
  return { aperture, iso, shutterDenominator: denominator }
}

/* ------------------------------------------------------------------ *
 * Hồ sơ đã chốt
 * ------------------------------------------------------------------ */

export type DeviceKind = "camera" | "phone"

/** Một thiết bị đã chọn xong, đủ để dựng EXIF. */
export type DeviceProfile = {
  kind: DeviceKind
  /** Tên hiển thị trên giao diện. */
  label: string
  make: string
  model: string
  software?: string
  lensMake?: string
  lensModel?: string
  /** Tiêu cự thật (mm), có thể lẻ với điện thoại. */
  focalLength: number
  focalLength35: number
  aperture: number
  iso: number
  shutterDenominator: number
  /** Độ phân giải gốc của thiết bị - dùng để GỢI Ý kích thước, không ép. */
  nativeResolution: readonly [number, number]
}

/** Ống kính lắp được lên thân này (đúng ngàm chính hoặc ngàm phụ). */
export function lensesForBody(body: CameraBody): CameraLens[] {
  const accepted = new Set<Mount>([body.mount, ...(body.alsoAccepts ?? [])])
  return CAMERA_LENSES.filter((l) => accepted.has(l.mount))
}

/** Khẩu lớn nhất của ống tại một tiêu cự (nội suy tuyến tính giữa hai đầu zoom). */
export function maxApertureAt(lens: CameraLens, focal: number): number {
  const [fMin, fMax] = lens.focal
  const [aWide, aTele] = lens.aperture
  if (fMax <= fMin) return aWide
  const t = Math.min(1, Math.max(0, (focal - fMin) / (fMax - fMin)))
  return aWide + (aTele - aWide) * t
}

function pickCameraProfile(rng: Rng): DeviceProfile {
  const body = pick(CAMERA_BODIES, rng)
  const lenses = lensesForBody(body)
  const lens = lenses.length > 0 ? pick(lenses, rng) : CAMERA_LENSES[0]
  if (!lens) throw new Error("không có ống kính nào")

  const [fMin, fMax] = lens.focal
  // Zoom: chọn tiêu cự trong dải rồi làm tròn về số nguyên mm (máy ghi vậy).
  const focal = fMax > fMin ? Math.round(between(fMin, fMax, rng)) : fMin
  const exposure = pickExposure(maxApertureAt(lens, focal), rng)

  return {
    kind: "camera",
    label: `${body.model} + ${lens.model}`,
    make: body.make,
    model: body.model,
    software: body.software ? pick(body.software, rng) : undefined,
    lensMake: lens.make,
    lensModel: lens.model,
    focalLength: focal,
    focalLength35: Math.round(focal * body.crop),
    aperture: exposure.aperture,
    iso: exposure.iso,
    shutterDenominator: exposure.shutterDenominator,
    nativeResolution: body.resolution,
  }
}

function pickPhoneProfile(
  rng: Rng,
  devices: readonly PhoneDevice[] = PHONE_DEVICES // GEN-IMAGE: lọc theo cài đặt
): DeviceProfile {
  const phone = pick(devices, rng)
  const cam = pick(phone.cameras, rng)
  // Điện thoại KHÓA khẩu độ - không có lá khẩu, chỉ đổi ISO và tốc độ.
  const exposure = pickExposure(cam.aperture, rng, true)

  return {
    kind: "phone",
    label: phone.label,
    make: phone.make,
    model: phone.model,
    software: phone.software ? pick(phone.software, rng) : undefined,
    lensMake: phone.lensPattern === "apple" ? phone.make : undefined,
    lensModel:
      phone.lensPattern === "apple" ? `${phone.model} ${cam.label}` : undefined,
    focalLength: cam.focalMm,
    focalLength35: cam.focal35,
    aperture: exposure.aperture,
    iso: exposure.iso,
    shutterDenominator: exposure.shutterDenominator,
    nativeResolution: phone.resolution,
  }
}

/** Chọn ngẫu nhiên một thiết bị. `kind` bỏ trống thì bốc cả hai loại. */
export function pickDeviceProfile(
  rng: Rng = Math.random,
  kind?: DeviceKind
): DeviceProfile {
  const use = kind ?? (rng() < 0.5 ? "camera" : "phone")
  return use === "camera" ? pickCameraProfile(rng) : pickPhoneProfile(rng)
}

/* ------------------------------------------------------------------ *
 * Quy về giá trị EXIF
 * ------------------------------------------------------------------ */

/** Đưa số thập phân về phân số tối giản đủ dùng cho EXIF. */
function toRational(value: number): Rational {
  if (Number.isInteger(value)) return [value, 1]
  // Hai chữ số thập phân là đủ cho tiêu cự và khẩu độ; máy thật cũng ghi vậy.
  return [Math.round(value * 100), 100]
}

export type BuildExifInput = {
  profile: DeviceProfile
  /** Kích thước THẬT của ảnh sau xử lý. */
  width: number
  height: number
  takenAt: Date
  thumbnail?: Uint8Array
}

/** Dựng giá trị EXIF từ một hồ sơ đã chốt. */
export function exifValuesFor({
  profile,
  width,
  height,
  takenAt,
  thumbnail,
}: BuildExifInput): ExifValues {
  return {
    make: profile.make,
    model: profile.model,
    software: profile.software,
    lensMake: profile.lensMake,
    lensModel: profile.lensModel,
    takenAt,
    exposureTime: [1, profile.shutterDenominator],
    fNumber: toRational(profile.aperture),
    iso: profile.iso,
    focalLength: toRational(profile.focalLength),
    focalLength35: profile.focalLength35,
    width,
    height,
    thumbnail,
  }
}

/** GEN-IMAGE: tùy chọn thêm cho `randomTakenAt`. */
export type TakenAtOptions = {
  /** Mốc "bây giờ" (để test tất định). Mặc định `Date.now()`. */
  now?: Date | number
  /**
   * Độ lệch múi giờ (phút) mà khung giờ 7h-21h áp vào. Mặc định: múi giờ của
   * tiến trình tại thời điểm `now` (hành vi topskill).
   */
  utcOffsetMinutes?: number
}

/** GEN-IMAGE: lô tối đa 20 ảnh * 22 giây < 10 phút; lùi mốc gốc ít nhất chừng đó. */
const FUTURE_GUARD_MS = 10 * 60 * 1000

/**
 * Mốc thời gian chụp: lùi ngẫu nhiên trong `days` ngày gần đây, giờ rơi vào
 * khoảng 7h-21h (ảnh chụp lúc 3h sáng là một điểm lệch không cần thiết).
 *
 * `sequence` khác 0 sẽ cộng thêm vài giây - dùng khi cả lô giả là một buổi chụp
 * để các tấm có mốc giờ nối tiếp nhau thay vì trùng khít.
 *
 * GEN-IMAGE:
 *  - Tính bằng giờ UTC + offset nên không phụ thuộc TZ của tiến trình (worker
 *    chạy UTC, ảnh phải mang giờ VN).
 *  - Mốc gốc rơi vào tương lai (hôm nay, giờ chưa tới) thì lùi 1 ngày: ảnh
 *    "chụp" sau thời điểm tạo là điểm lệch dễ thấy. Topskill để lọt ca này.
 *  - Cùng một seed => cùng mốc gốc và cùng bước nhảy `g` (3-22 giây), nên ảnh
 *    thứ `sequence` = gốc + sequence * g: cả lô dùng chung seed thì KHÔNG BAO
 *    GIỜ trùng giây và tăng dần theo thứ tự.
 */
export function randomTakenAt(
  rng: Rng = Math.random,
  days = 30,
  sequence = 0,
  options: TakenAtOptions = {}
): Date {
  const now =
    options.now instanceof Date
      ? options.now.getTime()
      : (options.now ?? Date.now())
  const offsetMs =
    (options.utcOffsetMinutes ?? -new Date(now).getTimezoneOffset()) * 60_000
  const back = Math.floor(rng() * Math.max(0, days) * 24 * 60 * 60 * 1000)
  // "Giờ tường" của múi đích, biểu diễn bằng các trường UTC.
  const wall = new Date(now - back + offsetMs)
  wall.setUTCHours(
    7 + Math.floor(rng() * 14),
    Math.floor(rng() * 60),
    Math.floor(rng() * 60),
    0
  )
  let at = wall.getTime() - offsetMs
  while (at > now - FUTURE_GUARD_MS) at -= 24 * 60 * 60 * 1000
  if (sequence > 0) at += sequence * (3 + Math.floor(rng() * 20)) * 1000
  return new Date(at)
}

/* ------------------------------------------------------------------ *
 * GEN-IMAGE: chọn điện thoại trong danh sách admin bật
 * ------------------------------------------------------------------ */

/** Mã thiết bị lưu trong cài đặt = chuỗi Model (duy nhất, có test). */
export type PhoneDeviceId = string

/** Danh sách cho trang Cài đặt xử lý ảnh (bật/tắt từng máy). */
export const PHONE_DEVICE_OPTIONS: ReadonlyArray<{
  id: PhoneDeviceId
  label: string
  make: string
}> = PHONE_DEVICES.map((d) => ({ id: d.model, label: d.label, make: d.make }))

/**
 * Như `pickDeviceProfile(rng, "phone")` nhưng chỉ bốc trong các máy có id nằm
 * trong `deviceIds`. Danh sách rỗng / không khớp máy nào thì bốc trong tất cả
 * (cấu hình hỏng không được làm hỏng ảnh).
 */
export function pickPhoneProfileFrom(
  rng: Rng,
  deviceIds?: readonly PhoneDeviceId[]
): DeviceProfile {
  const allowed =
    deviceIds && deviceIds.length > 0
      ? PHONE_DEVICES.filter((d) => deviceIds.includes(d.model))
      : []
  return pickPhoneProfile(rng, allowed.length > 0 ? allowed : PHONE_DEVICES)
}
