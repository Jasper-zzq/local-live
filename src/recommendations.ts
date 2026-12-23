import { anySignal, timeoutSignal } from "./abort";
import { call } from "./api";
import type { Provider } from "./types";
import { sheetSources } from "../shared/sources";

type Source = Pick<Provider, "id" | "name" | "capabilities" | "configured" | "loadError">;
export type RecommendationTag = { id?: string | number; title?: string; [key: string]: unknown };

const directPriority: Record<string, number> = { fivesing: 2, maoerfm: 1 };

export function recommendationSources(providers: Source[]) {
  const direct = providers
    .filter(p => p.configured && !p.loadError && p.capabilities.includes("getRecommendSheetsByTag"))
    .sort((a, b) => (directPriority[b.id] || 0) - (directPriority[a.id] || 0));
  // Wait for the provider catalog before restoring a previous tab's selection.
  if (!providers.length) return [];
  const catalogs = sheetSources.map(s => ({ ...s, configured: true,
    capabilities: ["getRecommendSheetsByTag", "getRecommendSheetTags", "getMusicSheetInfo"] }));
  return [...catalogs, ...direct];
}

export async function loadRecommendedPage(
  sources: Source[],
  request: { source: string; tag: RecommendationTag; page: number },
  signal: AbortSignal,
  fetchData = call,
) {
  const ordered = [...sources].sort((a, b) => Number(b.id === request.source) - Number(a.id === request.source));
  if (!ordered.length) throw new Error("暂无可用的推荐歌单音源");
  for (const source of ordered) {
    signal.throwIfAborted();
    // A tag or a page number only has meaning on its original provider.
    const { tag, page } = source.id === request.source ? request : { tag: {}, page: 1 };
    try {
      const response = await fetchData(source.id, "getRecommendSheetsByTag", [tag, page],
        anySignal([signal, timeoutSignal(4500)]));
      signal.throwIfAborted();
      const list = Array.isArray(response) ? response : response?.data;
      if (!Array.isArray(list)) continue;
      const items = list.filter(item => item?.id != null && typeof (item.title || item.name) === "string" &&
        (item.title || item.name).trim().length > 0);
      if (!items.length && (list.length || (page === 1 && tag.id == null))) continue;
      const isEnd = !items.length || (typeof response.isEnd === "boolean" ? response.isEnd : items.length < 20);
      return { source, tag, page, items, isEnd };
    } catch {
      // Only a source timeout or failure may advance to the next provider.
      signal.throwIfAborted();
    }
  }
  throw new Error(ordered.map(p => p.name).join("、") + " 暂时无法加载歌单，请稍后重试");
}

export async function loadRecommendationTags(source: Source, signal: AbortSignal, fetchData = call): Promise<RecommendationTag[]> {
  if (!source.capabilities.includes("getRecommendSheetTags")) return [];
  try {
    const response = await fetchData(source.id, "getRecommendSheetTags", [],
      anySignal([signal, timeoutSignal(4500)]));
    return response.data.flatMap((group: any) => group.data || [group])
      .filter((tag: RecommendationTag) => tag?.id != null && tag.title);
  } catch {
    // Categories are optional. A changed upstream tag page must not hide playable lists.
    return [];
  }
}
