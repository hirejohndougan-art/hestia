const { chromium } = require('./pw');
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addInitScript(() => {
    const KEY='hx';
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ app:'Hestia', version:1, data:{
      contacts:[
        {id:'c1',first:'Ann',last:'Alpha',type:'Individual',email:'ann@x.org',tags:['Member'],family:[],level:'Family',status:'due',renews:'2026-09-01',addr1:'1 Main St',city:'Dickinson',state:'TX',zip:'77539'},
        {id:'c2',first:'Bob',last:'Beta',type:'Individual',email:'bob@x.org',tags:[],family:[]}],
      levels:[{name:'Individual',dues:35,term:'1 year'},{name:'Family',dues:60,term:'1 year'},{name:'Life',dues:1000,term:'lifetime'}],
      contactTags:['Member','Donor','Volunteer'],
      orgInfo:{name:'Dickinson Historical Society',addr1:'218 FM 517 W',city:'Dickinson',state:'TX',zip:'77539',ein:'12-3456789'} } }));
    window.hestia = { isDesktop:true, load: async()=>JSON.parse(localStorage.getItem(KEY)), save: async(d)=>{ localStorage.setItem(KEY, typeof d==='string'?d:JSON.stringify(d)); return {ok:true}; }, saveSync: async(d)=>{ localStorage.setItem(KEY, typeof d==='string'?d:JSON.stringify(d)); return {ok:true}; }, getBuildInfo: async()=>({}), getIconDataURL: async()=>null, listBackups: async()=>[], autoBackupNow: async()=>({}), notifGetSettings: async()=>({}), notifSaveSettings: async()=>({}), notifSetSnapshot: async()=>({}), notifList: async()=>[], onNotifUpdate: ()=>()=>{}, onNotifJump: ()=>()=>{}, getDocumentsRoot: async()=>'' };
    window.api = { openInClient: async()=>({}), vaultList: async()=>[], vaultHasMasterPassword: async()=>false };
  });
  const p = await ctx.newPage(); const errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,150)));
  const stored = () => p.evaluate(()=>JSON.parse(localStorage.getItem('hx')).data);
  const navTo = async (group, item) => { if (!(await p.locator(`nav >> text=${item}`).first().isVisible().catch(()=>false)) && !(await p.getByText(item,{exact:true}).first().isVisible().catch(()=>false))) { await p.getByText(group).first().click(); await p.waitForTimeout(250); } await p.getByText(item,{exact:true}).first().click(); await p.waitForTimeout(600); };
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1500);

  // ---- 1. volunteer checkbox ----
  await navTo('PEOPLE','Contacts');
  await p.locator('tr.hrow:has-text("Bob Beta")').first().click(); await p.waitForTimeout(500);
  await p.locator('button').filter({hasText:/^\s*(✏️\s*)?Edit\s*$/}).first().click(); await p.waitForTimeout(500);
  const vbox = p.locator('label:has-text("Volunteer") input[type=checkbox]').first();
  ok(await vbox.count() === 1, 'volunteer checkbox present on edit form');
  await vbox.check(); await p.waitForTimeout(200);
  { const bt = await p.locator('body').innerText(); const mm = bt.match(/.{0,50}\\u[0-9a-f]{4}.{0,30}/g); ok(!mm, 'no raw escapes on f1_checkbox' + (mm ? ' :: ' + JSON.stringify(mm) : '')); } await p.screenshot({path:'f1_checkbox.png', fullPage:false});
  await p.getByText('Save contact').click(); await p.waitForTimeout(2500);
  let d = await stored();
  ok((d.contacts.find(c=>c.id==='c2').tags||[]).includes('Volunteer'), 'checkbox saved Volunteer tag');
  await navTo('PEOPLE','Volunteers');
  ok(await p.locator('tr.hrow:has-text("Bob Beta")').count()===1, 'Bob on Volunteers roster');
  await p.getByText('Schedule',{exact:true}).click(); await p.waitForTimeout(300);
  ok(await p.getByText('+ Add volunteer').isVisible(), 'Add volunteer button visible on Schedule tab');

  // ---- 2. dues ----
  await navTo('PEOPLE','Contacts');
  await p.locator('tr.hrow:has-text("Ann Alpha")').first().click(); await p.waitForTimeout(500);
  await p.locator('button').filter({hasText:/^\s*(✏️\s*)?Edit\s*$/}).first().click(); await p.waitForTimeout(500);
  const lvlOpts = await p.locator('select').filter({has: p.locator('option[value="Family"]')}).first().locator('option').allInnerTexts();
  ok(lvlOpts.some(t=>t.includes('Family') && t.includes('$60.00')), 'level dropdown shows price: '+JSON.stringify(lvlOpts));
  const ovr = p.locator('input[placeholder^="Level price"]');
  ok(await ovr.count()===1, 'custom dues field shown');
  await ovr.fill('45'); await p.waitForTimeout(200);
  { const bt = await p.locator('body').innerText(); const mm = bt.match(/.{0,50}\\u[0-9a-f]{4}.{0,30}/g); ok(!mm, 'no raw escapes on f2_dues_edit' + (mm ? ' :: ' + JSON.stringify(mm) : '')); } await p.screenshot({path:'f2_dues_edit.png'});
  await p.getByText('Save contact').click(); await p.waitForTimeout(2500);
  d = await stored();
  ok(String(d.contacts.find(c=>c.id==='c1').duesOverride)==='45', 'duesOverride saved');
  ok(await p.getByText('(custom rate)').first().isVisible().catch(()=>false), 'contact page shows custom rate');
  { const bt = await p.locator('body').innerText(); const mm = bt.match(/.{0,50}\\u[0-9a-f]{4}.{0,30}/g); ok(!mm, 'no raw escapes on f3_contact_page' + (mm ? ' :: ' + JSON.stringify(mm) : '')); } await p.screenshot({path:'f3_contact_page.png'});
  // renew modal
  const renewBtn = p.getByText('Mark dues paid', {exact:true});
  if (await renewBtn.count()) {
    await renewBtn.first().click(); await p.waitForTimeout(400);
    const amtVal = await p.locator('input[placeholder="0.00"]').first().inputValue();
    ok(amtVal==='45', 'renew prefilled with custom rate (got '+amtVal+')');
    await p.locator('input[placeholder="0.00"]').first().fill('50'); await p.waitForTimeout(200);
    ok(await p.getByText('this payment only').first().isVisible(), 'one-time override note in renew');
    { const bt = await p.locator('body').innerText(); const mm = bt.match(/.{0,50}\\u[0-9a-f]{4}.{0,30}/g); ok(!mm, 'no raw escapes on f4_renew' + (mm ? ' :: ' + JSON.stringify(mm) : '')); } await p.screenshot({path:'f4_renew.png'});
    await p.getByText('Confirm renewal').click(); await p.waitForTimeout(2500); await p.locator('button').filter({ hasText: /^Done$/ }).first().click().catch(() => {}); await p.waitForTimeout(300); // 0.9.115: the dialog stays open to offer the thank-you
    d = await stored();
    ok((d.payments||[]).some(x=>x.contact==='c1' && x.amt===50), 'renewal payment recorded at $50');
  } else ok(false,'renew button not found');

  // ---- 3. in-kind ----
  if (!(await p.locator('button:has-text("🎁")').filter({hasText:'Giving'}).first().isVisible().catch(()=>false))) { await p.getByText('FUNDRAISING').first().click(); await p.waitForTimeout(300); }
  await p.locator('button:has-text("🎁")').filter({hasText:'Giving'}).first().click(); await p.waitForTimeout(600);
  await p.screenshot({path:'f4b_giving.png'});
  await p.getByText('+ Record donation').first().click(); await p.waitForTimeout(400);
  await p.getByText('Donated items (in-kind)').click(); await p.waitForTimeout(200);
  await p.locator('input[placeholder="Type a name or email…"]').last().fill('Ann'); await p.waitForTimeout(300);
  await p.locator('button:has-text("Ann Alpha")').last().click(); await p.waitForTimeout(300);
  await p.locator('textarea').last().fill('Two glass display cases'); 
  await p.locator('select').filter({has:p.locator('option[value="Good"]')}).selectOption('Good');
  await p.locator('input[type=number]').last().fill('400');
  { const bt = await p.locator('body').innerText(); const mm = bt.match(/.{0,50}\\u[0-9a-f]{4}.{0,30}/g); ok(!mm, 'no raw escapes on f5_inkind_form' + (mm ? ' :: ' + JSON.stringify(mm) : '')); } await p.screenshot({path:'f5_inkind_form.png'});
  await p.getByText('Record in-kind gift').click(); await p.waitForTimeout(2500);
  d = await stored();
  const g = (d.donations||[]).find(x=>x.inkind);
  ok(g && g.desc==='Two glass display cases' && g.amount===400 && g.method==='In-kind' && g.condition==='Good' && g.contactId==='c1', 'in-kind donation saved '+JSON.stringify(g));
  { const bt = await p.locator('body').innerText(); const mm = bt.match(/.{0,50}\\u[0-9a-f]{4}.{0,30}/g); ok(!mm, 'no raw escapes on f6_giving_list' + (mm ? ' :: ' + JSON.stringify(mm) : '')); } await p.screenshot({path:'f6_giving_list.png'});
  await p.getByText('Print receipt',{exact:true}).first().click(); await p.waitForTimeout(800);
  let txt = await p.locator('body').innerText();
  for (const fr of p.frames()) { try { txt += await fr.locator('body').innerText(); } catch(e){} }
  ok(txt.includes('Receipt for Non-Cash Contribution') && txt.includes('estimated by the donor') && txt.includes('12-3456789') && txt.includes('No goods or services'), 'receipt content');
  await p.screenshot({path:'f7_receipt.png', fullPage:true});
  console.log('page errors:', errs);
  await b.close();
})();
