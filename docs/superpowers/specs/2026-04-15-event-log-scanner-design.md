# 合约事件日志扫描器设计

日期：2026-04-15

## 目标

构建一个基于 Bun + ethers 的事件日志扫描工具，满足以下目标：

- 接收一个 JSON 配置文件，文件中包含单链扫描配置和事件扫描任务
- 按 `address + topic0` 扫描合约日志，并支持对 `topic1`、`topic2`、`topic3` 进行可选过滤
- 不依赖 ABI，而是按照用户提供的类型规则解析 `topic1`、`topic2`、`topic3` 和 `data`
- 将结构化结果保存为 JSON 文件

这个工具明确不是 ABI 驱动的。用户提供的是基于经验总结出的日志布局规则，例如：

- `topic1 -> uint256`
- `topic2 -> address`
- `data -> (uint256, uint256, address, uint256)`

系统只负责把命中的日志按这些规则解析，并同时保留原始字段和解析后的字段。

## 范围

本次实现包含：

- 单链配置
- 单个合约地址
- 支持同一个合约下配置一个事件任务，或两个事件任务
- 每个事件任务可独立配置区块范围
- 每个任务可独立配置分批扫描步长
- 支持可选的 `topic1`、`topic2`、`topic3` 过滤
- 支持基于规则的 `topic1`、`topic2`、`topic3` 与 `data` 解码
- 每个任务输出一个独立 JSON 文件
- 当部分日志解析失败时，任务仍可继续完成

本次实现不包含：

- ABI 导入或自动推断
- 合约方法调用
- 数据库存储
- 已扫描区块缓存
- 多链扫描
- 多合约扫描
- 大规模并发扫描调优
- `topic3` 之外的更多 indexed topic 解码

## 整体架构

工具拆分为四层：

### 1. 任务加载层

职责：

- 从磁盘读取 JSON 配置文件
- 校验单链配置是否合法
- 校验目标合约地址是否合法
- 校验事件扫描任务是否合法
- 将任务配置标准化后交给执行层

输出：

- 标准化后的运行配置
- 标准化后的事件任务列表

### 2. 日志扫描层

职责：

- 为单链配置创建 ethers provider
- 在配置为 `latest` 时解析最终的 `toBlock`
- 根据 `step` 将大区块范围拆成多个批次
- 对每个批次调用 `provider.getLogs()`
- 使用 `address` 和 `topics` 进行 RPC 侧过滤

非职责：

- 不负责业务解析
- 不负责输出文件写入

### 3. 规则解码层

职责：

- 按配置的 ABI 标量类型分别解析 `topic1`、`topic2`、`topic3`
- 按配置的有序类型列表解析 `data`
- 在存在字段名时将解析值映射为命名字段
- 当解码失败时保留原始日志数据

这一层是规则驱动，不是 ABI 驱动。它不会尝试推断事件签名，也不会自动识别匿名事件或未知布局。

### 4. JSON 写入层

职责：

- 每个任务写出一个 JSON 文件
- 输出任务元信息、扫描摘要、原始日志字段和解析后的字段
- 对单条日志的解码错误进行内联记录

## 配置文件格式

顶层配置包含 `chain`、`address` 和 `events`。

示例：

```json
{
  "chain": {
    "name": "sepolia",
    "rpcUrl": "https://..."
  },
  "address": "0x1234567890abcdef1234567890abcdef12345678",
  "events": [
    {
      "name": "sample-event-scan",
      "filter": {
        "topic0": "0x...",
        "topic1": "0x...",
        "topic2": null,
        "topic3": null
      },
      "range": {
        "fromBlock": 1000000,
        "toBlock": "latest",
        "step": 2000
      },
      "decode": {
        "topics": {
          "topic1": {
            "type": "uint256",
            "name": "marketId"
          },
          "topic2": {
            "type": "address",
            "name": "user"
          }
        },
        "data": {
          "types": ["uint256", "uint256", "address", "uint256"],
          "names": ["amount0", "amount1", "receiver", "fee"]
        }
      },
      "output": {
        "file": "sample-event-scan.json"
      }
    },
    {
      "name": "sample-only-topic1",
      "filter": {
        "topic0": "0x...",
        "topic1": "0x...",
        "topic2": null,
        "topic3": null
      },
      "range": {
        "fromBlock": 1000000,
        "toBlock": "latest",
        "step": 2000
      },
      "decode": {
        "topics": {
          "topic1": {
            "type": "uint256",
            "name": "marketId"
          }
        },
        "data": {
          "types": ["uint256", "uint256", "address", "uint256"],
          "names": ["amount0", "amount1", "user", "fee"]
        }
      },
      "output": {
        "file": "sample-only-topic1.json"
      }
    }
  ]
}
```

