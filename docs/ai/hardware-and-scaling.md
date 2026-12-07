# AI Hardware and Scaling

*Last updated: November 27, 2026.*

Connect the work a model does to accelerator limits, rack design, and energy per request.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Models](models.md), [Serving and post-training](serving-and-post-training.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Working with agents](working-with-agents.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [8. Hardware: GPUs, TPUs and the memory wall](#8-hardware-gpus-tpus-and-the-memory-wall)
  - [8.1 Why AI needs accelerators](#81-why-ai-needs-accelerators)
  - [8.2 GPU architecture](#82-gpu-architecture)
  - [8.3 TPU architecture](#83-tpu-architecture)
  - [8.4 Other accelerators](#84-other-accelerators)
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

</details>

## 8. Hardware: GPUs, TPUs and the memory wall

### 8.1 Why AI needs accelerators

Matrix multiplication accounts for much of the work in a transformer. Multiplying an `m×k` matrix by a `k×n` matrix takes about `2mnk` floating-point operations on `mk + kn + mn` input and output values. For large square matrices, each value fetched from memory can serve many operations. Accelerators exploit that reuse with many multiply-accumulate units and fast local memory. CPUs devote more silicon to executing serial code.

**From a model operation to the chip.** When a model calls `torch.matmul(a, b)`, it asks PyTorch to multiply two tensors without specifying how to do it. If the tensors are on an NVIDIA GPU, PyTorch can call cuBLAS, a library of tuned linear algebra routines. The library uses **CUDA**, NVIDIA's platform for programming its GPUs, to launch a *kernel*: a function that many GPU threads execute in parallel. **ROCm** plays a comparable role on AMD GPUs. On a Google TPU, a framework such as JAX typically uses **XLA** to compile the model's operations for the device. XLA is a compiler, not a counterpart to the whole CUDA platform.

### 8.2 GPU architecture

An NVIDIA data-center GPU divides work among streaming multiprocessors (SMs). An SM runs threads in groups of 32 called *warps*. Each SM has registers and shared memory for local data. Its Tensor Cores multiply and accumulate small matrices in one instruction. The SMs share an L2 cache and connect to stacked high-bandwidth memory (HBM).

Hopper (H100) introduced the Transformer Engine with FP8 support. Blackwell combined two large dies in one package and added FP4. Rubin's two-die package has 224 SMs and 896 Tensor Cores. NVIDIA quotes up to 50 PFLOP/s for NVFP4 inference [[11]](#ref-11). For rack sizing, use the shipping specification [[12]](#ref-12): 19.2 TB/s of HBM bandwidth and 3.0 TB/s of NVLink bandwidth per GPU, down from the preliminary 22 and 3.6 TB/s.

### 8.3 TPU architecture

Google designed the TPU around a matrix multiply unit (MXU). The MXU is a *systolic array*: each cell multiplies and adds, then passes data to its neighbor. A value fetched once from memory can serve a whole row or column. The first TPU, deployed for inference in 2015, used a 256 × 256 array of 8-bit cells. It delivered about 92 trillion operations per second at 75 W. TPU v2 added training and bfloat16 in 2017.

Ironwood, Google's seventh-generation TPU, has two compute dies per chip. They contain two TensorCores and four SparseCores in total. The [comparison table](#85-accelerator-comparison) gives per-chip throughput and bandwidth [[14]](#ref-14) [[15]](#ref-15) [[16]](#ref-16).

Each rack connects 64 chips in a three-dimensional torus. Optical circuit switches join up to 144 racks into a 9,216-chip superpod and can route around a failed rack to a spare. At dense FP8 peak, those chips supply about 42.5 EFLOP/s in aggregate. Memory capacity is `9,216 × 192 GiB ≈ 1.69 PiB` (about 1.9 PB). Ironwood supports secure boot and device authentication through an integrated root of trust. Developers can target TPUs from JAX or PyTorch through XLA and write custom kernels with Pallas.

### 8.4 Other accelerators

AMD's Instinct GPUs are the closest competitor to NVIDIA's GPUs. They are programmed through ROCm, AMD's open-source stack, which includes the HIP programming tools, the rocBLAS linear algebra library, and the RCCL collective communication library. PyTorch supports ROCm [[140]](#ref-140).

AWS designs Trainium for training and Inferentia for inference. Both are programmed through the AWS Neuron SDK, which has a compiler, a runtime, and PyTorch and JAX support [[147]](#ref-147). Intel's Gaudi 3 is an accelerator for training and inference. It has 128 GB of HBM2e, 96 MB of on-die SRAM, and 24 × 200 Gb Ethernet ports for scale-up and scale-out [[148]](#ref-148).

Cerebras and Groq put more working data in on-chip SRAM, so compute units wait less on external memory. Cerebras lists 44 GB of SRAM for each WSE-3 wafer [[149]](#ref-149). NVIDIA specifies 500 MB of SRAM per Groq 3 LPU, which it calls primary working storage for inference, and offers Groq 3 LPX as an extension of the Vera Rubin platform [[150]](#ref-150). That SRAM is small next to the HBM capacities in the table below, and the benefit depends on the workload.

### 8.5 Accelerator comparison

For the figures below, see the Rubin architecture and production specifications [[11]](#ref-11) [[12]](#ref-12), the GB200 specifications [[13]](#ref-13), the Ironwood specifications and architecture [[14]](#ref-14) [[15]](#ref-15) [[16]](#ref-16), and the Rubin rack power and cooling data [[17]](#ref-17). The AMD figures come from AMD's product pages and brochures [[133]](#ref-133) [[134]](#ref-134) [[135]](#ref-135) [[136]](#ref-136) [[137]](#ref-137) [[138]](#ref-138). The AWS figures come from the Neuron architecture pages [[141]](#ref-141) [[142]](#ref-142) [[143]](#ref-143) [[146]](#ref-146).

| **Accelerator** | **Dense BF16 (TFLOP/s)** | **Dense FP8 (TFLOP/s)** | **HBM capacity** | **HBM bandwidth** | **Scale-up bandwidth per chip** | **Scale-up domain** |
|----|----|----|----|----|----|----|
| NVIDIA H100 SXM | 989 | 1,979 | 80 GB HBM3 | 3.35 TB/s | 900 GB/s (NVLink 4) | 8 GPUs (HGX) |
| NVIDIA GB200 (per GPU, NVL72) | ~2,500 | ~5,000 | ~186 GB HBM3e | ~8 TB/s | 1.8 TB/s (NVLink 5) | 72 GPUs |
| NVIDIA Rubin (shipping spec) | ~4,000 (estimate) | 17,500 (vendor training figure) | 288 GB HBM4 | 19.2 TB/s | 3.0 TB/s (NVLink 6) | 72 GPUs |
| Google TPU v5p | 459 | — | 95 GiB | 2.77 TB/s | 1,200 GB/s (ICI) | 8,960 chips |
| Google TPU7x Ironwood | 2,307 | 4,614 | 192 GiB HBM3E | 7.38 TB/s | 1,200 GB/s (ICI) | 9,216 chips |
| AMD Instinct MI300X [[133]](#ref-133) | 1,307 | 2,615 | 192 GB HBM3 | 5.3 TB/s | 896 GB/s (7 links at 128 GB/s, Infinity Fabric) [[134]](#ref-134) | 8 GPUs |
| AMD Instinct MI355X [[135]](#ref-135) | 2,500 | 5,000 | 288 GB HBM3E | 8 TB/s | 7 links at 144 GB/s each (Infinity Fabric) [[136]](#ref-136) | 8 GPUs |
| AMD Instinct MI455X in Helios [[137]](#ref-137) | 5,000 | 20,100 (sparsity not stated) | 432 GB HBM4 | 23.3 TB/s | 3.6 TB/s, both directions (UALink over Ethernet) [[138]](#ref-138) | 72 GPUs |
| AWS Trainium2 [[141]](#ref-141) | 667 | 1,299 | 96 GiB HBM3 | 2.9 TB/s | 1,280 GB/s (NeuronLink-v3) | 16 chips per instance, 64 per UltraServer [[146]](#ref-146) |
| AWS Trainium3 [[142]](#ref-142) | 671 | 2,517 (MXFP8) | 144 GiB HBM3e | 4.9 TB/s | 2,560 GB/s, both directions (NeuronLink-v4) [[143]](#ref-143) | 64 or 144 chips per UltraServer |
| Microsoft Maia 100 [[71]](#ref-71) | — | — | 64 GB HBM2E | 1.8 TB/s | — | — |
| Microsoft Maia 200 [[72]](#ref-72) | — | — | 216 GB HBM3e | 7 TB/s | 2.8 TB/s (bidirectional) | — |
| Microsoft Maia 300 (announced) [[73]](#ref-73) | — | — | ~288 GB HBM4 (rack total ÷ 96) | 18 TB/s | — | 96 accelerators |

A dash means the sources do not give a comparable figure. It does not mean zero.

The GB200 values divide NVIDIA's rack totals by 72 GPUs: 13.4 TB of HBM3e, 576 TB/s of memory bandwidth, and 360 dense FP8 PFLOP/s [[13]](#ref-13). The BF16 estimate assumes half the FP8 rate. Rubin's BF16 figure is also an estimate, at roughly a quarter of its FP8 rate. The table uses Rubin's revised shipping specifications and Google Cloud's published TPU specifications. Compare link rates in the context of their topology: NVLink uses switches, ICI uses a three-dimensional torus, AMD's MI300X and MI355X use a point-to-point Infinity Fabric mesh among eight GPUs, Helios uses UALink over Ethernet, and Trainium uses NeuronLink.

For AMD, the table uses AMD's figure without sparsity wherever AMD lists a separate sparsity figure. AMD does not state whether its MI455X FP8 figure assumes sparsity. The MI450X has the same compute and memory bandwidth as the MI455X with 288 GB of HBM4. AMD launched the MI455X and the Helios rack in July 2026 [[139]](#ref-139). For Trainium3, AWS's architecture pages give 4.9 TB/s of memory bandwidth and 2,560 GB/s of NeuronLink bandwidth summed over both directions [[142]](#ref-142) [[143]](#ref-143). Other AWS pages give 4.7 TB/s and 2 TB/s, so the table uses the architecture pages. AWS announced general availability of the Trainium3 UltraServers in December 2025 [[144]](#ref-144).

### 8.6 The memory wall

Across generations, peak math throughput has grown much faster than memory bandwidth. From H100 to Rubin, dense FP8 throughput rises about 8.8× (1,979 to 17,500 TFLOP/s) while HBM bandwidth rises about 5.7× (3.35 to 19.2 TB/s). Each generation therefore needs higher arithmetic intensity to stay compute-bound. Architects respond with larger on-chip SRAM, wider HBM interfaces (HBM4 doubles the interface to 2,048 bits per stack), lower-precision formats that move fewer bytes, and software that fuses operations so intermediate values never leave the chip.

## 9. Performance analysis

### 9.1 The roofline model

The roofline model bounds attainable performance by two ceilings:

```text
Attainable FLOP/s = min(peak FLOP/s, arithmetic intensity × memory bandwidth)
```

*Arithmetic intensity* measures floating-point operations per byte transferred from memory. Divide peak FLOP/s by memory bandwidth to find the *ridge point*. Below that intensity, bandwidth limits performance even if the arithmetic units could run faster.

For BF16, the table gives ridge points of roughly 295 FLOPs per byte on H100, 313 on Ironwood, and 208 on Rubin. For dense FP8, the ridge rises from about 591 on H100 to 911 on Rubin. Lower precision changes the balance: the faster the arithmetic, the more reuse a kernel needs to keep the units busy. Large training matrix multiplies often have enough reuse. Small-batch decode and element-wise operations usually do not.

### 9.2 Utilization metrics

*Model FLOPs utilization* (MFU) divides useful model FLOPs **per second** by the hardware's peak FLOPs per second. For transformer training, estimate useful work as `6N` FLOPs per token for `N` parameters. Well-tuned training runs often report 35–55% MFU. Communication, idle pipeline stages, uneven expert loads, and restarts all reduce useful throughput. Hardware FLOPs utilization (HFU) also counts work repeated during activation checkpointing.

For interactive inference, track time to first token (TTFT) and time per output token (TPOT). Section [19.2](observability.md#192-latency-and-throughput-definitions) defines how to measure them. For capacity planning, track tokens per second per accelerator at the required latency. Larger batches often improve throughput and lower cost per token, but a user may wait longer for an answer.

### 9.3 Software efficiency

Kernel fusion keeps intermediate values in registers or SRAM instead of writing them to HBM between operations. FlashAttention, for example, computes attention in tiles that fit in on-chip memory. XLA and TorchInductor can generate fused kernels. Developers can also write kernels in Triton or Pallas. CUDA graphs address a different cost: they reduce the host overhead of launching a sequence of kernels.

### 9.4 Power, cooling and reliability

A Vera Rubin NVL72 rack draws 156 to 227 kW depending on its power mode and uses liquid cooling with 45°C inlet water [[17]](#ref-17). The power supply must handle changes in demand as well as a steady draw. In synchronous training, thousands of chips can switch from arithmetic to communication together. Google describes megawatt-scale load changes and power controls to manage them on Ironwood [[15]](#ref-15).

Failures also reduce throughput. Online health checks and detection of silent data corruption help identify bad devices. Checkpoints and fast restarts limit the work a job must repeat. Section [19.3](observability.md#193-signals-by-layer) lists the power, temperature, and error signals to collect.

## 10. Scaling: vertical versus horizontal

### 10.1 Definitions

*Vertical scaling* (scale-up) increases the capacity of one tightly connected group of devices. You can use a faster chip, add HBM, or connect more accelerators with low-latency links. A *scale-up domain* is the group that shares those links. Examples include GPUs connected by NVLink and TPU chips connected by ICI.

*Horizontal scaling* (scale-out) connects more domains, usually over InfiniBand or Ethernet with remote direct memory access (RDMA). Bandwidth per accelerator might be 400 to 800 Gb/s, or 50 to 100 GB/s. Compare 900 GB/s of NVLink bandwidth on H100 with a 50 GB/s network connection. Moving the same data between domains can take much longer. Check whether each specification counts one or both directions.

A *node* here means one server. A domain can extend beyond a node: GB200 NVL72 connects 72 GPUs in one rack, with 130 TB/s of aggregate NVLink bandwidth. An Ironwood ICI domain can span 9,216 chips. A data-center network connects multiple domains.

### 10.2 Vertical scaling in depth

If a model fits in one device's memory, you need not partition it. If it fits in one scale-up domain, fast links can keep tensor or expert parallelism from dominating latency. Neither case eliminates communication. The advantage is that less traffic must cross the slower network between domains.

A lithography reticle limits how large a single die can be. Combining dies in one package increases the area available for compute, but the package still has limited space for HBM stacks. At rack scale, the power supply and cooling system limit how many chips can run at full load. Copper links have limited reach. Extending a domain can require optics, and a failure can disrupt a larger job.

### 10.3 Horizontal scaling and parallelism strategies

Training systems combine the following strategies according to what must fit in memory and which devices must exchange data.

| **Strategy** | **What is split** | **Main communication** | **Where it usually runs** |
|----|----|----|----|
| Data parallelism (DP) | The batch; each replica holds the full model | All-reduce of gradients once per step | Across nodes |
| Sharded data parallelism (ZeRO, FSDP) | Batch, plus optimizer state, gradients and weights | All-gather of weights, reduce-scatter of gradients | Across nodes |
| Tensor parallelism (TP) | Individual weight matrices, column- or row-wise | All-reduce or all-gather inside every layer | Inside the scale-up domain |
| Pipeline parallelism (PP) | Consecutive layers into stages | Point-to-point activation transfers | Across nodes |
| Sequence or context parallelism (SP/CP) | The sequence dimension of long inputs | Ring exchanges of keys and values | Inside or across domains |
| Expert parallelism (EP) | MoE experts across devices | All-to-all token dispatch and combine | Inside the scale-up domain where possible |

In *data parallelism*, each replica processes a different batch of examples. An all-reduce sums the gradients across replicas so each replica can apply the same update. For a gradient of `S` bytes across `g` devices, the amount a ring all-reduce moves per device is:

<math display="block">
  <mtext>Bytes per device</mtext><mo>=</mo>
  <mfrac>
    <mrow><mn>2</mn><mo>(</mo><mi>g</mi><mo>−</mo><mn>1</mn><mo>)</mo></mrow>
    <mi>g</mi>
  </mfrac>
  <mo>×</mo><mi>S</mi>
</math>

Consider the 140 GB of BF16 gradients for a 70B model. At 450 GB/s per direction, the ideal transfer time across 8 GPUs is about 0.54 seconds. Across 1,024 GPUs at 50 GB/s per device, it is about 5.6 seconds. These estimates isolate communication: a full training replica does not fit on one of those GPUs. In practice, systems shard model state and send gradients in batches as the backward pass produces them.

*Sharded data parallelism* distributes model state instead of storing a full copy on every device. ZeRO [[7]](#ref-7) shards optimizer state first, then gradients, then weights. With fully sharded weights, each device gathers a layer's weights before it computes that layer. PyTorch FSDP uses this approach to train models larger than a single device's memory.

*Tensor parallelism* splits a layer's matrix multiplication across devices. Megatron-LM [[6]](#ref-6) used this approach at scale. The devices must exchange partial results in every layer during both the forward and backward passes. Keeping those exchanges within one NVLink or ICI domain reduces the time spent waiting.

*Pipeline parallelism* assigns consecutive layers to stages on different devices. Micro-batches move from stage to stage. Only activations and their gradients cross stage boundaries, so pipeline parallelism suits slower links. Some stages sit idle while the pipeline fills and drains. For a basic schedule with `k` balanced stages and `m` micro-batches:

<math display="block">
  <mtext>Idle fraction</mtext><mo>=</mo>
  <mfrac>
    <mrow><mi>k</mi><mo>−</mo><mn>1</mn></mrow>
    <mrow><mi>m</mi><mo>+</mo><mi>k</mi><mo>−</mo><mn>1</mn></mrow>
  </mfrac>
</math>

For 8 stages, it falls from about 47% with 8 micro-batches to 18% with 32. Interleaved schedules can reduce idle time further.

*Context parallelism* divides a long sequence among devices. In a ring implementation, each device receives blocks of keys and values and computes attention for its part of the sequence.

*Expert parallelism* puts different experts from a mixture-of-experts model on different devices. Each token travels to the devices that host its selected experts, and the outputs travel back. Many devices exchange data at once, so bandwidth across the middle of the network matters as much as the speed of one link.

### 10.4 Mapping parallelism onto the hardware hierarchy

Place the most frequent exchanges on the fastest links. A training job might use tensor and expert parallelism inside one NVLink or ICI domain, pipeline parallelism between a few domains, and sharded data parallelism across all of them. Libraries such as NVIDIA's NCCL implement collective operations. Schedulers determine which devices participate.

In serving, split one model across nearby devices when memory or latency requires it. To handle more independent requests, add replicas. Unlike training replicas, serving replicas do not exchange gradients.

### 10.5 The limits of scaling out

*Amdahl's law* bounds the speed-up from `n` devices when a fraction `s` of a fixed workload cannot run in parallel:

<math display="block">
  <mtext>Maximum speed-up</mtext><mo>=</mo>
  <mfrac>
    <mn>1</mn>
    <mrow><mi>s</mi><mo>+</mo><mfrac><mrow><mn>1</mn><mo>−</mo><mi>s</mi></mrow><mi>n</mi></mfrac></mrow>
  </mfrac>
</math>

With 1% serial work, the limit is about 42× on 72 devices and 91× on 1,024. With 5%, even 1,024 devices deliver less than 20×. In training, a device can sit idle while waiting for synchronization, a slow worker, or a transfer that cannot overlap with computation. *Weak scaling* takes a different approach: increase the total workload so that each device still has enough work to do.

As a cluster grows, more components can fail during the same job. A single slow transfer can stall all workers at the next synchronization point. Fast checkpoints, spare devices, and congestion control limit the time lost. Google's optical circuit switches can also route around failed equipment.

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

Large installations use both approaches. A 72-GPU NVL72 rack is one scale-up domain. Multiple racks can serve independent requests or cooperate on a larger job. For example, NVIDIA's 40-rack Vera Rubin POD design includes 1,152 Rubin GPUs, equivalent to 16 NVL72 GPU racks.

## 16. Cost and energy per token

Energy per query and energy per token answer different questions. A longer answer can cost more energy even if the accelerator uses less energy per token. The studies below report **energy per request**. To compare them, check the response length and whether the estimate includes hosts, idle machines, and cooling.

| **Source** | **Estimate** | **What it covers** |
|----|----|----|
| Epoch AI (2025) [[67]](#ref-67) | ≈ 0.3 Wh for a typical GPT-4o text query | A calculation, not a measurement, based on assumed output length, active parameter count, hardware, and utilization |
| Google (2025) [[68]](#ref-68) | 0.24 Wh median Gemini Apps text prompt | Measured from production serving, including accelerator, host, idle capacity, and data-center overhead; reported 33× lower than a year earlier |
| Oviedo et al. (2025) [[70]](#ref-70) | ≈ 0.31 Wh median per query for frontier-scale models; ≈ 3.91 Wh in a test-time-scaling scenario with queries 15× longer | Modeled scenarios, not measurements of every reasoning model |

Longer prompts add prefill work. Longer answers add decode steps, including [reasoning tokens](basics.md#13-reasoning-models-and-test-time-compute) the user never sees. An [agent](quality-and-agents.md#14-agents-tools-and-context-engineering) can repeat both phases several times per task. Batching spreads the cost of reading weights across requests, so two systems serving the same model can use different amounts of energy per token.

For a deployed service, divide energy consumed over a representative interval by the number of tokens served in that interval. State whether you count input tokens, output tokens, or both. For dollar cost, use the [hosted versus self-hosted break-even example](models.md#compare-hosted-and-self-hosted-costs).

Compare configurations at the same answer quality and latency target. [Batching](basics.md#63-batching-and-arithmetic-intensity) and [caching](basics.md#65-making-inference-cheaper) can reduce repeated work. [Quantization](basics.md#7-numerical-precision) and [distillation](basics.md#56-synthetic-data-and-distillation) reduce the bytes needed for model weights. [Speculative decoding and disaggregated serving](basics.md#66-faster-decoding-disaggregated-serving-and-structured-output) change how the work runs. Use [platform telemetry](observability.md#195-cost-and-energy-per-request) to see whether a change saves energy on your workload.

## References

<a id="ref-6"></a>[6] Shoeybi et al., "Megatron-LM: Training Multi-Billion Parameter Language Models Using Model Parallelism," 2019. <https://arxiv.org/abs/1909.08053>

<a id="ref-7"></a>[7] Rajbhandari et al., "ZeRO: Memory Optimizations Toward Training Trillion Parameter Models," 2019. <https://arxiv.org/abs/1910.02054>

<a id="ref-11"></a>[11] NVIDIA, "Inside NVIDIA Rubin GPU Architecture," NVIDIA Technical Blog, July 2026. <https://developer.nvidia.com/blog/inside-nvidia-rubin-gpu-architecture-powering-the-era-of-agentic-ai/>

<a id="ref-12"></a>[12] ServeTheHome, "NVIDIA Updates Rubin GPU Specs as First Production Hardware Arrives," October 2026. <https://www.servethehome.com/nvidia-updates-rubin-gpu-specs-as-first-production-hardware-arrives/>

<a id="ref-13"></a>[13] NVIDIA, GB200 NVL72 and DGX GB200 product pages. <https://www.nvidia.com/en-us/data-center/gb200-nvl72/> and <https://www.nvidia.com/en-us/data-center/dgx-gb200/>

<a id="ref-14"></a>[14] Google Cloud, "TPU7x (Ironwood)" documentation. <https://docs.cloud.google.com/tpu/docs/tpu7x>

<a id="ref-15"></a>[15] Google Cloud Blog, "From silicon to softmax: Inside the Ironwood AI stack," November 2025. <https://cloud.google.com/blog/products/compute/inside-the-ironwood-tpu-codesigned-ai-stack>

<a id="ref-16"></a>[16] Jouppi and Lakshmanamurthy, "Ironwood," Hot Chips 2025. <https://ieeexplore.ieee.org/document/11154400>

<a id="ref-17"></a>[17] Workstation Specialists, "NVIDIA Vera Rubin Explained: Chips, Racks, Specs, Power and Cooling," November 2026. <https://www.workstation.co.uk/en/technical-notes/nvidia-vera-rubin-platform-datasheet-technote?uuid=nvidia-vera-rubin-technote-article-01>

<a id="ref-67"></a>[67] Epoch AI, "How much energy does ChatGPT use?," 2025. <https://epoch.ai/gradient-updates/how-much-energy-does-chatgpt-use>

<a id="ref-68"></a>[68] Elsworth et al., "Measuring the environmental impact of delivering AI at Google Scale," 2025. <https://arxiv.org/abs/2508.15734>

<a id="ref-70"></a>[70] Oviedo et al., "Energy Use of AI Inference: Efficiency Pathways, and Test-Time Scaling," 2025. <https://arxiv.org/abs/2509.20241>

<a id="ref-71"></a>[71] Microsoft Azure Infrastructure Blog, "Inside Maia 100: Revolutionizing AI Workloads with Microsoft's Custom AI Accelerator," August 2024. <https://techcommunity.microsoft.com/blog/azureinfrastructureblog/inside-maia-100-revolutionizing-ai-workloads-with-microsofts-custom-ai-accelerat/4229118>

<a id="ref-72"></a>[72] Microsoft, "Maia 200: The AI accelerator built for inference," January 2026. <https://blogs.microsoft.com/blog/2026/01/26/maia-200-the-ai-accelerator-built-for-inference/>

<a id="ref-73"></a>[73] Microsoft, "Microsoft to expand Azure Maia system to multi-gigawatt deployments," October 2026. <https://blogs.microsoft.com/blog/2026/10/12/microsoft-to-expand-azure-maia-system-to-multi-gigawatt-deployments/>

<a id="ref-133"></a>[133] AMD, "AMD Instinct MI300X accelerators," product page. <https://www.amd.com/en/products/accelerators/instinct/mi300/mi300x.html>

<a id="ref-134"></a>[134] AMD, "AMD Instinct MI300X platform data sheet." <https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/data-sheets/amd-instinct-mi300x-platform-data-sheet.pdf>

<a id="ref-135"></a>[135] AMD, "AMD Instinct MI355X GPU," product page. <https://www.amd.com/en/products/accelerators/instinct/mi350/mi355x.html>

<a id="ref-136"></a>[136] AMD, "AMD Instinct MI355X platform brochure." <https://www.amd.com/content/dam/amd/en/documents/instinct-tech-docs/product-briefs/amd-instinct-miI355x-platform-brochure.pdf>

<a id="ref-137"></a>[137] AMD, "AMD Instinct MI455X GPU," product page. <https://www.amd.com/en/products/accelerators/instinct/mi400/mi455x.html>

<a id="ref-138"></a>[138] AMD, "AMD Instinct MI455X GPU brochure." <https://www.amd.com/content/dam/amd/en/documents/products/accelerators/instinct/amd-instinct-mi455x_brochure.pdf>

<a id="ref-139"></a>[139] AMD, "AAI 2026: AMD delivers full-stack compute for the agentic AI era," press release, July 2026. <https://ir.amd.com/news-events/press-releases/detail/1294/aai-2026-amd-delivers-full-stack-compute-for-the-agentic-ai-era>

<a id="ref-140"></a>[140] AMD, "What is ROCm?" and "PyTorch compatibility," ROCm documentation. <https://rocm.docs.amd.com/en/docs-7.2.0/what-is-rocm.html> and <https://rocm.docs.amd.com/en/docs-7.2.0/compatibility/ml-compatibility/pytorch-compatibility.html>

<a id="ref-141"></a>[141] AWS, "Trainium2 architecture," AWS Neuron documentation. <https://awsdocs-neuron.readthedocs-hosted.com/en/latest/about-neuron/arch/neuron-hardware/trainium2.html>

<a id="ref-142"></a>[142] AWS, "Trainium3 architecture," AWS Neuron documentation. <https://awsdocs-neuron.readthedocs-hosted.com/en/latest/about-neuron/arch/neuron-hardware/trainium3.html>

<a id="ref-143"></a>[143] AWS, "Trn3 UltraServer architecture," AWS Neuron documentation. <https://awsdocs-neuron.readthedocs-hosted.com/en/latest/about-neuron/arch/neuron-hardware/trn3-arch.html>

<a id="ref-144"></a>[144] AWS, "Amazon EC2 Trn3 UltraServers now generally available," December 2025. <https://aws.amazon.com/about-aws/whats-new/2025/12/amazon-ec2-trn3-ultraservers/>

<a id="ref-146"></a>[146] AWS, "Trn2 instance architecture," AWS Neuron documentation. <https://awsdocs-neuron.readthedocs-hosted.com/en/latest/about-neuron/arch/neuron-hardware/trn2-arch.html>

<a id="ref-147"></a>[147] AWS, "AWS Neuron," product page. <https://aws.amazon.com/ai/machine-learning/neuron/>

<a id="ref-148"></a>[148] Intel, "Intel Gaudi 3 AI accelerator white paper." <https://cdrdv2-public.intel.com/817486/gaudi-3-ai-accelerator-white-paper.pdf>

<a id="ref-149"></a>[149] Cerebras, "CS-3 data sheet." <https://cdn.sanity.io/files/e4qjo92p/production/864133620041e5af418074842e42a669c137fa23.pdf>

<a id="ref-150"></a>[150] NVIDIA, "Inside NVIDIA Groq 3 LPX: the low-latency inference accelerator for the NVIDIA Vera Rubin platform," NVIDIA Technical Blog. <https://developer.nvidia.com/blog/inside-nvidia-groq-3-lpx-the-low-latency-inference-accelerator-for-the-nvidia-vera-rubin-platform/>
