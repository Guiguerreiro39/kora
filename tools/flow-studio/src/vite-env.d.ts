/// <reference types="vite/client" />

declare module "elkjs/lib/elk-worker.min.js?worker" {
  const ElkWorkerConstructor: new () => Worker;
  export default ElkWorkerConstructor;
}

declare module "monaco-editor/esm/vs/editor/editor.worker?worker" {
  const EditorWorkerConstructor: new () => Worker;
  export default EditorWorkerConstructor;
}

declare module "monaco-editor/esm/vs/language/typescript/ts.worker?worker" {
  const TsWorkerConstructor: new () => Worker;
  export default TsWorkerConstructor;
}
