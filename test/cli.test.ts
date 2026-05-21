import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runCli } from "../src/index";

const tempRoots: string[] = [];

afterEach(() => {
  tempRoots.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true }));
});

describe("runCli", () => {
  test("loads config and validates required arguments", async () => {
    await expect(runCli(["--config", "missing.json"])).rejects.toThrow("Config file not found");
  });

  test("scans configured events and writes outputs", async () => {
    const root = mkdtempSync(join(tmpdir(), "event-scan-"));
    tempRoots.push(root);

    const configPath = join(root, "config.json");
    const outputDir = join(root, "outputs");

    writeFileSync(
      configPath,
      JSON.stringify({
        chain: {
          name: "sepolia",
          rpcUrl: "https://rpc.example",
        },
        address: "0x1111111111111111111111111111111111111111",
        events: [
          {
            name: "event-a",
            filter: {
              topic0: "0x" + "11".repeat(32),
            },
            range: {
              fromBlock: 1,
              toBlock: 1,
              step: 100,
            },
            decode: {
              topics: {
                topic1: { type: "uint256", name: "marketId" },
              },
              data: {
                types: ["address"],
                names: ["receiver"],
              },
            },
            output: {
              file: "event-a.json",
            },
          },
        ],
      }),
      "utf8",
    );

    const provider = {
      getBlockNumber: async () => 1,
      getLogs: async () => [
        {
          address: "0x1111111111111111111111111111111111111111",
          blockNumber: 1,
          blockHash: "0x" + "aa".repeat(32),
          transactionHash: "0x" + "bb".repeat(32),
          index: 0,
          topics: [
            "0x" + "11".repeat(32),
            "0x" + "00".repeat(31) + "2a",
          ],
          data: "0x0000000000000000000000002222222222222222222222222222222222222222",
        },
      ],
    };

    await runCli(["--config", configPath, "--output-dir", outputDir], {
      createProvider: () => provider as never,
    });

    const saved = JSON.parse(readFileSync(join(outputDir, "event-a.json"), "utf8"));
    expect(saved.summary.matchedLogs).toBe(1);
    expect(saved.logs[0].decoded.topics.marketId).toBe("42");
    expect(saved.logs[0].decoded.data.receiver).toBe("0x2222222222222222222222222222222222222222");
  });

  test("resumes from checkpoint and skips already scanned blocks", async () => {
    const root = mkdtempSync(join(tmpdir(), "event-scan-"));
    tempRoots.push(root);

    const configPath = join(root, "config.json");
    const outputDir = join(root, "outputs");
    const filters: Array<{ fromBlock: number; toBlock: number }> = [];

    writeFileSync(
      configPath,
      JSON.stringify({
        chain: {
          name: "sepolia",
          rpcUrl: "https://rpc.example",
        },
        address: "0x1111111111111111111111111111111111111111",
        events: [
          {
            name: "event-a",
            filter: {
              topic0: "0x" + "11".repeat(32),
              topic1: "0x" + "22".repeat(32),
            },
            range: {
              fromBlock: 1,
              toBlock: 5,
              step: 2,
            },
            decode: {
              topics: {
                topic1: { type: "uint256", name: "marketId" },
              },
            },
            output: {
              file: "event-a.json",
            },
          },
        ],
      }),
      "utf8",
    );

    mkdirSync(outputDir, { recursive: true });
    writeFileSync(
      join(outputDir, "event-a.checkpoint.json"),
      JSON.stringify({ lastScannedBlock: 3 }, null, 2),
      "utf8",
    );

    const provider = {
      getBlockNumber: async () => 5,
      getLogs: async (filter: { fromBlock: number; toBlock: number }) => {
        filters.push({ fromBlock: filter.fromBlock, toBlock: filter.toBlock });
        return [];
      },
    };

    await runCli(["--config", configPath, "--output-dir", outputDir], {
      createProvider: () => provider as never,
    });

    expect(filters).toEqual([{ fromBlock: 4, toBlock: 5 }]);
    const checkpoint = JSON.parse(readFileSync(join(outputDir, "event-a.checkpoint.json"), "utf8"));
    expect(checkpoint.lastScannedBlock).toBe(5);
  });
});
