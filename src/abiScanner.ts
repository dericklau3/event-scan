import type { JsonRpcProvider, Log } from "ethers";
import { getAddress, Interface } from "ethers";

type ProviderLike = Pick<JsonRpcProvider, "getLogs" | "getBlockNumber">;

type AbiEventArgFilterValue = string | readonly string[] | null | undefined;

export type AbiEventScanConfig = {
  address: string;
  abi: readonly (string | object)[];
  eventName: string;
  args?: Record<string, AbiEventArgFilterValue>;
  range: {
    fromBlock: number;
    toBlock: number | "latest";
    step: number;
  };
};

export type AbiScannedLogResult = {
  blockNumber: number;
  blockHash: string;
  transactionHash: string;
  logIndex: number;
  address: string;
  topics: string[];
  data: string;
  decoded?: Record<string, string>;
  decodeError?: string;
};

export type ScanAbiEventResult = {
  resolvedToBlock: number;
  logs: AbiScannedLogResult[];
};

const RETRY_ATTEMPTS = 3;

function normalizeDecodedValue(value: unknown): string {
  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value === "string") {
    if (/^0x[0-9a-fA-F]{40}$/.test(value)) {
      return getAddress(value).toLowerCase();
    }
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}

function buildFilterTopics(
  iface: Interface,
  eventName: string,
  args: Record<string, AbiEventArgFilterValue> = {},
) {
  const fragment = iface.getEvent(eventName);
  if (!fragment) {
    throw new Error(`ABI event not found: ${eventName}`);
  }

  const values = fragment.inputs.map((input) => {
    if (!input.indexed) {
      return null;
    }
    return args[input.name] ?? null;
  });

  return iface.encodeFilterTopics(fragment, values);
}

function decodeAbiLog(
  iface: Interface,
  eventName: string,
  log: { topics: readonly string[]; data: string },
): Record<string, string> {
  const parsed = iface.parseLog({
    topics: [...log.topics],
    data: log.data,
  });
  if (!parsed || parsed.name !== eventName) {
    throw new Error(`log does not match ABI event: ${eventName}`);
  }

  const decoded: Record<string, string> = {};
  parsed.fragment.inputs.forEach((input, index) => {
    decoded[input.name || `arg${index}`] = normalizeDecodedValue(parsed.args[index]);
  });

  return decoded;
}

async function getLogsWithRetry(
  provider: Pick<ProviderLike, "getLogs">,
  filter: { address: string; fromBlock: number; toBlock: number; topics: ReturnType<Interface["encodeFilterTopics"]> },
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

export async function scanAbiEvent(
  provider: ProviderLike,
  config: AbiEventScanConfig,
): Promise<ScanAbiEventResult> {
  const iface = new Interface(config.abi);
  const topics = buildFilterTopics(iface, config.eventName, config.args);
  const resolvedToBlock =
    config.range.toBlock === "latest" ? await provider.getBlockNumber() : config.range.toBlock;
  const matchedLogs: AbiScannedLogResult[] = [];

  if (config.range.fromBlock > resolvedToBlock) {
    return {
      resolvedToBlock,
      logs: matchedLogs,
    };
  }

  for (
    let fromBlock = config.range.fromBlock;
    fromBlock <= resolvedToBlock;
    fromBlock += config.range.step
  ) {
    const toBlock = Math.min(fromBlock + config.range.step - 1, resolvedToBlock);
    const logs = await getLogsWithRetry(provider, {
      address: config.address,
      fromBlock,
      toBlock,
      topics,
    });

    logs.forEach((log) => {
      const result: AbiScannedLogResult = {
        blockNumber: log.blockNumber,
        blockHash: log.blockHash,
        transactionHash: log.transactionHash,
        logIndex: log.index,
        address: log.address,
        topics: [...log.topics],
        data: log.data,
      };

      try {
        result.decoded = decodeAbiLog(iface, config.eventName, log);
      } catch (error) {
        result.decodeError = error instanceof Error ? error.message : String(error);
      }

      matchedLogs.push(result);
    });
  }

  return {
    resolvedToBlock,
    logs: matchedLogs,
  };
}
