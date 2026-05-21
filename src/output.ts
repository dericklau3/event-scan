import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

export type EventOutputPayload = {
  task: {
    name: string;
    chain: string;
    address: string;
    topic0: string;
    topic1Filter: string | null;
    topic2Filter: string | null;
    topic3Filter: string | null;
    fromBlock: number;
    toBlock: number;
  };
  summary: {
    matchedLogs: number;
    generatedAt: string;
  };
  logs: unknown[];
};

function getOutputPath(outputDir: string, fileName: string): string {
  return join(outputDir, fileName);
}

function getCheckpointPath(outputDir: string, eventName: string): string {
  return join(outputDir, `${eventName}.checkpoint.json`);
}

export async function writeEventOutput(
  outputDir: string,
  payload: EventOutputPayload,
  fileName: string,
): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  await writeFile(getOutputPath(outputDir, fileName), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

export async function appendEventOutputBatch(
  outputDir: string,
  payload: EventOutputPayload,
  fileName: string,
): Promise<void> {
  const outputPath = getOutputPath(outputDir, fileName);
  if (!existsSync(outputPath)) {
    await writeEventOutput(outputDir, payload, fileName);
    return;
  }

  const existing = JSON.parse(await readFile(outputPath, "utf8")) as EventOutputPayload;
  const nextPayload: EventOutputPayload = {
    ...payload,
    task: {
      ...existing.task,
      ...payload.task,
      toBlock: payload.task.toBlock,
    },
    summary: payload.summary,
    logs: [...existing.logs, ...payload.logs],
  };

  await writeEventOutput(outputDir, nextPayload, fileName);
}

export async function readEventCheckpoint(outputDir: string, eventName: string): Promise<number | null> {
  const checkpointPath = getCheckpointPath(outputDir, eventName);
  if (!existsSync(checkpointPath)) {
    return null;
  }

  const parsed = JSON.parse(await readFile(checkpointPath, "utf8")) as { lastScannedBlock?: unknown };
  return typeof parsed.lastScannedBlock === "number" ? parsed.lastScannedBlock : null;
}

export async function writeEventCheckpoint(
  outputDir: string,
  eventName: string,
  lastScannedBlock: number,
): Promise<void> {
  await mkdir(outputDir, { recursive: true });
  await writeFile(
    getCheckpointPath(outputDir, eventName),
    `${JSON.stringify({ eventName, lastScannedBlock }, null, 2)}\n`,
    "utf8",
  );
}

export function getDefaultCheckpointEventName(fileName: string): string {
  return basename(fileName, extname(fileName));
}
