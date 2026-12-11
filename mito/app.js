/* 线粒体养成 — 健康习惯养成与跟练工作台
 * 海盐奶芙色卡：#90ACF4 #FFF2BA #F9B2AC #FAC596
 * 纯前端，localStorage 持久化，版本号递增用于缓存破坏。 */
const DB_KEY = 'mito_db_v1';
const VERSION = '20261211a';

const METRICS = {
  morning:{label:'体重（早）',unit:'斤',color:'blue',colorVar:'#90ACF4',dark:'#6B8BD9'},
  evening:{label:'体重（晚）',unit:'斤',color:'navy',colorVar:'#6B8BD9',dark:'#4A6BB5'},
  waist:{label:'腰围',unit:'mm',color:'peach',colorVar:'#FAC596',dark:'#E4A774'},
  belly:{label:'肚围',unit:'mm',color:'pink',colorVar:'#F9B2AC',dark:'#E08F88'}
};

const PALETTE = [
  'linear-gradient(135deg,#90ACF4,#6B8BD9)',
  'linear-gradient(135deg,#F9B2AC,#E08F88)',
  'linear-gradient(135deg,#FAC596,#E4A774)',
  'linear-gradient(135deg,#FFF2BA,#F7E6A0)',
  'linear-gradient(135deg,#A8C6FA,#90ACF4)',
  'linear-gradient(135deg,#FBCFB6,#F9B2AC)'
];

function cn(n){
  const c=['零','一','二','三','四','五','六','七','八','九','十'];
  if(n<=10)return n===10?'十':c[n];
  if(n<20)return '十'+(n===10?'':c[n-10]);
  if(n<100){const t=Math.floor(n/10),o=n%10;return c[t]+'十'+(o?c[o]:'');}
  return ''+n;
}
function todayStr(){
  const d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function $(id){return document.getElementById(id);}
function parseDate(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d);}
function dayDiff(a,b){return Math.round((parseDate(b)-parseDate(a))/(1000*60*60*24));}

/* ---------- 数据层 ---------- */
function defaultDB(){
  return {
    metrics:{
      morning:{label:'体重（早）',unit:'斤',records:[]},
      evening:{label:'体重（晚）',unit:'斤',records:[]},
      waist:{label:'腰围',unit:'mm',records:[]},
      belly:{label:'肚围',unit:'mm',records:[]}
    },
    bubbles:[
      {id:'shugui',title:'叔贵内脏脂肪消除',hasPractice:false,checkins:{},notes:{}},
      {id:'vacuum',title:'真空腹',hasPractice:true,
        practice:{cd1:10,cd2:15,groups:3},checkins:{},notes:{}}
    ]
  };
}
function loadDB(){
  try{
    let r = JSON.parse(localStorage.getItem(DB_KEY));
    if(!r)return defaultDB();
    // 迁移：旧版单一体重 → 四种指标（归入体重早）
    if(r.weight && Array.isArray(r.weight.records) && !r.metrics){
      r.metrics = {
        morning:{label:'体重（早）',unit:'斤',records:r.weight.records.map(x=>({...x}))},
        evening:{label:'体重（晚）',unit:'斤',records:[]},
        waist:{label:'腰围',unit:'mm',records:[]},
        belly:{label:'肚围',unit:'mm',records:[]}
      };
      delete r.weight;
      localStorage.setItem(DB_KEY, JSON.stringify(r));
    }
    if(r.bubbles){
      // 迁移：真空腹早期版本固化为固定 steps，导致「组数」失效、设置面板被隐藏。
      // 若仍是默认标准序列（无用户自定义图片/偏离），恢复为动态组数生成。
      r.bubbles.forEach(b=>{
        if(b.id==='vacuum' && b.practice && Array.isArray(b.practice.steps)){
          const isDefault = b.practice.steps.length && b.practice.steps.every(s=>!s.img) &&
            b.practice.steps.some(s=>/第一组|深吸一口气|保持吸气|休息/.test(s.text||''));
          if(isDefault) delete b.practice.steps;
        }
      });
      localStorage.setItem(DB_KEY, JSON.stringify(r));
    }
    if(r && r.bubbles && r.metrics)return r;
  }catch(e){}
  return defaultDB();
}
function saveDB(){localStorage.setItem(DB_KEY,JSON.stringify(db));}

let db = loadDB();
let currentMetric = 'morning';

