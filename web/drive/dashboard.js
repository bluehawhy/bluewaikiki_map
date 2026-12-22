// Route diagram on the dashboard, independent of the perspective camera.
export function dashboard(c,route,z){
  const {bridge,local,speed,length}=route;
  const font='"Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK JP",sans-serif';
  const line=(points,color,width)=>{
    c.beginPath();
    points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  };
  const polygon=(points,col)=>{
    c.beginPath();for(const [x,y] of points)c.lineTo(x,y);
    c.closePath();c.fillStyle=col;c.fill();
  };
  const text=(str,x,y,size,color='white',weight=700)=>{
    c.fillStyle=color;c.font=weight+' '+size+'px '+font;
    c.textAlign='center';c.fillText(str,x,y,182);
  };
  c.save();
  c.fillStyle=bridge?'#a1d3ed':'#dddeda';
  c.fillRect(0,0,720,300);
  c.translate(452,206);
  const routePath=[];
  if(local){
    const x=route.offset(z);
    for(const [a,b,u,v,n] of route.streets){
      if(Math.abs(b-z)>300&&Math.abs(v-z)>300 && (b-z)*(v-z)>0)continue;
      line([[(a-x)*1.5,(z-b)*1.5],[(u-x)*1.5,(z-v)*1.5]],'#f8f9f8',5+n*3);
    }
    for(let i=0;i<length;i+=4)routePath.push([(route.offset(i)-x)*1.5,(z-i)*1.5]);
    routePath.push([(route.offset(length)-x)*1.5,(z-length)*1.5]);
  }else if(bridge){
    for(let i=-230;i<120;i+=4)routePath.push([.19*i+18*(Math.sin(z*.007-i*.009)-Math.sin(z*.007)),i]);
    for(const s of [-1,1]){
      const x=s*155;
      polygon([[x,-215],[x-s*50,-114],[x+s*44,-20],[x+s*6,110],[x+s*200,110],[x+s*200,-215]],'#dbdfd5');
      line([[x+s*16,-215],[x-s*12,-120],[x+s*62,-12],[x+s*21,110]],'#fff',17);
    }
    line(routePath,'#fff',57);
    text('광안대교',91,-106,22,'#466787');
  }else{
    const y=z*1.3%156;
    c.fillStyle='#bed6bc';c.fillRect(-170,y-294,83,61);
    for(let i=-3;i<=3;i++)line([[86*i,-215],[86*i,106]],'white',11);
    for(let i=-5;i<=2;i++)line([[-282,y+i*78],[280,y+i*78]],'white',i%2?10:27);
    line([[-285,y-260],[269,y-75]],'white',17);
    routePath.push([0,112],[0,-222]);
    line(routePath,'white',49);
    text('센텀시티',114,-136,22,'#6d7883');
  }
  line(routePath,'#b1d1ff',31);
  line(routePath,'#1369ed',19);
  polygon([[0,-44],[33,30],[0,16],[-33,30]],'#fff');
  polygon([[0,-33],[23,21],[0,10],[-23,21]],'#0a48bb');
  c.restore();
  c.fillStyle='#0854c6';c.fillRect(0,0,216,300);
  polygon([[108,26],[151,77],[123,77],[123,122],[93,122],[93,77],[65,77]],'white');
  text('직진',108,175,42);
  text(Math.max(0,Math.ceil(length-z))+' m',108,234,45,'#ffdf66');
  text('남은 거리',108,273,22,'#deedff',500);
  c.beginPath();c.arc(645,225,59,0,2*Math.PI);c.fillStyle='#102031';c.fill();
  text(String(speed),645,236,53);
  text('km/h',645,265,19,'#d2dce9',500);
}
