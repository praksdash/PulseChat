import fs from 'node:fs';
import vm from 'node:vm';
import { transformSync } from 'esbuild';
export function loadTypeScript(file,modules={},globals={}) {
  const source=fs.readFileSync(new URL(`../../${file}`,import.meta.url),'utf8');
  const {code}=transformSync(source,{loader:file.endsWith('tsx')?'tsx':'ts',format:'cjs',target:'node22'});
  const module={exports:{}};
  vm.runInNewContext(code,{module,exports:module.exports,console,AbortController,Date,setTimeout,clearTimeout,Set,Map,
    require:name=>{if(!(name in modules))throw new Error(`Unmocked import: ${name}`);return modules[name];},...globals},{filename:file});
  return module.exports;
}
