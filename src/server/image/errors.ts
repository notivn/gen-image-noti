// Typed errors of the image post-processing pipeline. `code` is stable and
// safe to store in generation_items.error_code; `message` is internal.

export type ImagePipelineErrorCode =
  "decode_failed" | "too_large" | "invalid_logo" | "exif_write_failed"

export class ImagePipelineError extends Error {
  readonly code: ImagePipelineErrorCode
  constructor(code: ImagePipelineErrorCode, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = "ImagePipelineError"
    this.code = code
  }
}

export type VerifyFailureCode =
  | "not_jpeg"
  | "dimensions_mismatch"
  | "has_xmp"
  | "has_iptc"
  | "has_icc"
  | "unexpected_segment"
  | "exif_missing"
  | "exif_invalid"
  | "exif_unexpected_tag"
  | "exif_mismatch"
  | "forbidden_marker"

export class OutputVerificationError extends Error {
  readonly code: VerifyFailureCode
  constructor(code: VerifyFailureCode, message: string) {
    super(message)
    this.name = "OutputVerificationError"
    this.code = code
  }
}

export type UploadErrorCode =
  "unsupported_format" | "too_large" | "heic_unsupported" | "invalid_image"

export class UploadError extends Error {
  readonly code: UploadErrorCode
  constructor(code: UploadErrorCode, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = "UploadError"
    this.code = code
  }
}
