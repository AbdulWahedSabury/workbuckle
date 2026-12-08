// Turns the photo a visitor picks into a small square JPEG data URL for their CV, in the browser.
// Usage: const dataUrl = await preparePhoto(file); (throws when the file is not a readable image)
//
// - Cropped to a centred square and scaled to PHOTO_SIZE pixels: sharp in print at the CV's
//   92-point circle, and small enough (about 30 to 80 KB) to keep in the browser with the draft.
// - Drawn on a canvas, which also drops the file's EXIF data (location, camera).
// - Never uploaded: the data URL stays in the visitor's browser.
import { CV_LIMITS } from "@/lib/cv-builder/model";

const PHOTO_SIZE = 480;
const QUALITY = 0.85;

const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Not a readable image"));
    };
    image.src = url;
  });

export const preparePhoto = async (file: File): Promise<string> => {
  if (!file.type.startsWith("image/")) throw new Error("Not an image");
  const image = await loadImage(file);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  if (!side) throw new Error("Empty image");

  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_SIZE;
  canvas.height = PHOTO_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  const left = (image.naturalWidth - side) / 2;
  const top = (image.naturalHeight - side) / 2;
  context.drawImage(image, left, top, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);

  const dataUrl = canvas.toDataURL("image/jpeg", QUALITY);
  if (dataUrl.length > CV_LIMITS.photo) throw new Error("Photo too large");
  return dataUrl;
};
