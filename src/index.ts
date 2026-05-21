import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { JsonRpcProvider } from "ethers";
import { validateConfig } from "./config";
import {
  appendEventOutputBatch,
  readEventCheckpoint,
  writeEventCheckpoint,
  writeEventOutput,
} from "./output";
import { scanEventTask } from "./scanner";

type RunCliOptions = {
  createProvider?: (rpcUrl: string) => Pick<JsonRpcProvider, "getLogs" | "getBlockNumber">;
};

type ParsedArgs = {
  configPath: string;
  outputDir: string;
};

function parseArgs(argv: string[]): ParsedArgs {
  let configPath: string | undefined;
  let outputDir = "outputs";

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--config") {
      configPath = argv[index + 1];
      index += 1;
      continue;
    }
    if (arg === "--output-dir") {
      outputDir = argv[index + 1] ?? outputDir;
      index += 1;
      continue;
    }
  }

  if (!configPath) {
    throw new Error("Missing required --config argument");
  }

  return {
    configPath,
    outputDir,
  };
}

export async function runCli(argv: string[], options: RunCliOptions = {}) {
  const { configPath, outputDir } = parseArgs(argv);
  const resolvedConfigPath = resolve(configPath);

  if (!existsSync(resolvedConfigPath)) {
    throw new Error("Config file not found");
  }

  const rawConfig = JSON.parse(readFileSync(resolvedConfigPath, "utf8"));
  const config = validateConfig(rawConfig);
  const createProvider =
    options.createProvider ?? ((rpcUrl: string) => new JsonRpcProvider(rpcUrl));
  const provider = createProvider(config.chain.rpcUrl);

  const results = [];

  for (const event of config.events) {
    const checkpointBlock = await readEventCheckpoint(outputDir, event.name);
    const resumeFromBlock =
      checkpointBlock === null ? event.range.fromBlock : Math.max(event.range.fromBlock, checkpointBlock + 1);
    const outputPath = join(outputDir, event.output.file);
    const existingMatchedLogs = existsSync(outputPath)
      ? ((JSON.parse(readFileSync(outputPath, "utf8")) as { logs?: unknown[] }).logs?.length ?? 0)
      : 0;
    let matchedLogs = existingMatchedLogs;
    let hasWrittenOutput = false;

    const scanResult = await scanEventTask(provider, config.address, event, {
      startBlock: resumeFromBlock,
      onBatchComplete: async (batch) => {
        if (batch.logs.length > 0) {
          matchedLogs += batch.logs.length;
          await appendEventOutputBatch(
            outputDir,
            {
              task: {
                name: event.name,
                chain: config.chain.name,
                address: config.address,
                topic0: event.filter.topic0,
                topic1Filter: event.filter.topic1 ?? null,
                topic2Filter: event.filter.topic2 ?? null,
                topic3Filter: event.filter.topic3 ?? null,
                fromBlock: event.range.fromBlock,
                toBlock: batch.toBlock,
              },
              summary: {
                matchedLogs,
                generatedAt: new Date().toISOString(),
              },
              logs: batch.logs,
            },
            event.output.file,
          );
          hasWrittenOutput = true;
        }

        await writeEventCheckpoint(outputDir, event.name, batch.toBlock);
      },
    });

    matchedLogs = existingMatchedLogs + scanResult.logs.length;
    const payload = {
      task: {
        name: event.name,
        chain: config.chain.name,
        address: config.address,
        topic0: event.filter.topic0,
        topic1Filter: event.filter.topic1 ?? null,
        topic2Filter: event.filter.topic2 ?? null,
        topic3Filter: event.filter.topic3 ?? null,
        fromBlock: event.range.fromBlock,
        toBlock: scanResult.resolvedToBlock,
      },
      summary: {
        matchedLogs,
        generatedAt: new Date().toISOString(),
      },
      logs: scanResult.logs,
    };

    if (!hasWrittenOutput && !existsSync(outputPath)) {
      await writeEventOutput(outputDir, payload, event.output.file);
    }

    if (scanResult.resolvedToBlock >= event.range.fromBlock) {
      await writeEventCheckpoint(
        outputDir,
        event.name,
        Math.max(event.range.fromBlock - 1, scanResult.resolvedToBlock),
      );
    }

    results.push(payload);
  }

  return results;
}

if (import.meta.main) {
  runCli(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
