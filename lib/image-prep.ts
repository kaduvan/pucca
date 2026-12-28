import { noticeMaxSide, noticeOriginalLimit, noticeUploadLimit, pdfNoticeMessage } from "./notice-contract";

const supported = new Set(["image/jpeg", "image/png", "image/webp"]);

export function noticeImageSize(width: number, height: number) {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new Error("This photo could not be read. Try a different image.");
  }
  const ratio = Math.min(1, noticeMaxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

export function validateNoticeImage(file: Pick<File, "name" | "size" | "type">) {
  if (file.size > noticeOriginalLimit) throw new Error("This file is over 15 MB. Choose a smaller photo or screenshot.");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) throw new Error(pdfNoticeMessage);
  if (!supported.has(file.type)) throw new Error("Choose a JPEG, PNG, or WebP photo or screenshot.");
  if (!file.size) throw new Error("The image is empty. Choose another photo or screenshot.");
}

export async function prepareNoticeImage(file: File): Promise<File> {
  validateNoticeImage(file);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("This photo could not be read. Try a different image."); });

    const canvas = document.createElement("canvas");
    const { width, height } = noticeImageSize(image.naturalWidth, image.naturalHeight);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the image.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    for (const quality of [0.82, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob?.type === "image/jpeg" && blob.size > 0 && blob.size <= noticeUploadLimit) {
        return new File([blob], "notice.jpg", { type: "image/jpeg" });
      }
    }
    throw new Error("The photo is still too large after compression. Crop to the notice and try again.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
