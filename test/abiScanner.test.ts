import { describe, expect, test } from "bun:test";
import { Interface, zeroPadValue } from "ethers";
import { scanAbiEvent } from "../src/abiScanner";

describe("scanAbiEvent", () => {
  test("builds filters from ABI and decodes matched logs", async () => {
    const abi = ["event Transfer(address indexed from, address indexed to, uint256 value)"];
    const iface = new Interface(abi);
    const topic0 = iface.getEvent("Transfer")?.topicHash;
    const from = "0x1111111111111111111111111111111111111111";
    const to = "0x2222222222222222222222222222222222222222";
    const calls: Array<{ address: string; fromBlock: number; toBlock: number; topics: readonly unknown[] }> = [];
    const provider = {
      getLogs: async (filter: { address: string; fromBlock: number; toBlock: number; topics: readonly unknown[] }) => {
        calls.push(filter);
        return filter.fromBlock === 1
          ? [
              {
                address: "0x3333333333333333333333333333333333333333",
                blockNumber: 1,
                blockHash: "0x" + "aa".repeat(32),
                transactionHash: "0x" + "bb".repeat(32),
                index: 0,
                topics: [
                  topic0,
                  zeroPadValue(from, 32),
                  zeroPadValue(to, 32),
                ],
                data: iface.encodeEventLog(iface.getEvent("Transfer")!, [from, to, 100n]).data,
              },
            ]
          : [];
      },
    };

    const result = await scanAbiEvent(provider as never, {
      address: "0x3333333333333333333333333333333333333333",
      abi,
      eventName: "Transfer",
      args: { from },
      range: { fromBlock: 1, toBlock: 3, step: 2 },
    });

    expect(calls).toEqual([
      {
        address: "0x3333333333333333333333333333333333333333",
        fromBlock: 1,
        toBlock: 2,
        topics: [topic0, zeroPadValue(from, 32)],
      },
      {
        address: "0x3333333333333333333333333333333333333333",
        fromBlock: 3,
        toBlock: 3,
        topics: [topic0, zeroPadValue(from, 32)],
      },
    ]);
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0]?.decoded).toEqual({
      from,
      to,
      value: "100",
    });
  });
});
