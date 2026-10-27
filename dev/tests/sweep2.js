const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const NAV = { '': ['Dashboard','Calendar','Supplies and Equipment','Document Center','Settings','Help'],
  PEOPLE: ['Contacts','Volunteers','Committees','Tasks'], FUNDRAISING: ['Membership','Giving','Events','Grants'],
  STORE: ['Register','Shop Catalog'], MUSEUM: ['Visitor Log','Research Requests'], REPORTS: ['Membership & contacts','Financial','Sales & register','Volunteer hours','Tasks','Grants','Annual Report','Board Packet'],
  CORRESPONDENCE: ['Letters','Envelopes','Postcards','Labels'] };
const SETTINGS_TABS = ['Organization','Theme','Import & Export','Membership Levels','Point of Sale','Letter Templates','Letterheads','Notifications','Recently deleted','Backup & Restore','About','Custom Fields','Help'];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 1400, height: 950 } }); p.setDefaultTimeout(3000);
  const errs=[]; p.on('pageerror', e=>errs.push(e.message.slice(0,160)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html') + ''); await p.waitForTimeout(1500);
  const side = p.locator('nav, aside').first();
  let visited=0, problems=[];
  const scan = async (label) => { const t = await p.locator('body').innerText(); const mm = t.match(/.{0,40}\\u[0-9a-f]{4}.{0,20}/g); if (mm) problems.push(label+' :: '+JSON.stringify(mm)); visited++; };
  const clickNav = async (group, item) => {
    const it = p.locator('button, a, div[role=button]').filter({ hasText: new RegExp('^\\W*' + item.replace(/[&]/g,'\\$&') + '\\s*\\d*$') });
    if (group && !(await it.first().isVisible().catch(()=>false))) { await p.locator('button, div').filter({hasText: new RegExp('^\\W*'+group+'[\\W\\d]*$','i')}).last().click(); await p.waitForTimeout(250); }
    await it.first().click({timeout:5000}); await p.waitForTimeout(500);
  };
  for (const [g, items] of Object.entries(NAV)) for (const it of items) {
    try { await clickNav(g, it); await scan(it); console.log('ok', it); } catch(e) { problems.push('NAV FAIL '+g+'/'+it+': '+e.message.slice(0,60)); }
  }
  try { await clickNav('', 'Settings'); for (const t of SETTINGS_TABS) { await p.locator('button').filter({hasText: new RegExp('^\\s*'+t.replace(/[&]/g,'\\$&')+'\\s*$')}).first().click({timeout:4000}); await p.waitForTimeout(350); await scan('Settings/'+t); } } catch(e) { problems.push('SETTINGS FAIL '+e.message.slice(0,80)); }
  // open a contact detail + edit + giving entry modal
  try { await clickNav('PEOPLE','Contacts'); await p.locator('tr.hrow').first().click(); await p.waitForTimeout(400); await scan('contact detail');
        await p.locator('button').filter({hasText:/^\s*(✏️\s*)?Edit\s*$/}).first().click(); await p.waitForTimeout(400); await scan('contact edit');
        for (const tab of ['Spouses & Family','Organizations','Volunteer']) { const tb = p.locator('button').filter({hasText:new RegExp('^'+tab.replace(/[&]/g,'\\$&')+'$')}); if (await tb.count()) { await tb.first().click(); await p.waitForTimeout(250); await scan('edit/'+tab); } }
        await p.getByText('Cancel',{exact:true}).first().click(); await p.waitForTimeout(300);
  } catch(e) { problems.push('CONTACT FAIL '+e.message.slice(0,80)); }
  console.log('screens scanned:', visited); console.log('problems:', problems.length); problems.forEach(x=>console.log(' -', x.slice(0,300))); console.log('runtime errors:', errs);
  await b.close();
})();
