// Original talisman strokes. A crown, a stem and a descending hook interlock
// in the same 100-unit frame. No font fallback, even on an offline phone.
const crowns = [
  'M-35-29 Q-10-24 0-43 Q9-25 33-32 M-22-18 Q-4-15 17-22',
  'M-31-42 Q-27-15 0-24 Q28-29 24-43 M-11-35 L0-27 8-39',
  'M-31-17 Q-30-37-11-32 L20-40 34-28 Q22-22 0-23',
  'M-33-32 L-1-24 24-41 M-8-25 L-21-38 M8-26 L29-20',
  'M-28-37 Q-3-45 11-34 Q16-26 2-25 L-20-20 M29-40 L22-24',
  'M-37-22 Q-10-24 4-43 Q6-25 33-25 L26-36 M-22-37 L-21-24',
  'M-32-40 L-33-24 0-21 29-32 M0-21 L-1-42 M-19-38 L-17-29',
  'M-34-19 C-28-35 9-47 22-35 C29-29 7-23-1-22 L-10-32',
]
const stems = [
  'M0-24 Q-4-3 0 18 M-26-8 Q-20 9-1 3 Q26-3 23-12 L13-5',
  'M0-24 C-3-5-32-11-28 3 C-25 20 19-14 26-3 Q30 5 0 17',
  'M0-23 Q-3-8-23-2 L-8-1 0 19 6 2 26-6 M-7-12 L12-6',
  'M0-25 L0 19 M-28 12 Q-17-13 7-9 Q27-5 22 10 L12 5',
  'M0-24 L0-11 Q18-7 13 3 Q7 10-17 7 L-13-7 0-10 M0 9 L0 18',
  'M-26 9 L-10-5 -6-16 0-23 Q15 3 29 1 L19 11 M-6 4 L0 17 8 3',
  'M0-24 L-1-9 -26 0 -13 13 M0-9 L23-5 16 6 M-1-8 L0 17',
]
const tails=[
  'M0 15 Q-2 31-34 41 M0 16 Q10 38 29 33 L24 26',
  'M-29 26 L0 18 26 18 8 31 M1 18 Q6 46-19 36',
  'M-23 15 Q-17 24 1 17 Q19 32 35 21 M1 18 L-5 41 10 36',
  'M0 16 L-16 28 -8 39 13 32 8 24 M-25 16 L-34 32 M26 14 L29 32',
  'M-33 32 L-12 17 1 19 7 31 Q10 41 28 37 M-14 18 L-21 42',
]
let glyphs
export function sigil(c,id,x,y,width,height=width,weight=4.8) {
  glyphs??=Array.from({length:56},(_,i)=>new Path2D([
    crowns[i%8],stems[i%7],tails[(i*3+Math.floor(i/7))%5],
  ].join(' ')))
  c.save()
  c.translate(x,y)
  c.scale(width/100,height/100)
  c.transform(1,Math.sin(id*1.4)*.048,-.055,1,0,0)
  c.lineJoin='round'
  c.lineCap='round'
  c.lineWidth=weight
  c.stroke(glyphs[id%glyphs.length])
  // End the brushstroke in a tapered point.
  c.beginPath()
  c.moveTo(-2.5,-29)
  c.quadraticCurveTo(-2,-40,5,-50)
  c.lineTo(2,-29)
  c.moveTo(-2,18)
  c.lineTo(2,18)
  c.quadraticCurveTo(0,37,-9,48)
  c.closePath()
  c.fill()
  c.restore()
}

export function sigilRing(c,count,radius,size,offset=0) {
  c.save()
  for(let i=0;i<count;i++){
    sigil(c,offset+i,0,-radius,size*.92,size)
    c.rotate(2*Math.PI/count)
  }
  c.restore()
}

// A separate asterism within each sector of the stone. The outermost dot
// carries a nested ring and the crossing of the two gnomon axes.
export function constellations(c,inner,outer,n) {
  const step=2*Math.PI/n
  const radius=(inner+outer)/2
  const height=outer-inner
  const width=2*inner*Math.tan(.5*step)
  c.save()
  for(let i=0;i<n;i++) {
    c.save()
    c.translate(0,-radius)
    const pts=[]
    const m=5+i%4
    for(let j=0;j<m;j++) {
      const x=width*(j/(m-1)-.5)*.78
      const y=height*(.23*Math.sin(j*2+i*25)+.12*Math.cos(j*7+i*5))
      pts.push([x,y])
    }
    c.lineWidth=height*.011
    c.beginPath()
    for(const [x,y] of pts)c.lineTo(x,y)
    c.stroke()
    for(const [j,[x,y]] of pts.entries()){
      const r=height*(j===2?.033:.021)
      c.beginPath()
      c.arc(x,y,r,0,Math.PI*2)
      c.fill()
      if(j===2 || j===m-1) {
        c.beginPath()
        c.arc(x,y,r*1.95,0,Math.PI*2)
        c.stroke()
        if(j===2){
          c.fillRect(x-r*3,y-r*.18,r*6,r*.36)
          c.fillRect(x-r*.18,y-r*3,r*.36,r*6)
        }
      }
    }
    c.restore()
    c.rotate(step)
  }
  c.restore()
}
