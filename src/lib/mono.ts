import type { Instance } from "./api";

   
                                                                              
                                                                            
                                                                         
   
export const BUNDLED_MOD_MC_VERSION = "1.21.1";
const BUNDLED_MOD_LOADERS = new Set(["vanilla", "fabric", "quilt", "mono"]);

                                                                              
export function supportsBundledMods(inst: Pick<Instance, "mcVersion" | "loader"> | undefined | null): boolean {
  return Boolean(inst && inst.mcVersion === BUNDLED_MOD_MC_VERSION && BUNDLED_MOD_LOADERS.has(inst.loader));
}

                                                                 
export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
