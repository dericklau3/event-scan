# event-scan

基于 Bun + ethers 的链上事件日志扫描工具。

## 安装

```bash
bun install
```

## 运行

```bash
cp ./config.example.json ./config.json
bun run scan:abi
```

`config.example.json` 只需要配置 RPC：

```json
{
  "chain": {
    "rpcUrl": "https://ethereum-sepolia-rpc.publicnode.com"
  }
}
```

把 ABI 文件放到 `abi/` 目录，然后在 `src/abi-scan.ts` 顶部修改：

- `ABI_FILE`
- `OUTPUT_FILE`
- `CONTRACT_ADDRESS`
- `EVENT_NAME`
- `FROM_BLOCK`
- `TO_BLOCK`
- `STEP`
- `ARG_FILTERS`

ABI 文件可以是标准编译产物 `{ "abi": [...] }`，也可以直接是 ABI 数组。

如果还需要扫描没有 ABI 的合约事件，可以继续使用旧入口：

```bash
bun run scan --config ./topic-config.json --output-dir ./outputs
```

如果输出目录下已经存在某个事件的 checkpoint 文件，程序会优先读取该文件中的区块高度，并从 `lastScannedBlock + 1` 继续扫描；如果没有 checkpoint，才会从配置里的 `range.fromBlock` 开始。

## 配置结构

ABI 扫描只读取 `chain.rpcUrl`。扫描范围、输出路径和 ABI 文件都在 `src/abi-scan.ts` 中直接配置。

无 ABI 的 topic 扫描仍然支持旧配置结构。

顶层字段：

- `chain`
- `address`
- `events`

`events` 当前支持 1 到 2 个事件任务。每个事件任务都可以独立配置：

- `filter.topic0`
- `filter.topic1`
- `filter.topic2`
- `filter.topic3`
- `range.fromBlock`
- `range.toBlock`
- `range.step`
- `decode.topics`
- `decode.data`
- `output.file`

`filter.topic1/topic2/topic3` 都是可选的 32 字节 topic 过滤条件。例如 ERC20 `Transfer(address,address,uint256)` 事件里：

- `topic0` 是事件签名哈希
- `topic1` 可以过滤 `from`
- `topic2` 可以过滤 `to`

示例：

```json
{
  "filter": {
    "topic0": "0xddf252ad00000000000000000000000000000000000000000000000000000000",
    "topic1": "0x000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "topic2": "0x000000000000000000000000bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  }
}
```

## 输出

每个事件任务生成一个独立 JSON 文件，包含：

- 任务元信息
- 扫描摘要
- 原始日志字段
- 按规则解析后的 `decoded.topics` 和 `decoded.data`
- 单条日志解析失败时的 `decodeError`

另外还会生成一个独立的 checkpoint 文件，例如 `sample-event.checkpoint.json`，内容中包含当前任务最近一次成功扫描到的 `lastScannedBlock`。程序每扫完一个 batch 都会刷新这个文件；如果该 batch 有匹配日志，也会立刻把日志追加写入对应输出 JSON 文件。
