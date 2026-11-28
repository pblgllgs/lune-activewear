import { useSyncExternalStore } from "react";
import { getPromotionState, subscribePromotionStore } from "@/lib/promotions";
import type { GlobalPromotion } from "@/types/promotion";

export function usePromotion(): GlobalPromotion {
  return useSyncExternalStore(subscribePromotionStore, getPromotionState, getPromotionState);
}
