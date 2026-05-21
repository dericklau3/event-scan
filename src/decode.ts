import { AbiCoder, getAddress } from "ethers";
import type { EventTaskConfig, TopicPosition } from "./config";

const coder = AbiCoder.defaultAbiCoder();

type DecodedLog = {
  topics?: Record<string, string>;
  data?: Record<string, string>;
};

const TOPIC_INDEX: Record<TopicPosition, number> = {
  topic1: 1,
  topic2: 2,
  topic3: 3,
};

function normalizeDecodedValue(value: unknown): string {
  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value === "string") {
    if (/^0x[0-9a-fA-F]{40}$/.test(value)) {
      return getAddress(value).toLowerCase();
    }
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  throw new Error(`unsupported decoded value type: ${typeof value}`);
}

function decodeTopicValue(topicHex: string, type: string): string {
  const [decoded] = coder.decode([type], topicHex);
  return normalizeDecodedValue(decoded);
}

export function decodeLog(
  log: { topics: readonly string[]; data: string },
  decode: EventTaskConfig["decode"],
): DecodedLog {
  const decodedTopics: Record<string, string> = {};
  const decodedData: Record<string, string> = {};

  if (decode.topics) {
    (Object.entries(decode.topics) as Array<[TopicPosition, NonNullable<EventTaskConfig["decode"]["topics"]>[TopicPosition]]>).forEach(
      ([topicKey, rule]) => {
        if (!rule) {
          return;
        }

        const topicValue = log.topics[TOPIC_INDEX[topicKey]];
        if (!topicValue) {
          throw new Error(`missing ${topicKey} in log topics`);
        }

        decodedTopics[rule.name ?? topicKey] = decodeTopicValue(topicValue, rule.type);
      },
    );
  }

  if (decode.data) {
    const decodedValues = coder.decode(decode.data.types, log.data);
    decodedValues.forEach((value, index) => {
      const key = decode.data?.names?.[index] ?? `field${index}`;
      decodedData[key] = normalizeDecodedValue(value);
    });
  }

  return {
    topics: Object.keys(decodedTopics).length > 0 ? decodedTopics : undefined,
    data: Object.keys(decodedData).length > 0 ? decodedData : undefined,
  };
}
