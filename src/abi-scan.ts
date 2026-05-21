import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { JsonRpcProvider } from "ethers";
import { scanAbiEvent } from "./abiScanner";

const CONFIG_FILE = "config.json";
const ABI_FILE = "SampleToken.json";
const OUTPUT_FILE = "outputs/abi-event.json";

const CONTRACT_ADDRESS = "0x1111111111111111111111111111111111111111";
const EVENT_NAME = "Transfer";
const FROM_BLOCK = 1;
const TO_BLOCK: number | "latest" = "latest";
const STEP = 2000;

const ARG_FILTERS = {
  // from: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  // to: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
};

type RpcConfig = {
  chain?: {
    rpcUrl?: unknown;
  };
};

type AbiJsonItem = string | Record<string, unknown>;

function readRpcUrl(configFile: string): string {
  const configPath = resolve(configFile);
  if (!existsSync(configPath)) {
    throw new Error(`Config file not found: ${configPath}`);
  }

  const parsed = JSON.parse(readFileSync(configPath, "utf8")) as RpcConfig;
  if (typeof parsed.chain?.rpcUrl !== "string" || parsed.chain.rpcUrl.length === 0) {
    throw new Error("config.chain.rpcUrl must be a non-empty string");
  }

  return parsed.chain.rpcUrl;
}

function normalizeAbi(value: unknown): AbiJsonItem[] {
  if (!Array.isArray(value)) {
    throw new Error("ABI file must contain an ABI array or an object with an abi array");
  }
  if (!value.every((item): item is AbiJsonItem => typeof item === "string" || (item !== null && typeof item === "object"))) {
    throw new Error("ABI array items must be strings or objects");
  }

  return value;
}

function readAbi(abiFile: string): AbiJsonItem[] {
  const abiPath = resolve("abi", abiFile);
  if (!existsSync(abiPath)) {
    throw new Error(`ABI file not found: ${abiPath}`);
  }

  const parsed = JSON.parse(readFileSync(abiPath, "utf8")) as { abi?: unknown } | unknown[];
  if (Array.isArray(parsed)) {
    return normalizeAbi(parsed);
  }
  if (parsed && typeof parsed === "object" && Array.isArray((parsed as { abi?: unknown }).abi)) {
    return normalizeAbi((parsed as { abi: unknown[] }).abi);
  }

  throw new Error("ABI file must contain an ABI array or an object with an abi array");
}

async function main() {
  const rpcUrl = readRpcUrl(CONFIG_FILE);
  const abi = readAbi(ABI_FILE);
  const provider = new JsonRpcProvider(rpcUrl);
  const result = await scanAbiEvent(provider, {
    address: CONTRACT_ADDRESS,
    abi,
    eventName: EVENT_NAME,
    args: ARG_FILTERS,
    range: {
      fromBlock: FROM_BLOCK,
      toBlock: TO_BLOCK,
      step: STEP,
    },
  });

  await mkdir(dirname(OUTPUT_FILE), { recursive: true });
  await writeFile(
    join(OUTPUT_FILE),
    `${JSON.stringify(
      {
        task: {
          address: CONTRACT_ADDRESS,
          abiFile: ABI_FILE,
          eventName: EVENT_NAME,
          fromBlock: FROM_BLOCK,
          toBlock: result.resolvedToBlock,
          step: STEP,
          args: ARG_FILTERS,
        },
        summary: {
          matchedLogs: result.logs.length,
          generatedAt: new Date().toISOString(),
        },
        logs: result.logs,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

if (import.meta.main) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
