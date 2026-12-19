// LV95 in Bildkoordinaten umrechnen. Der Norden liegt oben.
async function addSolution(zip, meta) {
  const pairs = meta.selections;
  const axis = i => pairs.map(p => p.bbox[i]);
  const l = Math.min(...axis(0)), b = Math.min(...axis(1));
  const r = Math.max(...axis(2)), t = Math.max(...axis(3));
  const side = Math.max(r-l,t-b)*1.18;
  const x0 = (l+r-side)/2, y0 = (t+b-side)/2;
  const bbox = [x0,y0,x0+side,y0+side];
  const canvas = document.createElement('canvas');
  canvas.width = 2240;
  canvas.height = 2480;
  const c = canvas.getContext('2d');
  const id = i => String(i).padStart(2,'0');
  function text(label,x,y,size,color='#12304a',align='left') {
    c.fillStyle=color;
    c.font='bold '+size+'px sans-serif';
    c.textAlign=align;
    c.textBaseline='middle';
    c.fillText(label,x,y);
  }
  function page(title,sub) {
    c.fillStyle='white';
    c.fillRect(0,0,2240,2480);
    text(title,96,94,72);
    text(sub,96,185,38,'#38576e');
    text('GeoFokus Schweiz    ·    © swisstopo',96,2398,34);
  }
  async function save(name) {
    const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.96));
    if (!blob) throw Error('Lösungsblatt konnte nicht gespeichert werden.');
    zip.file(name,blob);
  }
  async function draw(blob,x,y,w) {
    const img=await createImageBitmap(blob);
    c.drawImage(img,x,y,w,w);
    img.close();
  }
  const layer='ch.swisstopo.pixelkarte-farbe';
  page('Memory   /   Übersichtskarte',pairs.length+' Paare    ·    Jeder Rahmen zeigt '+meta.groundSquareMeters+' × '+meta.groundSquareMeters+' m    ·    Norden oben');
  for (const resolution of [2048,1024]) {
    try {
      await draw(await fetchAsBlob(buildWmsUrl(layer,bbox,resolution)),96,264,2048);
      break;
    } catch(e) {
      if (resolution===1024) throw Error('Übersichtskarte nicht verfügbar. '+e.message);
    }
  }
  const k=2048/side, w=meta.groundSquareMeters*k;
  const marks=[];
  for (const p of pairs) {
    const x=96+(p.center[0]-x0)*k, y=2312-(p.center[1]-y0)*k;
    c.fillStyle='rgba(206,18,54,.09)';
    c.fillRect(x-w/2,y-w/2,w,w);
    for(const [color,width] of [['white',12],['#bb0f32',7]]) {
      c.strokeStyle=color;
      c.lineWidth=Math.min(width,w*.35);
      c.strokeRect(x-w/2,y-w/2,w,w);
    }
    // Bei sehr nahen Zentren die Nummer ausrücken und mit einer Linie verbinden.
    let u=x,v=w<120?y-112:y;
    for(let j=0;j<2500;j++) {
      if(u>142 && u<2098 && v>310 && v<2266 && marks.every(m=>Math.hypot(m.u-u,m.v-v)>94)) break;
      const radius=98+18*Math.sqrt(j);
      u=x+radius*Math.cos(j*2.4);
      v=y+radius*Math.sin(j*2.4);
    }
    marks.push({x,y,u,v,index:p.index});
  }
  for(const {x,y,u,v} of marks) if(x!==u || w<120) {
    c.beginPath(); c.moveTo(x,y); c.lineTo(u,v);
    c.strokeStyle='white'; c.lineWidth=10;c.stroke();
    c.strokeStyle='#bb0f32';c.lineWidth=5;c.stroke();
    c.fillStyle='#bb0f32';c.fillRect(x-7,y-7,14,14);
  }
  for(const {u,v,index} of marks) {
    c.beginPath();c.arc(u,v,42,0,2*Math.PI);
    c.fillStyle='#ae0d2e';c.fill();c.strokeStyle='white';c.lineWidth=5;c.stroke();
    text(id(index),u,v+2,index<100?42:32,'white','center');
  }
  const overview='Loesung/Uebersicht.jpg', sheets=[];
  await save(overview);
  for(let i=0;i<pairs.length;i+=12) {
    page('Memory   /   Bildpaare','Links die Landeskarte, rechts das Luftbild. Die Nummer zeigt den Ort auf der Übersichtskarte.');
    for(const [j,p] of pairs.slice(i,i+12).entries()) {
      const x=96+j%3*698,y=270+Math.floor(j/3)*514;
      text(id(p.index),x,y+36,46,'#ae0d2e');
      text('LV95   '+p.center.map(Math.round).join(' / '),x+112,y+36,29);
      await draw(await zip.file(p.mapFile).async('blob'),x,y+90,316);
      await draw(await zip.file(p.airFile).async('blob'),x+328,y+90,316);
    }
    sheets.push('Loesung/Paare_'+id(sheets.length+1)+'.jpg');
    await save(sheets.at(-1));
  }
  return {overview,bbox,layer,sheets};
}
