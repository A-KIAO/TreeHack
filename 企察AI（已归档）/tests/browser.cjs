// 在独立的临时 Chrome 配置中测试用户实际打开的本地页面。
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { setTimeout: pause } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
const output = path.join(root,'outputs');
const bundled = process.argv.includes('--standalone');
const entry = bundled ? path.join(output,'企察AI.html') : path.join(root,'web','index.html');
const browser = [process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p => p && fs.existsSync(p));

async function run() {
  assert.ok(fs.existsSync(entry), '双击入口尚不可用：'+entry);
  assert.ok(browser, '请用 CHROME_PATH 指定 Chromium 浏览器');
  fs.mkdirSync(output,{recursive:true});
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'qicha-test-'));
  const chrome = spawn(browser, ['--headless=new','--no-first-run','--disable-extensions','--disable-sync',
    '--disable-background-networking','--disable-gpu','--user-data-dir='+temp,'--remote-debugging-pipe','about:blank'],
    {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  let buffer = '', id = 0;
  const jobs = new Map(), errors = [];
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data',chunk=>{
    buffer += chunk;
    let end;
    while((end=buffer.indexOf('\0'))!==-1){
      const msg = JSON.parse(buffer.slice(0,end));
      buffer = buffer.slice(end+1);
      if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description);
      if(msg.method==='Network.requestWillBeSent' && /^https?:/.test(msg.params.request.url)) errors.push(msg.params.request.url);
      const job = jobs.get(msg.id);
      if(job){
        jobs.delete(msg.id);
        msg.error ? job.reject(new Error(msg.error.message)) : job.resolve(msg.result);
      }
    }
  });
  const closed = new Promise(resolve=>chrome.once('exit',code=>{
    for (const job of jobs.values()) job.reject(new Error('浏览器提前退出 '+code));
    resolve();
  }));
  function call(method,params={},sessionId) {
    return new Promise((resolve,reject)=>{
      jobs.set(++id,{resolve,reject});
      chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  const timer = setTimeout(()=>chrome.kill(),40000);
  try {
    const {targetId}=await call('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
    const page=(method,params)=>call(method,params,sessionId);
    await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:temp});
    await page('Runtime.enable');
    await page('Network.enable');
    const evaluate = async expression=>{
      const reply=await page('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
      if(reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || '脚本错误');
      return reply.result.value;
    };
    async function waitFor(check, message) {
      for(let i=0;i<75;i++){ if(await check()) return; await pause(60); }
      throw new Error(message+' '+errors.join('; '));
    }
    const view = (width,height,mobile=false)=>page('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:1});
    async function capture(name,full=false) {
      await evaluate('document.fonts.ready.then(()=>true)');
      await pause(300);
      const opt={format:'png',fromSurface:true};
      if(full) {
        const {cssContentSize}=await page('Page.getLayoutMetrics');
        opt.captureBeyondViewport=true;
        opt.clip={...cssContentSize,scale:1};
      }
      const shot=await page('Page.captureScreenshot',opt);
      fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(shot.data,'base64'));
    }
    function click(selector) { return evaluate('document.querySelector('+JSON.stringify(selector)+').click()'); }
    const edit = text=>evaluate('(()=>{const t=document.querySelector("#memo");t.value='+JSON.stringify(text)+';t.dispatchEvent(new Event("input",{bubbles:true}))})()');
    const title = ()=>evaluate('document.querySelector("#lead")?.textContent');
    await view(1440,940);
    await page('Page.navigate',{url:pathToFileURL(entry).href});
    await waitFor(()=>evaluate('document.readyState==="complete" && !!document.querySelector("#memo")'),'访谈编辑器未加载');
    assert.equal(await evaluate('document.querySelectorAll("[data-item]").length'),3);
    assert.match(await title(),/客服/);
    assert.equal(await evaluate('[...document.images].every(i=>i.complete && i.naturalWidth>0)'),true);
    await capture('工作台');
    await click('#open-pilot');
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/验收/);
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/知识库/);
    await capture('试点方案');
    await click('dialog[open] [data-quote]');
    assert.match(await evaluate('(()=>{const t=document.querySelector("#memo");return t.value.slice(t.selectionStart,t.selectionEnd)})()'),/客服|知识库/);
    console.log('通过：本地打开，三项机会，首选试点，引用回查');
    const original=await evaluate('document.querySelector("#memo").value');
    await edit(original+'\n本月不允许系统直接回复客户。');
    assert.equal(await evaluate('document.querySelector("#export").disabled'),true);
    await click('#run');
    assert.match(await title(),/周报/);
    assert.match(await evaluate('document.querySelector("#change").innerText'),/客服/);
    await evaluate('window.scrollTo(0,0)');
    await capture('修改限制后');
    await click('#export');
    await waitFor(()=>fs.readdirSync(temp).some(f=>f.endsWith('.txt')),'报告未下载');
    const report=fs.readFileSync(path.join(temp,fs.readdirSync(temp).find(f=>f.endsWith('.txt'))),'utf8');
    for(const fragment of ['周报','验收','不允许系统直接回复客户','人工']) assert.ok(report.includes(fragment),fragment);
    fs.writeFileSync(path.join(output,'模拟诊断报告.txt'),report);
    console.log('通过：草稿保护，限制改判，真实下载与报告内容');
    await edit('今天阳光很好。<img src=x onerror=alert(1)>');
    assert.equal(await evaluate('document.querySelector("#demo").hidden'),true,'替换整段后仍标注为样例');
    await click('#run');
    assert.equal(await evaluate('document.querySelectorAll("[data-item]").length'),0);
    assert.equal(await evaluate('document.querySelector("#export").disabled'),true);
    await edit('    ');
    await click('#run');
    assert.equal(await evaluate('document.querySelector("#export").disabled'),true);
    const fixture = path.join(temp,'采购.md');
    fs.writeFileSync(fixture,'仓库每天要手工核对送货单和采购订单。<img src=x onerror=alert(1)>');
    const {root:doc}=await page('DOM.getDocument');
    const {nodeId}=await page('DOM.querySelector',{nodeId:doc.nodeId,selector:'input[type=file]'});
    await page('DOM.setFileInputFiles',{nodeId,files:[fixture]});
    await waitFor(()=>evaluate('document.querySelector("#memo").value.includes("采购订单")'),'文件导入失败');
    await click('#run');
    assert.match(await title(),/单|核对|到货/);
    assert.equal(await evaluate('document.querySelectorAll("img[src=x]").length'),0);
    console.log('通过：无匹配与空白处理，导入 UTF-8 文件，换行业，输入安全');
    await click('#new');
    assert.equal(await evaluate('document.querySelector("#memo").value'),'');
    await click('#examples');
    await click('[data-sample="0"]');
    assert.match(await title(),/客服/);
    assert.equal(await evaluate('document.querySelector("#toast").hidden'),true,'换访谈后仍显示上次的提示');
    await click('#examples');
    await click('[data-sample="3"]');
    assert.match(await title(),/周报/);
    await click('[data-item="support"]');
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/不允许系统直接回复客户/);
    await evaluate('document.querySelector("dialog[open]").close()');
    await click('#examples');
    await click('[data-sample="1"]');
    assert.match(await title(),/核对/);
    await click('#examples');
    await click('[data-sample="3"]');
    await click('#examples');
    await click('[data-sample="0"]');
    assert.match(await title(),/客服常见问题自动答复/);
    assert.doesNotMatch(await evaluate('document.querySelector("#change").innerText'),/周报自动汇总仅供人工复核|自动答复仅供人工复核/);
    await edit(original.replace('销售周报','报表'));
    await click('#run');
    assert.doesNotMatch(await evaluate('document.querySelector("#change").innerText'),/仅供人工复核/);
    await edit('运营每周要汇总报表。');
    await click('#run');
    await edit('运营每周要汇总销售周报。');
    await click('#run');
    assert.doesNotMatch(await evaluate('document.querySelector("#change").innerText'),/仅供人工复核/);
    await click('#examples');
    await click('[data-sample="2"]');
    assert.match(await title(),/线索/);
    await click('#new');
    await click('#restore');
    await click('#method');
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/难度/);
    await evaluate('document.querySelector("dialog[open]").close()');
    await click('#assist');
    assert.doesNotMatch(await evaluate('document.querySelector("#prompt").value'),/我们做家居电商/);
    await evaluate('document.querySelector("dialog[open]").close()');
    await click('#help');
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/本地/);
    await evaluate('document.querySelector("dialog[open]").close()');
    for(const width of [1280,1024,820,390,320]){
      await view(width,844,width<600);
      await evaluate('document.activeElement.blur();window.scrollTo(0,0)');
      await pause(180);
      assert.equal(await evaluate('document.body.scrollWidth <= innerWidth'),true,'页面溢出 '+width);
      if(width===390){
        assert.equal(await evaluate('document.querySelector("#memo").scrollHeight <= document.querySelector("#memo").clientHeight + 1'),true,'手机默认访谈出现截行');
        await capture('手机工作台',true);
        await click('[data-item="report"]');
        assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/周报/);
        assert.equal(await evaluate('document.querySelector("dialog[open]").scrollWidth <= innerWidth'),true);
        await evaluate('document.querySelector("dialog[open]").close()');
      }
    }
    await view(1440,940);
    await edit('运营每周都得把好几张表拼成一张发给老板。');
    await click('#run');
    assert.equal(await evaluate('document.querySelector("[data-item]")?.dataset.item'),'report');
    await click('#open-pilot');
    assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/分类推断/);
    await evaluate('document.querySelector("dialog[open]").close()');
    await click('#export');
    await waitFor(()=>fs.readdirSync(temp).filter(f=>f.endsWith('.txt')).length===2,'推断报告未下载');
    const inferred=fs.readdirSync(temp).filter(f=>f.endsWith('.txt')).map(f=>fs.readFileSync(path.join(temp,f),'utf8')).find(t=>t.includes('拼成一张'));
    assert.match(inferred,/分类推断/);
    assert.doesNotMatch(inferred,/电商零售|模拟访谈/);
    console.log('通过：四个样例、说明与整理指令、口语推断、来源标签及重新导出');
    async function typeIntoMemo(text, whole=true) {
      await evaluate(`(()=>{const field=document.querySelector("#memo");field.focus();
        field.setSelectionRange(${whole ? '0' : 'field.value.length'},field.value.length)})()`);
      await page('Input.insertText',{text});
    }
    async function importNote(name, text) {
      const file=path.join(temp,name);
      fs.writeFileSync(file,text);
      await page('DOM.setFileInputFiles',{nodeId,files:[file]});
      await waitFor(()=>evaluate(`document.querySelector("#memo").value === ${JSON.stringify(text.replace(/\r\n/g,'\n'))}`),'来源测试文件未导入');
    }
    async function downloadNote(folder) {
      const downloadPath=path.join(temp,folder);
      fs.mkdirSync(downloadPath);
      await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath});
      await click('#export');
      await waitFor(()=>fs.readdirSync(downloadPath).some(f=>f.endsWith('.txt')),'来源测试报告未下载');
      return fs.readFileSync(path.join(downloadPath,fs.readdirSync(downloadPath).find(f=>f.endsWith('.txt'))),'utf8');
    }
    const evidence = report => report.split(/\r?\n/).filter(line=>/^(来源|变化)\s/.test(line));
    await importNote('模拟访谈.txt',original.replace(/\n/g,'\r\n'));
    const importedSample=evidence(await downloadNote('imported-sample'));
    await click('#new');
    await typeIntoMemo(original);
    await click('#run');
    const pastedSample=evidence(await downloadNote('pasted-sample'));
    await typeIntoMemo('市场部每天写产品文案，重复记录很多。');
    await click('#run');
    const independentNote=evidence(await downloadNote('independent-note'));
    await importNote('甲公司.txt','仓库每天要手工核对送货单和采购订单。');
    await typeIntoMemo('采购订单可以导出。',false);
    await click('#run');
    const editedFile=evidence(await downloadNote('edited-file'));
    await typeIntoMemo('乙公司运营每周要汇总销售周报。');
    await click('#run');
    const replacedFile=evidence(await downloadNote('replaced-file'));
    assert.deepEqual({importedSample,pastedSample,independentNote,editedFile,replacedFile},{
      importedSample:['来源　自制模拟访谈 · 电商零售企业','变化　暂无对比结果。'],
      pastedSample:['来源　自制模拟访谈 · 电商零售企业','变化　暂无对比结果。'],
      independentNote:['来源　用户提供','变化　暂无对比结果。'],
      editedFile:['来源　用户提供 · 甲公司.txt（已修改）','变化　对比上次，首选仍为「采购与收货差异核对」。'],
      replacedFile:['来源　用户提供','变化　暂无对比结果。']
    });
    console.log('通过：导入和粘贴的样例来源一致，整段替换清除来源与基线，文件局部编辑保留来源与重算对比');
    assert.deepEqual(errors,[]);
    console.log('通过：新建与重选样例，说明，五种宽度与移动端详情，未请求外网，无脚本异常');
  } finally {
    await call('Browser.close').catch(()=>{});
    await closed; clearTimeout(timer);
    // 仅清理本轮 mkdtemp 创建的临时配置和测试下载。
    if(path.dirname(temp)===path.resolve(os.tmpdir()) && path.basename(temp).startsWith('qicha-test-')){
      try {fs.rmSync(temp,{recursive:true,maxRetries:3,retryDelay:200});} catch {console.warn('Chrome 临时文件仍在使用');}
    }
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