function bubbleColor(i){return PALETTE[i%PALETTE.length];}

/* ---------- toast ---------- */
let toastTimer=null;
function toast(msg){
  const t=$('toast');t.textContent=msg;t.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),1600);
}

/* ---------- 身体数据模块 ---------- */
function upsertMetric(key,date,value){
  const m=db.metrics[key];
  m.records = m.records.filter(r=>r.date!==date);
  m.records.push({date,value:Number(value)});
  m.records.sort((a,b)=>a.date<b.date?-1:1);
  saveDB();
}
function deleteMetric(key,date){
  db.metrics[key].records = db.metrics[key].records.filter(r=>r.date!==date);
  saveDB();
}

function renderMetricTabs(){
  const box=$('metric-tabs');
  box.innerHTML=Object.keys(METRICS).map(k=>{
    const m=METRICS[k],active=k===currentMetric?'active '+m.color:'';
    return `<div class="metric-tab ${active}" data-k="${k}">${m.label}</div>`;
  }).join('');
  box.querySelectorAll('.metric-tab').forEach(el=>el.onclick=()=>{
    currentMetric=el.dataset.k;renderMetricModule();
  });
}

function renderMetricModule(){
  renderMetricTabs();
  const m=METRICS[currentMetric];
  $('m-unit').textContent=m.unit;
  $('m-add').textContent=editingKey?'保存修改':'添加';
  if(!editingKey){$('m-date').value=todayStr();$('m-value').value='';}
  renderMetricStats();
  renderGlobalChart();
  renderMetricList();
}

function renderMetricStats(){
  const recs=db.metrics[currentMetric].records;
  const box=$('metric-stats');
  const m=METRICS[currentMetric];
  if(recs.length===0){
    box.innerHTML='<div class="stat"><div class="k">最新</div><div class="v">—</div></div>'+
      '<div class="stat"><div class="k">记录次数</div><div class="v">0</div></div>'+
      '<div class="stat"><div class="k">较首次</div><div class="v">—</div></div>';
    return;
  }
  const first=recs[0].value, last=recs[recs.length-1].value, d=last-first;
  const cls=d>0?'up':(d<0?'down':''), sign=d>0?'+':(d<0?'':'');
  box.innerHTML=
    `<div class="stat"><div class="k">最新</div><div class="v">${last.toFixed(1)}<span class="unit">${m.unit}</span></div></div>`+
    `<div class="stat"><div class="k">记录次数</div><div class="v">${recs.length}</div></div>`+
    `<div class="stat"><div class="k">较首次</div><div class="v ${cls}">${sign}${d.toFixed(1)}<span class="unit">${m.unit}</span></div></div>`;
}

