// Engraved brass sky chart. Rasterize once, then rotate the whole dial slowly.
export function drawDial(canvas) {
  const c=canvas.getContext('2d')
  const tau=Math.PI*2
  c.translate(700,700)
  c.fillStyle=c.strokeStyle='#e6b66d'
  function circle(r,width,opacity) {
    c.lineWidth=width
    c.globalAlpha=opacity
    c.beginPath()
    c.arc(0,0,r,0,tau)
    c.stroke()
  }
  for(const r of [240,266,353,418,426,464,472,523,527,563,569,602,620,658]) {
    circle(r,r===569?4:1.6,r===418||r===620?.66:.39)
  }
  c.font='32px STKaiti,KaiTi,serif'
  c.textAlign='center'
  const mansions='角亢氐房心尾箕斗牛女虚危室壁奎娄胃昴毕觜参井鬼柳星张翼轸'
  for(let i=0;i<336;i++) {
    c.rotate(tau/336)
    c.globalAlpha=i%12===0?.82:.45
    c.fillRect(-1,604,2,i%3?8:16)
    c.fillRect(-1,528,2,i%3?11:i%6?23:32)
    if(i%12)continue
    c.fillText(mansions[i/12],0,-486)
    c.fillRect(-1,418,2,104)
    c.save()
    c.translate(0,640)
    c.rotate(tau/8)
    c.strokeRect(-8,-8,16,16)
    c.fillRect(-3,-3,6,6)
    c.restore()
  }
  for(let i=0;i<8;i++) {
    c.rotate(tau/8)
    c.globalAlpha=.65
    for(let n=0;n<3;n++) {
      const y=435+10*n
      if((1<<n)&i)c.fillRect(-30,y,60,5)
      else for(const x of [-30,4])c.fillRect(x,y,26,5)
    }
    c.save()
    c.rotate(.26)
    c.translate(105,0)
    circle(385,1.1,.31)
    c.restore()
  }
  // Constellations visible through the space between the inscriptions.
  c.strokeStyle=c.fillStyle='#ffdb90'
  for(const stars of [
    [[-261,-223],[-194,-295],[-118,-303],[-69,-265],[26,-291],[59,-361],[151,-322],[127,-228],[26,-291]],
    [[-327,-312],[-313,-362],[-255,-367],[-217,-397],[-146,-455],[-152,-509]],
    [[274,-418],[310,-337],[381,-364],[412,-312],[481,-299]],
    [[-311,110],[-438,78],[-455,162],[-517,168],[-549,242]],
    [[133,347],[238,352],[249,404],[308,429],[352,382],[394,394]],
  ]) {
    c.beginPath()
    for(const p of stars)c.lineTo(...p)
    c.globalAlpha=.74
    c.lineWidth=1.6
    c.stroke()
    c.shadowBlur=14
    c.shadowColor='#f5ae36'
    for(const [x,y] of stars){
      c.beginPath()
      c.arc(x,y,4.4,0,tau)
      c.fill()
    }
    c.shadowBlur=0
  }
}
