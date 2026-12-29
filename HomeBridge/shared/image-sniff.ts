// The bucket accepts three raster image types and checks the content type the
// uploader declares. The uploader is a browser, and a browser reports
// File.type from the file's extension, so a text file renamed hello.png is
// announced as image/png and lands in a publicly readable bucket as one.
//
// This reads the first bytes instead of believing the label. It runs in the
// browser, which is the attacker's own machine, so it is not a boundary: it
// stops the file that is wrong by accident, and the landlord who renamed
// something to make the form accept it, and it does not stop anyone who
// writes their own uploader against the anon key. Closing it properly needs a
// check on a machine the uploader does not control, which this product has no
// place to put: there is no service-role key and no edge function.

export const UPLOADABLE_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type UploadableImageType = (typeof UPLOADABLE_IMAGE_TYPES)[number];

export const IMAGE_EXTENSIONS: Record<UploadableImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const starts = (bytes: Uint8Array, signature: number[], at = 0) =>
  signature.every((byte, index) => bytes[at + index] === byte);

const ascii = (bytes: Uint8Array, text: string, at: number) =>
  starts(
    bytes,
    [...text].map((c) => c.charCodeAt(0)),
    at,
  );

/**
 * The real type of an image, read from its first bytes, or null for anything
 * that is not one of the three the bucket accepts. Needs the first 16 bytes;
 * anything shorter is not an image either way.
 */
export function sniffImageType(bytes: Uint8Array): UploadableImageType | null {
  if (bytes.length < 12) return null;
  // PNG: the eight byte signature, including the CRLF pair that catches a
  // transfer that mangled line endings.
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "image/png";
  // JPEG: start of image, then the first marker.
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // WebP is a RIFF container; the form name sits four bytes after the size.
  if (ascii(bytes, "RIFF", 0) && ascii(bytes, "WEBP", 8)) return "image/webp";
  return null;
}
