import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "bun:test";
import { validateConfig } from "../src/config";

describe("validateConfig", () => {
  test("accepts one event task with topic and data decode rules", () => {
    const result = validateConfig({
      chain: { name: "sepolia", rpcUrl: "https://rpc.example" },
      address: "0x1111111111111111111111111111111111111111",
      events: [
        {
          name: "order-created",
          filter: { topic0: "0x" + "11".repeat(32), topic2: "0x" + "22".repeat(32) },
          range: { fromBlock: 1, toBlock: 10, step: 5 },
          decode: {
            topics: {
              topic1: { type: "uint256", name: "marketId" },
              topic2: { type: "address", name: "maker" },
            },
            data: {
              types: ["uint256", "address"],
              names: ["amount", "receiver"],
            },
          },
          output: { file: "order-created.json" },
        },
      ],
    });

    expect(result.events).toHaveLength(1);
    expect(result.events[0]?.decode.topics?.topic2?.name).toBe("maker");
  });

  test("rejects configs with more than two events", () => {
    expect(() =>
      validateConfig({
        chain: { name: "sepolia", rpcUrl: "https://rpc.example" },
        address: "0x1111111111111111111111111111111111111111",
        events: [
          { name: "a", filter: { topic0: "0x" + "11".repeat(32) }, range: { fromBlock: 1, toBlock: 2, step: 1 }, decode: { topics: { topic1: { type: "uint256" } } }, output: { file: "a.json" } },
          { name: "b", filter: { topic0: "0x" + "22".repeat(32) }, range: { fromBlock: 1, toBlock: 2, step: 1 }, decode: { topics: { topic1: { type: "uint256" } } }, output: { file: "b.json" } },
          { name: "c", filter: { topic0: "0x" + "33".repeat(32) }, range: { fromBlock: 1, toBlock: 2, step: 1 }, decode: { topics: { topic1: { type: "uint256" } } }, output: { file: "c.json" } },
        ],
      }),
    ).toThrow("events must contain 1 or 2 items");
  });

  test("rejects data names length mismatches", () => {
    expect(() =>
      validateConfig({
        chain: { name: "sepolia", rpcUrl: "https://rpc.example" },
        address: "0x1111111111111111111111111111111111111111",
        events: [
          {
            name: "broken",
            filter: { topic0: "0x" + "11".repeat(32) },
            range: { fromBlock: 1, toBlock: "latest", step: 10 },
            decode: {
              data: {
                types: ["uint256", "address"],
                names: ["onlyOne"],
              },
            },
            output: { file: "broken.json" },
          },
        ],
      }),
    ).toThrow("decode.data.names length must match decode.data.types length");
  });

  test("keeps the repository example config focused on the shared RPC setting", () => {
    const exampleConfig = JSON.parse(
      readFileSync(resolve(import.meta.dir, "../config.example.json"), "utf8"),
    );

    expect(exampleConfig.chain.rpcUrl).toBe("https://ethereum-sepolia-rpc.publicnode.com");
    expect(exampleConfig.address).toBeUndefined();
    expect(exampleConfig.events).toBeUndefined();
  });
});
