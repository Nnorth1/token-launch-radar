'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const data = window.RADAR;
  if (!data || !Array.isArray(data.rows)) {
    $('rows').textContent = 'Snapshot data is missing. Run main.ts and open out/dashboard/index.html.';
    return;
  }
  const money = n => n == null ? 'Not reported' : '$' + new Intl.NumberFormat('en-US', { notation:'compact', maximumFractionDigits:2 }).format(n);
  const fullMoney = n => n == null ? 'Not reported' : '$' + Math.round(n).toLocaleString('en-US');
  const percent = n => n == null ? '—' : (n>0?'+':'') + n.toFixed(1) + '%';
  const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let tab = 'pre', key = 'rank', direction = 1, lastFocus = null;
  const watch = new Set(data.watchlist);
  $('date').textContent = data.as_of;
  $('coverage').textContent = data.rows.filter(r=>watch.has(r.slug)).length + '/' + data.watchlist_size;
  $('scope-description').textContent = `${data.universe_size} records screened. ${data.board_size} candidates, ${data.live_size} token records, ${data.excluded_size} product / version exclusions.`;
  $('candidate-count').textContent = data.board_size;
  $('early-count').textContent = `${data.early_size} discoveries beyond the watchlist`;
  $('total-tvl').textContent = money(data.rows.reduce((sum,r)=>sum+r.tvl_usd,0));
  const measured = data.rows.filter(r=>r.change_7d !== null);
  $('positive-count').textContent = data.rows.filter(r=>r.change_7d>0).length;
  $('momentum-caption').textContent = `Of ${measured.length} candidates with reported growth`;
  $('live-count').textContent = data.live_size;
  $('pre-badge').textContent = data.board_size;
  $('live-badge').textContent = data.live_size;
  $('source').textContent = `Source: ${data.source}. Additional candidates exclude bridge, staking and wrapped-product categories and versioned pools. Watchlist membership is authoritative.`;
  $('version').textContent = data.model_version;
  const m = data.model;
  $('model-description').textContent = `Implied value = round(TVL × category multiple × growth multiplier × maturity multiplier), minimum $1. Growth = 1 + ${m.growth_weight} × clamp(7-day change, ${m.growth_floor}%, ${m.growth_cap}%)/100. Maturity = ${m.maturity_floor} + ${m.maturity_range} × min(tracked days, ${m.maturity_days})/${m.maturity_days}. Missing growth uses 0%; missing age uses ${m.unknown_age_days} days. Other categories use ${m.base_multiple}× TVL. Capital budgets use one millionth of TVL, bounded to $${m.capital_min}–$${m.capital_max}, rounded to $10. Fee bands are planning assumptions, not snapshot observations.`;
  $('multiple-list').innerHTML = Object.entries(m.category_multiples).map(([c,v])=>`<span class="multiple-chip">${escape(c)} <b>${v.toFixed(2)}×</b></span>`).join('');
  function options() {
    const rows = tab==='pre'?data.rows:data.live;
    for (const [id,values] of [['category',rows.map(r=>r.category||'Unreported')],['chain',rows.flatMap(r=>r.chains)]]) {
      const current = $(id).value;
      $(id).innerHTML = `<option value="">All ${id==='chain'?'chains':'categories'}</option>` + [...new Set(values)].sort().map(v=>`<option value="${escape(v)}">${escape(v)}</option>`).join('');
      if ([...$(id).options].some(o=>o.value===current)) $(id).value=current;
    }
  }
  function planSummary(row) {
    const budget = row.farm_steps[1].match(/up to \$(\d+)/);
    const days = row.farm_steps[3].match(/for (\d+) days/);
    return `${budget?'$'+budget[1]:'Review'} capital<span>${days?days[1]:'30'}d observation · 6 steps ↗</span>`;
  }
  function sortValue(row) {
    if (key==='implied_value_usd' && tab==='live') return row.mcap_usd;
    if (key==='rank' && tab==='live') return data.live.indexOf(row)+1;
    if (key==='chains') return row.chains.join(', ');
    if (key==='farm_steps') return row.farm_steps[2];
    return row[key];
  }
  function render() {
    const query = $('search').value.trim().toLowerCase();
    const source = tab==='pre'?data.rows:data.live;
    const rows = source.filter(r=>(!query || `${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase().includes(query)) &&
      (!$('category').value || (r.category||'Unreported')===$('category').value) && (!$('chain').value || r.chains.includes($('chain').value)) &&
      (!$('watch-only').checked || watch.has(r.slug)));
    rows.sort((a,b)=>{
      const av=sortValue(a), bv=sortValue(b);
      if (av==null) return bv==null?0:1;
      if (bv==null) return -1;
      return direction*(typeof av==='number'?av-bv:String(av).localeCompare(String(bv))) || a.slug.localeCompare(b.slug);
    });
    $('result-count').textContent = `${rows.length} of ${source.length} protocols${$('watch-only').checked?' · watchlist':''}`;
    $('empty').hidden = rows.length>0;
    $('rows').innerHTML=rows.map(r=>`<tr data-slug="${escape(r.slug)}"><td class="rank">${tab==='pre'?String(r.rank).padStart(2,'0'):String(data.live.indexOf(r)+1).padStart(2,'0')}</td><td><button class="protocol-button" data-open="${escape(r.slug)}">${watch.has(r.slug)?'<span class="watch-star">◆</span>':''}${escape(r.name)}</button><span class="protocol-meta">${escape(r.slug)}</span></td><td><span class="category-badge">${escape(r.category||'Unreported')}</span></td><td class="chain-cell" title="${escape(r.chains.join(', '))}">${escape(r.chains[0]||'Unreported')}${r.chains.length>1?' +'+(r.chains.length-1):''}</td><td class="numeric" title="${fullMoney(r.tvl_usd)}">${money(r.tvl_usd)}</td><td class="numeric ${r.change_7d>0?'positive':r.change_7d<0?'negative':''}">${percent(r.change_7d)}</td><td class="numeric">${r.age_days==null?'Unknown':r.age_days.toLocaleString('en-US')+'d'}</td><td class="numeric value" title="${fullMoney(tab==='pre'?r.implied_value_usd:r.mcap_usd)}">${money(tab==='pre'?r.implied_value_usd:r.mcap_usd)}</td><td class="farm-cell">${planSummary(r)}</td></tr>`).join('');
    document.querySelectorAll('th[data-key]').forEach(th=>th.setAttribute('aria-sort',th.dataset.key===key?(direction===1?'ascending':'descending'):'none'));
  }
  function switchTab(next) {
    tab=next; key='rank'; direction=1;
    $('pre-tab').setAttribute('aria-selected',String(tab==='pre'));
    $('live-tab').setAttribute('aria-selected',String(tab==='live'));
    $('watch-only').checked=false; $('watch-only').disabled=tab==='live';
    $('value-heading').textContent=tab==='pre'?'Implied value':'Market cap';
    $('status-note').textContent=tab==='pre'?'No token recorded is not proof that a token does not exist. Age means time tracked by the source.':'Token markers are recorded in the snapshot; current trading activity is not verified. Reported market cap replaces implied value. Age is total tracking history.';
    $('sort-label').textContent=tab==='pre'?'Rank order · highest implied value first':'Source order · reported market cap';
    options(); render();
  }
  function reset() { $('search').value=''; $('category').value=''; $('chain').value=''; $('watch-only').checked=false; render(); }
  function detail(slug) {
    const r=[...data.rows,...data.live].find(r=>r.slug===slug);
    if (!r) return;
    lastFocus=document.activeElement;
    const pre=r.token_status==='pre-token';
    const model=pre?r.model:null;
    const flags=[];
    if(r.age_days==null) flags.push('Missing listing date: no maturity premium.');
    if(r.change_7d==null) flags.push('Missing growth: neutral 1.00× multiplier.');
    if(pre && r.change_7d!==null && r.change_7d!==model.growth_pct) flags.push(`Raw ${percent(r.change_7d)} growth clipped to ${percent(model.growth_pct)}.`);
    $('detail-content').innerHTML=`<div class="detail-header"><div><p class="eyebrow">${pre?'PRE-TOKEN / RANK '+r.rank:'TOKEN RECORDED'} ${watch.has(slug)?' / WATCHLIST':''}</p><h2 id="detail-title">${escape(r.name)}</h2><p>${escape(r.category||'Unreported')} · ${escape(r.chains.join(' / ')||'Chain unreported')}</p></div><div class="detail-value"><small>${pre?'MODEL-IMPLIED VALUE':'REPORTED MARKET CAP'}</small><strong>${money(pre?r.implied_value_usd:r.mcap_usd)}</strong><small>${fullMoney(pre?r.implied_value_usd:r.mcap_usd)}</small></div></div><div class="detail-stats"><div><small>SNAPSHOT TVL</small><b>${fullMoney(r.tvl_usd)}</b></div><div><small>7-DAY CHANGE</small><b>${percent(r.change_7d)}</b></div><div><small>TRACKED HISTORY</small><b>${r.age_days==null?'Unknown':r.age_days+' days'}</b></div><div><small>FIRST LISTED</small><b>${escape(r.listed_at||'Not reported')}</b></div></div>${pre?`<div class="model-breakdown">${fullMoney(r.tvl_usd)} × ${model.base_multiple.toFixed(2)} category × ${model.growth_multiplier.toFixed(4)} growth × ${model.maturity_multiplier.toFixed(4)} maturity<br>= ${fullMoney(r.implied_value_usd)} <small>rounded to whole dollars</small></div><p class="detail-caption">Growth is bounded to ${m.growth_floor}%…+${m.growth_cap}%. History premium caps at ${m.maturity_days} days. Exact multipliers drive the result; displayed multipliers are rounded. This is not a token price or a launch forecast.</p>`:'<p class="detail-caption">Excluded from the pre-token ranking. The snapshot records a token marker; a missing market cap remains unreported. No implied token value is substituted.</p>'}${flags.length?`<p class="detail-flags">${escape(flags.join(' '))}</p>`:''}<div class="plan-heading"><h3>A measured path to participation</h3><span>6 steps · estimated budgets · no rewards assumed</span></div><ol class="plan">${r.farm_steps.map(step=>`<li>${escape(step)}</li>`).join('')}</ol><p class="detail-caption">Plans are category-derived checklists. Confirm live asset support, eligibility, transaction quotes and exit terms in the protocol's documentation. Capital can be lost. Snapshot ${escape(data.as_of)}.</p>`;
    if(!$('detail').open) $('detail').showModal();
    $('detail').scrollTop=0;
  }
  $('rows').addEventListener('click',event=>{const button=event.target.closest('[data-open]');if(button) detail(button.dataset.open);});
  $('close-detail').onclick=()=> $('detail').close();
  $('detail').addEventListener('close',()=>{if(lastFocus && lastFocus.isConnected) lastFocus.focus();});
  $('detail').addEventListener('click',event=>{if(event.target===$('detail')){const box=$('detail').getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)$('detail').close();}});
  $('pre-tab').onclick=()=>switchTab('pre'); $('live-tab').onclick=()=>switchTab('live');
  for(const id of ['search','category','chain','watch-only']) $(id).addEventListener(id==='search'?'input':'change',render);
  $('reset').onclick=reset; $('empty-reset').onclick=reset;
  document.querySelectorAll('th[data-key] button').forEach(button=>button.onclick=()=>{const next=button.parentElement.dataset.key;direction=key===next?-direction:['rank','name','category','chains','farm_steps'].includes(next)?1:-1;key=next;$('sort-label').textContent=`Sorted by ${button.textContent} · ${direction===1?'ascending':'descending'}`;render();});
  $('model-toggle').onclick=()=>{const open=$('model-panel').hidden;$('model-panel').hidden=!open;$('model-toggle').setAttribute('aria-expanded',String(open));if(open)$('model-panel').scrollIntoView({block:'start'});};
  options();
  const params=new URLSearchParams(location.search);
  if(params.get('tab')==='live')switchTab('live');
  if(params.has('category')) $('category').value=params.get('category');
  if(params.has('chain')) $('chain').value=params.get('chain');
  if(params.has('q')) $('search').value=params.get('q');
  if(params.get('watchlist')==='1' && tab==='pre') $('watch-only').checked=true;
  render();
  if(params.get('view')==='detail') detail(params.get('slug')||data.rows[0].slug);
})();
