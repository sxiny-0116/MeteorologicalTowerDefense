// Run after compiling Config/Campaign.ts and Gameplay/DefenseGame.ts to temp/combat-test.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { campaign, prologue } = require('../temp/combat-test/Config/Campaign');
const panels = prologue.map(s => [...s.slice(0,3), s[3], '序章   点灯']);
for (const [i, m] of campaign.entries()) {
    for (const sequence of [m.before, m.after]) {
        for (const s of sequence) panels.push([...s.slice(0,3), s[3], '0' + (i+1) + '   ' + m.title + (sequence === m.before ? ' · 战前' : ' · 战后')]);
    }
}
// Art 0–53 are nine-panel sheets; art 54–61 are four-strip panoramic inserts.
const arts = panels.map(p => p[0]);
assert.equal(arts.length, 62);
assert.deepEqual([...arts].sort((a, b) => a - b), Array.from({ length: 62 }, (_, i) => i));
assert.deepEqual(arts.slice(0, 9), Array.from({ length: 9 }, (_, i) => i));
const images = Array.from({length:6}, (_, i) => {
    const data = fs.readFileSync('assets/resources/art/story-' + (i+1) + '.png');
    assert.equal(data.readUInt32BE(16),1536);
    assert.equal(data.readUInt32BE(20),1024);
    return 'data:image/png;base64,' + data.toString('base64');
});
const panoramas = Array.from({length:2}, (_, i) => {
    const data = fs.readFileSync('assets/resources/art/panorama-' + (i+1) + '.png');
    assert.equal(data.readUInt32BE(16),1024);
    assert.equal(data.readUInt32BE(20),1536);
    return 'data:image/png;base64,' + data.toString('base64');
});
const cuts = [[0, 383, 814, 1185, 1536], [0, 445, 830, 1174, 1536]];
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>开盒之日 · 第一季连环漫画</title>
<style>
*{box-sizing:border-box}body{background:#07131c;color:#e2edf1;font:17px/1.6 system-ui,sans-serif;margin:0}main{margin:auto;width:min(95vw,140vh,1190px);padding:2vh 0}header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}b,h3{color:#ffd17c}b{letter-spacing:3px}button,select{font:inherit;background:#203948;border:1px solid #416073;border-radius:5px;padding:7px 16px;color:inherit;cursor:pointer}button:disabled{opacity:.4}#next{background:#ffd17c;color:#081721;font-weight:bold}#row{margin:2vh 0;display:flex;justify-content:center;gap:1%;height:auto;align-items:center;cursor:pointer}aside{width:32%;display:grid;gap:1vh}aside:empty{display:none}figure{margin:0;position:relative;overflow:hidden;aspect-ratio:1.5;border:1px solid #69818e}img{position:absolute;width:306%;height:309%}aside figure{filter:brightness(.72)}#big{width:66%;border-bottom:3px solid #ffd17c;animation:show .4s ease-out}#big.wide{width:100%}h3,p{margin:6px 0}p{font-size:clamp(17px,1.7vw,24px);min-height:3.2em}progress{width:100%;accent-color:#76ecde;height:5px}button:hover{border-color:#ffd17c}@keyframes show{from{opacity:0;transform:translateY(8px)}}@media(max-aspect-ratio:1/1){#row{flex-direction:column;gap:8px}aside{display:flex;width:100%}aside figure{width:49%}#big{width:100%}main{width:94vw}header,footer{font-size:14px}}
</style><main><header><b>河谷防线　/　开盒之日</b><select id="chap" aria-label="章节"></select><span id="pos"></span></header>
<div id="row"></div><progress id="bar" max="${panels.length}"></progress><h3 id="who"></h3><p id="line"></p>
<footer><button id="prev">‹ 上一格</button><button id="play">自动阅读</button><button id="next"></button></footer></main>
<script>
const panels=${JSON.stringify(panels)},images=${JSON.stringify(images)},panoramas=${JSON.stringify(panoramas)},cuts=${JSON.stringify(cuts)},el=id=>document.getElementById(id)
let index=0,auto=false,timer
const chapters=[...new Set(panels.map(p=>p[4]))]
chapters.forEach(c=>el('chap').add(new Option(c,c)))
function figure(i){
const f=document.createElement('figure'),img=new Image(),art=panels[i][0]
if(art<54){img.src=images[Math.floor(art/9)];img.style.left=(-1-art%3*102)+'%';img.style.top=(-1.5-Math.floor(art%9/3)*103)+'%'}
else{const k=art-54,s=Math.floor(k/4),j=k%4,c=cuts[s],d=c[j+1]-c[j];img.src=panoramas[s];img.style.width='100%';img.style.height=(1536/d*100)+'%';img.style.left='0';img.style.top=(-c[j]/d*100)+'%';f.style.aspectRatio='1024/'+d}
img.alt=panels[i][2];f.append(img);return f
}
function show(i){
clearTimeout(timer);index=i
const [n,who,line,act,ch]=panels[i],wide=n>=54,side=document.createElement('aside'),big=figure(i)
for(let j=i-i%3;j<i&&!wide;j++)side.append(figure(j))
big.id='big';if(wide)big.classList.add('wide');el('row').replaceChildren(side,big)
el('who').textContent=who;el('line').textContent=line;el('chap').value=ch
el('pos').textContent=(i+1)+' / '+panels.length;el('bar').value=i+1;el('prev').disabled=!i
el('next').textContent=i===panels.length-1?'从头阅读':act||'下一格 ›'
el('play').textContent=auto?'暂停阅读':'自动阅读'
if(auto&&!act)timer=setTimeout(advance,1600+line.length*150)
}
function advance(){if(index===panels.length-1)auto=false;show((index+1)%panels.length)}
el('next').onclick=el('row').onclick=advance
el('prev').onclick=()=>{auto=false;show(Math.max(0,index-1))}
el('chap').onchange=e=>show(panels.findIndex(p=>p[4]===e.target.value))
el('play').onclick=()=>{auto=!auto;show(index)}
document.onkeydown=e=>{if(e.target.tagName==='SELECT')return;if(e.key==='ArrowRight')advance();if(e.key==='ArrowLeft')el('prev').click()}
show(0)
</script></html>`;
new Function(html.split('<script>')[1].split('</script>')[0]);
fs.writeFileSync('temp/season-one.html', html);
