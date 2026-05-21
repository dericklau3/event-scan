# Event Log Scanner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Bun + ethers CLI that scans one contract on one chain for one or two event definitions, filters by `topic0` plus optional `topic1/topic2/topic3`, decodes configured topics and data fields, and writes one JSON file per event task.

**Architecture:** The CLI loads a single JSON config file, validates the chain/address/event task schema, creates one ethers provider, scans each configured event task in block batches, decodes matched logs using explicit topic/data type rules, and writes structured JSON outputs. The implementation keeps scanning, decoding, and output writing in separate modules so rule changes stay isolated from RPC and file-system concerns.

**Tech Stack:** Bun, TypeScript, ethers v6, Bun test

---

### Task 1: Bootstrap Bun TypeScript Project

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`

- [ ] **Step 1: Write the failing bootstrap test**

```typescript
// package.json should expose these scripts after bootstrap:
// "build": "tsc --noEmit"
// "scan": "bun run src/index.ts"
// "test": "bun test"
//
// This task uses command verification instead of a code test because the
// project does not exist yet.
```

- [ ] **Step 2: Run verification to confirm the project is not bootstrapped**

Run: `test -f package.json`
Expected: exit code `1`

- [ ] **Step 3: Write minimal bootstrap files**

```json
{
  "name": "event-scan",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "tsc --noEmit",
    "scan": "bun run src/index.ts",
    "test": "bun test"
  },
  "devDependencies": {
    "@types/bun": "^1.2.0",
    "typescript": "^5.9.0"
  },
  "dependencies": {
    "ethers": "^6.15.0"
  }
}
```

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "types": ["bun"],
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

```gitignore
node_modules
dist
outputs
```

- [ ] **Step 4: Run verification to confirm bootstrap files exist**

Run: `test -f package.json && test -f tsconfig.json && test -f .gitignore`
Expected: exit code `0`

- [ ] **Step 5: Commit**

```bash
git add package.json tsconfig.json .gitignore
git commit -m "chore: bootstrap bun typescript project"
```

### Task 2: Add Config Validation Tests

**Files:**
- Create: `test/config.test.ts`

- [ ] **Step 1: Write the failing config tests**

```typescript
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
              topic2: { type: "address", name: "maker" }
            },
            data: {
              types: ["uint256", "address"],
              names: ["amount", "receiver"]
            }
          },
          output: { file: "order-created.json" }
        }
      ]
    });

    expect(result.events).toHaveLength(1);
    expect(result.events[0].decode.topics?.topic2?.name).toBe("maker");
  });

  test("rejects configs with more than two events", () => {
    expect(() =>
      validateConfig({
        chain: { name: "sepolia", rpcUrl: "https://rpc.example" },
        address: "0x1111111111111111111111111111111111111111",
        events: [
          { name: "a", filter: { topic0: "0x" + "11".repeat(32) }, range: { fromBlock: 1, toBlock: 2, step: 1 }, decode: { topics: { topic1: { type: "uint256" } } }, output: { file: "a.json" } },
          { name: "b", filter: { topic0: "0x" + "22".repeat(32) }, range: { fromBlock: 1, toBlock: 2, step: 1 }, decode: { topics: { topic1: { type: "uint256" } } }, output: { file: "b.json" } },
          { name: "c", filter: { topic0: "0x" + "33".repeat(32) }, range: { fromBlock: 1, toBlock: 2, step: 1 }, decode: { topics: { topic1: { type: "uint256" } } }, output: { file: "c.json" } }
        ]
      })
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
                names: ["onlyOne"]
              }
            },
            output: { file: "broken.json" }
          }
        ]
      })
    ).toThrow("decode.data.names length must match decode.data.types length");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/config.test.ts`
Expected: FAIL with `Cannot find module "../src/config"` or equivalent missing implementation error

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/config.ts
export type TopicPosition = "topic1" | "topic2" | "topic3";

export type DecodeTopicRule = {
  type: string;
  name?: string;
};

export type EventTaskConfig = {
  name: string;
  filter: {
    topic0: string;
    topic1?: string | null;
    topic2?: string | null;
    topic3?: string | null;
  };
  range: {
    fromBlock: number;
    toBlock: number | "latest";
    step: number;
  };
  decode: {
    topics?: Partial<Record<TopicPosition, DecodeTopicRule>>;
    data?: {
      types: string[];
      names?: string[];
    };
  };
  output: {
    file: string;
  };
};

export type AppConfig = {
  chain: {
    name: string;
    rpcUrl: string;
  };
  address: string;
  events: EventTaskConfig[];
};

export function validateConfig(input: unknown): AppConfig {
  const config = input as AppConfig;
  // validate top-level, event count, address, topic hashes, ranges, decode rules
  return config;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/config.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add test/config.test.ts src/config.ts
git commit -m "feat: validate scanner config"
```

### Task 3: Add Topic/Data Decode Tests

**Files:**
- Create: `test/decode.test.ts`
- Create: `src/decode.ts`

- [ ] **Step 1: Write the failing decoder tests**