## 配置语义

### 单链配置

`chain` 是单个对象，至少包含：

- `name`：链名，仅用于标识和输出
- `rpcUrl`：必填，字符串

这次不做多链抽象。配置只描述一次链信息，所有事件任务共享这条链。

### 合约配置

顶层 `address` 为必填，表示目标合约地址。

这次不做多合约抽象。所有事件任务都绑定到这个合约地址。

### 事件任务配置

`events` 是一个事件任务数组。

每个事件任务包含：

- `name`：必填，任务名，便于输出和排查
- `filter.topic0`：必填，事件 topic0
- `filter.topic1`：可选，topic1 过滤值
- `filter.topic2`：可选，topic2 过滤值
- `filter.topic3`：可选，topic3 过滤值
- `range.fromBlock`：必填，起始区块，包含边界
- `range.toBlock`：必填，结束区块，或者 `"latest"`
- `range.step`：必填，分批扫描区块步长
- `decode.topics.topic1`：可选，对 `topics[1]` 的解析规则
- `decode.topics.topic2`：可选，对 `topics[2]` 的解析规则
- `decode.topics.topic3`：可选，对 `topics[3]` 的解析规则
- `decode.data`：可选，对 `data` 的解析规则
- `output.file`：必填，输出文件名

至少需要有一条解码规则。如果 `decode.topics` 和 `decode.data` 都没有配置，虽然技术上还能完成扫描，但不符合本工具“扫描并解析后落 JSON”的目标，因此应在校验阶段直接拒绝。

当前目标场景是：

- 扫描单链、单合约的一个事件
- 扫描单链、单合约的两个事件

因此 `events` 数组应支持 1 到 2 个事件任务。当前版本不为更多事件任务做泛化设计。

## 解码模型

### Topic 解码

当前版本支持对 `topic1`、`topic2`、`topic3` 做 indexed 参数解码。不同事件可以只配置其中一部分，工具不要求三者都存在。

示例：

```json
{
  "topic1": {
    "type": "uint256",
    "name": "marketId"
  },
  "topic2": {
    "type": "address",
    "name": "user"
  }
}
```

行为定义：

- 只对已配置的 topic 位置做解码
- `topic1` 对应 `topics[1]`
- `topic2` 对应 `topics[2]`
- `topic3` 对应 `topics[3]`
- 每个 topic 都按各自配置的标量 ABI 类型进行解码
- 每个 topic 的解码结果写到对应字段名下

如果未提供 `name`，默认字段名使用对应的 topic 名，例如 `topic1`、`topic2`、`topic3`。

过滤和解码是两套独立配置：

- 某个 topic 可以只参与过滤，不参与解码
- 某个 topic 也可以不参与过滤，但在命中日志后参与解码
- 如果事件本身没有 `topic2` 或 `topic3`，就不应配置对应解析规则
- 如果某个 topic 不参与过滤，则在 RPC 过滤数组中应显式传入 `null` 占位，保证 topic 位置不偏移

这意味着同一套工具可以灵活处理：

- 只有 `topic1` 的事件
- 同时包含 `topic1 + topic2` 的事件
- 同时包含 `topic1 + topic2 + topic3` 的事件

### Data 解码

`data` 解码采用有序 ABI 类型列表。例如：

```json
{
  "types": ["uint256", "uint256", "address", "uint256"],
  "names": ["amount0", "amount1", "user", "fee"]
}
```

行为定义：

- 使用配置的类型列表解析 `data`
- 如果提供了 `names`，则按字段名输出
- 如果没有提供 `names`，则回退为 `field0`、`field1` 等默认字段名

校验规则：

- 当配置了 `decode.data` 时，`types` 必须非空
- 如果配置了 `names`，其长度必须与 `types.length` 完全一致

## 输出格式

每个任务生成一个独立 JSON 文件。输出包含任务信息、摘要信息和 `logs` 数组。

示例：

```json
{
  "task": {
    "name": "sample-event-scan",
    "chain": "sepolia",
    "address": "0x1234567890abcdef1234567890abcdef12345678",
    "topic0": "0x...",
    "topic1Filter": "0x...",
    "topic2Filter": null,
    "topic3Filter": null,
    "fromBlock": 1000000,
    "toBlock": 1004200
  },
  "summary": {
    "matchedLogs": 2,
    "generatedAt": "2026-04-15T06:00:00.000Z"
  },
  "logs": [
    {
      "blockNumber": 1000123,
      "blockHash": "0x...",
      "transactionHash": "0x...",
      "logIndex": 5,
      "address": "0x...",
      "topics": ["0x...", "0x..."],
      "data": "0x...",
      "decoded": {
        "topics": {
          "marketId": "123",
          "user": "0xabc..."
        },
        "data": {
          "amount0": "1000",
          "amount1": "2000",
          "receiver": "0xabc...",
          "fee": "3"
        }
      }
    }
  ]
}
```

