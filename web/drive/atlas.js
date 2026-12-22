// Generated once on entry. Top half: road signs and storefronts. Bottom: leaves and noise.
export function atlas(canvas) {
  canvas.width = canvas.height = 2048;
  const c = canvas.getContext('2d');
  let seed = 312;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const boards = [
    ['해운대', 'Haeundae'], ['센텀시티', 'Centum City'], ['광안대교', 'Gwangan Bridge'],
    ['대남교차로', 'Daenam Jct'], ['광안리', 'Gwangalli'], ['경성대', 'Kyungsung Univ.'],
    ['부산역', 'Busan Station'], ['직진', 'Straight']
  ];
  c.textAlign = 'center';
  boards.forEach(([name, english], i) => {
    c.save();
    c.translate(i % 4 * 512, Math.floor(i / 4) * 256);
    c.fillStyle = '#09584f';
    c.fillRect(0,0,512,256);
    c.strokeStyle = '#eafaff';
    c.lineWidth = 5;
    c.strokeRect(9,9,494,238);
    c.fillStyle = 'white';
    c.font = 'bold 72px "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK JP", sans-serif';
    c.fillText(name,201,128,344);
    c.font = '32px "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK JP", sans-serif';
    c.fillText(english,201,181,343);
    c.beginPath();
    c.moveTo(433,198);
    c.lineTo(433,59);
    c.moveTo(390,109);
    c.lineTo(433,57);
    c.lineTo(476,109);
    c.lineWidth = 19;
    c.stroke();
    c.restore();
  });
  const shops = ['센텀  디자인','바다  약국','BLUE  COFFEE','부산은행','연세치과의원','미래 증권',
    '도시 건축','WAiKiKi','한빛  내과','CAFE  35','서점  오늘','사진관','하늘  안경','중앙 부동산','국수집','꽃과 나무'];
  const colors = ['#394755','#009479','#183057','#477ccc','#f8f5eb','#b64e36','#494744','#21769a'];
  shops.forEach((name,i)=>{
    const x=i%4*512,y=512+Math.floor(i/4)*128;
    c.fillStyle=colors[i%8];
    c.fillRect(x,y,512,128);
    c.fillStyle=i%8===4?'#2e5688':'#fffdf2';
    c.font='bold 62px "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK JP", sans-serif';
    c.fillText(name,x+256,y+86,454);
  });
  for(let j=0;j<2;j++){
    c.save();
    c.translate(j*512,1024);
    for(let i=0;i<78;i++){
      const a=random()*6.28, r=Math.sqrt(random())*169;
      const x=258+r*Math.cos(a),y=252+r*Math.sin(a);
      const light=random()*.4+.45+(x-y)*.0009;
      for(let n=0;n<175;n++){
        const t=random()*6.28, d=Math.sqrt(random())*69;
        const l=light*(.65+random()*.45)+.15*(1-d/69);
        c.fillStyle='rgb('+Math.floor(88*l)+','+Math.floor(132*l)+','+Math.floor(57*l)+')';
        c.beginPath();
        c.ellipse(x+Math.cos(t)*d,y+Math.sin(t)*d,3+random()*7,2+random()*4,t,0,6.29);
        c.fill();
      }
    }
    c.restore();
  }
  const noise=c.createImageData(1024,1024);
  for(let i=0;i<noise.data.length;i+=4) {
    noise.data[i]=255*random();noise.data[i+1]=255*random();
    noise.data[i+2]=255*random();noise.data[i+3]=255;
  }
  c.putImageData(noise,1024,1024);
  return canvas;
}
