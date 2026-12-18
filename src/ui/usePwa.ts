import { useSyncExternalStore } from "react";
import { getPwaState, subscribe } from "./pwa.ts";

export const usePwa = () => useSyncExternalStore(subscribe, getPwaState, getPwaState);