function renderGlobalChart(){
  const allRecs=Object.keys(METRICS).flatMap(k=>db.metrics[k].records.map(r=>({...r,key:k})));
  const box=$('global-chart');
  const titleEl=$('global-chart-title');
  if(allRecs.length<2){
    if(titleEl)titleEl.textContent='📈 变化曲线';
    box.innerHTML='<div class="empty">至少 2 条记录才能生成变化曲线</div>';
    return;
  }
  const minDate=allRecs.reduce((a,b)=>a.date<b.date?a:b).date;
  const maxDate=allRecs.reduce((a,b)=>a.date>b.date?a:b).date;
  const totalDays=Math.max(1,dayDiff(minDate,maxDate));
  if(titleEl)titleEl.textContent='📈 变化曲线 近'+(totalDays+1)+'天';

  const vals=allRecs.map(r=>r.value);
  let minV=Math.min(...vals),maxV=Math.max(...vals);
  const padV=(maxV-minV)*0.15||1; minV-=padV; maxV+=padV;
  const range=(maxV-minV)||1;

  const w=320,h=220,legendH=46,topPad=50,bottomPad=26,leftPad=34,rightPad=14;
  const chartH=h-topPad-bottomPad;
  function xOf(date){return leftPad+(w-leftPad-rightPad)*(dayDiff(minDate,date)/totalDays);}
  function yOf(v){return topPad+chartH-(chartH*((v-minV)/range));}

  let svg=`<svg viewBox="0 0 ${w} ${h}" class="chart-svg global-chart-svg">`;
  // 水平网格线 + y 轴标签
  [minV,(minV+maxV)/2,maxV].forEach(v=>{
    const y=yOf(v);
    svg+=`<line x1="${leftPad}" y1="${y}" x2="${w-rightPad}" y2="${y}" class="grid"/>`;
    svg+=`<text x="2" y="${y+3}" class="axis">${Number(v.toFixed(1))}</text>`;
  });
  // 图例
  const legendItems=[
    {k:'morning',x:leftPad,y:18},{k:'waist',x:leftPad+148,y:18},
    {k:'evening',x:leftPad,y:38},{k:'belly',x:leftPad+148,y:38}
  ];
  legendItems.forEach(item=>{
    const m=METRICS[item.k];
    const isDashed=item.k==='evening'||item.k==='belly';
    svg+=`<line x1="${item.x}" y1="${item.y}" x2="${item.x+16}" y2="${item.y}" stroke="${m.colorVar}" stroke-width="2.8" ${isDashed?'stroke-dasharray="5 4"':''} stroke-linecap="round"/>`;
    svg+=`<text x="${item.x+22}" y="${item.y+4}" class="legend-text">${m.label}</text>`;
  });
  // 各指标折线
  Object.keys(METRICS).forEach(k=>{
    const recs=db.metrics[k].records;
    if(recs.length===0)return;
    const m=METRICS[k];
    const isDashed=k==='evening'||k==='belly';
    for(let i=0;i<recs.length-1;i++){
      const r1=recs[i],r2=recs[i+1];
      const gap=dayDiff(r1.date,r2.date);
      const dashClass=gap>1||isDashed?' class="line dashed"':' class="line"';
      svg+=`<line x1="${xOf(r1.date)}" y1="${yOf(r1.value)}" x2="${xOf(r2.date)}" y2="${yOf(r2.value)}"${dashClass} style="stroke:${m.colorVar}"/>`;
    }
    recs.forEach(r=>{
      svg+=`<circle cx="${xOf(r.date)}" cy="${yOf(r.value)}" r="3.2" fill="#fff" stroke="${m.colorVar}" stroke-width="2"/>`;
    });
  });
  // x 轴首末日期
  svg+=`<text x="${xOf(minDate)}" y="${h-8}" class="axis">${minDate.slice(5)}</text>`;
  svg+=`<text x="${xOf(maxDate)}" y="${h-8}" text-anchor="end" class="axis">${maxDate.slice(5)}</text>`;
  svg+=`</svg>`;
  box.innerHTML=svg;
}

function renderMetricList(){
  const metric=db.metrics[currentMetric];
  const box=$('metric-list');
  const m=METRICS[currentMetric];
  if(metric.records.length===0){box.innerHTML='<div class="empty">还没有记录，添加第一条吧</div>';return;}
  box.innerHTML=metric.records.slice().reverse().map(r=>
    `<div class="mrow">
       <span class="date">${r.date.slice(5)}</span>
       <span class="val">${r.value.toFixed(currentMetric==='waist'||currentMetric==='belly'?0:1)}<span class="unit">${m.unit}</span></span>
       <button class="edit" data-d="${r.date}">改</button>
       <button class="del" data-d="${r.date}">✕</button>
     </div>`).join('');
  box.querySelectorAll('.del').forEach(b=>b.onclick=()=>{deleteMetric(currentMetric,b.dataset.d);renderMetricModule();toast('已删除');});
  box.querySelectorAll('.edit').forEach(b=>b.onclick=()=>{
    const r=db.metrics[currentMetric].records.find(x=>x.date===b.dataset.d);if(!r)return;
    $('m-date').value=r.date;$('m-value').value=r.value;
    editingKey=r.date;$('m-add').textContent='保存修改';
  });
}
function escapeHtml(s){return s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}

let editingKey=null;
function onMetricAdd(){
  const date=$('m-date').value||todayStr();
  const v=parseFloat($('m-value').value);
  if(!date||isNaN(v)){toast('请填写日期和数值');return;}
  if(editingKey && editingKey!==date)deleteMetric(currentMetric,editingKey);
  upsertMetric(currentMetric,date,v);
  editingKey=null;$('m-add').textContent='添加';
  $('m-date').value=todayStr();$('m-value').value='';
  renderMetricModule();toast('已记录');
}

