'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const base = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(base,'web',file),'utf8').replace(/\r\n/g,'\n');
const digest = text => "'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const css=read('style.css');
const code=[];
let html=read('index.html').replace(/<script defer src="([\w.-]+\.js)"><\/script>/g,(_,name)=>{
  code.push(read(name));
  return '';
});
if(!code.length || code.some(text=>/<\/script/i.test(text))) throw new Error('检查脚本引用或内嵌结束标记');
const svg=Buffer.from(read('chart.svg')).toString('base64');
html=html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
  .replace('src="chart.svg"','src="data:image/svg+xml;base64,'+svg+'"')
  .replace(/content="default-src [^"]+"/,()=>'content="default-src \'none\'; script-src '+code.map(digest).join(' ')+'; style-src '+digest(css)+'; img-src data:; base-uri \'none\'; form-action \'none\'"')
  .replace('</body>',()=>code.map(js=>'<script>'+js+'</script>').join('\n')+'\n</body>');
const output=path.join(base,'outputs','企察AI.html');
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,html);
console.log(output,fs.statSync(output).size+' bytes');