```typescript
import { describe, expect, test } from "bun:test";
import { decodeLog } from "../src/decode";

describe("decodeLog", () => {
  test("decodes configured topics and data into named fields", () => {
    const decoded = decodeLog(
      {
        topics: [
          "0x" + "aa".repeat(32),
          "0x" + "00".repeat(31) + "2a",
          "0x" + "00".repeat(12) + "1111111111111111111111111111111111111111",
        ],
        data:
          "0x" +
          "00".repeat(31) + "64" +
          "00".repeat(12) + "2222222222222222222222222222222222222222",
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
      }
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
      }
    );

    expect(decoded.topics).toEqual({ topic1: "7" });
    expect(decoded.data).toEqual({ field0: "8" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/decode.test.ts`
Expected: FAIL with `Cannot find module "../src/decode"` or equivalent missing implementation error

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/decode.ts
import { AbiCoder } from "ethers";
import type { EventTaskConfig } from "./config";

const coder = AbiCoder.defaultAbiCoder();

export function decodeLog(
  log: { topics: string[]; data: string },
  decode: EventTaskConfig["decode"]
) {
  return {
    topics: {},
    data: {},
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/decode.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add test/decode.test.ts src/decode.ts
git commit -m "feat: add rule based log decoder"
```

### Task 4: Add Batched Scan Tests

**Files:**
- Create: `test/scanner.test.ts`
- Create: `src/scanner.ts`

- [ ] **Step 1: Write the failing scanner tests**

```typescript
import { describe, expect, test } from "bun:test";
import { scanEventTask } from "../src/scanner";

describe("scanEventTask", () => {
  test("builds null-padded topics arrays and scans in batches", async () => {
    const calls: Array<{ fromBlock: number; toBlock: number; topics: unknown[] }> = [];
    const provider = {
      getLogs: async (filter: { fromBlock: number; toBlock: number; topics: unknown[] }) => {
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
      { fromBlock: 10, toBlock: 11, topics: ["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)] },
      { fromBlock: 12, toBlock: 13, topics: ["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)] },
      { fromBlock: 14, toBlock: 14, topics: ["0x" + "11".repeat(32), null, "0x" + "22".repeat(32)] },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/scanner.test.ts`
Expected: FAIL with `Cannot find module "../src/scanner"` or equivalent missing implementation error

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/scanner.ts
import type { EventTaskConfig } from "./config";

export async function scanEventTask(
  provider: { getLogs: (filter: Record<string, unknown>) => Promise<unknown[]> },
  address: string,
  event: EventTaskConfig
) {
  // build topics array with null placeholders and iterate by step
  return [];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/scanner.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add test/scanner.test.ts src/scanner.ts
git commit -m "feat: add batched event scanner"
```

### Task 5: Add JSON Output Tests

**Files:**
- Create: `test/output.test.ts`
- Create: `src/output.ts`

- [ ] **Step 1: Write the failing output tests**

```typescript
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writeEventOutput } from "../src/output";

const tempDir = join(process.cwd(), "tmp-test-output");

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("writeEventOutput", () => {
  test("writes task metadata summary and logs to json", async () => {
    mkdirSync(tempDir, { recursive: true });

    await writeEventOutput(tempDir, {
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
    }, "event-a.json");

    const saved = JSON.parse(readFileSync(join(tempDir, "event-a.json"), "utf8"));
    expect(saved.summary.matchedLogs).toBe(1);
    expect(saved.task.topic2Filter).toBe("0x" + "22".repeat(32));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/output.test.ts`
Expected: FAIL with `Cannot find module "../src/output"` or equivalent missing implementation error

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/output.ts
export async function writeEventOutput(
  outputDir: string,
  payload: unknown,
  fileName: string
) {
  // create directory and write pretty JSON
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/output.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add test/output.test.ts src/output.ts
git commit -m "feat: add json output writer"
```

### Task 6: Add CLI Integration Test

**Files:**
- Create: `test/cli.test.ts`
- Create: `test/fixtures/config.single-event.json`
- Create: `src/index.ts`

- [ ] **Step 1: Write the failing CLI integration test**

```typescript
import { describe, expect, test } from "bun:test";
import { runCli } from "../src/index";

describe("runCli", () => {
  test("loads config and validates required arguments", async () => {
    await expect(runCli(["--config", "missing.json"])).rejects.toThrow("Config file not found");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test test/cli.test.ts`
Expected: FAIL with `Cannot find module "../src/index"` or equivalent missing implementation error

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/index.ts
export async function runCli(argv: string[]) {
  // parse --config and optional --output-dir
  // load config, validate, construct provider, scan each event, decode logs, write outputs
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test test/cli.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add test/cli.test.ts test/fixtures/config.single-event.json src/index.ts
git commit -m "feat: wire scanner cli"
```

### Task 7: Verify End-to-End and Polish Docs

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-04-15-event-log-scanner-design.md`

- [ ] **Step 1: Write the failing documentation check**

```text
The repository should explain:
- how to install dependencies
- how to run the scanner with a config file
- what the config schema looks like
```

- [ ] **Step 2: Run verification to confirm docs are missing**

Run: `test -f README.md`
Expected: exit code `1`

- [ ] **Step 3: Write minimal documentation**

```markdown
# event-scan

## Install

`bun install`

## Run

`bun run scan --config ./config.json --output-dir ./outputs`

## Config

Top-level fields:
- `chain`
- `address`
- `events`
```

- [ ] **Step 4: Run verification to confirm docs exist and tests pass**

Run: `test -f README.md && bun test && bun run build`
Expected: exit code `0`

- [ ] **Step 5: Commit**

```bash
git add README.md docs/superpowers/specs/2026-04-15-event-log-scanner-design.md
git commit -m "docs: add scanner usage guide"
```

