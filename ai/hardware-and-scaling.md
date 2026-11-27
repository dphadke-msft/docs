# AI Hardware and Scaling

*Last updated: November 27, 2026.*

Connect the work a model does to accelerator limits, rack design, and energy per request.

Related pages: [AI fundamentals](basics.md), [Models](models.md), [Quality and agents](quality-and-agents.md), [glossary](basics.md#appendix-b-glossary).

## Contents

- [8. Hardware: GPUs, TPUs and the memory wall](#8-hardware-gpus-tpus-and-the-memory-wall)
  - [8.1 Why AI needs accelerators](#81-why-ai-needs-accelerators)
  - [8.2 GPU architecture](#82-gpu-architecture)
  - [8.3 TPU architecture](#83-tpu-architecture)
  - [8.4 Other accelerators](#84-other-accelerators)
    - [Microsoft Azure Maia](#microsoft-azure-maia)
  - [8.5 Accelerator comparison](#85-accelerator-comparison)
  - [8.6 The memory wall](#86-the-memory-wall)
- [9. Performance analysis](#9-performance-analysis)
  - [9.1 The roofline model](#91-the-roofline-model)
  - [9.2 Utilization metrics](#92-utilization-metrics)
  - [9.3 Software efficiency](#93-software-efficiency)
  - [9.4 Power, cooling and reliability](#94-power-cooling-and-reliability)
- [10. Scaling: vertical versus horizontal](#10-scaling-vertical-versus-horizontal)
  - [10.1 Definitions](#101-definitions)
  - [10.2 Vertical scaling in depth](#102-vertical-scaling-in-depth)
  - [10.3 Horizontal scaling and parallelism strategies](#103-horizontal-scaling-and-parallelism-strategies)
  - [10.4 Mapping parallelism onto the hardware hierarchy](#104-mapping-parallelism-onto-the-hardware-hierarchy)
  - [10.5 The limits of scaling out](#105-the-limits-of-scaling-out)
  - [10.6 Vertical versus horizontal at a glance](#106-vertical-versus-horizontal-at-a-glance)
- [16. Cost and energy per token](#16-cost-and-energy-per-token)
- [References](#references)

## 8. Hardware: GPUs, TPUs and the memory wall

### 8.1 Why AI needs accelerators

A transformer's work is dominated by dense general matrix multiplication (GEMM). A matrix multiply of an `m×k` by a `k×n` matrix performs `2mnk` FLOPs on only `mk + kn + mn` input and output values, so its arithmetic intensity grows with the matrix size. That structure rewards hardware with enormous numbers of multiply-accumulate units fed from very fast local memory. CPUs, which spend much of their silicon on caches, branch prediction, and out-of-order control for serial code, deliver one to two orders of magnitude less matrix throughput per watt.

**From a model operation to the chip.** When a model calls `torch.matmul(a, b)`, it asks PyTorch to multiply two tensors without specifying how to do it. If the tensors are on an NVIDIA GPU, PyTorch can call cuBLAS, a library of tuned linear algebra routines. The library uses **CUDA**, NVIDIA's platform for programming its GPUs, to launch a *kernel*: a function that many GPU threads execute in parallel. **ROCm** plays a comparable role on AMD GPUs. On a Google TPU, a framework such as JAX typically uses **XLA** to compile the model's operations for the device. XLA is a compiler, not a counterpart to the whole CUDA platform.

### 8.2 GPU architecture

An NVIDIA data-center GPU is a large array of streaming multiprocessors (SMs). Each SM contains scalar and vector cores that execute threads in groups of 32 (warps) under the SIMT model, a register file, shared memory or L1 cache, and Tensor Cores that execute small matrix multiply-accumulate operations in a single instruction. All SMs share a large L2 cache and connect to stacked HBM through very wide memory interfaces.

NVIDIA's recent generations illustrate the trend. Hopper (H100) added the Transformer Engine with FP8. Blackwell joined two reticle-limited dies in one package and added FP4. Rubin moves to TSMC's 3 nm process with 336 billion transistors, 224 SMs, and 896 Tensor Cores in a two-die package, with up to 50 PFLOP/s of NVFP4 inference throughput. Its shipping specification provides 288 GB of HBM4 at 19.2 TB/s, revised down from the preliminary 22 TB/s, and 3.0 TB/s of NVLink scale-up bandwidth per GPU, revised from 3.6 TB/s.

### 8.3 TPU architecture

Google's TPUs take the application-specific route. The heart of each TensorCore is a matrix multiply unit (MXU) built as a systolic array: a grid of multiply-accumulate cells through which operands flow in lockstep, so each value fetched from memory is reused across a whole row or column of the array without register-file traffic. The first TPU (deployed in 2015) contained a 256 × 256 array of 8-bit multiply-accumulate units delivering about 92 TOPS at 75 W, and served inference only. TPU v2 (2017) added training and introduced bfloat16.

Ironwood, the seventh generation, is the first dual-compute-die TPU. Each chip has two TensorCores and four SparseCores, 192 GiB of HBM3E at 7.38 TB/s, 2,307 dense BF16 TFLOP/s and 4,614 dense FP8 TFLOP/s, and 1,200 GB/s of bidirectional inter-chip interconnect (ICI) bandwidth. A rack of 64 chips forms a "cube" wired as a 3D torus, and an optical circuit switch (OCS) network joins up to 144 cubes into a 9,216-chip superpod with 42.5 EFLOP/s of FP8 compute and 1.77 PB of directly accessible HBM as Google states it (9,216 × 192 GiB ≈ 1.69 PiB, or ≈ 1.9 PB in decimal units). The OCS can optically route around a failed cube and swap in a spare, and Ironwood adds an integrated root of trust with secure boot plus support for PCIe Data Object Exchange (DOE) and Component Measurement and Authentication (CMA). TPUs are programmed through the XLA compiler from JAX or PyTorch, with Pallas for custom kernels.

### 8.4 Other accelerators

The same design pressures have produced a family of alternatives: AMD's Instinct GPUs, Intel's Gaudi, hyperscaler ASICs such as AWS Trainium and Inferentia, and wafer-scale or SRAM-heavy designs such as Cerebras and Groq that trade HBM capacity for extreme on-chip bandwidth and low latency. NVIDIA's Vera Rubin platform itself now includes Groq 3 LPX racks for very-low-latency token generation alongside NVL72 racks. The common thread is that every design is a different answer to the same question: how to keep matrix units fed with data.

#### Microsoft Azure Maia

Maia is Microsoft's family of custom AI accelerators for Azure. Like Google's TPU, Maia is designed for tensor workloads rather than as a general-purpose GPU. The first generation, **Maia 100**, paired a tensor unit for training and inference with a vector processor for other operations. A separate data-movement engine could bring the next block of inputs into on-chip memory while the compute units worked on the current block [71].

**Maia 200** targets inference. Its tensor cores support FP8 and FP4, and its 272 MB of on-chip SRAM lets kernels reuse data without fetching it again from HBM. The software path parallels the GPU example in [section 8.1](#81-why-ai-needs-accelerators): a model can start in PyTorch, but the Maia SDK uses Maia kernels and a Triton compiler targeting Maia rather than NVIDIA's CUDA stack. Microsoft announced the SDK in preview in January 2026 [72] and reported in October that Maia 200 was running models for Microsoft services [73]. That is a deployment claim, not a statement that customers can rent a Maia VM.

For **Maia 300**, Microsoft's October 2026 announcement describes a 96-accelerator rack with 27.6 TB of HBM and a 167 kW rack power envelope [73]. The distinction between chip and rack matters: each chip has 18 TB/s of local memory bandwidth, but a model split across chips must also move data over the network. The sum of the chips' memory bandwidths is not the bandwidth available for that exchange.

### 8.5 Accelerator comparison

For the figures below, see the Rubin architecture and production specifications [11] [12], the GB200 specifications [13], the Ironwood specifications and architecture [14] [15] [16], and the Rubin rack power and cooling data [17].

| **Accelerator** | **Dense BF16 (TFLOP/s)** | **Dense FP8 (TFLOP/s)** | **HBM capacity** | **HBM bandwidth** | **Scale-up bandwidth per chip** | **Scale-up domain** |
|----|----|----|----|----|----|----|
| NVIDIA H100 SXM | 989 | 1,979 | 80 GB HBM3 | 3.35 TB/s | 900 GB/s (NVLink 4) | 8 GPUs (HGX) |
| NVIDIA GB200 (per GPU, NVL72) | ~2,500 | ~5,000 | ~186 GB HBM3e | ~8 TB/s | 1.8 TB/s (NVLink 5) | 72 GPUs |
| NVIDIA Rubin (shipping spec) | ~4,000 (estimate) | 17,500 (vendor training figure) | 288 GB HBM4 | 19.2 TB/s | 3.0 TB/s (NVLink 6) | 72 GPUs |
| Google TPU v5p | 459 | — | 95 GiB | 2.77 TB/s | 1,200 GB/s (ICI) | 8,960 chips |
| Google TPU7x Ironwood | 2,307 | 4,614 | 192 GiB HBM3E | 7.38 TB/s | 1,200 GB/s (ICI) | 9,216 chips |
| Microsoft Maia 100 [71] | — | — | 64 GB HBM2E | 1.8 TB/s | — | — |
| Microsoft Maia 200 [72] | — | — | 216 GB HBM3e | 7 TB/s | 2.8 TB/s (bidirectional) | — |
| Microsoft Maia 300 (announced) [73] | — | — | ~288 GB HBM4 (rack total ÷ 96) | 18 TB/s | — | 96 accelerators |

A dash means no like-for-like figure is shown. For example, Microsoft quotes over 5 PFLOP/s at FP8 for Maia 200 [72]. That headline figure is not used here as a dense FP8 comparison.

GB200 per-GPU values are derived from NVIDIA's DGX GB200 rack totals (13.4 TB of HBM3e, 576 TB/s, 360 dense FP8 PFLOP/s across 72 GPUs); the BF16 figure assumes the 2:1 FP8-to-BF16 ratio of Hopper and Blackwell. The Rubin BF16 figure is an estimate; Rubin's FP8-to-BF16 ratio is closer to 4:1. Rubin values are from NVIDIA's revised shipping specification. TPU values are from Google Cloud documentation. Scale-up bandwidths are not directly comparable across vendors because topologies differ (switched all-to-all for NVLink, 3D torus for ICI).

### 8.6 The memory wall

Across generations, peak math throughput has grown much faster than memory bandwidth. From H100 to Rubin, dense FP8 throughput rises about 8.8× (1,979 to 17,500 TFLOP/s) while HBM bandwidth rises about 5.7× (3.35 to 19.2 TB/s). Each generation therefore needs higher arithmetic intensity to stay compute-bound. Architects respond with larger on-chip SRAM, wider HBM interfaces (HBM4 doubles the interface to 2,048 bits per stack), lower-precision formats that move fewer bytes, and software that fuses operations so intermediate values never leave the chip.

## 9. Performance analysis

### 9.1 The roofline model

The roofline model bounds attainable performance by two ceilings:

```text
Attainable FLOP/s = min(peak FLOP/s, arithmetic intensity × memory bandwidth)
```

*Arithmetic intensity* is FLOPs performed per byte moved from memory. The ridge point, peak FLOP/s ÷ bandwidth, is the intensity at which a kernel stops being memory-bound. It is about 295 FLOPs per byte for an H100 in BF16, about 313 for Ironwood in BF16, about 208 for Rubin in BF16, and about 911 for Rubin in dense FP8. Large training GEMMs sit well to the right of the ridge and are compute-bound. Decode at small batch, normalization, softmax, and element-wise operations sit far to the left and are memory-bound. At low precision the ridge point moves right with each generation (FP8: ≈ 591 on H100, ≈ 911 on Rubin), which is the memory wall expressed in one number; in BF16 it has moved left, because BF16 throughput grew more slowly than bandwidth.

### 9.2 Utilization metrics

*Model FLOPs utilization* (MFU) is the ratio of useful model FLOPs (`6N` per token for training) to the hardware's peak. Well-tuned large-scale training typically reports ≈ 35–55% MFU. The gap comes from memory-bound operations, communication that is not fully overlapped with compute, pipeline bubbles, load imbalance in MoE routing, and failures and restarts. Hardware FLOPs utilization (HFU) also counts recomputation from activation checkpointing and is therefore higher.

For inference, the relevant metrics are TTFT, TPOT (or inter-token latency), throughput in tokens per second per accelerator, and ultimately cost and energy per million tokens at a given latency target. These trade off against each other: larger batches raise throughput and lower cost but raise per-user latency.

### 9.3 Software efficiency

A large share of real-world performance comes from software. Kernel fusion combines several operations into one kernel so intermediates stay in registers or SRAM. FlashAttention is the canonical example: by tiling attention to fit in on-chip memory, it turns an HBM-bound operation into a compute-bound one. Compilers such as XLA and TorchInductor, kernel languages such as Triton and Pallas, and CUDA graphs that cut kernel-launch overhead all aim at the same goal: spend as little time as possible waiting on memory, the network, or the host CPU.

### 9.4 Power, cooling and reliability

At rack scale, power is a first-class performance constraint. A Vera Rubin NVL72 rack draws 156 to 227 kW depending on power mode, is fully liquid cooled, and takes 45°C inlet water. Synchronous training jobs also create large, fast load swings as thousands of accelerators move between compute and communication phases together; Google describes megawatt-scale swings in seconds or milliseconds, handled with hardware and software power-shaping features in Ironwood. At this scale, component failures are routine events rather than exceptions, so checkpointing, health checks that run without taking devices offline, silent data corruption detection, and fast job restart directly determine effective throughput.

## 10. Scaling: vertical versus horizontal

### 10.1 Definitions

*Vertical scaling* (scale-up) makes a single node, or a tightly coupled domain that behaves like one, more capable: a faster accelerator, more HBM, more accelerators sharing a memory-semantic fabric. Communication inside a scale-up domain uses load/store or very low-latency RDMA over links such as NVLink or ICI at terabytes per second per device.

*Horizontal scaling* (scale-out) adds more scale-up domains and connects them over a network, typically InfiniBand or RDMA-capable Ethernet at 400 to 800 Gb/s per accelerator. Scale-out bandwidth per device is roughly 18× (H100: 900 vs 50 GB/s) to 30× (Rubin: 3.0 TB/s vs 100 GB/s) lower than scale-up bandwidth, and latency is higher.

The boundary has moved steadily outward. In this page a node is one server, a scale-up domain is the set of devices joined by NVLink or ICI, and a pod (or cluster) is many scale-up domains joined by a data-center network. A scale-up domain used to be eight GPUs in one server. With GB200 and Vera Rubin NVL72, the scale-up domain is a 72-GPU rack that NVIDIA describes as acting as a single massive GPU, with 130 TB/s of aggregate NVLink bandwidth in the GB200 generation. On TPUs, the ICI torus spans up to 9,216 chips, and multiple superpods are joined over the data-center network.

### 10.2 Vertical scaling in depth

Scaling up is the simplest path, because it avoids distributed-systems problems. A model that fits in one device's memory needs no partitioning; a model that fits within one scale-up domain can use tensor and expert parallelism with communication fast enough to stay mostly hidden. The benefits are lower latency (critical for interactive inference), simpler software, and higher efficiency per FLOP.

Its limits are physical. Die size is capped by the lithography reticle, so vendors now combine two reticle-sized dies in one package. HBM capacity is limited by the number of stacks that fit around the die. Power density and heat removal limit how much can go in one package and one rack, which is why every leading scale-up system is now liquid cooled. Copper links limit the physical reach of a scale-up domain to roughly a rack, beyond which optics are required. And a single large domain is a large failure domain.

### 10.3 Horizontal scaling and parallelism strategies

Scaling out requires partitioning the work. Five strategies are combined in practice.

| **Strategy** | **What is split** | **Main communication** | **Where it usually runs** |
|----|----|----|----|
| Data parallelism (DP) | The batch; each replica holds the full model | All-reduce of gradients once per step | Across nodes |
| Sharded data parallelism (ZeRO, FSDP) | Batch, plus optimizer state, gradients and weights | All-gather of weights, reduce-scatter of gradients | Across nodes |
| Tensor parallelism (TP) | Individual weight matrices, column- or row-wise | All-reduce or all-gather inside every layer | Inside the scale-up domain |
| Pipeline parallelism (PP) | Consecutive layers into stages | Point-to-point activation transfers | Across nodes |
| Sequence or context parallelism (SP/CP) | The sequence dimension of long inputs | Ring exchanges of keys and values | Inside or across domains |
| Expert parallelism (EP) | MoE experts across devices | All-to-all token dispatch and combine | Inside the scale-up domain where possible |

*Data parallelism* is the simplest: every replica processes different data and the gradients are averaged. Its cost is one all-reduce of the full gradient per step. A ring all-reduce moves `2(g−1)/g × S` bytes per device for a gradient of `S` bytes across `g` devices. For a 70B model's 140 GB of BF16 gradients (an illustrative case: a full 70B replica does not fit on one GPU, so in practice data parallelism is combined with sharding or model parallelism), this gives ≈ 0.54 s per step across 8 GPUs at 450 GB/s per direction of NVLink 4, and ≈ 5.6 s across 1,024 GPUs at 50 GB/s (400 Gb/s) of network bandwidth, which is why gradient communication is bucketed and overlapped with the backward pass, and why plain data parallelism alone does not suffice for large models.

*Sharded data parallelism* (ZeRO stages 1 to 3 [7], or PyTorch FSDP) removes the redundancy of every replica storing the full 16 bytes per parameter by partitioning optimizer state, gradients, and finally the weights themselves, gathering each layer's weights just before they are needed. It is the main reason models larger than a single device can be trained without hand-written model partitioning.

*Tensor parallelism*, introduced at scale by Megatron-LM [6], splits each large matrix multiplication across devices. It requires collective communication inside every transformer layer, in both the forward and backward pass, so it only performs well over scale-up links; it is normally confined to a single NVLink or ICI domain.

*Pipeline parallelism* places groups of layers on different devices and streams micro-batches through them. Communication is light (only activations at stage boundaries), which suits slower links, but the pipeline must fill and drain. With k stages and m micro-batches, the idle "bubble" fraction is (k−1)/(m+k−1): about 47% for 8 stages and 8 micro-batches, falling to about 18% with 32 micro-batches. Interleaved and zero-bubble schedules reduce it further.

*Context parallelism* splits very long sequences across devices, passing key and value blocks around a ring so each device computes attention for its slice. *Expert parallelism* places different MoE experts on different devices and uses all-to-all exchanges to route tokens, which is extremely sensitive to bisection bandwidth and is a main reason MoE models benefit from large scale-up domains.

### 10.4 Mapping parallelism onto the hardware hierarchy

The governing principle is to place the most communication-intensive form of parallelism on the fastest links. A typical large training job uses tensor and expert parallelism inside an NVLink or ICI domain, pipeline parallelism across a few domains, and sharded data parallelism across everything, sometimes called 3D or 4D parallelism. Collective libraries (NCCL on GPUs, the XLA runtime on TPUs) and topology-aware schedulers make this placement explicit. The same principle applies to inference: a large model is split with tensor or expert parallelism inside one scale-up domain to minimize latency, and throughput is scaled horizontally by adding independent replicas, which need no communication at all between them.

### 10.5 The limits of scaling out

*Amdahl's law* bounds the speed-up from `n` devices when a fraction `s` of the work does not parallelize: `speed-up = 1 / (s + (1 − s)/n)`. With just 1% serial or non-overlapped work, 72 devices deliver about 42×, and 1,024 devices about 91×. With 5%, the same 1,024 devices deliver under 20×. In distributed training the "serial" fraction is mostly communication that cannot be hidden, synchronization, and stragglers. Large clusters stay efficient by keeping the per-device problem large enough (weak scaling, in Gustafson's sense) that communication remains a small fraction of each step.

Scale also brings operational limits: the probability that some component fails during a step grows with cluster size, network congestion and tail latency grow with fan-out, and synchronized load swings stress power delivery. Very large jobs therefore depend on fast checkpointing, spare capacity, reconfigurable topologies such as Google's OCS, and congestion-controlled RDMA fabrics.

### 10.6 Vertical versus horizontal at a glance

| **Dimension** | **Vertical (scale-up)** | **Horizontal (scale-out)** |
|----|----|----|
| Unit of growth | Bigger chip, more HBM, larger NVLink or ICI domain | More nodes or racks |
| Interconnect | NVLink, ICI, die-to-die links; TB/s per device; load/store semantics | InfiniBand or RDMA Ethernet; tens of GB/s per device |
| Latency | Sub-microsecond to microseconds | Microseconds to tens of microseconds |
| Best suited parallelism | Tensor, expert, context | Data (sharded), pipeline, replicas |
| Software complexity | Lower | Higher (partitioning, collectives, fault tolerance) |
| Main limits | Reticle size, HBM stacks, power density, cooling, copper reach | Communication overhead, Amdahl's law, failures, network cost |
| Best for | Low-latency inference, MoE, large-model shards | Large training runs, high-throughput serving |
| Cost profile | Premium per device; high density | Near-linear capacity growth; network adds cost |

Neither approach wins on its own. The industry trajectory is to grow the scale-up domain as far as physics and cost allow (now a 72-GPU rack or a 9,216-chip torus) and then scale out across those domains for the largest jobs. Vera Rubin's POD concept extends this to a 40-rack system that includes 1,152 Rubin GPUs (the equivalent of 16 NVL72 racks), designed as one system.

## 16. Cost and energy per token

Cost and energy are the same engineering problem seen from two sides: both come from FLOPs, bytes moved, and idle hardware. Published estimates vary widely because their boundaries and assumptions differ, so compare them only with those in view.

| **Source** | **Estimate** | **What it covers** |
|----|----|----|
| Epoch AI (2025) [67] | ≈ 0.3 Wh for a typical GPT-4o text query | A calculation, not a measurement, based on assumed output length, active parameter count, hardware, and utilization |
| Google (2025) [68] | 0.24 Wh median Gemini Apps text prompt | Measured from production serving, including accelerator, host, idle capacity, and data-center overhead; reported 33× lower than a year earlier |
| Oviedo et al. (2025) [70] | ≈ 0.31 Wh median per query for frontier-scale models; ≈ 3.91 Wh in a test-time-scaling scenario with queries 15× longer | Modeled scenarios, not measurements of every reasoning model |

The drivers follow from the earlier sections. Prefill is compute-bound and decode is bandwidth-bound, so energy per generated token depends heavily on batch size and utilization: an idle or lightly batched accelerator spends close to full power for little output. Long inputs, long outputs, and reasoning tokens (section [13](basics.md#13-reasoning-models-and-test-time-compute)) all multiply the work per request, and agents multiply it again across steps (section [14](quality-and-agents.md#14-agents-tools-and-context-engineering)). Total cost of ownership therefore includes accelerator capacity and utilization, memory, networking, host power, cooling, idle redundancy, and amortized facility cost, not just a token price.

The main levers are the ones already covered: batching and caching (section [6.3](basics.md#63-batching-and-arithmetic-intensity), [6.5](basics.md#65-making-inference-cheaper)), quantization (section [7](basics.md#7-numerical-precision)), smaller or distilled models (section [5.6](basics.md#56-synthetic-data-and-distillation)), speculative decoding and disaggregation (section [6.6](basics.md#66-faster-decoding-disaggregated-serving-and-structured-output)), and limiting reasoning effort. Validate quality and latency alongside energy for each change, and use platform telemetry (section [9.4](#94-power-cooling-and-reliability)) to measure the result on the deployed system.

## References

[6] Shoeybi et al., "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism," 2019. <https://arxiv.org/abs/1909.08053>

[7] Rajbhandari et al., "ZeRO: Memory Optimizations Toward Training Trillion Parameter Models," 2019. <https://arxiv.org/abs/1910.02054>

[11] NVIDIA, "Inside NVIDIA Rubin GPU Architecture," NVIDIA Technical Blog, July 2026. <https://developer.nvidia.com/blog/inside-nvidia-rubin-gpu-architecture-powering-the-era-of-agentic-ai/>

[12] ServeTheHome, "NVIDIA Updates Rubin GPU Specs as First Production Hardware Arrives," October 2026. <https://www.servethehome.com/nvidia-updates-rubin-gpu-specs-as-first-production-hardware-arrives/>

[13] NVIDIA, GB200 NVL72 and DGX GB200 product pages. <https://www.nvidia.com/en-us/data-center/gb200-nvl72/> and <https://www.nvidia.com/en-us/data-center/dgx-gb200/>

[14] Google Cloud, "TPU7x (Ironwood)" documentation. <https://docs.cloud.google.com/tpu/docs/tpu7x>

[15] Google Cloud Blog, "From silicon to softmax: Inside the Ironwood AI stack," November 2025. <https://cloud.google.com/blog/products/compute/inside-the-ironwood-tpu-codesigned-ai-stack>

[16] Jouppi and Lakshmanamurthy, "Ironwood," Hot Chips 2025. <https://ieeexplore.ieee.org/document/11154400>

[17] Workstation Specialists, "NVIDIA Vera Rubin Explained: Chips, Racks, Specs, Power and Cooling," November 2026. <https://www.workstation.co.uk/en/technical-notes/nvidia-vera-rubin-platform-datasheet-technote?uuid=nvidia-vera-rubin-technote-article-01>

[67] Epoch AI, "How much energy does ChatGPT use?," 2025. <https://epoch.ai/gradient-updates/how-much-energy-does-chatgpt-use>

[68] Elsworth et al., "Measuring the environmental impact of delivering AI at Google Scale," 2025. <https://arxiv.org/abs/2508.15734>

[70] Oviedo et al., "Energy Use of AI Inference: Efficiency Pathways, and Test-Time Scaling," 2025. <https://arxiv.org/abs/2509.20241>

[71] Microsoft Azure Infrastructure Blog, "Inside Maia 100: Revolutionizing AI Workloads with Microsoft's Custom AI Accelerator," August 2024. <https://techcommunity.microsoft.com/blog/azureinfrastructureblog/inside-maia-100-revolutionizing-ai-workloads-with-microsofts-custom-ai-accelerat/4229118>

[72] Microsoft, "Maia 200: The AI accelerator built for inference," January 2026. <https://blogs.microsoft.com/blog/2026/01/26/maia-200-the-ai-accelerator-built-for-inference/>

[73] Microsoft, "Microsoft to expand Azure Maia system to multi-gigawatt deployments," October 2026. <https://blogs.microsoft.com/blog/2026/10/12/microsoft-to-expand-azure-maia-system-to-multi-gigawatt-deployments/>
