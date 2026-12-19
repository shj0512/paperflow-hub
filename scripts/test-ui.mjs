import { publishedPortfolio } from "./published-portfolio.mjs";
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
import { createRequire } from 'node:module';
import { selectProjects } from './project-order.mjs';
import { recommendNextAction } from './action-rules.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const real = publishedPortfolio(JSON.parse(await readFile(resolve(root,'data/papers.json'),'utf8')));
const fixture = structuredClone(real);
fixture.papers = Array.from({length:5}, (_,i)=> ({...structuredClone(real.papers[0]), id:`test-${i}`,title:`Alpha Project ${i}`, shortCode:`Project ${i}`, focusStage:'writing',statusCode:'manuscript_writing',statusStartedAt:'2026-08-01',statusTimeline:[],startedAt:'2025-01-01',updatedAt:`2026-10-0${i+1}`,priority:['low','medium','high','medium','high'][i],pinned:i===0,showInAttention:true,nextAction:i===1?'我的自定义行动':'',nextDue:['2026-10-01','','2026-10-20','2026-10-20',''][i],submissions:[{journal:'Test Journal',status:'under_review',statusStartedAt:'2026-08-01',statusEndedAt:'',submittedAt:'2026-07-20',customMetadata:'preserve me'}]}));
fixture.papers[2].focusStage='submission'; fixture.papers[2].statusCode='under_review';
fixture.papers[3].focusStage='submission'; fixture.papers[3].statusCode='revision_1';
fixture.papers[4].startedAt='2026-05-01';
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!path.startsWith(root)){res.writeHead(403).end();return;}
  try{res.setHeader('Content-Type',mime[extname(path)]||'text/plain');res.end(await readFile(path));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/`;
let browser;
let activePage;
const errors=[];
const output=process.env.TEST_ARTIFACTS_PATH || resolve(root,'test-artifacts');
await mkdir(output,{recursive:true});
try {
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--single-process','--no-zygote','--no-sandbox']}: {})});
  const context=await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Shanghai',permissions:['clipboard-read','clipboard-write']});
  await context.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
  const page=await context.newPage();
  activePage=page;
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-10-08T04:30:00Z')});
  await page.goto(url); await page.waitForSelector('.paper-card');
  const activePapers = real.papers.filter(p=>!p.archived && p.focusStage!=='publication' && p.statusCode!=='accepted');
  const leadResults = real.papers.filter(p=>p.archived || p.focusStage==='publication' || p.statusCode==='accepted');
  const collaborativeResults = real.otherProjects.filter(p=>p.status==='published');
  assert.equal(await page.locator('.paper-card').count(),activePapers.length);
  assert.equal(await page.locator('.publication-card').count(),leadResults.length+collaborativeResults.length,'Accepted and published works are displayed together');
  assert.equal(await page.locator('#paperList [data-paper-id="quantum-academic-entrepreneurship"]').count(),0,'Forthcoming papers leave active Projects');
  assert.equal(await page.locator('#stageFilter option[value="publication"]').count(),0);
  const accepted = page.locator('.publication-card').filter({has:page.locator('[data-archive-open="quantum-academic-entrepreneurship"]')});
  assert.match(await accepted.innerText(),/已录用（待发表）/);
  assert.equal(await accepted.locator('.publication-link').count(),0,'No unverified publisher link for forthcoming work');
  assert.equal(await page.locator('.other-project-card').count(),2,'Published collaborations leave the active Other Projects section');
  await page.locator('[data-archive-filter="collaboration"]').click();
  assert.equal(await page.locator('.publication-card').count(),2);
  await page.locator('[data-archive-filter="lead"]').click();
  assert.equal(await page.locator('.publication-card').count(),leadResults.length);
  await page.locator('.publication-card').filter({has:page.locator('[data-archive-open="opportunity-capability-nexus"]')}).locator('[data-archive-copy]').click();
  assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/DOI:/);
  await page.locator('[data-archive-filter="all"]').click();
  await page.locator('[data-archive-open="opportunity-capability-nexus"]').click();
  assert.equal(await page.locator('#paperDialog .publication-detail').count(),1);
  await page.keyboard.press('Escape');
  await page.locator('[data-paper-id="curvilinear-mediation"] .paper-title-button').click();
  assert.equal(await page.locator('.research-milestone').count(),5,'New methodology project shows its evidence-qualified timeline');
  assert.match(await page.locator('.research-milestones').innerText(),/日期待确认/);
  await page.keyboard.press('Escape');
  await page.locator('.paper-title-button').first().click();
  assert.equal(await page.locator('#paperDialog [name=focusStage]').count(),0,'Reading mode has no edit fields');
  assert.equal(await page.locator('#savePaperButton').isVisible(),false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>localStorage.getItem('paperflow-draft-v1')),null);
  // A read-only session can find a manuscript and enter edit mode directly.
  const writing = real.papers.filter(p=>p.focusStage==='writing');
  const submitted = real.papers.filter(p=>p.focusStage==='submission'&&['submitted','under_review','decision_pending'].includes(p.statusCode));
  assert.equal(await page.locator('[data-pipeline-bucket="rejected"]').count(),0);
  assert.equal(await page.locator('#metrics .metric').count(),4);
  assert.equal(Number(await page.locator('.metric-writing strong').innerText()), writing.length);
  assert.equal(Number(await page.locator('.metric-submitted strong').innerText()), submitted.length);
  await page.locator('.metric-writing').click();
  assert.equal(await page.locator('[data-pipeline-paper-id]').count(),writing.length);
  await page.locator('[data-close-pipeline-selection]').click();
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.pipelineBucket),'writing');
  await page.keyboard.press('Control+k');
  const sample = activePapers.find(p=>p.currentVenue && p.focusStage==='submission');
  await page.locator('#allPapersSearch').fill(sample.currentVenue);
  const hit = page.locator(`[data-all-paper-id="${sample.id}"]`);
  assert.equal(await hit.isVisible(),true);
  await hit.click();
  await page.locator('#editPaperButton').click();
  assert.equal(await page.locator('[name=currentVenue]').inputValue(),sample.currentVenue);
  assert.equal(await page.locator('[name=statusCode]').inputValue(),sample.statusCode);
  await page.keyboard.press('Escape');
  await page.locator('#allPapersDialog[open]').waitFor();
  assert.equal(await page.locator('#allPapersSearch').inputValue(),sample.currentVenue);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>localStorage.getItem('paperflow-draft-v1')),null);
  await page.route('**/data/papers.json',route=>route.fulfill({json:fixture}));
  await page.reload(); await page.waitForSelector('.paper-card');
  // Daily project to-dos remain local and independent from the published portfolio draft.
  const dailyStore=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('paperflow-daily-todos-v1')));
  await page.locator('#todoProjectSelect').selectOption('test-0');
  await page.locator('#todoTaskInput').fill('清理数据'); await page.locator('#todoTaskInput').press('Enter');
  await page.locator('#todoProjectSelect').selectOption('test-1');
  await page.locator('#todoTaskInput').fill('起草摘要'); await page.locator('#todoTaskInput').press('Enter');
  assert.equal((await dailyStore()).items.length,2);
  assert.equal(await page.locator('.todo-group').count(),2);
  await page.locator('[data-todo-filter="test-0"]').click();
  assert.equal(await page.locator('.todo-item').count(),1);
  await page.locator('[data-todo-filter="all"]').click();
  await page.locator('.todo-item').filter({hasText:'清理数据'}).locator('[data-todo-toggle]').click();
  assert.match(await page.locator('#todoProgressText').innerText(),/1 \/ 2/);
  await page.locator('.todo-item').filter({hasText:'起草摘要'}).locator('[data-todo-edit]').click();
  await page.locator('[data-todo-edit-form] input').fill('修改后的摘要');
  await page.locator('[data-todo-edit-form] input').press('Enter');
  assert.equal((await dailyStore()).items.some(item=>item.text==='修改后的摘要'),true);
  await page.locator('.todo-item').filter({hasText:'修改后的摘要'}).locator('[data-todo-move]').click();
  assert.equal((await dailyStore()).items.find(item=>item.text==='修改后的摘要').date,'2026-10-09');
  await page.locator('#todoDateInput').fill('2026-10-07');
  await page.locator('#todoTaskInput').fill('延续研究计划'); await page.locator('#todoTaskInput').press('Enter');
  await page.locator('#todoDateInput').fill('2026-10-08');
  await page.locator('#todoCarryButton').click();
  assert.equal((await dailyStore()).items.filter(item=>item.text==='延续研究计划'&&item.date==='2026-10-08').length,1);
  assert.equal(await page.locator('#todoCarryButton').isDisabled(),true,'Carry forward must not duplicate a task');
  await page.locator('#todoHideCompleted').check();
  assert.equal(await page.locator('.todo-item').count(),1);
  await page.locator('#todoHideCompleted').uncheck();
  assert.equal(await page.evaluate(()=>localStorage.getItem('paperflow-draft-v1')),null);
  await page.locator('#dailyTodoBoard').scrollIntoViewIfNeeded();
  await page.screenshot({path:resolve(output,'desktop-daily-todos.png')});
  await page.reload(); await page.waitForSelector('.paper-card');
  assert.equal((await dailyStore()).items.length,4);
  assert.equal(await page.locator('.todo-item').count(),2);
  const displayed=()=>page.locator('#paperList .paper-card').evaluateAll(nodes=>nodes.map(n=>n.dataset.paperId));
  const draft=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('paperflow-draft-v1')));
  const open=id=>page.locator(`[data-paper-id="${id}"] .paper-title-button`).click();
  const field=name=>page.locator(`#paperDialog [name="${name}"]`);
  const save=()=>page.locator('#savePaperButton').click();
  const close=()=>page.locator('#paperDialog [data-close-paper]').first().click();
  const focus=await page.locator('[data-focus-open]').getAttribute('data-focus-open');
  const attention=await page.locator('[data-attention-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.attentionId));
  for(const sort of ['custom','priority','deadline','updated','started']) {
    await page.locator('#sortSelect').selectOption(sort);
    assert.deepEqual(await displayed(),selectProjects(fixture.papers,{sort}).map(p=>p.id),`${sort} displayed order`);
    assert.equal(await page.locator('[data-focus-open]').getAttribute('data-focus-open'),focus);
    assert.deepEqual(await page.locator('[data-attention-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.attentionId)),attention);
  }
  await page.locator('#sortSelect').selectOption('priority');
  assert.deepEqual(await displayed(),['test-2','test-4','test-1','test-3','test-0']);
  await page.locator('#searchInput').fill('Project'); await page.locator('#stageFilter').selectOption('writing');
  assert.deepEqual(await displayed(),['test-4','test-1','test-0']);
  await page.locator('#searchInput').fill('nothing matches'); assert.equal(await page.locator('.paper-card').count(),0);
  await page.locator('#searchInput').fill(''); await page.locator('#stageFilter').selectOption('all');
  await page.locator('#toggleManageButton').click(); await page.locator('#sortSelect').selectOption('custom');
  // Native browser drag: before target; then verify local draft, sorting and reload.
  const targetCard = page.locator('[data-paper-id="test-3"]');
  await targetCard.scrollIntoViewIfNeeded();
  const targetBox = await targetCard.boundingBox();
  await page.locator('[data-paper-id="test-4"] .drag-handle').dragTo(targetCard,{targetPosition:{x:targetBox.width/2,y:targetBox.height/3}});
  assert.deepEqual(await displayed(),['test-0','test-1','test-2','test-4','test-3']);
  const custom=await displayed();
  await page.locator('#sortSelect').selectOption('updated'); await page.locator('#sortSelect').selectOption('custom');
  assert.deepEqual(await displayed(),custom);
  await page.reload(); await page.waitForSelector('.paper-card'); assert.deepEqual(await displayed(),custom);
  await page.locator('#toggleManageButton').click();
  await page.locator('#sortSelect').selectOption('priority');
  await page.locator('[data-priority-id="test-0"]').selectOption('high');
  assert.deepEqual(await displayed(),['test-0','test-2','test-4','test-1','test-3']);
  await open('test-0');
  assert.equal(await field('nextAction').inputValue(),recommendNextAction('writing','manuscript_writing'));
  await field('focusStage').selectOption('submission');
  assert.equal(await field('statusCode').inputValue(),'submitted');
  assert.equal(await field('nextAction').inputValue(),recommendNextAction('submission','submitted'));
  assert.equal(await field('nextDue').inputValue(),'2026-10-01','Recommendation must leave deadline unchanged');
  await field('priority').selectOption('high'); await field('progress').fill('60'); await save();
  let stored=(await draft()).papers.find(p=>p.id==='test-0');
  assert.equal(stored.statusTimeline.length,1); assert.equal(stored.statusTimeline[0].endedAt,'2026-10-08');
  assert.equal(stored.statusStartedAt,'2026-10-08'); assert.equal(stored.nextActionAuto,stored.nextAction);
  assert.equal(stored.submissions[0].customMetadata,'preserve me'); assert.equal(stored.submissions[0].submittedAt,'2026-07-20');
  await open('test-0'); await save();
  assert.equal((await draft()).papers.find(p=>p.id==='test-0').statusTimeline.length,1);
  await open('test-0'); await field('statusCode').selectOption('revision_1');
  assert.equal(await field('nextAction').inputValue(),recommendNextAction('submission','revision_1'));
  await field('nextAction').fill('手动填写的新行动'); await field('statusCode').selectOption('decision_pending');
  assert.equal(await field('nextAction').inputValue(),'手动填写的新行动');
  await page.locator('#keepActionButton').click(); await save();
  assert.equal((await draft()).papers.find(p=>p.id==='test-0').nextActionAuto,undefined);
  await open('test-1'); await field('focusStage').selectOption('submission');
  assert.equal(await field('nextAction').inputValue(),'我的自定义行动');
  await page.locator('#applyActionButton').click(); assert.equal(await field('nextAction').inputValue(),recommendNextAction('submission','submitted'));
  await field('statusEffectiveAt').fill('2026-07-01'); await save();
  assert.equal(await page.locator('#paperDialog').isVisible(),true);
  assert.equal((await draft()).papers.find(p=>p.id==='test-1').focusStage,'writing');
  await field('statusEffectiveAt').fill('2026-10-08'); await save();
  // Closing must never save edits; cleared fields must survive reload.
  await open('test-1'); await field('nextAction').fill('不要保存');
  page.once('dialog',d=>d.dismiss()); await page.keyboard.press('Escape');
  assert.equal(await field('nextAction').inputValue(),'不要保存');
  page.once('dialog',d=>d.accept()); await close();
  assert.notEqual((await draft()).papers.find(p=>p.id==='test-1').nextAction,'不要保存');
  await open('test-1'); await field('nextAction').fill(''); await field('nextDue').fill(''); await save();
  await page.reload(); await page.waitForSelector('.paper-card');
  assert.equal((await draft()).papers.find(p=>p.id==='test-1').nextAction,'');
  await page.locator('#toggleManageButton').click();
  // Every entry opens the same single dialog.
  await page.locator('#openAllPapersButton').click(); await page.locator('[data-all-paper-id="test-1"]').click();
  assert.equal(await page.locator('dialog[open]').count(),1); assert.equal(await field('focusStage').count(),1); await close();
  await page.locator('#allPapersDialog[open]').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.allPaperId),'test-1');
  await page.keyboard.press('Escape');
  await page.locator('[data-focus-open]').click(); assert.equal(await field('focusStage').count(),1); await close();
  await page.locator('[data-attention-id]').first().click(); assert.equal(await field('focusStage').count(),1); await close();
  await page.locator('#addPaperButton').click();
  await field('title').fill('New Project'); await field('shortCode').fill('NEW'); await field('focusStage').selectOption('publication');
  await save(); assert.equal((await draft()).papers.at(-1).statusTimeline.length,0);
  await page.locator('#searchInput').fill('New Project'); assert.equal(await page.locator('.paper-card').count(),0);
  const newId=(await draft()).papers.at(-1).id;
  await page.locator(`#publicationArchive [data-edit="${newId}"]`).click();
  await page.locator('#paperDialog summary').filter({hasText:'Advanced Settings'}).click();
  page.once('dialog',d=>d.accept()); await page.locator('#deletePaperButton').click();
  assert.equal((await draft()).papers.length,5); await page.locator('#searchInput').fill('');
  // Backup round-trip and publish preparation; no GitHub write or deployment.
  await page.locator('#openToolsButton').click();
  const downloadEvent=page.waitForEvent('download'); await page.locator('#exportButton').click();
  const download=await downloadEvent; const exported=JSON.parse(await readFile(await download.path(),'utf8'));
  await page.locator('#importInput').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))});
  assert.deepEqual((await draft()).papers,exported.papers);
  await page.locator('#headerPublishButton').click(); assert.equal(await page.locator('dialog[open]').count(),1);
  assert.equal(await page.locator('#githubEditLink').getAttribute('href'),'https://github.com/shj0512/paperflow-hub/edit/main/data/papers.json');
  await page.locator('#copyDataButton').click();
  assert.deepEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())).papers,exported.papers);
  await page.locator('#closePublishButton').click();
  await page.locator('#projects').scrollIntoViewIfNeeded(); await page.screenshot({path:resolve(output,'desktop-projects.png')});
  await open('test-0'); await page.screenshot({path:resolve(output,'desktop-panel.png')});
  await page.keyboard.press('Tab'); assert.equal(await page.evaluate(()=>!!document.activeElement.closest('#paperDialog')),true);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('dialog[open]').count(),0);
  // Tablet and phone layout; real browser measurements and interactions.
  for (const width of [768,390,320]) {
    await page.setViewportSize({width,height:844});
    if(width===390) { await page.locator('#dailyTodoBoard').scrollIntoViewIfNeeded(); await page.screenshot({path:resolve(output,'mobile-daily-todos.png')}); }
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => {
      const box=el.getBoundingClientRect();return box.width && (box.right>innerWidth+1 || box.left < -1) && getComputedStyle(el).visibility!=='hidden';
    }).map(el=>`${el.tagName}.${el.className}`).slice(0,20));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Page overflow at ${width}: ${overflow.join(', ')}`);
    await page.locator('#sortSelect').selectOption('custom');
    const before=await displayed(); await page.locator(`[data-move-id="${before[1]}"][data-move-direction="-1"]`).click();
    assert.equal((await displayed())[0],before[1]);
    await open('test-0');
    assert.ok(await page.locator('#paperDialog').evaluate(el=>el.scrollWidth<=el.clientWidth),`Panel overflow at ${width}`);
    await field('statusCode').selectOption('revision_2'); await field('nextDue').fill('2026-11-01');
    await field('priority').selectOption('medium'); await save();
    assert.equal((await draft()).papers.find(p=>p.id==='test-0').nextDue,'2026-11-01');
    await open('test-0');
    if(width===390) await page.screenshot({path:resolve(output,'mobile-panel.png')});
    await close();
  }
  await page.locator('#toggleManageButton').click(); await open('test-0');
  assert.equal(await field('focusStage').count(),0); assert.equal(await page.locator('#savePaperButton').isVisible(),false);
  await page.keyboard.press('Escape');
  await page.locator('#navToggle').click();
  assert.equal(await page.locator('#mainNav').isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#mainNav').isVisible(),false);
  await page.locator('[data-paper-id="test-0"] [data-edit]').click();
  await field('statusEffectiveAt').fill('2026-10-08');
  await page.locator('[data-quick-status="forthcoming"]').click();
  assert.equal(await field('focusStage').inputValue(),'publication');
  await page.keyboard.press('Control+Enter');
  await page.locator('#paperDialog').waitFor({state:'hidden'});
  const promoted = (await draft()).papers.find(p=>p.id==='test-0');
  assert.equal(promoted.submissions.at(-1).status,'accepted');
  assert.equal(promoted.statusCode,'forthcoming');
  assert.equal(await page.locator('[data-archive-open="test-0"]').isVisible(),true);
  await page.locator('[data-archive-open="test-0"]').click();
  assert.equal(await page.locator('#savePaperButton').isVisible(),false,'History opens read-only even in manage mode');
  await page.keyboard.press('Escape');
  await page.locator('#toggleManageButton').click();
  await page.locator('#publicationArchive [data-edit="test-0"]').click();
  assert.equal(await field('statusCode').inputValue(),'forthcoming');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#todoProjectSelect option[value="test-0"]').count(),0);
  // A decision closes the journal record and returns work to drafting.
  await open('test-2');
  await field('currentVenue').fill('Test Journal');
  await page.locator('[data-quick-status="rejected"]').click();
  await save();
  const resumed=(await draft()).papers.find(p=>p.id==='test-2');
  assert.equal(resumed.focusStage,'writing');
  assert.equal(resumed.statusCode,'manuscript_writing');
  assert.equal(resumed.currentVenue,'');
  assert.equal(resumed.statusTimeline.at(-1).status,'rejected');
  assert.equal(resumed.statusTimeline.at(-1).journal,'Test Journal');
  assert.equal(resumed.submissions.at(-1).statusEndedAt,'2026-10-08');
  await page.locator('#stageFilter').selectOption('writing');
  assert.ok((await displayed()).includes('test-2'));
  await open('test-2');
  assert.equal(await field('nextAction').inputValue(),resumed.nextAction);
  await save();
  assert.equal((await draft()).papers.find(p=>p.id==='test-2').statusTimeline.length,resumed.statusTimeline.length);
  await open('test-2');
  await page.locator('[data-quick-status="submitted"]').click();
  await field('currentVenue').fill('Another Journal');
  await save();
  const resubmitted=(await draft()).papers.find(p=>p.id==='test-2');
  assert.equal(resubmitted.submissions.at(-2).status,'rejected');
  assert.equal(resubmitted.submissions.at(-1).journal,'Another Journal');
  assert.ok(!(await displayed()).includes('test-2'));
  assert.deepEqual(errors,[],'No unhandled page errors');
  const realContext = await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'Asia/Shanghai'});
  await realContext.route(/fonts\.(googleapis|gstatic)\.com/,route=>route.abort());
  const realPage = await realContext.newPage();
  realPage.on('pageerror',e=>errors.push(e.message));
  await realPage.goto(url); await realPage.waitForSelector('.paper-card');
  await realPage.screenshot({path:resolve(output,'real-overview.png')});
  for (const width of [320,360,390,600,690,691,768,900,901,1024,1081,1231,1440]) {
    await realPage.setViewportSize({width,height:900});
    assert.ok(await realPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Real page overflow '+width);
    const layout = await realPage.evaluate(() => {
      const projects = document.querySelector('#projects');
      const rows = [...projects.querySelectorAll('.paper-card')];
      const top = projects.getBoundingClientRect().top;
      return {
        width: innerWidth, top: Math.round(top), height: projects.offsetHeight,
        rows: rows.map(row=>row.offsetHeight),
        fit: rows.filter(row=>row.getBoundingClientRect().bottom - top <= innerHeight - 70).length,
        clipped: rows.filter(row=>row.scrollWidth > row.clientWidth + 1).length
      };
    });
    console.log('Project layout ' + JSON.stringify(layout));
    assert.equal(layout.clipped, 0, 'Clipped project content at '+width);
    assert.ok(await realPage.locator('.paper-progress strong').evaluateAll(items=>items.every(item=>{
      const r=document.createRange(); r.selectNodeContents(item);
      return r.getClientRects().length === 1;
    })), 'Percentage wrapping at '+width);
    if (width === 390 || width === 1024) {
      await realPage.locator('#projects').scrollIntoViewIfNeeded();
      await realPage.screenshot({path:resolve(output,'projects-' + width + '.png')});
    }
    await realPage.locator('#openAllPapersButton').click();
    assert.ok(await realPage.locator('.all-papers-list').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Search overflow '+width);
    await realPage.keyboard.press('Escape');
  }
  await realPage.locator('#projects').scrollIntoViewIfNeeded();
  await realPage.screenshot({path:resolve(output,'real-desktop-projects.png')});
  await realPage.locator('#publications').scrollIntoViewIfNeeded();
  await realPage.screenshot({path:resolve(output,'real-desktop-publications.png')});
  await realPage.locator('#toggleManageButton').click();
  await realPage.locator('.paper-title-button').first().click();
  await realPage.screenshot({path:resolve(output,'real-desktop-panel.png')});
  await realPage.setViewportSize({width:390,height:844});
  await realPage.screenshot({path:resolve(output,'real-mobile-panel.png')});
  assert.ok(await realPage.locator('#paperDialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await realPage.keyboard.press('Escape');
  await realPage.setViewportSize({width:320,height:844});
  assert.ok(await realPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Real data at 320px must not overflow');
  await realPage.locator('#paperList').scrollIntoViewIfNeeded();
  await realPage.screenshot({path:resolve(output,'real-mobile-projects.png')});
  await realPage.locator('#publications').scrollIntoViewIfNeeded();
  await realPage.screenshot({path:resolve(output,'real-mobile-publications.png')});
  // Four projects, including one with multiple tasks, in this isolated browser context.
  for (const [index,text] of [[0,'检查文献'],[1,'整理数据'],[1,'复核表格'],[2,'修改摘要'],[3,'检查引用']]) {
    await realPage.locator('#todoProjectSelect').selectOption(activePapers[index].id);
    await realPage.locator('#todoTaskInput').fill(text);
    await realPage.locator('#todoTaskInput').press('Enter');
  }
  assert.equal(await realPage.locator('.todo-group').count(),4);
  assert.equal(await realPage.locator('.todo-group-head').filter({hasText:'论文项目'}).count(),0,'No project type under the name');
  assert.equal(await realPage.locator('.todo-item + .todo-item').count(),1);
  for (const width of [320,390,768,1024,1280,1440]) {
    await realPage.setViewportSize({width,height:900});
    const layout = await realPage.locator('#todoContent').evaluate(board => {
      const groups = [...board.querySelectorAll('.todo-group')];
      const rows = [...board.querySelectorAll('.todo-item')];
      return {
        lines: new Set(groups.map(group=>group.getBoundingClientRect().top)).size,
        fits: board.scrollWidth <= board.clientWidth,
        headerHeight: Math.max(...groups.map(group=>group.querySelector('.todo-group-head').offsetHeight)),
        maxHeight: Math.max(...rows.map(row=>row.offsetHeight)),
        clipped: rows.some(row=>row.scrollWidth > row.clientWidth)
      };
    });
    console.log('To-do layout',width,layout);
    assert.equal(layout.lines,1,'Keep project cards in a single row at '+width);
    assert.ok(layout.headerHeight<=36,'Single-line project headers at '+width);
    assert.ok(!layout.clipped && await realPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'To-do overflow at '+width);
    if (width >= 1024) {
      assert.ok(layout.fits,'Show all four projects without scrolling at '+width);
      assert.ok(layout.maxHeight<=40,'Compact short tasks at '+width);
    }
    if (width===390 || width===1280) await realPage.locator('#dailyTodoBoard').screenshot({path:resolve(output,'daily-board-'+width+'.png')});
  }
  assert.equal(await realPage.evaluate(()=>localStorage.getItem('paperflow-draft-v1')),null,'Visual QA must not modify real data');
  assert.deepEqual(errors,[]);
  await realContext.close();
  console.log('Browser regression passed: rendered sorting/filtering, drag/draft/reload, unified cross-stage editing, recommendations/manual protection, history/CRUD, import/export/publish preparation, keyboard, desktop/tablet/phone layouts and Reading Mode.');
} catch(error) { if(activePage) { await activePage.screenshot({path:resolve(output,'failure.png'),fullPage:true}).catch(()=>{}); console.log('PAGE ERRORS:',errors); } throw error; } finally { await browser?.close(); await new Promise(r=>server.close(r)); }