/* ---------- 加速带 ---------- */
function totalCheckins(b){return Object.values(b.checkins).filter(Boolean).length;}
function renderBelt(){
  const belt=$('belt');
  belt.innerHTML=db.bubbles.map((b,i)=>
    `<div class="bubble" data-id="${b.id}" style="background:${bubbleColor(i)}">
       <button class="del-b" data-id="${b.id}" title="删除">✕</button>
       <div class="bt">${escapeHtml(b.title)}</div>
       <div class="bc">打卡 <b>${totalCheckins(b)}</b> 次</div>
     </div>`).join('')+
    `<div class="bubble add" id="add-bubble">+</div>`;
  belt.querySelectorAll('.bubble:not(.add)').forEach(el=>{
    el.onclick=(e)=>{if(e.target.classList.contains('del-b'))return;openBubble(el.dataset.id);};
  });
  belt.querySelectorAll('.del-b').forEach(b=>b.onclick=(e)=>{
    e.stopPropagation();
    if(confirm('删除气泡「'+db.bubbles.find(x=>x.id===b.dataset.id).title+'」？')){
      db.bubbles=db.bubbles.filter(x=>x.id!==b.dataset.id);saveDB();renderBelt();toast('已删除');
    }
  });
  $('add-bubble').onclick=openAddModal;
}

/* ---------- 气泡详情 ---------- */
let curBubble=null, calView=null, selectedDate=null;

function openBubble(id){
  curBubble=db.bubbles.find(b=>b.id===id);if(!curBubble)return;
  const now=new Date();
  calView={y:now.getFullYear(),m:now.getMonth()};
  selectedDate=todayStr();
  $('bd-title').textContent=curBubble.title;
  $('bd-sub').textContent=curBubble.hasPractice?'打卡 · 日历 · 备注 · 跟练助手':'打卡 · 日历 · 备注';
  $('bd-practice').classList.toggle('hidden',!curBubble.hasPractice);
  stopPractice();
  renderBubbleDetail();
  $('bubble-detail').classList.remove('hidden');
}
function closeBubble(){$('bubble-detail').classList.add('hidden');stopPractice();curBubble=null;}

function renderBubbleDetail(){
  const b=curBubble;if(!b)return;
  const done=!!b.checkins[todayStr()];
  const btn=$('bd-checkin');
  btn.textContent=done?'今日已打卡 ✓ 点击取消':'打卡（今日）';
  btn.classList.toggle('done',done);
  $('bd-total').innerHTML='总计打卡 <b>'+totalCheckins(b)+'</b> 次';
  renderCalendar();
  renderNote();
  if(b.hasPractice)renderPracticeSettings();
}

function toggleCheckin(date){
  const b=curBubble;
  if(b.checkins[date])delete b.checkins[date];else b.checkins[date]=true;
  saveDB();renderBelt();renderBubbleDetail();
}

function renderCalendar(){
  const b=curBubble;if(!b)return;
  const {y,m}=calView;
  $('cal-title').textContent=y+'年'+(m+1)+'月';
  const first=new Date(y,m,1).getDay();
  const days=new Date(y,m+1,0).getDate();
  const wd=['日','一','二','三','四','五','六'];
  let html=wd.map(d=>`<div class="wd">${d}</div>`).join('');
  for(let i=0;i<first;i++)html+='<div></div>';
  const t=todayStr();
  for(let d=1;d<=days;d++){
    const key=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const cls=['cal-day'];
    if(b.checkins[key])cls.push('checked');
    if(key===t)cls.push('today');
    if(key===selectedDate)cls.push('selected');
    html+=`<div class="${cls.join(' ')}" data-k="${key}">${d}</div>`;
  }
  const cal=$('bd-calendar');cal.innerHTML=html;
  cal.querySelectorAll('.cal-day').forEach(el=>el.onclick=()=>{
    selectedDate=el.dataset.k;toggleCheckin(selectedDate);
  });
}

function renderNote(){
  const b=curBubble;if(!b)return;
  $('bd-note-label').textContent='备注';
  $('bd-note').value=b.notes[selectedDate]||'';
}
function onNoteInput(){
  if(!curBubble)return;
  curBubble.notes[selectedDate]=$('bd-note').value;
  saveDB();
}

/* ---------- 跟练助手 ---------- */
let prac={active:false,seq:[],idx:0,counting:false,timer:null};

