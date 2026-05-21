import { describe, expect, test } from "bun:test";
import { buildTopicsFilter, scanEventTask } from "../src/scanner";

describe("buildTopicsFilter", () => {
  test("pads null values to preserve topic positions", () => {
    expect(
      buildTopicsFilter({
        topic0: "0x" + "11".repeat(32),
        topic2: "0x" + "22".repeat(32),
      }),
    ).toEqual(["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)]);
  });
});

describe("scanEventTask", () => {
  test("scans ranges in batches", async () => {
    const calls: Array<{ address: string; fromBlock: number; toBlock: number; topics: unknown[] }> = [];
    const provider = {
      getLogs: async (filter: { address: string; fromBlock: number; toBlock: number; topics: unknown[] }) => {
        calls.push(filter);
        return [];
      },
    };

    await scanEventTask(provider as never, "0x1111111111111111111111111111111111111111", {
      name: "event-a",
      filter: {
        topic0: "0x" + "11".repeat(32),
        topic2: "0x" + "22".repeat(32),
      },
      range: { fromBlock: 10, toBlock: 14, step: 2 },
      decode: { topics: { topic1: { type: "uint256" } } },
      output: { file: "event-a.json" },
    });

    expect(calls).toEqual([
      {
        address: "0x1111111111111111111111111111111111111111",
        fromBlock: 10,
        toBlock: 11,
        topics: ["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)],
      },
      {
        address: "0x1111111111111111111111111111111111111111",
        fromBlock: 12,
        toBlock: 13,
        topics: ["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)],
      },
      {
        address: "0x1111111111111111111111111111111111111111",
        fromBlock: 14,
        toBlock: 14,
        topics: ["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)],
      },
    ]);
  });
});
