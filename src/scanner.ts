import type { EventLog, JsonRpcProvider, Log } from "ethers";
import type { EventTaskConfig } from "./config";
import { decodeLog } from "./decode";

type ProviderLike = Pick<JsonRpcProvider, "getLogs" | "getBlockNumber">;

export type ScannedLogResult = {
  blockNumber: number;
  blockHash: string;
  transactionHash: string;
  logIndex: number;
  address: string;
  topics: string[];
  data: string;
  decoded?: ReturnType<typeof decodeLog>;
  decodeError?: string;
};

export type ScanEventTaskResult = {
  resolvedToBlock: number;
  logs: ScannedLogResult[];
};

export type ScanBatchResult = {
  fromBlock: number;
  toBlock: number;
  logs: ScannedLogResult[];
};

type ScanEventTaskOptions = {
  startBlock?: number;
  onBatchComplete?: (batch: ScanBatchResult) => Promise<void> | void;
};

const RETRY_ATTEMPTS = 3;

export function buildTopicsFilter(filter: EventTaskConfig["filter"]): Array<string | null> {
  const topics: Array<string | null> = [filter.topic0];
  const indexedTopics: Array<string | null | undefined> = [filter.topic1, filter.topic2, filter.topic3];
  let lastDefinedIndex = -1;

  indexedTopics.forEach((value, index) => {
    if (value !== undefined && value !== null) {
      lastDefinedIndex = index;
    }
  });

  for (let index = 0; index <= lastDefinedIndex; index += 1) {
    topics.push(indexedTopics[index] ?? null);
  }

  return topics;
}

async function getLogsWithRetry(
  provider: Pick<ProviderLike, "getLogs">,
  filter: { address: string; fromBlock: number; toBlock: number; topics: Array<string | null> },
): Promise<Log[]> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt += 1) {
    try {
      return await provider.getLogs(filter);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

export async function scanEventTask(
  provider: ProviderLike,
  address: string,
  event: EventTaskConfig,
  options: ScanEventTaskOptions = {},
): Promise<ScanEventTaskResult> {
  const resolvedToBlock =
    event.range.toBlock === "latest" ? await provider.getBlockNumber() : event.range.toBlock;

  const topics = buildTopicsFilter(event.filter);
  const matchedLogs: ScannedLogResult[] = [];
  const startBlock = Math.max(options.startBlock ?? event.range.fromBlock, event.range.fromBlock);

  if (startBlock > resolvedToBlock) {
    return {
      resolvedToBlock,
      logs: matchedLogs,
    };
  }

  for (
    let fromBlock = startBlock;
    fromBlock <= resolvedToBlock;
    fromBlock += event.range.step
  ) {
    const toBlock = Math.min(fromBlock + event.range.step - 1, resolvedToBlock);
    const batchLogs = await getLogsWithRetry(provider, {
      address,
      fromBlock,
      toBlock,
      topics,
    });

    const scannedBatchLogs: ScannedLogResult[] = [];

    batchLogs.forEach((log) => {
      const result: ScannedLogResult = {
        blockNumber: log.blockNumber,
        blockHash: log.blockHash,
        transactionHash: log.transactionHash,
        logIndex: log.index,
        address: log.address,
        topics: [...log.topics],
        data: log.data,
      };

      try {
        const decoded = decodeLog(log as EventLog, event.decode);
        if (decoded.topics || decoded.data) {
          result.decoded = decoded;
        }
      } catch (error) {
        result.decodeError = error instanceof Error ? error.message : String(error);
      }

      matchedLogs.push(result);
      scannedBatchLogs.push(result);
    });

    await options.onBatchComplete?.({
      fromBlock,
      toBlock,
      logs: scannedBatchLogs,
    });
  }

  return {
    resolvedToBlock,
    logs: matchedLogs,
  };
}