function defaultVacuumSteps(g,cd1,cd2){
  const seq=[{type:'line',text:'开始'}];
  for(let i=1;i<=g;i++){
    seq.push({type:'line',text:'第'+cn(i)+'组',group:true});
    seq.push({type:'line',text:'深吸一口气，肋骨像伞一样张开'});
    seq.push({type:'line',text:'吸到胸腔 背部 腹腔'});
    seq.push({type:'line',text:'慢慢用嘴吐气，肋骨像伞一样收拢'});
    seq.push({type:'line',text:'想象排尽体内所有空气，呈真空态'});
    seq.push({type:'line',text:'屏气，做吸气动作，想象把肚脐眼吸到嗓子眼'});
    seq.push({type:'line',cd:cd1,text:'骨盆微微后卷，保持吸气'+cd1+'秒'});
    seq.push({type:'line',cd:cd2,text:'休息'+cd2+'秒'});
  }
  seq.push({type:'end',text:'结束 · 完成'});
  return seq;
}
// 保证步骤序列末尾有且只有一个「结束行」，缺失时自动补（自愈旧数据）
function ensureEndRow(steps){
  let endText='结束 · 完成';
  const res=[];
  for(const s of (steps||[])){
    if(s.type==='end'){ if(s.text) endText=s.text; continue; }
    res.push({...s});
  }
  res.push({type:'end',text:endText});
  return res;
}
// 归一化旧数据中的 type:'cd'（+ 兼容 cd:1/2 标记）为多秒数字段
function normSteps(steps,b){
  return steps.map(s=>{
    s={...s};
    if(s.type==='cd'){
      s.type='line';
      s.cd = s.cd===2 ? (b.practice.cd2||15) : (b.practice.cd1||10);
    }
    if(s.type==='line' && (s.cd===1||s.cd===2)) s.cd = s.cd===2 ? (b.practice.cd2||15) : (b.practice.cd1||10);
    return s;
  });
}
function getSteps(b){
  if(b.practice.steps && b.practice.steps.length)return ensureEndRow(normSteps(b.practice.steps,b));
  // 无自定义步骤时，按组数回退到标准真空腹序列（保证有内容可练）
  return defaultVacuumSteps(b.practice.groups||3, b.practice.cd1||10, b.practice.cd2||15);
}
function renderPracticeSettings(){
  const b=curBubble;if(!b||!b.practice)return;
  // 自定义步骤的气泡：每行自己设倒计时，隐藏全局「保持吸气/休息/组数」设置
  const custom=!!(b.practice.steps && b.practice.steps.length);
  $('prac-settings').classList.toggle('hidden',custom);
  if(!custom){
    $('set-cd1').value=b.practice.cd1;
    $('set-cd2').value=b.practice.cd2;
    $('set-groups').value=b.practice.groups;
  }
}
function startPractice(){
  const b=curBubble;if(!b||!b.hasPractice)return;
  prac.active=true;prac.seq=getSteps(b).map(s=>({...s}));prac.idx=0;prac.counting=false;
  hideCd();
  showPracLine();
}
function stopPractice(){
  prac.active=false;prac.seq=[];prac.idx=0;prac.counting=false;
  if(prac.timer){clearInterval(prac.timer);prac.timer=null;}
  hideCd();
}
function showPracLine(){
  const item=prac.seq[prac.idx];
  const card=$('prac-card');
  card.classList.toggle('group',!!item.group);
  card.classList.remove('locked');
  // 渲染：纯文字，或 图片+文字
  let html='';
  if(item.img){
    html+='<img class="prac-img" src="'+item.img+'" alt="">';
    if(item.text)html+='<div class="prac-txt">'+escapeHtml(item.text)+'</div>';
  }else{
    html+=escapeHtml(item.text);
  }
  $('prac-line').innerHTML=html;
  $('prac-hint').textContent='点击继续';
  if(item.cd && item.cd>0){startCountdown(item.cd,item.text);}
  if(item.type==='end'){$('prac-hint').textContent='点击重新开始';}
}
function onPracCard(){
  if(prac.counting)return;
  if(!prac.active){startPractice();return;}   // 首点击启动跟练
  const item=prac.seq[prac.idx];
  if(item.type==='end'){startPractice();return;}
  prac.idx++;
  showPracLine();
}
function startCountdown(total,tip){
  let remain=total;
  prac.counting=true;
  const card=$('prac-card');card.classList.add('locked');
  $('prac-hint').textContent='倒计时进行中…';
  const ov=$('cd-overlay');
  ov.classList.remove('hidden');
  $('cd-tip').textContent=tip||'倒计时';
  const ring=$('cd-ring'),num=$('cd-num');
  const paint=()=>{
    num.textContent=remain;
    ring.style.setProperty('--p',(remain/total*360)+'deg');
  };
  paint();
  prac.timer=setInterval(()=>{
    remain--;
    if(remain<=0){
      clearInterval(prac.timer);prac.timer=null;
      prac.counting=false;
      hideCd();
      $('prac-hint').textContent='点击继续';
      return;
    }
    paint();
  },1000);
}
function hideCd(){$('cd-overlay').classList.add('hidden');}

