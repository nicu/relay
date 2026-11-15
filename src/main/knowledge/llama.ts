// Loading a small GGUF model (search's embedder)
// in product knowledge's utility process: on the GPU when there is one
// (Metal, CUDA, Vulkan: node-llama-cpp picks), else on the CPU (the same
// build with no layers on the GPU, as a Mac ships no CPU-only build; then a
// CPU-only build where there is one). Never in main.

import type { Llama, LlamaModel } from 'node-llama-cpp';

/** How many threads a context takes: 2 feed a GPU; on the CPU, half the cores keep the computer usable. */
export const threadsFor = (llama: Llama, onGpu: boolean) =>
  onGpu ? 2 : Math.max(2, Math.floor(llama.cpuMathCores / 2));

/**
 * `file` loaded and `create`'s context made on it, on the GPU if it can be,
 * else on the CPU; the model is freed when its context can't be made.
 */
export async function loadOnGpuOrCpu<Context>(
  file: string,
  create: (model: LlamaModel, threads: number) => Promise<Context>,
): Promise<{ model: LlamaModel; context: Context }> {
  // ESM-only; kept outside the bundle (vite.knowledge-worker.config.mts).
  const { getLlama } = await import('node-llama-cpp');
  const open = async (gpu: 'auto' | false, gpuLayers?: 0) => {
    // Never build from source on the user's computer (forge.config.mts).
    const llama = await getLlama({ build: 'never', progressLogs: false, gpu });
    const onGpu =
      gpuLayers !== 0 &&
      llama.gpu !== false &&
      (await llama.getGpuDeviceNames()).length > 0;
    const model = await llama.loadModel({
      modelPath: file,
      ...(gpuLayers === 0 ? { gpuLayers } : {}),
    });
    try {
      return { model, context: await create(model, threadsFor(llama, onGpu)) };
    } catch (error) {
      await model.dispose();
      throw error;
    }
  };
  return open('auto')
    .catch(() => open('auto', 0))
    .catch(() => open(false));
}
