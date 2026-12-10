import {readFile,writeFile,mkdir,readdir,copyFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function readAssets(){
  const assets={};
  for(const folder of ['app','data'])for(const name of await readdir(join(root,folder))){
    if(folder==='data' && !['market.json','evidence.json'].includes(name))continue;
    if(!/\.(json|html|mjs|css|svg)$/.test(name))continue;
    assets[(folder==='data'?'/data/':'/')+name]=await readFile(join(root,folder,name),'utf8');
  }
  return assets;
}
export async function build(){
  const assets=await readAssets(), modules=[];
  for(const name of ['intake','feed','router']){
    const code=await readFile(join(root,'server',name+'.mjs'),'utf8');
    modules.push(code.replace(/^import .*? from ['"].*?['"];?\s*$/gm,'').replace(/^export (async |function |const |let |class )/gm,'$1'));
  }
  await mkdir(join(root,'dist/server'),{recursive:true});
  await mkdir(join(root,'dist/.openai'),{recursive:true});
  await writeFile(join(root,'dist/server/index.js'),modules.join('\n')+'\nconst ASSETS='+JSON.stringify(assets)+';\nexport default {fetch(request){return route(request,ASSETS)}};\n');
  await copyFile(join(root,'.openai/hosting.json'),join(root,'dist/.openai/hosting.json'));
}
if(process.argv[1]===fileURLToPath(import.meta.url))await build();
