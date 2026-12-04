// Declaración global (sin imports/exports para que sea un script global):
// permite a Deno/tsc tipar los imports de wasm vendeados para wrangler sin
// resolver el archivo real. El binario lo compila esbuild en build-time.
declare module '*.wasm.bin' {
  const wasmModule: WebAssembly.Module
  export default wasmModule
}
