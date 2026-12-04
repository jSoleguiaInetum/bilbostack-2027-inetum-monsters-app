// Puente del wasm de resvg para Cloudflare Workers: el binario vendado en
// server/assets/wasm/resvg.wasm.bin se compila en build-time (regla
// CompiledWasm de wrangler.jsonc) porque los Workers no permiten compilar
// wasm en runtime. Deno nunca carga este módulo: su rama de init usa la URL
// del caché local del paquete.
import '../../types/wasm-modules.d.ts'
import resvgWasm from '../../assets/wasm/resvg.wasm.bin'

export const resvgWasmModule: WebAssembly.Module = resvgWasm
