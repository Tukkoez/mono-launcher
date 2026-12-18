export const errorText = (e: unknown) =>
  typeof e === "string" ? e : (e as Error)?.message ?? "Something went wrong";

export const gb = (mb: number) => `${+(mb / 1024).toFixed(1)} GB`;

export const shortUuid = (uuid: string) =>
  uuid.length > 20 ? `${uuid.slice(0, 8)}…${uuid.slice(-8)}` : uuid;
