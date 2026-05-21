import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  appendEventOutputBatch,
  readEventCheckpoint,
  writeEventCheckpoint,
  writeEventOutput,
} from "../src/output";

const tempDir = join(process.cwd(), "tmp-test-output");

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("writeEventOutput", () => {
  test("writes task metadata summary and logs to json", async () => {
    mkdirSync(tempDir, { recursive: true });

    await writeEventOutput(
      tempDir,
      {
        task: {
          name: "event-a",
          chain: "sepolia",
          address: "0x1111111111111111111111111111111111111111",
          topic0: "0x" + "11".repeat(32),
          topic1Filter: null,
          topic2Filter: "0x" + "22".repeat(32),
          topic3Filter: null,
          fromBlock: 1,
          toBlock: 2,
        },
        summary: {
          matchedLogs: 1,
          generatedAt: "2026-04-15T00:00:00.000Z",
        },
        logs: [
          {
            blockNumber: 1,
            transactionHash: "0x" + "33".repeat(32),
            topics: ["0x" + "11".repeat(32)],
            data: "0x",
          },
        ],
      },
      "event-a.json",
    );

    const saved = JSON.parse(readFileSync(join(tempDir, "event-a.json"), "utf8"));
    expect(saved.summary.matchedLogs).toBe(1);
    expect(saved.task.topic2Filter).toBe("0x" + "22".repeat(32));
  });

  test("appends new logs and refreshes summary incrementally", async () => {
    mkdirSync(tempDir, { recursive: true });

    await writeEventOutput(
      tempDir,
      {
        task: {
          name: "event-a",
          chain: "sepolia",
          address: "0x1111111111111111111111111111111111111111",
          topic0: "0x" + "11".repeat(32),
          topic1Filter: null,
          topic2Filter: null,
          topic3Filter: null,
          fromBlock: 1,
          toBlock: 2,
        },
        summary: {
          matchedLogs: 1,
          generatedAt: "2026-04-15T00:00:00.000Z",
        },
        logs: [
          {
            blockNumber: 1,
            transactionHash: "0x" + "33".repeat(32),
            topics: ["0x" + "11".repeat(32)],
            data: "0x",
          },
        ],
      },
      "event-a.json",
    );

    await appendEventOutputBatch(
      tempDir,
      {
        task: {
          name: "event-a",
          chain: "sepolia",
          address: "0x1111111111111111111111111111111111111111",
          topic0: "0x" + "11".repeat(32),
          topic1Filter: null,
          topic2Filter: null,
          topic3Filter: null,
          fromBlock: 1,
          toBlock: 4,
        },
        summary: {
          matchedLogs: 2,
          generatedAt: "2026-04-15T00:01:00.000Z",
        },
        logs: [
          {
            blockNumber: 4,
            transactionHash: "0x" + "44".repeat(32),
            topics: ["0x" + "11".repeat(32)],
            data: "0x",
          },
        ],
      },
      "event-a.json",
    );

    const saved = JSON.parse(readFileSync(join(tempDir, "event-a.json"), "utf8"));
    expect(saved.task.toBlock).toBe(4);
    expect(saved.summary.matchedLogs).toBe(2);
    expect(saved.logs).toHaveLength(2);
    expect(saved.logs[1].blockNumber).toBe(4);
  });
});

describe("checkpoint persistence", () => {
  test("reads checkpoint block when file exists", async () => {
    mkdirSync(tempDir, { recursive: true });
    writeFileSync(
      join(tempDir, "event-a.checkpoint.json"),
      JSON.stringify({ lastScannedBlock: 123 }, null, 2),
      "utf8",
    );

    await expect(readEventCheckpoint(tempDir, "event-a")).resolves.toBe(123);
  });

  test("writes checkpoint block to file", async () => {
    mkdirSync(tempDir, { recursive: true });

    await writeEventCheckpoint(tempDir, "event-a", 456);

    const saved = JSON.parse(readFileSync(join(tempDir, "event-a.checkpoint.json"), "utf8"));
    expect(saved.lastScannedBlock).toBe(456);
  });
});