function savePracticeSettings(){
  const b=curBubble;if(!b||!b.practice)return;
  b.practice.cd1=Math.max(1,parseInt($('set-cd1').value)||10);
  b.practice.cd2=Math.max(1,parseInt($('set-cd2').value)||15);
  b.practice.groups=Math.max(1,parseInt($('set-groups').value)||3);
  saveDB();
  toast('跟练设置已保存');
}

/* ---------- 跟练内容编辑（图文步骤） ---------- */
let editSteps=null;
function openEditSteps(){
  const b=curBubble;if(!b||!b.hasPractice)return;
  editSteps=ensureEndRow(getSteps(b)); // 打开即自愈：保证末尾有「结束行」
  renderEditSteps();
  $('edit-steps-modal').classList.remove('hidden');
}
function closeEditSteps(){$('edit-steps-modal').classList.add('hidden');editSteps=null;}
function renderEditSteps(){
  const box=$('edit-steps');
  if(!editSteps||editSteps.length===0){box.innerHTML='<div class="empty">还没有步骤，点下方“添加一行”开始</div>';return;}
  box.innerHTML=editSteps.map((s,i)=>{
    const isEnd = s.type==='end';
    const tv = isEnd ? 'end' : 'line';
    const hasCd = !isEnd && s.cd && s.cd>0;
    const imgBlock = s.img
      ? `<img class="estep-prev" src="${s.img}"><button class="estep-rmimg" type="button">移除图片</button>`
      : `<label class="estep-upload">＋ 上传图片<input type="file" accept="image/*" class="estep-file" hidden></label>`;
    const cdBlock = isEnd ? '' : `<label class="estep-cd">
        <input type="checkbox" class="estep-cd-chk"${hasCd?' checked':''}> 倒计时
        <input type="number" class="estep-cd-sec" min="1" value="${hasCd?s.cd:10}"${hasCd?'':' disabled'}> 秒
      </label>`;
    return `<div class="estep" data-i="${i}">
      <div class="estep-head">
        <select class="estep-type">
          <option value="line"${tv==='line'?' selected':''}>文字行</option>
          <option value="end"${tv==='end'?' selected':''}>结束行</option>
        </select>
        <button class="estep-del" type="button" title="删除">✕</button>
      </div>
      <textarea class="estep-text" rows="2" placeholder="这行显示的文字（可空）">${escapeHtml(s.text||'')}</textarea>
      <div class="estep-img">${imgBlock}</div>
      ${cdBlock}
      <div class="estep-ops-row">
        <button class="estep-up" type="button" title="上移">↑ 上移</button>
        <button class="estep-down" type="button" title="下移">↓ 下移</button>
      </div>
    </div>`;
  }).join('');
  box.querySelectorAll('.estep').forEach(el=>{
    const i=+el.dataset.i;
    el.querySelector('.estep-type').onchange=e=>{
      const v=e.target.value;
      if(v==='end'){editSteps[i].type='end';delete editSteps[i].cd;}
      else{editSteps[i].type='line';if(editSteps[i].cd===undefined)editSteps[i].cd=0;renderEditSteps();}
    };
    el.querySelector('.estep-text').oninput=e=>{editSteps[i].text=e.target.value;};
    const chk=el.querySelector('.estep-cd-chk');
    if(chk)chk.onchange=e=>{
      const sec=el.querySelector('.estep-cd-sec');
      if(e.target.checked){editSteps[i].cd=parseInt(sec.value)||10;sec.disabled=false;}
      else{editSteps[i].cd=0;sec.disabled=true;}
    };
    const sec=el.querySelector('.estep-cd-sec');
    if(sec)sec.oninput=e=>{if(editSteps[i].cd>0)editSteps[i].cd=parseInt(e.target.value)||10;};
    const file=el.querySelector('.estep-file');
    if(file)file.onchange=e=>{
      const f=e.target.files[0];if(!f)return;
      const r=new FileReader();
      r.onload=()=>{
        editSteps[i].img=r.result;
        if(r.result.length>2200000)toast('图片较大，可能存不下或加载慢');
        renderEditSteps();
      };
      r.readAsDataURL(f);
    };
    const rm=el.querySelector('.estep-rmimg');
    if(rm)rm.onclick=()=>{editSteps[i].img='';renderEditSteps();};
    el.querySelector('.estep-up').onclick=()=>{if(i>0){[editSteps[i-1],editSteps[i]]=[editSteps[i],editSteps[i-1]];renderEditSteps();}};
    el.querySelector('.estep-down').onclick=()=>{if(i<editSteps.length-1){[editSteps[i+1],editSteps[i]]=[editSteps[i],editSteps[i+1]];renderEditSteps();}};
    el.querySelector('.estep-del').onclick=()=>{editSteps.splice(i,1);renderEditSteps();};
  });
}
function addStep(){
  if(!editSteps)editSteps=[];
  // 默认插到「结束」行之前；没有结束行则插到倒数第二行（不让新行掉到最末尾）
  let idx=Math.max(0,editSteps.length-1);
  for(let i=editSteps.length-1;i>=0;i--){
    if(editSteps[i].type==='end'){idx=i;break;}
  }
  editSteps.splice(idx,0,{type:'line',text:'',img:''});
  renderEditSteps();
  const box=$('edit-steps');box.scrollTop=box.scrollHeight;
}
function saveSteps(){
  const b=curBubble;if(!b||!editSteps)return;
  b.practice.steps=editSteps.map(s=>({...s}));
  saveDB();
  closeEditSteps();
  toast('跟练内容已保存');
}

