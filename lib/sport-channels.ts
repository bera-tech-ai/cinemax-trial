import { useQuery } from "@tanstack/react-query";

import type { SportChannel, SportEvent } from "@shared/live";
import { sortSportChannels } from "@shared/sports-stream";
import { fetchPhoneSportChannels, fetchPhoneSportEvents, orderSportChannels } from "./sports-direct";
import { trpc } from "./trpc";

/**
 * Stream events, phone-direct first: the phone fetches events.txt itself
 * (residential IP); the Cinemax server copy is only a fallback.
 */
export function useStreamEvents(enabled = true) {
  const utils = trpc.useUtils();
  return useQuery<SportEvent[]>({
    queryKey: ["sport-stream-events"],
    enabled,
    staleTime: 60_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      try {
        return await fetchPhoneSportEvents();
      } catch {
        return utils.client.sports.events.query();
      }
    },
  });
}

/**
 * One event's channels, phone-direct first with on-device probing; server
 * fallback (its alive flags only order the list — a server-side
 * alive=false never disables a channel, the phone may still play it).
 */
export function useSportChannels(link: string, enabled = true) {
  const utils = trpc.useUtils();
  return useQuery<SportChannel[]>({
    queryKey: ["sport-channels", link],
    enabled: enabled && Boolean(link),
    staleTime: 60_000,
    queryFn: async () => {
      try {
        return await orderSportChannels(await fetchPhoneSportChannels(link));
      } catch {
        const channels = await utils.client.sports.channels.query({ link });
        return sortSportChannels(channels);
      }
    },
  });
}

/** Fresh channel list for player failover: phone-direct, server fallback. */
export async function refetchSportChannels(
  link: string,
  serverQuery: (link: string) => Promise<SportChannel[]>,
): Promise<SportChannel[]> {
  try {
    return await orderSportChannels(await fetchPhoneSportChannels(link));
  } catch {
    return sortSportChannels(await serverQuery(link));
  }
}
