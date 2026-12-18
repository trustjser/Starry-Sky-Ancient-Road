import { stars, edges } from './explore.js'

export function showChart(game, navigate, descend){
  const get=id=>document.getElementById(id)
  const chart=get('atlas')
  const x=s=>(s.east+440)/8.8, y=s=>(260-s.north)/5.2
  const lines=edges.map(([a,b])=>`<line x1="${x(stars[a])}%" y1="${y(stars[a])}%" x2="${x(stars[b])}%" y2="${y(stars[b])}%"/>`)
  chart.innerHTML='<svg>'+lines.join('')+'</svg>'
  const player=document.createElement('i')
  player.style.cssText=`left:${x(game)}%;top:${y(game)}%;rotate:${game.heading}rad`
  chart.append(player)
  function select(i){
    chart.querySelectorAll('button').forEach(b=>b.classList.toggle('chosen',Number(b.dataset.star)===i))
    get('lore').textContent=stars[i].title+' · '+Math.round(game.range(i))+' 丈　'+(game.seals.has(i)?'星印已点亮，可返回游览。':stars[i].lore)
    get('setCourse').onclick=()=>navigate(i)
  }
  stars.forEach((s,i)=>{
    const b=document.createElement('button')
    b.dataset.star=i
    b.style.cssText=`left:${x(s)}%;top:${y(s)}%;--star:#${s.color.toString(16)}`
    b.textContent=s.name+(game.seals.has(i)?' ✓':'')
    b.onclick=()=>select(i)
    chart.append(b)
  })
  get('descend').hidden=game.seals.size<stars.length
  get('descend').onclick=descend
  select(game.target)
}
