import assert from 'node:assert/strict';

// Installed only in the disposable CDP target. It never asks the OS for a microphone or language pack.
function setupSpeechFixture() {
  const fixture = window.qaSpeech = { status:sessionStorage.getItem('qa.mockPack') || 'downloadable', probes:[], installs:[], starts:[], calls:[], current:null };
  class Recognition {
    static available(options) { fixture.probes.push(options); return Promise.resolve(fixture.status); }
    static install(options) {
      fixture.installs.push(options);
      fixture.status='available';
      sessionStorage.setItem('qa.mockPack','available');
      return Promise.resolve(true);
    }
    get processLocally() { return this.local; }
    set processLocally(value) { this.local=value; }
    start() {
      fixture.starts.push({lang:this.lang, local:this.processLocally});
      fixture.calls.push('recognition-start');
      fixture.current=this;
      fixture.late={result:this.onresult,end:this.onend};
    }
    stop() { fixture.calls.push('recognition-stop'); }
    abort() { fixture.calls.push('recognition-abort'); }
  }
  Object.defineProperty(window,'SpeechRecognition',{value:Recognition,configurable:true});
  Object.defineProperty(window,'webkitSpeechRecognition',{value:Recognition,configurable:true});
  fixture.resultEvent = text => ({resultIndex:0,results:[Object.assign([{transcript:text}],{isFinal:true})]});
  fixture.finish = text => {
    fixture.current.onresult?.(fixture.resultEvent(text));
    fixture.current.onend?.();
  };
  fixture.stale = text => {
    fixture.late.result?.(fixture.resultEvent(text));
    fixture.late.end?.();
  };
  navigator.mediaDevices.getUserMedia = () => {
    fixture.calls.push('answer-permission');
    return new Promise((resolve,reject) => { fixture.denyAnswer=()=>reject(new DOMException('Test device permission','NotAllowedError')); });
  };
}

