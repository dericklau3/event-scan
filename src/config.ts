import { getAddress, isAddress } from "ethers";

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

const TOPIC_KEYS: TopicPosition[] = ["topic1", "topic2", "topic3"];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function isTopicHash(value: unknown): value is string {
  return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
}

function validateTopicRule(rule: unknown, key: TopicPosition): DecodeTopicRule {
  assert(rule && typeof rule === "object", `decode.topics.${key} must be an object`);
  const typedRule = rule as DecodeTopicRule;
  assert(typeof typedRule.type === "string" && typedRule.type.length > 0, `decode.topics.${key}.type must be a non-empty string`);
  if (typedRule.name !== undefined) {
    assert(typeof typedRule.name === "string" && typedRule.name.length > 0, `decode.topics.${key}.name must be a non-empty string`);
  }
  return typedRule;
}

function validateEventTask(event: unknown): EventTaskConfig {
  assert(event && typeof event === "object", "event must be an object");
  const typedEvent = event as EventTaskConfig;

  assert(typeof typedEvent.name === "string" && typedEvent.name.length > 0, "event.name must be a non-empty string");
  assert(typedEvent.filter && typeof typedEvent.filter === "object", "event.filter must be an object");
  assert(isTopicHash(typedEvent.filter.topic0), "filter.topic0 must be a 32-byte hex string");

  for (const key of TOPIC_KEYS) {
    const value = typedEvent.filter[key];
    if (value !== undefined && value !== null) {
      assert(isTopicHash(value), `filter.${key} must be a 32-byte hex string`);
    }
  }

  assert(typedEvent.range && typeof typedEvent.range === "object", "event.range must be an object");
  assert(Number.isInteger(typedEvent.range.fromBlock) && typedEvent.range.fromBlock >= 0, "range.fromBlock must be a non-negative integer");
  assert(
    typedEvent.range.toBlock === "latest" ||
      (Number.isInteger(typedEvent.range.toBlock) && (typedEvent.range.toBlock as number) >= typedEvent.range.fromBlock),
    'range.toBlock must be "latest" or an integer >= range.fromBlock',
  );
  assert(Number.isInteger(typedEvent.range.step) && typedEvent.range.step > 0, "range.step must be a positive integer");

  assert(typedEvent.decode && typeof typedEvent.decode === "object", "event.decode must be an object");

  const normalizedTopics: Partial<Record<TopicPosition, DecodeTopicRule>> = {};
  if (typedEvent.decode.topics !== undefined) {
    assert(typedEvent.decode.topics && typeof typedEvent.decode.topics === "object", "decode.topics must be an object");
    for (const key of TOPIC_KEYS) {
      if (typedEvent.decode.topics[key] !== undefined) {
        normalizedTopics[key] = validateTopicRule(typedEvent.decode.topics[key], key);
      }
    }
  }

  let normalizedData: EventTaskConfig["decode"]["data"];
  if (typedEvent.decode.data !== undefined) {
    assert(typedEvent.decode.data && typeof typedEvent.decode.data === "object", "decode.data must be an object");
    assert(Array.isArray(typedEvent.decode.data.types) && typedEvent.decode.data.types.length > 0, "decode.data.types must be a non-empty array");
    assert(
      typedEvent.decode.data.types.every((value) => typeof value === "string" && value.length > 0),
      "decode.data.types must only contain non-empty strings",
    );
    if (typedEvent.decode.data.names !== undefined) {
      assert(Array.isArray(typedEvent.decode.data.names), "decode.data.names must be an array");
      assert(
        typedEvent.decode.data.names.length === typedEvent.decode.data.types.length,
        "decode.data.names length must match decode.data.types length",
      );
      assert(
        typedEvent.decode.data.names.every((value) => typeof value === "string" && value.length > 0),
        "decode.data.names must only contain non-empty strings",
      );
    }

    normalizedData = {
      types: [...typedEvent.decode.data.types],
      names: typedEvent.decode.data.names ? [...typedEvent.decode.data.names] : undefined,
    };
  }

  assert(
    Object.keys(normalizedTopics).length > 0 || normalizedData !== undefined,
    "event must define at least one decode rule",
  );

  assert(typedEvent.output && typeof typedEvent.output === "object", "event.output must be an object");
  assert(typeof typedEvent.output.file === "string" && typedEvent.output.file.length > 0, "output.file must be a non-empty string");

  return {
    name: typedEvent.name,
    filter: {
      topic0: typedEvent.filter.topic0,
      topic1: typedEvent.filter.topic1 ?? undefined,
      topic2: typedEvent.filter.topic2 ?? undefined,
      topic3: typedEvent.filter.topic3 ?? undefined,
    },
    range: {
      fromBlock: typedEvent.range.fromBlock,
      toBlock: typedEvent.range.toBlock,
      step: typedEvent.range.step,
    },
    decode: {
      topics: Object.keys(normalizedTopics).length > 0 ? normalizedTopics : undefined,
      data: normalizedData,
    },
    output: {
      file: typedEvent.output.file,
    },
  };
}

export function validateConfig(input: unknown): AppConfig {
  assert(input && typeof input === "object", "config must be an object");
  const config = input as AppConfig;

  assert(config.chain && typeof config.chain === "object", "chain must be an object");
  assert(typeof config.chain.name === "string" && config.chain.name.length > 0, "chain.name must be a non-empty string");
  assert(typeof config.chain.rpcUrl === "string" && config.chain.rpcUrl.length > 0, "chain.rpcUrl must be a non-empty string");

  assert(typeof config.address === "string" && isAddress(config.address), "address must be a valid EVM address");
  assert(Array.isArray(config.events), "events must be an array");
  assert(config.events.length >= 1 && config.events.length <= 2, "events must contain 1 or 2 items");

  return {
    chain: {
      name: config.chain.name,
      rpcUrl: config.chain.rpcUrl,
    },
    address: getAddress(config.address),
    events: config.events.map(validateEventTask),
  };
}