## 输出语义

- 原始日志字段始终保留
- 解析后的内容统一放在 `decoded` 下
- 所有大整数统一序列化为字符串，避免 JavaScript 安全整数问题
- 地址字段保持一种统一格式，具体由实现中选定的 ethers 输出路径决定
- 如果某条日志解析失败，仍然输出原始字段，并额外附带 `decodeError`

解码失败示例：

```json
{
  "blockNumber": 1000123,
  "transactionHash": "0x...",
  "topics": ["0x...", "0x..."],
  "data": "0x...",
  "decodeError": "failed to decode data as (uint256,uint256,address,uint256)"
}
```

## 执行流程

对每个任务，执行流程固定为：

1. 校验任务输入
2. 根据顶层 `chain` 创建 provider
3. 如果 `toBlock` 为 `"latest"`，先解析成当前链上的实际区块号
4. 按 `step` 将 `fromBlock` 到 `toBlock` 拆成多个批次
5. 对每个批次调用 `getLogs()`，过滤条件包括：
   - 顶层 `address`
   - `fromBlock`
   - `toBlock`
   - `topics: [topic0, topic1?, topic2?, topic3?]`
6. 对返回的日志逐条解码
7. 汇总结构化结果
8. 写出最终 JSON 文件

不允许一次性把整段大区块范围直接交给 `getLogs()`。分批扫描是核心设计的一部分，因为大多数 RPC 节点都会对超大查询做限流、拒绝或超时。

其中 `topics` 数组的构造规则应保持以位置为准：

- `topic0` 永远放在第一位
- 未参与过滤的 `topic1`、`topic2`、`topic3` 使用 `null` 占位
- 只有明确提供过滤值的 topic 才写入对应位置

例如：

- 只过滤 `topic0`：`[topic0]`
- 过滤 `topic0 + topic1`：`[topic0, topic1]`
- 过滤 `topic0 + topic2`：`[topic0, null, topic2]`
- 过滤 `topic0 + topic3`：`[topic0, null, null, topic3]`

## 错误处理

### 配置错误

例如：

- 缺少链配置
- 合约地址格式错误
- topic 哈希格式错误
- 区块范围非法
- 解码规则非法

处理方式：

- 在扫描开始前直接失败
- 输出清晰的校验错误
- 进程返回非 0

### 批次级 RPC 错误

处理方式：

- 对失败批次自动重试固定次数，例如 3 次
- 如果重试后仍失败，则当前任务失败
- 如果配置文件中还有其他任务，则继续执行其他任务

### 单条日志解码错误

处理方式：

- 不中断整个任务
- 保留原始日志字段
- 在该条日志中加入 `decodeError`
- 继续处理剩余日志

### 输出文件写入错误

处理方式：

- 当前任务失败
- 明确输出写入错误原因
- 在可能的情况下继续执行其他任务

### 进程退出码

- 只有全部任务都成功完成时返回 `0`
- 只要任一任务发生任务级失败，就返回非 `0`

这样可以更稳定地接入 shell 脚本或后续自动化流程。

## 测试策略

测试拆成两层。

### 单元测试

重点覆盖：

- `topic1` 标量类型解码
- `data` 元组结构解码
- 字段命名逻辑
- 大整数转字符串逻辑
- 解码失败分支
- 配置校验逻辑

这一层应使用模拟日志对象，不依赖真实 RPC。

### 集成测试

重点覆盖：

- provider 连通性
- 分批扫描逻辑
- topic 过滤逻辑
- JSON 输出文件生成

这一层应只选取小区块范围和已知事件源，避免测试成本过高，也便于定位失败原因。

## 非目标与延期项

首版明确不做：

- ABI 支持
- 多链支持
- 多合约支持
- 超过两个事件任务的调度抽象
- `topic3` 之后的更多 indexed topic 解码
- indexed 参数布局自动识别或自动推断
- 并发性能调优
- 断点续扫
- 数据库存储管道

这些都可以在后续版本加入，但不应影响当前版本的核心模型：

- 单链配置
- 单合约配置
- 事件任务配置
- 分批日志扫描
- 规则式解码
- JSON 落盘

## 下一步计划建议

实现计划应拆成以下几个阶段：

1. 使用 Bun + ethers 初始化项目
2. 完成配置 schema 和校验逻辑
3. 实现单链、单合约下的事件任务扫描器
4. 实现规则解码器
5. 实现 JSON 输出层
6. 补齐单元测试和最小集成验证路径
