import { describe, expect, test } from "bun:test";
import { decodeLog } from "../src/decode";

describe("decodeLog", () => {
  test("decodes configured topics and data into named fields", () => {
    const decoded = decodeLog(
      {
        topics: [
          "0x" + "aa".repeat(32),
          "0x" + "00".repeat(31) + "2a",
          "0x0000000000000000000000001111111111111111111111111111111111111111",
        ],
        data:
          "0x" +
          "00".repeat(31) +
          "64" +
          "0000000000000000000000002222222222222222222222222222222222222222",
      },
      {
        topics: {
          topic1: { type: "uint256", name: "marketId" },
          topic2: { type: "address", name: "maker" },
        },
        data: {
          types: ["uint256", "address"],
          names: ["amount", "receiver"],
        },
      },
    );

    expect(decoded.topics).toEqual({
      marketId: "42",
      maker: "0x1111111111111111111111111111111111111111",
    });
    expect(decoded.data).toEqual({
      amount: "100",
      receiver: "0x2222222222222222222222222222222222222222",
    });
  });

  test("uses fallback field names when names are omitted", () => {
    const decoded = decodeLog(
      {
        topics: ["0x" + "aa".repeat(32), "0x" + "00".repeat(31) + "07"],
        data: "0x" + "00".repeat(31) + "08",
      },
      {
        topics: {
          topic1: { type: "uint256" },
        },
        data: {
          types: ["uint256"],
        },
      },
    );

    expect(decoded.topics).toEqual({ topic1: "7" });
    expect(decoded.data).toEqual({ field0: "8" });
  });
});
