export const errorText = (e: unknown) =>
  typeof e === "string" ? e : (e as Error)?.message ?? "Something went wrong";

export const gb = (mb: number) => `${+(mb / 1024).toFixed(1)} GB`;

export const shortUuid = (uuid: string) =>
  uuid.length > 20 ? `${uuid.slice(0, 8)}…${uuid.slice(-8)}` : uuid;

   
                                                                            
                                                                               
   
export const maskEmail = (email?: string | null) => {
  const value = (email ?? "").trim();
  const at = value.lastIndexOf("@");
  if (at <= 0 || at !== value.indexOf("@") || /\s/.test(value)) return "Email hidden";
  return `${value[0]}••••${value.slice(at)}`;
};
