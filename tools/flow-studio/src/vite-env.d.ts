/// <reference types="vite/client" />

declare module "elkjs/lib/elk-worker.min.js?worker" {
  const ElkWorkerConstructor: new () => Worker;
  export default ElkWorkerConstructor;
}