export async function verifyNotebookSpeech({base,send,page,click,hit,openNotebook,typeNote,waitText,wait,checks,uploads,element,testId}) {
  const field = testId('notebook-text'),pad = testId('notebook-ink'),fold = testId('notebook-toggle');
  const voice = name => testId('notebook-voice-' + name);
  const start = voice('start'), cancel = voice('cancel'), candidate = voice('transcript');
  const present = selector => 'Boolean(' + element(selector) + ')';
  const seed = '先保留这句手写前的文字。', corrected = '我想再练一次短元音。';
  await send('Page.addScriptToEvaluateOnNewDocument', {source:'(' + setupSpeechFixture.toString() + ')()'});
  await send('Page.navigate',{url:new URL('#challenge/practice',base).href});
  await openNotebook();
  await typeNote(seed);
  const pos = await page('(()=>{const el=' + element(pad) + ';el.scrollIntoView({block:"center"});const b=el.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};})()');
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...pos});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:pos.x+18,y:pos.y+6});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:pos.x+18,y:pos.y+6});
  const ink = await page(element(pad+' polyline')+'.getAttribute("points")');
  assert.equal(await page('qaSpeech.installs.length+qaSpeech.starts.length'),0);
  await click(voice('toggle'));
  await wait(present(voice('install')),'Local language preparation action missing');
  assert.equal(await page('qaSpeech.installs.length+qaSpeech.starts.length'),0);
  await click(voice('install'));
  await wait(present(start),'Start did not appear after simulated pack preparation');
  assert.deepEqual(await page('qaSpeech.installs'),[{langs:['zh-CN'],processLocally:true}]);
  assert.equal(await page('qaSpeech.starts.length'),0);
  checks.push('模拟桌面 Chrome 可下载语言包，需单独点击准备；打开疑问本、查询能力和完成准备均不会开启识别');
  await click(start);
  await click(voice('stop'));
  await page('qaSpeech.finish("待校的候选文字")');
  await wait(element(candidate)+'?.value==="待校的候选文字"','Unconfirmed transcript missing');
  await waitText(seed);
  await click(cancel);
  await waitText(seed);
  assert.equal(await page(present(candidate)),false);
  await openVoice();
  await click(start);
  await page('qaSpeech.finish("这段候选有个错词。")');
  await click(candidate);
  await page(element(candidate)+'.select()');
  await send('Input.insertText',{text:corrected});
  await wait(element(candidate)+'.value==='+JSON.stringify(corrected),'Edited candidate was not updated');
  assert.ok(await page(element(testId('notebook-save'))+'.disabled'));
  await waitText(seed);
  await wait(element(testId('notebook-feedback'))+'?.innerText.includes("草稿已保存在本机")','Candidate was not persisted');
  await send('Page.reload',{ignoreCache:true});
  await wait(element(fold)+'?.getAttribute("aria-expanded")==="false"','Reload did not return to the exercise');
  await openNotebook();
  await wait(element(candidate)+'?.value==='+JSON.stringify(corrected),'Reload lost the unconfirmed candidate');
  await waitText(seed);
  await click(voice('insert'));
  await wait(element(field)+'.value.includes('+JSON.stringify(corrected)+')','Confirmed transcript did not enter note');
  const inserted = await page(element(field)+'.value');
  assert.ok(inserted.startsWith(seed));
  assert.equal(await page(element(pad+' polyline')+'.getAttribute("points")'),ink);
  assert.ok(!(await page(element(field)+'.value')).includes('错词'));
  checks.push('可停止、撤销或手工改正候选；只有确认时才加入疑问，原文和笔迹均保留');
  async function openVoice() {
    await openNotebook();
    if (!await page(present(start))) await click(voice('toggle'));
  }
  await openVoice();
  await click(start);
  await click(fold);
  const aborts = await page('qaSpeech.calls.filter(v=>v==="recognition-abort").length');
  assert.ok(aborts>=1);
  await page('qaSpeech.stale("折叠后的过期结果")');
  await openVoice();
  await waitText(inserted);
  assert.equal(await page(present(candidate)),false);
  await click(start);
  await click('.challenge-actions button');
  await page('qaSpeech.stale("上一题的过期结果")');
  await openVoice();
  await waitText('');
  assert.equal(await page(present(candidate)),false);
  checks.push('折叠及换题会取消识别；迟到的结果不会进入旧稿或新题');
  await click(start);
  await click(testId('start-recording'));
  await hit('Array.from(document.querySelectorAll("[role=dialog] button")).find(el=>el.textContent.includes("开始录音"))');
  await wait('qaSpeech.calls.includes("answer-permission")','Answer recording did not request its simulated device');
  const order = await page('qaSpeech.calls.slice(-3)');
  assert.ok(order.indexOf('recognition-abort')>=0 && order.indexOf('recognition-abort')<order.indexOf('answer-permission'), 'Expected preemption: '+order);
  await page('qaSpeech.stale("答题录音已优先")');
  assert.equal(await page(present(candidate)),false);
  if (await page(present(start))) assert.equal(await page(element(start)+'.disabled'),true);
  await page('qaSpeech.denyAnswer()');
  await waitText('');
  assert.ok(await page('qaSpeech.starts.every(v=>v.local===true && v.lang==="zh-CN")'));
  assert.ok(await page('qaSpeech.probes.every(v=>v.processLocally===true && v.langs[0]==="zh-CN")'));
  checks.push('答题录音申请麦克风前已停止口述；所有模拟识别明确用本机 zh-CN，整段无写网络请求');
  await click('a[href="#challenge"]');
  await wait(element('.challenge-status'),'Challenge did not exit');
  await click('a[href="#challenge/practice"]');
  await wait(element('.challenge-symbol')+'?.innerText==="/iː/"','Expected the first exercise again');
  await openVoice();
  await waitText(inserted);
  await click(start);
  await page('qaSpeech.current.onerror({error:"no-speech"});qaSpeech.current.onend?.()');
  await wait(element(testId('notebook-panel'))+'.innerText.includes("没有听清")','Local recognition failure did not reach learner');
  await waitText(inserted);
  assert.equal(await page(element(pad+' polyline')+'.getAttribute("points")'),ink);
  const callCount=await page('qaSpeech.starts.length');
  await click(cancel);
  await page('delete SpeechRecognition.prototype.processLocally');
  await click(voice('toggle'));
  await wait(element(testId('notebook-panel'))+'.innerText.includes("无法在本机听写")','Unsupported local capability did not disable voice');
  assert.equal(await page(present(start)),false);
  assert.equal(await page('qaSpeech.starts.length'),callCount);
  assert.deepEqual(uploads,[]);
  checks.push('模拟识别失败后原文字及笔迹仍在；仅具备旧语音接口时可继续打字，未回退到云识别');
}
