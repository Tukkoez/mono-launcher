export const MAX_LOOK_BYTES = 128 * 1024;

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      const comma = value.indexOf(",");
      if (comma < 0) reject(new Error("Could not read that file."));
      else resolve(value.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

function readPngFile(file: File, width: number, height: number, kind: "skin" | "cape") {
  const noun = kind === "skin" ? "Skins" : "Capes";
  return new Promise<string>((resolve, reject) => {
    if (file.size > MAX_LOOK_BYTES) {
      reject(new Error(`${noun} must be a ${width}x${height} PNG image up to 128 KB.`));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.naturalWidth !== width || img.naturalHeight !== height) {
        reject(new Error(`${noun} must be ${width}x${height} pixels. Choose a standard Minecraft ${kind} PNG.`));
        return;
      }
      fileToBase64(file).then(resolve, reject);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a valid PNG image."));
    };
    img.src = url;
  });
}

/** Validates and encodes a 64x64 Minecraft skin PNG (≤128 KB). */
export function readSkinFile(file: File) {
  return readPngFile(file, 64, 64, "skin");
}

/** Validates and encodes a 64x32 Minecraft cape PNG (≤128 KB). */
export function readCapeFile(file: File) {
  return readPngFile(file, 64, 32, "cape");
}