/* ---------- 加气泡弹窗 ---------- */
function openAddModal(){$('add-modal').classList.remove('hidden');$('add-title').value='';$('add-practice').checked=false;$('add-title').focus();}
function closeAddModal(){$('add-modal').classList.add('hidden');}
function confirmAdd(){
  const title=$('add-title').value.trim();
  if(!title){toast('请输入习惯名称');return;}
  const b={id:'b'+Date.now(),title,hasPractice:$('add-practice').checked,checkins:{},notes:{}};
  if(b.hasPractice)b.practice={
    cd1:10,cd2:15,groups:3,
    steps:[
      {type:'line',text:'开始'},
      {type:'end',text:'结束 · 完成'}
    ]
  };
  db.bubbles.push(b);saveDB();renderBelt();closeAddModal();toast('已添加「'+title+'」');
}

/* ---------- 事件绑定 ---------- */
function bind(){
  $('m-add').onclick=onMetricAdd;
  $('global-chart-toggle').onclick=()=>$('global-chart-fold').classList.toggle('open');
  $('list-toggle').onclick=()=>$('list-fold').classList.toggle('open');
  $('bd-close').onclick=closeBubble;
  $('bd-checkin').onclick=()=>toggleCheckin(todayStr());
  $('bd-note').oninput=onNoteInput;
  $('cal-prev').onclick=()=>{calView.m--;if(calView.m<0){calView.m=11;calView.y--;}renderCalendar();};
  $('cal-next').onclick=()=>{calView.m++;if(calView.m>11){calView.m=0;calView.y++;}renderCalendar();};
  $('prac-card').onclick=onPracCard;
  $('prac-restart').onclick=startPractice;
  $('set-cd1').onchange=savePracticeSettings;
  $('set-cd2').onchange=savePracticeSettings;
  $('set-groups').onchange=savePracticeSettings;
  $('edit-steps-btn').onclick=openEditSteps;
  $('edit-steps-cancel').onclick=closeEditSteps;
  $('edit-steps-save').onclick=saveSteps;
  $('edit-steps-add').onclick=addStep;
  $('edit-steps-modal').addEventListener('click',e=>{if(e.target.id==='edit-steps-modal')closeEditSteps();});
  $('add-cancel').onclick=closeAddModal;
  $('add-confirm').onclick=confirmAdd;
  $('bubble-detail').addEventListener('click',e=>{if(e.target.id==='bubble-detail')closeBubble();});
  $('add-modal').addEventListener('click',e=>{if(e.target.id==='add-modal')closeAddModal();});
}

/* ---------- 启动 ---------- */
bind();
renderMetricModule();
renderBelt();
