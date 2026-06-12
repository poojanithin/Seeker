import { Queue, type ConnectionOptions } from "bullmq";
import { getServerEnv } from "@/lib/env";
import type { SignalType } from "@/lib/types";

export type ScoutJobData = {
  userId: string;
  productId: string;
  signalTypes: SignalType[];
};

let scoutQueue: Queue<ScoutJobData, void, "discover"> | null = null;

export function getScoutQueue(): Queue<ScoutJobData> | null {
  const env = getServerEnv();
  if (!env.REDIS_URL) {
    return null;
  }

  if (scoutQueue) {
    return scoutQueue;
  }

  const connection = {
    url: env.REDIS_URL,
    maxRetriesPerRequest: null
  } satisfies ConnectionOptions;

  scoutQueue = new Queue<ScoutJobData, void, "discover">("seeker-scout", {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 60_000
      },
      removeOnComplete: 100,
      removeOnFail: 500
    }
  });

  return scoutQueue;
}

export async function enqueueScoutRun(data: ScoutJobData): Promise<{ queued: boolean }> {
  const queue = getScoutQueue();
  if (!queue) {
    return { queued: false };
  }

  await queue.add("discover", data, {
    jobId: `${data.productId}:${new Date().toISOString().slice(0, 10)}`
  });

  return { queued: true };
}
