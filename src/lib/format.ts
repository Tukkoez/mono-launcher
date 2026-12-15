export const errorText = (e: unknown) =>
  typeof e === "string" ? e : (e as Error)?.message ?? "Something went wrong";

export const gb = (mb: number) => `${+(mb / 1024).toFixed(1)} GB`;

export const shortUuid = (uuid: string) =>
  uuid.length > 20 ? `${uuid.slice(0, 8)}…${uuid.slice(-8)}` : uuid;

export const pngDataUrl = (bytes: number[]) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.slice(i, i + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
};
